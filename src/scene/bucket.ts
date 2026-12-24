// Drewniane wiaderko z ziarnem, trzymane nad wodą w przestrzeni sceny (dalej = mniejsze).
// Idzie za myszą, kołysze się, przy rzucie przechyla się i sypie. Przy dotyku i klawiaturze
// pojawia się na chwilę nad miejscem rzutu.
import * as THREE from 'three';
import type { Vec3 } from '../game/food.ts';
import { clampToPond, type Point } from '../game/pond.ts';
import { GRAINS } from './pellets.ts';

const HOVER = 0.5; // wysokość dolnej krawędzi nad wodą
const R = 0.2; // promień u góry
const H = 0.37;
const ASIDE = 0.1; // krawędź, przez którą się sypie, tuż obok miejsca, w które leci ziarno
const POUR = 1.25; // przechył przy sypaniu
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

  const count = 260;
  const heap = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ roughness: 0.6 }), count);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = (R - 0.028) * Math.sqrt(Math.random());
    dummy.position.set(Math.cos(a) * r, H * 0.82 + 0.06 * (1 - (r / R) ** 2) + Math.random() * 0.015, Math.sin(a) * r);
    dummy.rotation.set(Math.random() - 0.5, Math.random() * 6, Math.random() - 0.5);
    const [hex, long, thick] = GRAINS[Math.floor(Math.random() * GRAINS.length)];
    dummy.scale.set(long * 0.75, thick * 0.75, thick * 0.75);
    dummy.updateMatrix();
    heap.setMatrixAt(i, dummy.matrix);
    heap.setColorAt(i, color.setHex(hex));
  }
  bucket.add(heap);
  return bucket;
}

export function createBucket(pick: (x: number, y: number) => Point): Bucket {
  // root: nad miejscem rzutu; lean obraca się wokół krawędzi, przez którą się sypie.
  const root = new THREE.Group();
  const lean = new THREE.Group();
  const body = model();
  body.position.set(R, -H, 0);
  lean.add(body);
  root.add(lean);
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

  const jump = (p: Point) => {
    goal.x = last.x = p.x;
    goal.z = last.z = p.z;
    root.position.set(p.x + ASIDE, HOVER, p.z);
  };

  return {
    root,
    follow(x, y) {
      const p = clampToPond(pick(x, y));
      if (!following) jump(p);
      following = true;
      goal.x = p.x;
      goal.z = p.z;
    },
    release() {
      following = false;
    },
    pour(place) {
      const p = clampToPond(place);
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
        root.position.x += (goal.x + ASIDE - root.position.x) * follow;
        root.position.z += (goal.z - root.position.z) * follow;
      }
      // Wahadło: ruch w bok kołysze wiaderkiem, potem gaśnie.
      spin += (-swing * 80 - spin * 6 + (following ? hand.x : 0) * 2.2) * dt;
      swing = THREE.MathUtils.clamp(swing + spin * dt, -0.7, 0.7);
      const pouring = poured < 0.32 ? 1 : 0;
      tilt += (pouring - tilt) * Math.min(1, dt * (pouring ? 16 : 7));

      lean.rotation.z = POUR * tilt + swing + Math.sin(clock * 1.7) * 0.03 + tilt * Math.sin(clock * 36) * 0.05;
      lean.rotation.x = 0.22;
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
