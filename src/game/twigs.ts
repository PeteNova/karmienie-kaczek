// Patyczki unoszące się na płyciźnie. Każdy to sztywny pręt o dwóch końcach: prąd, kręgi i kaczki działają
// na każdy koniec osobno (drift.ts), więc patyczek nie tylko płynie, ale i się obraca. Pręty nie wchodzą
// w głazy ani w siebie, chyba że leżą w innych warstwach stosu: wtedy krzyżują się jeden nad drugim.
import { Drift, type Swimmer } from './drift.ts';
import type { Circle, Point } from './pond.ts';

export interface Stick extends Point {
  turn: number; // kierunek pręta: (sin, cos) w płaszczyźnie XZ
  half: number; // połowa długości
  thick: number; // połowa grubości
  layer?: number; // warstwa stosu
}

/** Wiry prądu przy brzegu: kierunek i gęstość (rad/m), tempo (rad/s), faza, prędkość (m/s). */
const EDDIES = [
  [4.1, 2.9, 0.31, 0, 0.017],
  [-3.6, 6.4, 0.43, 2.1, 0.014],
  [9.2, -5.8, 0.62, 4.4, 0.011],
] as const;

/** Prąd na płyciźnie: powolne wiry i woda podchodząca ku brzegowi i cofająca się. Przy wietrze żywszy. */
export function current(x: number, z: number, time: number, wind: number): Point {
  const lively = 0.55 + 0.45 * wind;
  let vx = 0;
  let vz = 0.013 * Math.sin(time * 0.9 + x * 1.3);
  for (const [kx, kz, rate, phase, speed] of EDDIES) {
    // Ruch w poprzek kierunku zmian: woda krąży, a nie zbiega się w jednym miejscu.
    const flow = (speed * Math.cos(kx * x + kz * z + rate * time + phase)) / Math.hypot(kx, kz);
    vx -= kz * flow;
    vz += kx * flow;
  }
  return { x: vx * lively, z: vz * lively };
}

/** Najbliższe punkty dwóch odcinków: położenie na każdym (0..1) i wektor od drugiego do pierwszego. */
function closest(a: Point, b: Point, c: Point, d: Point): { s: number; t: number; dx: number; dz: number; gap: number } {
  const ux = b.x - a.x, uz = b.z - a.z, wx = d.x - c.x, wz = d.z - c.z;
  const cross = ux * wz - uz * wx;
  if (Math.abs(cross) > 1e-9) {
    const s = ((c.x - a.x) * wz - (c.z - a.z) * wx) / cross;
    const t = ((c.x - a.x) * uz - (c.z - a.z) * ux) / cross;
    if (s >= 0 && s <= 1 && t >= 0 && t <= 1) return { s, t, dx: 0, dz: 0, gap: 0 };
  }
  let best = { s: 0, t: 0, dx: 0, dz: 0, gap: Infinity };
  const along = (p: Point, q: Point, vx: number, vz: number) =>
    Math.min(1, Math.max(0, ((p.x - q.x) * vx + (p.z - q.z) * vz) / (vx * vx + vz * vz || 1)));
  const consider = (s: number, t: number) => {
    const dx = a.x + ux * s - c.x - wx * t;
    const dz = a.z + uz * s - c.z - wz * t;
    const gap = Math.hypot(dx, dz);
    if (gap < best.gap) best = { s, t, dx, dz, gap };
  };
  consider(0, along(a, c, wx, wz));
  consider(1, along(b, c, wx, wz));
  consider(along(c, a, ux, uz), 0);
  consider(along(d, a, ux, uz), 1);
  return best;
}

/** Cienkie patyczki są lekkie, więc krąg odsuwa je mocniej niż liście. */
const LIGHT = 1.5;

export class Twigs {
  /** Końce prętów, po dwa na patyczek, w układzie z drift.ts. */
  readonly places: Float32Array;
  readonly sticks: readonly Stick[];
  private readonly rocks: readonly Circle[];
  private readonly ends: number[];
  private readonly home: Float32Array;
  private readonly drift: Drift;

  constructor(sticks: readonly Stick[], rocks: readonly Circle[] = []) {
    this.sticks = sticks;
    this.rocks = rocks;
    this.ends = Array.from({ length: sticks.length * 2 }, (_, i) => i);
    this.places = new Float32Array(this.ends.length * 4);
    this.home = new Float32Array(this.ends.length * 2);
    this.drift = new Drift(this.ends.length);
    sticks.forEach((stick, i) => this.put(i, stick.x, stick.z, stick.turn));
    // Rozsuń to, co w układzie początkowym na siebie zachodzi; tam potem woda odprowadza patyczki.
    for (let i = 0; i < 80; i++) this.separate();
    this.drift.velocity.fill(0);
    for (const e of this.ends) this.home.set([this.places[e * 4]!, this.places[e * 4 + 1]!], e * 2);
  }

