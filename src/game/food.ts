// Ziarna poza kubkiem: spadające i pływające. Stała pula, więc w czasie gry nic nie powstaje.
import { aim, type Point } from './pond.ts';

export const MAX_GRAINS = 960;
export const GRAVITY = 9.81;
const SINK_AFTER = 40;
/** Ziarna, które wpadają bliżej siebie i prawie naraz, robią jeden krąg. */
const MERGE = 0.2;
const MERGE_TIME = 0.15;
export const MAX_SPLASHES = 3; // kręgów na klatkę

export interface Vec3 { x: number; y: number; z: number }

export interface Grain {
  /** Numer miejsca w puli (i w siatce na ekranie). */
  readonly slot: number;
  alive: boolean;
  /** Gdzie spocznie na wodzie. */
  target: Point;
  from: Vec3;
  /** Prędkość początkowa; razem z grawitacją wyznacza cały lot. */
  velocity: Vec3;
  /** O tyle po wpadnięciu odpływa w bok. */
  splay: Point;
  born: number;
  /** Czas lotu do wody w sekundach. */
  flight: number;
  landed: boolean;
}

export class Food {
  /** Ziarna w powietrzu i na wodzie, od najstarszych. */
  readonly pellets: Grain[] = [];
  readonly slots: readonly Grain[];
  /** Miejsca w puli, które widok musi przepisać; `version` rośnie przy każdej zmianie. */
  readonly changed = new Uint8Array(MAX_GRAINS);
  version = 0;
  time = 0;
  private readonly free: Grain[];
  private falling = 0;
  private readonly random: () => number;
  // Ostatnie kręgi: miejsce, czas i liczba ziaren (pierwsze `fresh` z tej klatki).
  private readonly splashes = Array.from({ length: 8 }, () => ({ at: { x: 0, z: 0 }, time: -1, count: 0 }));
  private next = 0;

  constructor(random: () => number = Math.random) {
    this.random = random;
    this.slots = Array.from({ length: MAX_GRAINS }, (_, slot): Grain => ({
      slot, alive: false, landed: false, born: 0, flight: 0,
      target: { x: 0, z: 0 }, from: { x: 0, y: 0, z: 0 }, velocity: { x: 0, y: 0, z: 0 }, splay: { x: 0, z: 0 },
    }));
    this.free = [...this.slots].reverse();
  }

  /**
   * Ziarno wylatuje z `from` z prędkością `velocity` (±`scatter`) i spada. Kończy zawsze na widocznej
   * wodzie. `late`: ile sekund temu wyleciało (żeby strumień był ciągły, a nie porcjami co klatkę).
   */
  spawn(from: Vec3, velocity: Vec3, scatter = 0, late = 0): Grain {
    if (!this.free.length) this.remove(this.pellets[0]!); // najstarsze tonie
    const grain = this.free.pop()!;
    const noise = () => (this.random() + this.random() - 1) * scatter;
    const vy = velocity.y + noise() * 0.5;
    const flight = (vy + Math.sqrt(vy * vy + 2 * GRAVITY * from.y)) / GRAVITY;
    const land = aim({ x: from.x + (velocity.x + noise()) * flight, z: from.z + (velocity.z + noise()) * flight });
    const angle = this.random() * Math.PI * 2;
    const drift = this.random() * 0.16;
    grain.target = aim({ x: land.x + Math.cos(angle) * drift, z: land.z + Math.sin(angle) * drift });
    Object.assign(grain.from, from);
    grain.velocity.x = (land.x - from.x) / flight;
    grain.velocity.y = vy;
    grain.velocity.z = (land.z - from.z) / flight;
    grain.splay.x = grain.target.x - land.x;
    grain.splay.z = grain.target.z - land.z;
    grain.born = this.time - late;
    grain.flight = flight;
    grain.landed = false;
    grain.alive = true;
    this.falling++;
    this.pellets.push(grain);
    this.touch(grain);
    return grain;
  }

  /** `onSplash` dostaje najwyżej MAX_SPLASHES miejsc na krok: ziarna obok siebie robią wspólny krąg. */
  update(dt: number, onSplash: (at: Point, grains: number) => void): void {
    this.time += dt;
    // Najstarsze są na początku, więc wystarczy zajrzeć tam.
    while (this.pellets.length && this.time - this.pellets[0]!.born >= SINK_AFTER) this.remove(this.pellets[0]!);
    if (!this.falling) return;
    const first = this.next;
    let made = 0;
    for (const grain of this.pellets) {
      if (grain.landed || this.time - grain.born < grain.flight) continue;
      grain.landed = true;
      this.falling--;
      const near = this.splashes.find((s) => this.time - s.time < MERGE_TIME
        && Math.hypot(s.at.x - grain.target.x, s.at.z - grain.target.z) < MERGE);
      if (near) {
        near.count++;
      } else if (made < MAX_SPLASHES) {
        const splash = this.splashes[this.next]!;
        this.next = (this.next + 1) % this.splashes.length;
        splash.at.x = grain.target.x;
        splash.at.z = grain.target.z;
        splash.time = this.time;
        splash.count = 1;
        made++;
      }
    }
    for (let i = 0; i < made; i++) {
      const splash = this.splashes[(first + i) % this.splashes.length]!;
      onSplash(splash.at, splash.count);
    }
  }

  /** Przysuwa pływający płatek o najwyżej `step` m w stronę `to` (woda wciągana przez dziób). */
  tug(grain: Grain, to: Point, step: number): void {
    const dx = to.x - grain.target.x;
    const dz = to.z - grain.target.z;
    const d = Math.hypot(dx, dz);
    if (!grain.alive || !grain.landed || d < 1e-4) return;
    const part = Math.min(1, step / d);
    grain.target = { x: grain.target.x + dx * part, z: grain.target.z + dz * part };
    grain.splay.x += dx * part;
    grain.splay.z += dz * part;
    this.touch(grain);
  }

  remove(grain: Grain): void {
    if (!grain.alive) return;
    const i = this.pellets.indexOf(grain);
    this.pellets.copyWithin(i, i + 1);
    this.pellets.pop();
    grain.alive = false;
    if (!grain.landed) this.falling--;
    this.free.push(grain);
    this.touch(grain);
  }

  private touch(grain: Grain): void {
    this.changed[grain.slot] = 1;
    this.version++;
  }
}
