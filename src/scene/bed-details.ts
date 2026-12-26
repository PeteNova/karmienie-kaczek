import * as THREE from 'three';
import type { Swimmer } from '../game/drift.ts';
import type { Circle } from '../game/pond.ts';
import { Twigs, type Stick } from '../game/twigs.ts';
import { LIVE_LAYER, SUNKEN_LAYER } from './still.ts';

// Odcięte końce suchej gałęzi przy prawym głazie. Szwy UV dzielą wierzchołki,
// więc spójność trójkątów liczymy po położeniu, zachowując oryginalne indeksy.
function tips(source: THREE.BufferGeometry, cut: number) {
  const pos = source.getAttribute('position');
  const index = source.getIndex()!;
  const parent = new Map<string, string>();
  const key = (i: number) => [pos.getX(i), pos.getY(i), pos.getZ(i)].join(',');
  function root(k: string): string {
    const next = parent.get(k);
    if (!next || next === k) return k;
    const top = root(next);
    parent.set(k, top);
    return top;
  }
  const faces: number[][] = [];
  for (let i = 0; i < index.count; i += 3) {
    const face = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    if (face.some(v => pos.getY(v) < cut)) continue;
    const [a, b, c] = face.map(key);
    parent.set(root(b!), root(a!));
    parent.set(root(c!), root(a!));
    faces.push(face);
  }
  const groups = new Map<string, number[]>();
  for (const face of faces) {
    const id = root(key(face[0]!));
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id)!.push(...face);
  }
  return [...groups.values()].sort((a, b) => b.length - a.length);
}

// Stos naniesiony w sam róg kadru, między głaz a kępę trawy. Dla każdego z czterech kształtów: x, z, obrót, skala i warstwa.
const layout = [
  [[-1.8, 2.09, 1.35, 1.45, 0], [-1.94, 1.98, 0.75, 1.25, 1]],
  [[-1.76, 2.12, 1.9, 1.35, 1], [-1.9, 2.1, 2.3, 1.25, 2]],
  [[-1.98, 1.9, 0.5, 1.65, 0], [-1.75, 2.08, 2.6, 1.6, 2], [-2.13, 1.86, 1.0, 1.6, 0], [-2.04, 2.0, 1.6, 1.6, 2]],
  [[-1.88, 2.0, 1.1, 1.75, 2], [-2.06, 1.84, 2.2, 1.65, 1], [-1.84, 2.15, 1.7, 1.8, 1], [-2.0, 2.06, 2.9, 1.6, 0]],
] as const;

export function floatingTwigs(scenery: THREE.Group, rocks: readonly Circle[]) {
  const branch = scenery.getObjectByName('branch3');
  if (!(branch instanceof THREE.InstancedMesh)) return;
  const forks = tips(branch.geometry, 0.345);
  const twigs = tips(branch.geometry, 0.29);
  const sticks: Stick[] = [];
  const models: { mesh: THREE.InstancedMesh; slot: number; local: THREE.Matrix4 }[] = [];
  const v = new THREE.Vector3();

  for (const [part, indices] of [forks[0], forks[1], twigs[1], twigs[2]].entries()) {
    if (!indices) continue;
    const geometry = new THREE.BufferGeometry();
    for (const name of Object.keys(branch.geometry.attributes)) geometry.setAttribute(name, branch.geometry.getAttribute(name));
    geometry.setIndex(indices);
    const pos = geometry.getAttribute('position');
    const box = new THREE.Box3();
    for (const i of indices) box.expandByPoint(v.fromBufferAttribute(pos, i));
    const center = box.getCenter(new THREE.Vector3());
    // Położone na boku i spłaszczone do wysokości drobnego drewna na płyciźnie.
    const flat = new THREE.Matrix4().makeScale(1, part < 2 ? 0.19 : 0.42, 1)
      .multiply(new THREE.Matrix4().makeRotationZ(1.36))
      .multiply(new THREE.Matrix4().makeTranslation(-center.x, -center.y, -center.z));
    // Najdłuższy kierunek ustawiony wzdłuż Z, żeby końce pręta w fizyce były końcami patyczka.
    let xx = 0, zz = 0, xz = 0;
    for (const i of indices) {
      v.fromBufferAttribute(pos, i).applyMatrix4(flat);
      xx += v.x * v.x;
      zz += v.z * v.z;
      xz += v.x * v.z;
    }
    flat.premultiply(new THREE.Matrix4().makeRotationY(-0.5 * Math.atan2(2 * xz, zz - xx)));
    box.makeEmpty();
    for (const i of indices) box.expandByPoint(v.fromBufferAttribute(pos, i).applyMatrix4(flat));
    const middle = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3());
    flat.premultiply(new THREE.Matrix4().makeTranslation(-middle.x, 0, -middle.z));

    const rows = layout[part]!;
    const mesh = new THREE.InstancedMesh(geometry, branch.material, rows.length);
    mesh.name = 'bedTwig';
    mesh.layers.set(LIVE_LAYER);
    mesh.layers.enable(SUNKEN_LAYER);
    mesh.frustumCulled = false;
    mesh.userData.drifting = true;
    mesh.userData.physics = true;
    scenery.add(mesh);
    for (const [slot, [x, z, turn, scale, layer]] of rows.entries()) {
      // Rozwidlenia są ażurowe, więc drobne patyczki mogą wsunąć się między ich odnogi.
      sticks.push({ x, z, turn, half: (size.z / 2) * scale * 0.92, thick: (size.x / 2) * scale * (part < 2 ? 0.4 : 0.6), layer });
      models.push({ mesh, slot, local: new THREE.Matrix4().makeScale(scale, scale, scale).multiply(flat) });
      mesh.setColorAt(slot, new THREE.Color(1.35, 1.2, 1.02));
    }
  }

  // Koła głazów są trochę mniejsze niż ich obrys przy wodzie.
  const water = new Twigs(sticks, rocks.map(({ x, z, r }) => ({ x, z, r: r + 0.08 })));
  const matrix = new THREE.Matrix4();
  const angles = new THREE.Euler();
  function update(dt: number, time: number, wind: number, ducks: readonly Swimmer[]) {
    water.update(dt, time, wind, ducks);
    const swell = 0.35 + 0.65 * wind;
    for (const [i, { mesh, slot, local }] of models.entries()) {
      const { x, z, turn } = water.pose(i);
      // Kołysanie na fali: krótki patyczek przechyla się mocniej niż długi.
      const wave = time * 2.3 - z * 11 + x * 2.9;
      const chop = time * 3 - z * 18 - x * 1.26;
      const tip = swell * 0.05 * Math.min(1, 0.1 / sticks[i]!.half);
      angles.set(tip * (Math.cos(chop) + 0.4 * Math.cos(wave)), turn, tip * 0.6 * Math.sin(wave + i), 'YXZ');
      matrix.makeRotationFromEuler(angles)
        .setPosition(x, 0.008 + sticks[i]!.layer! * 0.012 + swell * 0.0025 * (Math.sin(chop) + 0.7 * Math.sin(wave)), z)
        .multiply(local);
      mesh.setMatrixAt(slot, matrix);
      mesh.instanceMatrix.needsUpdate = true;
    }
  }
  update(0, 0, 0, []);
  return { ripple: (at: { x: number; z: number }, strength: number) => water.ripple(at, strength), update, water };
}
