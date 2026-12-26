// Kształt grzbietu kaczki dla płatków: siatka wysokości zdjęta raz z modelu, widzianego z góry.
import * as THREE from 'three';
import { Outline } from '../game/bump.ts';
import { Back } from '../game/perch.ts';

const CELL = 0.03;
const HALF_U = 0.3;
const HALF_V = 0.55;
/** Niżej to już woda, nie pióra. */
const WATERLINE = 0.015;
/** Szyja i głowa się ruszają, więc płatek nie może na nich „wisieć”. */
const MOVING = /^(neck|head)/;

/** Punkty tułowia (bez szyi, głowy i nóg) w układzie kaczki: z nich wynika, gdzie wyrasta skrzydło. */
export function trunkOf(root: THREE.Object3D, skins: readonly THREE.SkinnedMesh[]): Float32Array {
  root.updateMatrixWorld(true);
  const points: number[] = [];
  const point = new THREE.Vector3();
  for (const skin of skins) {
    const bones = skin.geometry.attributes.skinIndex!;
    const weights = skin.geometry.attributes.skinWeight!;
    for (let i = 0; i < skin.geometry.attributes.position!.count; i++) {
      let heaviest = 0;
      for (let k = 1; k < 4; k++) if (weights.getComponent(i, k) > weights.getComponent(i, heaviest)) heaviest = k;
      if (/^(neck|head|leg|foot|piszczel|skok|palec|paluch|zuchwa)/.test(skin.skeleton.bones[bones.getComponent(i, heaviest)]!.name)) continue;
      skin.getVertexPosition(i, point).applyMatrix4(skin.matrixWorld);
      points.push(point.x, point.y, point.z);
    }
  }
  return new Float32Array(points);
}

const SLICE = 0.02;
/**
 * Obrys kadłuba na linii wody: połowa szerokości co 2 cm, od kupra do piersi. `root` stoi jak w `backOf`.
 * Strony modelu trochę się różnią (kaczor ma skręcony ogon), więc bierzemy ich średnią.
 */
export function waterlineOf(root: THREE.Object3D, skins: readonly THREE.SkinnedMesh[]): Outline {
  root.updateMatrixWorld(true);
  const rows = Math.round((2 * HALF_V) / SLICE) + 1;
  const left = new Float32Array(rows), right = new Float32Array(rows);
  const point = new THREE.Vector3();
  for (const skin of skins) {
    const count = skin.geometry.attributes.position!.count;
    const points = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) skin.getVertexPosition(i, point).applyMatrix4(skin.matrixWorld).toArray(points, i * 3);
    const index = skin.geometry.index;
    const total = index ? index.count : count;
    for (let t = 0; t + 2 < total; t += 3) {
      for (let k = 0; k < 3; k++) {
        const a = (index ? index.getX(t + k) : t + k) * 3, b = (index ? index.getX(t + (k + 1) % 3) : t + (k + 1) % 3) * 3;
        const ya = points[a + 1]!, yb = points[b + 1]!;
        if (ya * yb >= 0) continue;
        const s = ya / (ya - yb);
        const u = points[a]! + (points[b]! - points[a]!) * s;
        const row = Math.round((points[a + 2]! + (points[b + 2]! - points[a + 2]!) * s + HALF_V) / SLICE);
        if (row < 0 || row >= rows) continue;
        left[row] = Math.max(left[row]!, u);
        right[row] = Math.max(right[row]!, -u);
      }
    }
  }
  const widths = Array.from(left, (w, i) => (w + right[i]!) / 2);
  const middle = Math.round(HALF_V / SLICE);
  let from = middle, to = middle;
  while (from > 0 && widths[from - 1]! > 0.015) from--;
  while (to < rows - 1 && widths[to + 1]! > 0.015) to++;
  // Kadłub ma jedno najszersze miejsce; szczelina w siatce między skrzydłem a bokiem to nie wcięcie.
  const ahead = widths.map((_, i) => Math.max(...widths.slice(i, Math.max(i, to) + 1)));
  for (let i = from, most = 0; i <= to; i++) {
    most = Math.max(most, widths[i]!);
    widths[i] = Math.min(most, ahead[i]!);
  }
  const smooth: number[] = [];
  for (let i = from; i <= to; i++) smooth.push((widths[Math.max(from, i - 1)]! + 2 * widths[i]! + widths[Math.min(to, i + 1)]!) / 4);
  return new Outline(from * SLICE - HALF_V, SLICE, smooth);
}

