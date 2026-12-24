// Droga dookoła przeszkód. Gdy prosto się nie da, szukamy jej na siatce (A*), a kaczka płynie do
// najdalszego punktu drogi, który widzi. Gdy celu nie da się dosięgnąć, droga kończy się jak najbliżej.
import { OBSTACLES, type Circle, type Point } from './pond.ts';

/** O tyle od przeszkody prowadzi droga (środek kaczki); trochę więcej niż pół jej szerokości. */
const CLEARANCE = 0.27;
const CELL = 0.2;
const MIN_X = -14;
const MIN_Z = -11;
const COLS = 141; // do x = 14
const ROWS = 67; // do z = 2.2
const ARRIVED = 0.15;
const REPLAN = 20;
const MOST = 3000; // tyle kratek najwyżej przegląda jedno szukanie, żeby klatka się nie zacięła
const STEPS = [-1, 0, 1].flatMap((dz) => [-1, 0, 1].map((dx) => ({ dx, dz, cost: Math.hypot(dx, dz) * CELL }))).filter((s) => s.cost > 0);

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);

/** Czy odcinek nie zbliża się do przeszkody bardziej niż na CLEARANCE (ani niż kaczka już jest). */
function clear(a: Point, b: Point, circles: readonly Circle[]): boolean {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const length = dx * dx + dz * dz;
  for (const o of circles) {
    const t = length > 0 ? Math.min(1, Math.max(0, ((o.x - a.x) * dx + (o.z - a.z) * dz) / length)) : 0;
    const near = Math.hypot(a.x + dx * t - o.x, a.z + dz * t - o.z);
    if (near >= o.r + CLEARANCE) continue;
    if (near < Math.hypot(a.x - o.x, a.z - o.z) - 0.01) return false;
  }
  return true;
}

const open = (a: Point, b: Point) => clear(a, b, OBSTACLES.twigs) && clear(a, b, OBSTACLES.solid);

/** Ile wody zostaje w każdej kratce do najbliższej przeszkody; liczone raz na układ sceny. */
let room = new Float32Array(0);
let built: { solid: Circle[]; twigs: Circle[] } | null = null;

function grid(): Float32Array {
  if (built && built.solid === OBSTACLES.solid && built.twigs === OBSTACLES.twigs) return room;
  built = { solid: OBSTACLES.solid, twigs: OBSTACLES.twigs };
  room = new Float32Array(COLS * ROWS).fill(1);
  for (const o of [...built.solid, ...built.twigs]) {
    const span = Math.ceil((o.r + 1) / CELL);
    const cx = Math.round((o.x - MIN_X) / CELL);
    const cz = Math.round((o.z - MIN_Z) / CELL);
    for (let z = Math.max(0, cz - span); z <= Math.min(ROWS - 1, cz + span); z++) {
      for (let x = Math.max(0, cx - span); x <= Math.min(COLS - 1, cx + span); x++) {
        const free = Math.hypot(MIN_X + x * CELL - o.x, MIN_Z + z * CELL - o.z) - o.r;
        const i = z * COLS + x;
        if (free < room[i]!) room[i] = free;
      }
    }
  }
  return room;
}

const cost = new Float32Array(COLS * ROWS);
const parent = new Int32Array(COLS * ROWS);

/**
 * A* po siatce do miejsca nie dalej niż `near` od celu; gdy się nie da, do najbliższego mu, jakie
 * udało się osiągnąć.
 */
function plan(from: Point, to: Point, near: number): Point[] {
  const water = grid();
  const col = (p: Point) => Math.min(COLS - 1, Math.max(0, Math.round((p.x - MIN_X) / CELL)));
  const row = (p: Point) => Math.min(ROWS - 1, Math.max(0, Math.round((p.z - MIN_Z) / CELL)));
  const at = (i: number): Point => ({ x: MIN_X + (i % COLS) * CELL, z: MIN_Z + Math.floor(i / COLS) * CELL });
  const left = (i: number) => Math.hypot(MIN_X + (i % COLS) * CELL - to.x, MIN_Z + Math.floor(i / COLS) * CELL - to.z);
  const start = row(from) * COLS + col(from);
  cost.fill(Infinity);
  cost[start] = 0;
  parent[start] = -1;
  // Kopiec: [ocena, kratka], najmniejsza ocena na górze.
  const heap: [number, number][] = [[left(start), start]];
  let best = start;
  for (let seen = 0; heap.length && seen < MOST; seen++) {
    const [score, i] = heap[0]!;
    const last = heap.pop()!;
    if (heap.length) {
      let k = 0;
      for (;;) {
        let child = k * 2 + 1;
        if (child >= heap.length) break;
        if (child + 1 < heap.length && heap[child + 1]![0] < heap[child]![0]) child++;
        if (heap[child]![0] >= last[0]) break;
        heap[k] = heap[child]!;
        k = child;
      }
      heap[k] = last;
    }
    if (score > cost[i]! + left(i) + 1e-4) continue; // przestarzały wpis
    if (left(i) < left(best)) best = i;
    if (left(i) < near) break;
    for (const { dx, dz, cost: step } of STEPS) {
      const x = (i % COLS) + dx;
      const z = Math.floor(i / COLS) + dz;
      if (x < 0 || z < 0 || x >= COLS || z >= ROWS) continue;
      const n = z * COLS + x;
      // Z kratki za blisko przeszkody wolno się tylko oddalać.
      if (water[n]! < CLEARANCE && water[n]! <= water[i]!) continue;
      const g = cost[i]! + step;
      if (g >= cost[n]!) continue;
      cost[n] = g;
      parent[n] = i;
      let k = heap.length;
      const f = g + left(n);
      while (k > 0 && heap[(k - 1) >> 1]![0] > f) {
        heap[k] = heap[(k - 1) >> 1]!;
        k = (k - 1) >> 1;
      }
      heap[k] = [f, n];
    }
  }
  const path: Point[] = [];
  for (let i = best; i !== start && i >= 0; i = parent[i]!) path.push(at(i));
  return path.reverse();
}

export class Route {
  private path: Point[] = [];
  private goal: Point = { x: 0, z: 0 };
  private wait = 0; // tyle wywołań bez liczenia od nowa, gdy żadnego punktu nie widać

  /**
   * Dokąd płynąć teraz, żeby dojść do `to` (`stop`: tyle przed celem kaczka i tak staje).
   * Zwraca samo `to`, gdy droga jest prosta, a null, gdy bliżej się już nie da.
   */
  towards(from: Point, to: Point, stop = 0): Point | null {
    const d = distance(from, to);
    const t = d > stop ? (d - stop) / d : 0;
    if (open(from, { x: from.x + (to.x - from.x) * t, z: from.z + (to.z - from.z) * t })) {
      this.path.length = 0;
      return to;
    }
    let next = this.visible(from);
    this.wait--;
    if (distance(this.goal, to) > 0.25 || (next < 0 && this.wait <= 0)) {
      // Kawałek przed celem wystarczy: stamtąd kaczka i tak sięga dziobem.
      this.path = plan(from, to, Math.max(ARRIVED, stop * 0.8));
      this.goal = { x: to.x, z: to.z };
      this.wait = REPLAN;
      next = this.visible(from);
    }
    this.path.splice(0, Math.max(0, next));
    const way = this.path[0];
    return way && (this.path.length > 1 || distance(from, way) > ARRIVED) ? way : null;
  }

  /** Najdalszy punkt drogi widoczny stąd (-1: żaden). */
  private visible(from: Point): number {
    for (let i = this.path.length - 1; i >= 0; i--) if (open(from, this.path[i]!)) return i;
    return -1;
  }
}
