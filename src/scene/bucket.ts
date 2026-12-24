// Blaszany kubek z płatkami owsianymi (w kodzie nadal „bucket”), trzymany nad wodą w przestrzeni sceny (dalej = mniejsze).
// Idzie za myszą, kołysze się, przy rzucie przechyla się i sypie. Przy dotyku i klawiaturze
// pojawia się na chwilę nad miejscem rzutu.
import * as THREE from 'three';
import type { Vec3 } from '../game/food.ts';
import { aim, CAMERA, clampToView, VIEW, type Point } from '../game/pond.ts';
import { FLAKE_COLORS, FLAKE_SIZE, flake, flakeMaterial } from './pellets.ts';

const HOVER = 0.95; // wysokość krawędzi nad wodą: dno kubka przechodzi nad głowami kaczek
/** Punkt blisko patrzącego (przed obrotem widoku): w jego stronę zwrócone jest ucho. */
const NEAR = { x: 0.8, z: 2.8 };
const R = 0.16; // promień u góry
const H = 0.33;
const ASIDE = 0.1; // krawędź, przez którą się sypie, tuż obok miejsca, w które leci ziarno
const POUR = 2.45; // przechył przy sypaniu: dnem do góry
const FLAKES = 900;

export interface Bucket {
  root: THREE.Group;
  follow(x: number, y: number): void;
  release(): void;
  /** Miejsce na wodzie, nad którym wisi kubek trzymane myszą. */
  held(): Point | null;
  /** Sypnięcie w miejsce na wodzie: skąd lecą ziarna i jak szybko porusza się ręka. */
  pour(place: Point): { from: Vec3; hand: Point };
  update(dt: number): void;
}

/** Blacha: szarość z przebarwieniami, rysami i rdzawymi obiciami. */
function tin(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#a4a7a8';
  g.fillRect(0, 0, 512, 256);
  const blot = (color: string, x: number, y: number, r: number) => {
    const fade = g.createRadialGradient(x, y, 0, x, y, r);
    fade.addColorStop(0, color);
    fade.addColorStop(1, 'rgba(0, 0, 0, 0)');
    g.fillStyle = fade;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  };
  for (let i = 0; i < 90; i++) blot(Math.random() < 0.5 ? 'rgba(60, 62, 66, 0.3)' : 'rgba(215, 218, 220, 0.25)', Math.random() * 512, Math.random() * 256, 8 + Math.random() * 40);
  // Obicia i rdza głównie przy dnie i pod wywiniętym brzegiem.
  for (let i = 0; i < 70; i++) blot('rgba(105, 58, 28, 0.6)', Math.random() * 512, Math.random() < 0.65 ? 256 - Math.random() * 30 : Math.random() * 20, 3 + Math.random() * 14);
  for (let i = 0; i < 160; i++) {
    g.strokeStyle = `rgba(${Math.random() < 0.5 ? '40, 40, 42' : '230, 232, 235'}, ${0.15 + Math.random() * 0.3})`;
    const x = Math.random() * 512;
    const y = Math.random() * 256;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + Math.random() * 22 - 11, y + Math.random() * 6 - 3);
    g.stroke();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Blaszany kubek z uchem jak z westernu; dno w y = 0, krawędź w y = H, ucho po stronie +x. */
function model(): THREE.Group {
  const mug = new THREE.Group();
  const map = tin();
  const metal = new THREE.MeshStandardMaterial({ map, bumpMap: map, bumpScale: 0.6, roughness: 0.42, metalness: 0.55, side: THREE.DoubleSide });
  // Profil: zaokrąglone dno i prawie proste ścianki, lekko rozchylone ku górze.
  const profile = [[0.001, 0.012], [R * 0.8, 0.012], [R * 0.9, 0], [R * 0.95, 0.025], [R * 0.93, H * 0.5], [R, H]]
    .map(([x, y]) => new THREE.Vector2(x, y));
  mug.add(new THREE.Mesh(new THREE.LatheGeometry(profile, 40), metal));

  const edge = new THREE.MeshStandardMaterial({ color: 0x45474b, roughness: 0.35, metalness: 0.6 });
  // Gruby, ciemny, wywinięty brzeg.
  const rim = new THREE.Mesh(new THREE.TorusGeometry(R, 0.012, 10, 48), edge);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = H;
  mug.add(rim);
  // Ucho: płaski pasek blachy wygięty w pętlę.
  const loop = new THREE.CatmullRomCurve3([[0.95, 0.86], [1.42, 0.88], [1.62, 0.62], [1.45, 0.3], [0.91, 0.2]]
    .map(([x, y]) => new THREE.Vector3(x! * R, y! * H, 0)));
  const ear = new THREE.Mesh(new THREE.TubeGeometry(loop, 32, 0.014, 10), metal);
  ear.scale.z = 2.2;
  mug.add(ear);

  // Kopczyk płatków.
  const count = FLAKES;
  const heap = new THREE.InstancedMesh(flake(), flakeMaterial(), count);
  heap.name = 'heap';
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = (R - 0.03) * Math.sqrt(Math.random());
    dummy.position.set(Math.cos(a) * r, H * 0.78 + 0.08 * (1 - (r / R) ** 2) + Math.random() * 0.02, Math.sin(a) * r);
    dummy.rotation.set((Math.random() - 0.5) * 1.1, Math.random() * 6, (Math.random() - 0.5) * 1.1);
    dummy.scale.setScalar(FLAKE_SIZE * (0.85 + Math.random() * 0.4));
    dummy.updateMatrix();
    heap.setMatrixAt(i, dummy.matrix);
    heap.setColorAt(i, color.setHex(FLAKE_COLORS[i % FLAKE_COLORS.length]));
  }
  mug.add(heap);
  return mug;
}

