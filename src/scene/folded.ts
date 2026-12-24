// Złożone skrzydło jako osobna część: te same trójkąty i ta sama tekstura, co na tułowiu kaczki, więc złożone
// wygląda dokładnie tak jak dotąd. Przy rozkładaniu ten płat unosi się z barkiem, a pod nim zostaje sam bok.
import * as THREE from 'three';
import type { Plumage } from './wings.ts';

/** Obrys skrzydła odrysowany na widoku z boku (1200×800, 0,000625 jednostki modelu na piksel). */
const OUTLINES: Record<Plumage, { middle: number; points: [number, number][] }> = {
  drake: {
    middle: 0.069,
    points: [[440, 345], [470, 303], [510, 272], [570, 258], [650, 270], [760, 305], [880, 343], [960, 373], [1042, 392],
      [1048, 402], [960, 422], [900, 436], [810, 442], [760, 456], [700, 434], [640, 415], [560, 388], [500, 368], [452, 355]],
  },
  hen: {
    middle: 0.063,
    points: [[430, 328], [475, 288], [540, 259], [640, 254], [720, 270], [800, 306], [880, 347], [960, 383], [1050, 408],
      [1000, 434], [940, 446], [860, 449], [780, 448], [730, 442], [650, 422], [560, 392], [480, 358], [440, 340]],
  },
};
const PIXEL = 0.000625;
const SOFT = 0.012; // tyle od brzegu obrysu płat przechodzi w bok

/** Odległość od brzegu wielokąta, dodatnia w środku. */
function depth(z: number, y: number, polygon: THREE.Vector2[]): number {
  let inside = false;
  let nearest = Infinity;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i]!;
    const b = polygon[j]!;
    if ((a.y > y) !== (b.y > y) && z < a.x + ((y - a.y) * (b.x - a.x)) / (b.y - a.y)) inside = !inside;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const t = THREE.MathUtils.clamp(((z - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy), 0, 1);
    nearest = Math.min(nearest, Math.hypot(z - a.x - dx * t, y - a.y - dy * t));
  }
  return inside ? nearest : -nearest;
}

export interface Covers {
  /** Lewy i prawy płat: wspólne wierzchołki z tułowiem, własne trójkąty. */
  sides: [THREE.BufferGeometry, THREE.BufferGeometry];
}

/** Połowa szerokości tułowia na zdjęciu z góry w kolejnych wierszach; dalej są już skrzydła i tło. */
const BODY: [row: number, half: number][] = [[0, 150], [140, 195], [320, 215], [520, 190], [660, 155], [760, 105], [850, 55]];
function bodyHalfWidth(row: number): number {
  const after = BODY.findIndex(([at]) => at > row);
  if (after === 0) return BODY[0]![1];
  if (after < 0) return BODY[BODY.length - 1]![1];
  const [a, b] = [BODY[after - 1]!, BODY[after]!];
  return THREE.MathUtils.mapLinear(row, a[0], b[0], a[1], b[1]);
}

/**
 * Grzbiet bez złożonych skrzydeł: atrybuty `openShift` (przesunięcie), `openNormal` i `openWeight` opisują
 * tułów, gdy skrzydła są w powietrzu (bez ich wypukłości i skrzyżowanych czubków, węższy), a `backUv`
 * miejsce na zdjęciu z góry (`assets/back.webp`), owinięte wokół tułowia.
 */