/** `root` stoi w początku układu i nie jest obrócony, więc jego świat to układ kaczki. */
export function backOf(root: THREE.Object3D, skins: readonly THREE.SkinnedMesh[]): Back {
  root.updateMatrixWorld(true);
  const cols = Math.round((2 * HALF_U) / CELL) + 1;
  const rows = Math.round((2 * HALF_V) / CELL) + 1;
  const heights = new Float32Array(cols * rows).fill(-Infinity);
  const corners = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  for (const skin of skins) {
    const count = skin.geometry.attributes.position!.count;
    const bones = skin.geometry.attributes.skinIndex!;
    const weights = skin.geometry.attributes.skinWeight!;
    const points = new Float32Array(count * 3);
    const moving = new Uint8Array(count);
    const point = new THREE.Vector3();
    for (let i = 0; i < count; i++) {
      skin.getVertexPosition(i, point).applyMatrix4(skin.matrixWorld);
      point.toArray(points, i * 3);
      let heaviest = 0;
      for (let k = 1; k < 4; k++) if (weights.getComponent(i, k) > weights.getComponent(i, heaviest)) heaviest = k;
      moving[i] = MOVING.test(skin.skeleton.bones[bones.getComponent(i, heaviest)]!.name) ? 1 : 0;
    }
    const index = skin.geometry.index;
    const total = index ? index.count : count;
    for (let t = 0; t + 2 < total; t += 3) {
      const ids = [0, 1, 2].map((k) => (index ? index.getX(t + k) : t + k));
      if (ids.some((id) => moving[id])) continue;
      const [a, b, c] = ids.map((id, k) => corners[k]!.fromArray(points, id * 3)) as [THREE.Vector3, THREE.Vector3, THREE.Vector3];
      const area = (b.z - c.z) * (a.x - c.x) + (c.x - b.x) * (a.z - c.z);
      if (Math.abs(area) < 1e-9) continue;
      const low = (v: number, half: number) => Math.max(0, Math.ceil((v + half) / CELL));
      const high = (v: number, half: number, n: number) => Math.min(n - 1, Math.floor((v + half) / CELL));
      for (let j = low(Math.min(a.z, b.z, c.z), HALF_V); j <= high(Math.max(a.z, b.z, c.z), HALF_V, rows); j++) {
        for (let i = low(Math.min(a.x, b.x, c.x), HALF_U); i <= high(Math.max(a.x, b.x, c.x), HALF_U, cols); i++) {
          const u = i * CELL - HALF_U;
          const v = j * CELL - HALF_V;
          const s = ((b.z - c.z) * (u - c.x) + (c.x - b.x) * (v - c.z)) / area;
          const r = ((c.z - a.z) * (u - c.x) + (a.x - c.x) * (v - c.z)) / area;
          if (s < -0.01 || r < -0.01 || s + r > 1.01) continue;
          const y = s * a.y + r * b.y + (1 - s - r) * c.y;
          if (y > WATERLINE && y > heights[j * cols + i]!) heights[j * cols + i] = y;
        }
      }
    }
  }
  // Lekkie wygładzenie: pojedyncze nierówności piór nie mają łapać ani wyrzucać płatków.
  const smooth = heights.slice();
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      if (!Number.isFinite(heights[j * cols + i]!)) continue;
      let sum = 0;
      let n = 0;
      for (let y = Math.max(0, j - 1); y <= Math.min(rows - 1, j + 1); y++) {
        for (let x = Math.max(0, i - 1); x <= Math.min(cols - 1, i + 1); x++) {
          const h = heights[y * cols + x]!;
          if (Number.isFinite(h)) { sum += h; n++; }
        }
      }
      smooth[j * cols + i] = (heights[j * cols + i]! + sum / n) / 2;
    }
  }
  return new Back(-HALF_U, -HALF_V, CELL, cols, rows, smooth);
}