export function createBucket(pick: (x: number, y: number) => Point): Bucket {
  // root: nad miejscem rzutu; nod pochyla ku kamerze, żeby było widać ziarno; turn obraca kubek
  // tak, by stał uchem do patrzącego i sypał od niego; lean przechyla go przez krawędź.
  const root = new THREE.Group();
  const nod = new THREE.Group();
  const turn = new THREE.Group();
  const lean = new THREE.Group();
  const body = model();
  const heap = body.getObjectByName('heap') as THREE.InstancedMesh;
  body.position.set(R, -H, 0);
  nod.rotation.order = 'YXZ';
  lean.add(body);
  turn.add(lean);
  nod.add(turn);
  root.add(nod);
  root.visible = false;

  const goal = { x: 0, z: 0 };
  const hand = { x: 0, z: 0 };
  const last = { x: 0, z: 0 };
  let following = false;
  let clock = 0;
  let poured = 10; // sekundy od ostatniego sypnięcia
  let tilt = 0;
  let swing = 0;
  let spin = 0;
  let shown = 0;
  let angle = 0; // kierunek od krawędzi do reszty wiaderka (obrót wokół pionu)

  /** Kierunek od krawędzi, przez którą się sypie, do ucha: zawsze w stronę patrzącego. */
  const facing = (p: Point) => {
    const c = Math.cos(VIEW.yaw);
    const s = Math.sin(VIEW.yaw);
    const depth = NEAR.z - CAMERA.pivot;
    const x = NEAR.x * c + depth * s;
    const z = CAMERA.pivot - NEAR.x * s + depth * c;
    return Math.atan2(p.z - z, x - p.x);
  };

  /** Gdzie zawisnąć, sypiąc w `p`: obok, ale tak daleko od boków kadru, żeby było widać kubek. */
  const beside = (p: Point) => clampToView({ x: p.x + Math.cos(angle) * ASIDE, z: p.z - Math.sin(angle) * ASIDE }, 0.85);

  const jump = (p: Point) => {
    goal.x = last.x = p.x;
    goal.z = last.z = p.z;
    angle = facing(p);
    const at = beside(p);
    root.position.set(at.x, HOVER, at.z);
  };

  return {
    root,
    follow(x, y) {
      const p = aim(pick(x, y));
      if (!following) jump(p);
      following = true;
      goal.x = p.x;
      goal.z = p.z;
    },
    release() {
      following = false;
    },
    held() {
      return following ? goal : null;
    },
    pour(place) {
      const p = aim(place);
      if (!following) {
        // Przeciąganie palcem: prędkość z kolejnych sypnięć.
        const swipe = poured < 0.25 && poured > 0.02;
        hand.x = swipe ? (p.x - goal.x) / poured : 0;
        hand.z = swipe ? (p.z - goal.z) / poured : 0;
        jump(p);
      }
      poured = 0;
      return { from: { x: root.position.x, y: HOVER, z: root.position.z }, hand: { x: hand.x, z: hand.z } };
    },
    update(dt) {
      clock += dt;
      poured += dt;
      shown = following || poured < 0.9 ? Math.min(1, shown + dt * 9) : Math.max(0, shown - dt * 5);
      root.visible = shown > 0;

      if (following && dt > 0) {
        const k = Math.min(1, dt * 14);
        hand.x += ((goal.x - last.x) / dt - hand.x) * k;
        hand.z += ((goal.z - last.z) / dt - hand.z) * k;
        last.x = goal.x;
        last.z = goal.z;
      }
      const follow = Math.min(1, dt * 22);
      if (following) {
        const wanted = facing(goal);
        angle += Math.atan2(Math.sin(wanted - angle), Math.cos(wanted - angle)) * Math.min(1, dt * 8);
        const at = beside(goal);
        root.position.x += (at.x - root.position.x) * follow;
        root.position.z += (at.z - root.position.z) * follow;
      }
      // Wahadło: ruch w bok kołysze kubkiem, potem gaśnie.
      spin += (-swing * 80 - spin * 6 + (following ? hand.x : 0) * 2.2) * dt;
      swing = THREE.MathUtils.clamp(swing + spin * dt, -0.7, 0.7);
      const pouring = poured < 0.45 ? 1 : 0;
      tilt += (pouring - tilt) * Math.min(1, dt * (pouring ? 16 : 7));

      lean.rotation.z = POUR * tilt + swing + Math.sin(clock * 1.7) * 0.03 + tilt * Math.sin(clock * 36) * 0.05;
      nod.rotation.set(0.22, VIEW.yaw, 0);
      turn.rotation.y = angle - VIEW.yaw;
      // Płatki wysypują się z wiaderka i po chwili znów je wypełniają.
      heap.count = Math.round(FLAKES * Math.max(0, 1 - tilt * 1.35));
      body.rotation.y = Math.sin(clock * 1.1) * 0.1;
      root.position.y = HOVER + Math.sin(clock * 2.3) * 0.008;
      root.scale.setScalar(Math.max(0.001, shown));
    },
  };
}