function openBack(skin: THREE.SkinnedMesh, mark: Float32Array): void {
  const geometry = skin.geometry;
  const position = geometry.attributes.position!;
  const index = geometry.index!;
  // Szwy tekstury dublują wierzchołki; wygładza się siatkę sklejoną po położeniu, żeby nie pękła.
  const ids = new Map<string, number>();
  const welded = new Int32Array(position.count);
  const points: THREE.Vector3[] = [];
  const world: THREE.Vector3[] = [];
  const weight: number[] = [];
  for (let i = 0; i < position.count; i++) {
    const p = new THREE.Vector3().fromBufferAttribute(position, i);
    const key = `${Math.round(p.x * 2e4)},${Math.round(p.y * 2e4)},${Math.round(p.z * 2e4)}`;
    let id = ids.get(key);
    if (id === undefined) {
      id = points.length;
      ids.set(key, id);
      points.push(p);
      world.push(skin.getVertexPosition(i, new THREE.Vector3()).applyMatrix4(skin.matrixWorld));
      weight.push(0);
    }
    welded[i] = id;
    weight[id] = Math.max(weight[id]!, mark[i]!);
  }
  const near: Set<number>[] = points.map(() => new Set());
  const corner = (t: number) => welded[index.getX(t)]!;
  for (let t = 0; t < index.count; t += 3) {
    const [a, b, c] = [corner(t), corner(t + 1), corner(t + 2)];
    near[a]!.add(b).add(c);
    near[b]!.add(a).add(c);
    near[c]!.add(a).add(b);
  }
  // Wpływ rozlewa się poza obrys, żeby przejście w pierś i ogon było łagodne.
  let spread = weight.slice();
  for (let round = 0; round < 8; round++) {
    spread = spread.map((w, i) => (w + [...near[i]!].reduce((sum, j) => sum + spread[j]!, 0)) / (near[i]!.size + 1));
  }
  const soft = spread.map((w) => Math.min(1, w * 3.5));
  const smoothed = (all: THREE.Vector3[]) => all.map((p, i) => {
    if (soft[i]! < 0.01) return p;
    const mean = new THREE.Vector3();
    for (const j of near[i]!) mean.add(all[j]!);
    return p.clone().lerp(mean.divideScalar(near[i]!.size), 0.6 * soft[i]!);
  });
  // To samo wygładzanie we współrzędnych sceny: zdjęcie z góry układa się według nowego kształtu.
  let moved = points;
  let seen = world;
  for (let round = 0; round < 45; round++) {
    moved = smoothed(moved);
    seen = smoothed(seen);
  }
  const normals = points.map(() => new THREE.Vector3());
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  for (let t = 0; t < index.count; t += 3) {
    const [a, b, c] = [corner(t), corner(t + 1), corner(t + 2)];
    ab.subVectors(moved[b]!, moved[a]!);
    ac.subVectors(moved[c]!, moved[a]!);
    ab.cross(ac);
    for (const i of [a, b, c]) normals[i]!.add(ab);
  }
  // Ile jednostek sceny przypada na jedną jednostkę siatki.
  const unit = world[corner(0)]!.distanceTo(world[corner(1)]!) / points[corner(0)]!.distanceTo(points[corner(1)]!);
  const shift = new Float32Array(position.count * 3);
  const normal = new Float32Array(position.count * 3);
  const amount = new Float32Array(position.count);
  const uv = new Float32Array(position.count * 2);
  const at = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    const id = welded[i]!;
    const n = normals[id]!.clone().normalize();
    at.copy(moved[id]!).addScaledVector(n, (-0.0045 * soft[id]!) / unit).sub(points[id]!);
    at.toArray(shift, i * 3);
    n.toArray(normal, i * 3);
    amount[i] = soft[id]!;
    // Zdjęcie 500×870 px wycięte z rzutu z góry: barki w 40. wierszu (z = 0,15), 1350 px na jednostkę.
    const seat = seen[id]!;
    const row = 40 + (0.15 - seat.z) * 1350;
    const around = THREE.MathUtils.clamp(Math.atan2(seat.x, seat.y - 0.06) / 1.7, -1, 1);
    uv[i * 2] = (248 + around * bodyHalfWidth(row)) / 500;
    uv[i * 2 + 1] = row / 870;
  }
  geometry.setAttribute('openShift', new THREE.BufferAttribute(shift, 3));
  geometry.setAttribute('openNormal', new THREE.BufferAttribute(normal, 3));
  geometry.setAttribute('openWeight', new THREE.BufferAttribute(amount, 1));
  geometry.setAttribute('backUv', new THREE.BufferAttribute(uv, 2));
}

/**
 * Znajduje na siatce namalowane złożone skrzydła i wydziela ich trójkąty. Atrybut `folded` (0..1) mówi
 * tułowiu, gdzie po uniesieniu płata ma zostać zwykły bok. Raz na model, przed powieleniem kaczek.
 */
export function splitFolded(skin: THREE.SkinnedMesh, plumage: Plumage): void {
  const geometry = skin.geometry;
  const position = geometry.attributes.position!;
  const normal = geometry.attributes.normal!;
  const { middle, points } = OUTLINES[plumage];
  const polygon = points.map(([px, py]) => new THREE.Vector2((600 - px) * PIXEL, middle - (py - 400) * PIXEL));
  const mark = new Float32Array(position.count);
  const side = new Int8Array(position.count);
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  const turn = new THREE.Matrix3().getNormalMatrix(skin.matrixWorld);
  for (let i = 0; i < position.count; i++) {
    skin.getVertexPosition(i, p).applyMatrix4(skin.matrixWorld);
    n.fromBufferAttribute(normal, i).applyMatrix3(turn).normalize();
    side[i] = p.x > 0 ? 0 : 1;
    // Sam środek grzbietu i powierzchnie patrzące do wnętrza zostają przy tułowiu.
    if (Math.abs(p.x) < 0.015 || (n.x * Math.sign(p.x) < -0.1 && n.y < 0.5)) continue;
    mark[i] = THREE.MathUtils.smoothstep(depth(p.z, p.y, polygon), -SOFT / 2, SOFT / 2);
  }
  geometry.setAttribute('folded', new THREE.BufferAttribute(mark, 1));
  openBack(skin, mark);
  const index = geometry.index;
  const count = index ? index.count : position.count;
  const triangles: [number[], number[]] = [[], []];
  for (let t = 0; t + 2 < count; t += 3) {
    const ids = [0, 1, 2].map((k) => (index ? index.getX(t + k) : t + k));
    if (ids.filter((id) => mark[id]! > 0.5).length >= 2) triangles[side[ids[0]!]!]!.push(...ids);
  }
  const part = (ids: number[]) => {
    const out = new THREE.BufferGeometry();
    for (const [name, attribute] of Object.entries(geometry.attributes)) out.setAttribute(name, attribute);
    out.setIndex(ids);
    return out;
  };
  geometry.userData.covers = { sides: [part(triangles[0]), part(triangles[1])] } satisfies Covers;
}
