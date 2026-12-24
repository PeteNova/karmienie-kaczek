// Drewniane wiaderko z płatkami owsianymi, trzymane nad wodą w przestrzeni sceny (dalej = mniejsze).
// Idzie za myszą, kołysze się, przy rzucie przechyla się i sypie. Przy dotyku i klawiaturze
// pojawia się na chwilę nad miejscem rzutu.
import * as THREE from 'three';
import type { Vec3 } from '../game/food.ts';
import { aim, clampToView, POND, VIEW, type Point } from '../game/pond.ts';
import { FLAKE_COLORS, FLAKE_SIZE, flake, flakeMaterial } from './pellets.ts';

const HOVER = 0.5; // wysokość dolnej krawędzi nad wodą
const R = 0.2; // promień u góry
const H = 0.37;
const ASIDE = 0.1; // krawędź, przez którą się sypie, tuż obok miejsca, w które leci ziarno
const POUR = 2.45; // przechył przy sypaniu: dnem do góry
const FLAKES = 900;
const SPILL_SPEED = 3.2; // tak gwałtowny ruch wysypuje ziarno bez klikania

export interface Bucket {
  root: THREE.Group;
  follow(x: number, y: number): void;
  release(): void;
  /** Sypnięcie w miejsce na wodzie: skąd lecą ziarna i jak szybko porusza się ręka. */
  pour(place: Point): { from: Vec3; hand: Point };
  /** Zwraca miejsce, gdy gwałtowny ruch sam wysypał trochę ziarna. */
  update(dt: number): Point | null;
}

function wood(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const g = canvas.getContext('2d')!;
  for (let stave = 0; stave < 16; stave++) {
    const tone = Math.random() * 26;
    g.fillStyle = `rgb(${140 + tone}, ${96 + tone * 0.8}, ${56 + tone * 0.5})`;
    g.fillRect(stave * 32, 0, 32, 128);
    for (let i = 0; i < 14; i++) {
      g.strokeStyle = `rgba(70, 42, 20, ${0.12 + Math.random() * 0.25})`;
      const x = stave * 32 + 2 + Math.random() * 28;
      g.beginPath();
      g.moveTo(x, 0);
      g.bezierCurveTo(x + 4, 40, x - 4, 90, x + Math.random() * 3, 128);
      g.stroke();
    }
    g.fillStyle = 'rgba(40, 22, 8, 0.6)';
    g.fillRect(stave * 32, 0, 2, 128);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Model z dnem w y = 0 i krawędzią w y = H. */
function model(): THREE.Group {
  const bucket = new THREE.Group();
  const map = wood();
  const side = new THREE.MeshStandardMaterial({ map, bumpMap: map, bumpScale: 1.5, roughness: 0.75, side: THREE.DoubleSide });
  const staves = new THREE.Mesh(new THREE.CylinderGeometry(R, R * 0.78, H, 32, 1, true), side);
  staves.position.y = H / 2;
  const bottom = new THREE.Mesh(new THREE.CircleGeometry(R * 0.78, 32), side);
  bottom.rotation.x = Math.PI / 2;
  bucket.add(staves, bottom);

  const metal = new THREE.MeshStandardMaterial({ color: 0x7d8186, roughness: 0.4, metalness: 0.55 });
  for (const [y, r] of [[H, R], [H * 0.72, R * 0.945], [H * 0.18, R * 0.82]]) {
    const hoop = new THREE.Mesh(new THREE.TorusGeometry(r, 0.009, 8, 48), metal);
    hoop.rotation.x = Math.PI / 2;
    hoop.position.y = y;
    bucket.add(hoop);
  }
  // Pałąk odchylony do tyłu, żeby nie zasłaniał ziarna.
  const handle = new THREE.Mesh(new THREE.TorusGeometry(R, 0.008, 8, 48, Math.PI), metal);
  handle.rotation.set(-1.05, Math.PI / 2, 0, 'YXZ');
  handle.position.y = H * 0.9;
  bucket.add(handle);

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
  bucket.add(heap);
  return bucket;
}

export function createBucket(pick: (x: number, y: number) => Point): Bucket {
  // root: nad miejscem rzutu; nod pochyla ku kamerze, żeby było widać ziarno; turn obraca wiaderko
  // tak, by stało po stronie środka stawu i sypało na zewnątrz; lean przechyla je przez krawędź.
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
  let spilled = 10;
  let tilt = 0;
  let swing = 0;
  let spin = 0;
  let shown = 0;
  let angle = 0; // kierunek od krawędzi do reszty wiaderka (obrót wokół pionu)

  /** Kierunek ku środkowi stawu, z lekką przewagą prawej strony ekranu, gdy cel jest na środku. */
  const facing = (p: Point) => Math.atan2(
    -(POND.cz - p.z - Math.sin(VIEW.yaw) * 0.8),
    POND.cx - p.x + Math.cos(VIEW.yaw) * 0.8,
  );

  /** Gdzie zawisnąć, sypiąc w `p`: obok, ale tak daleko od boków kadru, żeby wiaderko było widać. */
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
      spilled += dt;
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
      // Wahadło: ruch w bok kołysze wiaderkiem, potem gaśnie.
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

      if (following && spilled > 0.18 && Math.hypot(hand.x, hand.z) > SPILL_SPEED) {
        spilled = 0;
        return { x: goal.x, z: goal.z };
      }
      return null;
    },
  };
}