  ripple(at: Point, strength: number): void {
    this.drift.ripple(at, strength * LIGHT);
  }

  pose(i: number): { x: number; z: number; turn: number } {
    const a = this.end(i, 0), b = this.end(i, 1);
    return { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, turn: Math.atan2(b.x - a.x, b.z - a.z) };
  }

  update(dt: number, time: number, wind: number, ducks: readonly Swimmer[]): void {
    this.drift.update(dt, this.places, this.ends, ducks, (x, z) => current(x, z, time, wind), this.home);
    this.sticks.forEach((_, i) => this.stiffen(i));
    for (let k = 0; k < 3; k++) this.separate();
  }

  private end(i: number, side: number): Point {
    const k = (i * 2 + side) * 4;
    return { x: this.places[k]!, z: this.places[k + 1]! };
  }

  private put(i: number, x: number, z: number, turn: number): void {
    const dx = Math.sin(turn) * this.sticks[i]!.half, dz = Math.cos(turn) * this.sticks[i]!.half;
    this.places.set([x - dx, z - dz], i * 8);
    this.places.set([x + dx, z + dz], i * 8 + 4);
  }

  /** Końce wracają na swoją odległość i nie rozpędzają się wzdłuż pręta. */
  private stiffen(i: number): void {
    const { x, z, turn } = this.pose(i);
    this.put(i, x, z, turn);
    const v = this.drift.velocity, k = i * 4, ax = Math.sin(turn), az = Math.cos(turn);
    const pull = ((v[k + 2]! - v[k]!) * ax + (v[k + 3]! - v[k + 1]!) * az) / 2;
    v[k]! += ax * pull;
    v[k + 1]! += az * pull;
    v[k + 2]! -= ax * pull;
    v[k + 3]! -= az * pull;
  }

  /** Przesuwa punkt pręta `at` (0..1) o `depth` wzdłuż (nx, nz); im dalej od środka, tym bardziej pręt się obraca. */
  private shove(i: number, at: number, nx: number, nz: number, depth: number): void {
    const v = this.drift.velocity;
    const share = [1 - at, at] as const;
    const whole = share[0] ** 2 + share[1] ** 2;
    for (const side of [0, 1] as const) {
      const e = i * 2 + side, part = share[side] / whole;
      this.places[e * 4]! += nx * depth * part;
      this.places[e * 4 + 1]! += nz * depth * part;
      const into = Math.min(0, v[e * 2]! * nx + v[e * 2 + 1]! * nz) * Math.min(1, part);
      v[e * 2]! -= nx * into;
      v[e * 2 + 1]! -= nz * into;
    }
    this.stiffen(i);
  }

  private separate(): void {
    const { sticks } = this;
    for (let i = 0; i < sticks.length; i++) {
      for (let j = i + 1; j < sticks.length; j++) {
        if (sticks[i]!.layer !== sticks[j]!.layer) continue;
        const a = this.pose(i), b = this.pose(j);
        const reach = sticks[i]!.thick + sticks[j]!.thick;
        if (Math.hypot(a.x - b.x, a.z - b.z) > reach + sticks[i]!.half + sticks[j]!.half) continue;
        const hit = closest(this.end(i, 0), this.end(i, 1), this.end(j, 0), this.end(j, 1));
        if (hit.gap >= reach) continue;
        // Skrzyżowane rozchodzą się w stronę swoich środków.
        let nx = hit.dx, nz = hit.dz;
        if (hit.gap < 1e-5) [nx, nz] = [a.x - b.x || 0.01, a.z - b.z];
        const long = Math.hypot(nx, nz);
        nx /= long;
        nz /= long;
        const depth = (reach - hit.gap) / 2;
        this.shove(i, hit.s, nx, nz, depth);
        this.shove(j, hit.t, -nx, -nz, depth);
      }
      for (const rock of this.rocks) {
        const hit = closest(this.end(i, 0), this.end(i, 1), rock, rock);
        const reach = rock.r + sticks[i]!.thick;
        if (hit.gap >= reach) continue;
        const long = hit.gap || 1;
        this.shove(i, hit.s, hit.gap ? hit.dx / long : 0, hit.gap ? hit.dz / long : 1, reach - hit.gap);
      }
    }
  }
}
