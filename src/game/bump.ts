// Zderzenia kaczek: ciało to podłużny obrys (odcinek wzdłuż grzbietu z zaokrąglonymi bokami), a dwa obrysy
// nigdy na siebie nie wchodzą, cokolwiek kaczki akurat robią.
import { BODY, type Point } from './pond.ts';

export interface Hull {
  position: Point;
  heading: number;
  /** Obrys na linii wody; bez niego przyjmujemy obrys samicy. */
  outline?: Outline | null;
  /** Na ile kadłub wyszedł z wody (0..1): obrys się wtedy kurczy, tak jak w symulacji fal. */
  lift?: number;
}

/**
 * Najkrótszy odstęp między bokami dwóch kaczek (m; ujemny = wchodzą w siebie) i kierunek od `a` do `b`.
 * `frontA`, `frontB`: dokąd sięga przód; krótszy ma kaczka, która wyciąga szyję nad grzbietem drugiej.
 */
export function gapBetween(a: Hull, b: Hull, frontA: number = BODY.ends, frontB: number = BODY.ends): { gap: number; x: number; z: number } {
  const ax = Math.sin(a.heading), az = Math.cos(a.heading), bx = Math.sin(b.heading), bz = Math.cos(b.heading);
  const dx = b.position.x - a.position.x, dz = b.position.z - a.position.z;
  const E = BODY.ends;
  const onA = (v: number) => Math.min(frontA, Math.max(-E, v));
  const onB = (v: number) => Math.min(frontB, Math.max(-E, v));
  let best = Infinity, x = 1, z = 0;
  const look = (s: number, t: number) => {
    const ox = dx + bx * t - ax * s, oz = dz + bz * t - az * s;
    const d = Math.hypot(ox, oz);
    if (d < best) [best, x, z] = [d, ox, oz];
  };
  const cos = ax * bx + az * bz, da = dx * ax + dz * az, db = dx * bx + dz * bz;
  const sin2 = 1 - cos * cos;
  // Grzbiety się krzyżują albo najbliżej jest któryś z końców.
  if (sin2 > 1e-6) {
    const s = (da - db * cos) / sin2, t = (da * cos - db) / sin2;
    if (s === onA(s) && t === onB(t)) look(s, t);
  }
  for (const end of [-E, frontA]) look(end, onB(end * cos - db));
  for (const end of [-E, frontB]) look(onA(da + end * cos), end);
  // Skrzyżowane rozchodzą się wzdłuż linii środków.
  if (best < 0.02) [x, z] = [dx, dz];
  const size = Math.hypot(x, z);
  return size > 1e-6 ? { gap: best - 2 * BODY.r, x: x / size, z: z / size } : { gap: best - 2 * BODY.r, x: 1, z: 0 };
}

/** Punkt względem burty: odległość (m; ujemnie = w kadłubie) i kierunek od burty na zewnątrz. */
export interface Shore { gap: number; x: number; z: number }

const GRID = 0.01; // m: oczko siatki odległości
const AROUND = 0.14; // m: tyle wody wokół kadłuba obejmuje siatka

/** Obrys kadłuba na linii wody: połowa szerokości co `step` m od kupra do piersi. Lewa strona jest jak prawa. */
export class Outline {
  readonly from: number;
  readonly step: number;
  readonly widths: readonly number[];
  /** Tak daleko od środka kaczki sięga najdalszy punkt. */
  readonly reach: number;
  // Odległości od burty policzone raz; płatków bywa dwa tysiące, a obrys ma kilkadziesiąt odcinków.
  private readonly near: Float32Array;
  private readonly cols: number;
  private readonly rows: number;
  private readonly back: number;

  constructor(from: number, step: number, widths: readonly number[]) {
    this.from = from;
    this.step = step;
    this.widths = widths;
    this.reach = Math.max(...widths.map((w, i) => Math.hypot(w, from + i * step)));
    this.back = from - AROUND;
    this.cols = Math.ceil((Math.max(...widths) + AROUND) / GRID) + 1;
    this.rows = Math.ceil(((widths.length - 1) * step + 2 * AROUND) / GRID) + 1;
    this.near = new Float32Array(this.cols * this.rows);
    const out = { gap: 0, x: 0, z: 0 };
    for (let j = 0; j < this.rows; j++) {
      for (let i = 0; i < this.cols; i++) this.near[j * this.cols + i] = this.exact(i * GRID, this.back + j * GRID, out).gap;
    }
  }

