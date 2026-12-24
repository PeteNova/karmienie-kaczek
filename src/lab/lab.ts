// Warsztat skrzydeł: sama samica bez stawu, w rzutach, z czerwonym mechanizmem i zbliżeniem na nasadę.
// Tylko do pracy (lab.html na serwerze deweloperskim), nie wchodzi do gry.
import * as THREE from 'three';
import { DUCKS } from '../config/models.ts';
import { DuckBrain, FLAP_TIME as SHAKE_TIME } from '../game/duck-brain.ts';
import { DuckView } from '../scene/duck.ts';

interface Inner {
  pose: THREE.Group;
  wings: { root: THREE.Object3D };
  sunken: THREE.Object3D[];
}

const VIEWS = {
  przód: { from: [0, 0, 1], up: [0, 1, 0] },
  bok: { from: [1, 0, 0], up: [0, 1, 0] },
  góra: { from: [0, 1, 0], up: [0, 0, -1] },
  spód: { from: [0, -1, 0], up: [0, 0, 1] },
  skos: { from: [0.55, 0.65, 1], up: [0, 1, 0] },
  'skos z tyłu': { from: [0.9, 0.7, -0.6], up: [0, 1, 0] },
  tył: { from: [0, 0.15, -1], up: [0, 1, 0] },
  'z tyłu z góry': { from: [0, 0.75, -0.65], up: [0, 1, 0] },
} satisfies Record<string, { from: number[]; up: number[] }>;
type ViewName = keyof typeof VIEWS;

const ramp = (t: number, a: number, b: number) => THREE.MathUtils.smoothstep(t, a, b);
/** Te same przedziały co w DuckView.shiver. */
const phases = (t: number) => ({
  open: ramp(t, 0.8, 1.15) * (1 - ramp(t, SHAKE_TIME - 0.55, SHAKE_TIME - 0.1)),
  beat: ramp(t, 1.05, 1.25) * (1 - ramp(t, SHAKE_TIME - 0.75, SHAKE_TIME - 0.5)),
  time: t - 1.05,
});

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
document.body.append(renderer.domElement);
const overlay = document.getElementById('mechanism') as unknown as SVGSVGElement;
const slider = document.getElementById('time') as HTMLInputElement;
const clock = document.getElementById('clock')!;
const play = document.getElementById('play') as HTMLButtonElement;
const layout = document.getElementById('layout') as HTMLSelectElement;
const bones = document.getElementById('bones') as HTMLInputElement;
const speed = document.getElementById('speed') as HTMLSelectElement;

const query = new URLSearchParams(location.search);
const brain = new DuckBrain({ x: 0, z: 0 });
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xd6d5d2);
const sun = new THREE.DirectionalLight(0xfff4e6, 1.6);
sun.position.set(0.4, 1, 1);
const below = new THREE.DirectionalLight(0xffffff, 0.5);
below.position.set(-0.3, -1, 0.4);
scene.add(sun, below, new THREE.HemisphereLight(0xffffff, 0x8a8478, 1.5));

DuckView.wings = true; // w grze są wyłączone
const view = (await DuckView.load(DUCKS.female))({ size: 1, tint: [1, 1, 1] });
const inner = view as unknown as Inner;
scene.add(view.root);

function update(t: number): void {
  brain.state = 'shake';
  brain.stateTime = t;
  brain.heading = 0;
  brain.position = { x: 0, z: 0 };
  view.update(brain, 1e-4);
  for (const o of inner.sunken) o.visible = false;
  scene.updateMatrixWorld(true);
}

const NS = 'http://www.w3.org/2000/svg';
function draw(tag: string, attributes: Record<string, string | number>, text = ''): void {
  const node = document.createElementNS(NS, tag);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, String(value));
  node.textContent = text;
  overlay.append(node);
}

interface Box { x: number; y: number; width: number; height: number }

/** Czerwone linie i punkty: to, co porusza płatem. */
function mechanism(camera: THREE.Camera, box: Box, labels: boolean): void {
  const screen = (p: THREE.Vector3) => {
    const v = p.clone().project(camera);
    return { x: box.x + (v.x + 1) / 2 * box.width, y: box.y + (1 - v.y) / 2 * box.height };
  };
  const root = inner.wings.root;
  if (!root.visible || root.scale.x === 0) return;
  const names = ['bark', 'łokieć', 'nadgarstek', 'czubek'];
  for (const side of ['L', 'R']) {
    const joints = joint(side).map(screen);
    for (let i = 0; i < 3; i++) draw('line', { x1: joints[i]!.x, y1: joints[i]!.y, x2: joints[i + 1]!.x, y2: joints[i + 1]!.y, stroke: '#e00000', 'stroke-width': 3 });
    joints.forEach((p, i) => {
      draw('circle', { cx: p.x, cy: p.y, r: 4.5, fill: '#e00000', stroke: '#fff', 'stroke-width': 1 });
      if (labels && side === 'L') draw('text', { x: p.x + 6, y: p.y - 6, fill: '#a00000', 'font-size': 12 }, names[i]);
    });
  }
}