  /** `u` w bok, `v` do przodu; x i z w wyniku też są w układzie kaczki. */
  shore(u: number, v: number, out: Shore): Shore {
    const { near, cols, rows } = this;
    const a = Math.abs(u) / GRID, b = (v - this.back) / GRID;
    const i = Math.floor(a), j = Math.floor(b);
    if (i >= cols - 1 || j < 0 || j >= rows - 1) return this.exact(u, v, out);
    const s = a - i, t = b - j, k = j * cols + i;
    const p = near[k]!, q = near[k + 1]!, m = near[k + cols]!, n = near[k + cols + 1]!;
    // Burta jest tam, skąd odległość rośnie; na osi kaczki, gdzie nie rośnie nigdzie, wychodzi się na bok.
    const x = (q - p) * (1 - t) + (n - m) * t, z = (m - p) * (1 - s) + (n - q) * s;
    const size = Math.sqrt(x * x + z * z);
    const side = u < 0 ? -1 : 1;
    out.gap = (p * (1 - s) + q * s) * (1 - t) + (m * (1 - s) + n * s) * t;
    out.x = size > 1e-6 ? (x / size) * side : side;
    out.z = size > 1e-6 ? z / size : 0;
    return out;
  }

  private exact(u: number, v: number, out: Shore): Shore {
    const { from, step, widths } = this;
    const side = u < 0 ? -1 : 1;
    const a = Math.abs(u);
    const last = widths.length - 1;
    let best = Infinity, bx = 0, bz = 0, nx = 1, nz = 0;
    // Od osi przy kuprze, wzdłuż burty, do osi przy piersi.
    for (let i = -1; i <= last; i++) {
      const u0 = i < 0 ? 0 : widths[i]!, u1 = i === last ? 0 : widths[i + 1]!;
      const v0 = from + Math.max(0, i) * step, v1 = from + Math.min(last, i + 1) * step;
      const du = u1 - u0, dv = v1 - v0, long = du * du + dv * dv;
      if (long < 1e-10) continue;
      const t = Math.min(1, Math.max(0, ((a - u0) * du + (v - v0) * dv) / long));
      const x = a - u0 - du * t, z = v - v0 - dv * t, d = x * x + z * z;
      if (d < best) [best, bx, bz, nx, nz] = [d, x, z, dv, -du];
    }
    const at = (v - from) / step, i = Math.floor(at);
    const inside = at >= 0 && at <= last && a < widths[i]! + ((widths[i + 1] ?? widths[i]!) - widths[i]!) * (at - i);
    const d = Math.sqrt(best);
    if (d > 1e-5) [nx, nz] = inside ? [-bx, -bz] : [bx, bz]; // na samej burcie: prostopadle do niej
    const size = Math.hypot(nx, nz);
    out.gap = inside ? -d : d;
    out.x = (nx / size) * side;
    out.z = nz / size;
    return out;
  }
}

/** Zmierzony na modelu samicy; każda kaczka w grze dostaje własny pomiar (`waterlineOf` w src/scene/back.ts). */
const HEN = new Outline(-0.34, 0.04, [0.03, 0.07, 0.1, 0.12, 0.14, 0.15, 0.16, 0.17, 0.172, 0.17, 0.16, 0.14, 0.11, 0.08, 0.045]);

/** Zasięg obrysu od środka kaczki (m). */
export const hullReach = (duck: Hull): number => (duck.outline ?? HEN).reach;

/** Położenie punktu na wodzie względem burty kaczki, w układzie świata. `fx`, `fz` to jej kierunek, gdy jest już policzony. */
export function shoreOf(duck: Hull, p: Point, out: Shore = { gap: 0, x: 0, z: 0 }, fx = Math.sin(duck.heading), fz = Math.cos(duck.heading)): Shore {
  const dx = p.x - duck.position.x, dz = p.z - duck.position.z;
  const size = 1 - 0.6 * (duck.lift ?? 0);
  (duck.outline ?? HEN).shore((dx * fz - dz * fx) / size, (dx * fx + dz * fz) / size, out);
  const { x: u, z: v } = out;
  out.gap *= size;
  out.x = u * fz + v * fx;
  out.z = v * fz - u * fx;
  return out;
}

/** Jak daleko od burty jest punkt na wodzie (m; ujemnie = w kadłubie). */
export const hullGap = (duck: Hull, p: Point): number => shoreOf(duck, p).gap;