/** Bark, łokieć, nadgarstek i czubek jednej strony w obecnej pozie. */
function joint(side: string): THREE.Vector3[] {
  const root = inner.wings.root;
  const find = (name: string) => root.getObjectByName(`${name}_${side}`)!;
  const head = (name: string) => find(name).getWorldPosition(new THREE.Vector3());
  // Czubek: zapisany koniec dłoni ze spoczynku, obrócony razem z kością.
  const bone = find('Wing_Hand');
  const mesh = root.getObjectByProperty('isSkinnedMesh', true) as THREE.SkinnedMesh;
  const i = mesh.skeleton.bones.indexOf(bone as THREE.Bone);
  const tip = new THREE.Vector3().fromArray(bone.userData.tip as number[]);
  if (side === 'R') tip.x = -Math.abs(tip.x);
  tip.applyMatrix4(mesh.skeleton.boneInverses[i]!).applyMatrix4(bone.matrixWorld);
  return [head('Wing_Arm'), head('Wing_Fore'), head('Wing_Hand'), tip];
}

const camera = new THREE.OrthographicCamera();

function frame(): void {
  // Nagłówek w wąskim panelu łamie się na dwa wiersze.
  const top = document.querySelector('header')!.offsetHeight;
  const width = innerWidth, height = innerHeight - top;
  overlay.style.top = `${top}px`;
  renderer.setSize(width, height);
  overlay.setAttribute('width', String(width));
  overlay.setAttribute('height', String(height));
  overlay.replaceChildren();
  const t = Number(slider.value);
  const { open, beat } = phases(t);
  clock.textContent = `${t.toFixed(2)} s · rozłożenie ${Math.round(open * 100)}% · bicie ${Math.round(beat * 100)}%`;
  const close = layout.value === 'close';
  const back = layout.value === 'back';
  const rows: ViewName[][] = close ? [['przód', 'skos'], ['bok', 'skos z tyłu']]
    : back ? [['tył', 'z tyłu z góry'], ['skos z tyłu', 'góra']] : [['przód', 'góra'], ['bok', 'spód']];
  update(t);
  // Zbliżenie patrzy na lewy bark.
  const arm = inner.wings.root.getObjectByName('Wing_Arm_L')!.getWorldPosition(new THREE.Vector3());
  renderer.setScissorTest(true);
  rows.forEach((row, r) => row.forEach((name, c) => {
    const box = { x: c * width / row.length, y: r * height / rows.length, width: width / row.length, height: height / rows.length };
    const { from, up } = VIEWS[name];
    const center = close ? arm : new THREE.Vector3(0, 0.3, 0);
    const half = close || back ? Number(query.get('half') ?? (close ? 0.24 : 0.36)) : 0.6 * Math.max(1, 1.9 * box.height / box.width);
    const aspect = box.width / box.height;
    camera.left = -half * aspect; camera.right = half * aspect; camera.top = half; camera.bottom = -half;
    camera.near = 0.1; camera.far = 20;
    camera.position.fromArray(from).normalize().multiplyScalar(5).add(center);
    camera.up.fromArray(up);
    camera.lookAt(center);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
    renderer.setViewport(box.x, height - box.y - box.height, box.width, box.height);
    renderer.setScissor(box.x, height - box.y - box.height, box.width, box.height);
    renderer.render(scene, camera);
    if (bones.checked) mechanism(camera, box, r === 0 && !close);
    draw('text', { x: box.x + 8, y: box.y + 18, fill: '#222', 'font-size': 14 }, name);
    draw('rect', { x: box.x, y: box.y, width: box.width, height: box.height, fill: 'none', stroke: '#999' });
  }));
  document.documentElement.dataset.ready = '1'; // dla scripts/shot.mjs
}

let playing = false;
let at = 0;
let last = 0;
let queued = false;
function request(): void {
  if (queued) return;
  queued = true;
  requestAnimationFrame((now) => {
    queued = false;
    if (playing) {
      // Domyślnie zwolnione, żeby było widać, co robi każdy staw. Suwak zaokrągla, więc czas liczy się obok.
      at = (at + Math.min(0.1, (now - last) / 1000) * Number(speed.value)) % SHAKE_TIME;
      slider.value = String(at);
    }
    last = now;
    frame();
    if (playing) request();
  });
}

function toggle(): void {
  playing = !playing;
  play.textContent = playing ? 'Stop' : 'Odtwórz';
  at = Number(slider.value);
  last = performance.now();
  request();
}
play.addEventListener('click', toggle);
slider.addEventListener('input', () => { at = Number(slider.value); });
for (const control of [slider, layout, bones]) control.addEventListener('input', request);
addEventListener('resize', request);

if (query.has('t')) slider.value = query.get('t')!;
if (query.has('layout')) layout.value = query.get('layout')!;
if (query.has('bones')) bones.checked = query.get('bones') !== '0';
request();
if (query.has('play')) toggle();
Object.assign(window, { lab: { view, request } });
