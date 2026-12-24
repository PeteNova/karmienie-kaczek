// Ziarna poza kubkiem: spadające i pływające. Stała pula, więc w czasie gry nic nie powstaje.
import { hit, ride, type Carrier, type Launch } from './perch.ts';
import type { Perch } from './perch.ts';
import { aim, type Point } from './pond.ts';

export const MAX_GRAINS = 960;
export const GRAVITY = 9.81;
const SINK_AFTER = 40;
/** Po płatek na grzbiecie innej kaczki sięga się szyją; nikt za nim nie płynie. */
export const BACK_REACH = 0.85;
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
  /** Miejsce na grzbiecie kaczki, gdy tam leży; wtedy `from` to jego miejsce w świecie. */
  perch: Perch | null;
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
  private perched = 0;
  private readonly random: () => number;
  // Ostatnie kręgi: miejsce, czas i liczba ziaren (pierwsze `fresh` z tej klatki).
  private readonly splashes = Array.from({ length: 8 }, () => ({ at: { x: 0, z: 0 }, time: -1, count: 0 }));
  private next = 0;

  constructor(random: () => number = Math.random) {
    this.random = random;
    this.slots = Array.from({ length: MAX_GRAINS }, (_, slot): Grain => ({
      slot, alive: false, landed: false, born: 0, flight: 0, perch: null,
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
    const thrown = { x: from.x + (velocity.x + noise()) * flight, z: from.z + (velocity.z + noise()) * flight };
    let land = aim(thrown);
    // To, co poleciałoby za bliską granicę, rozsypuje się przed nią, a nie w równy rząd.
    if (thrown.z - land.z > 0.02) land = aim({ x: land.x, z: land.z - this.random() * 0.3 });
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

  /**
   * Czy ta kaczka może się teraz zająć tym płatkiem: na wodzie i w locie zawsze, na grzbiecie tylko u
   * sąsiadki w zasięgu szyi.
   */
  open(grain: Grain, duck: { position: Point }): boolean {
    const on = grain.perch?.on;
    return !on || (on !== duck && Math.hypot(grain.target.x - duck.position.x, grain.target.z - duck.position.z) <= BACK_REACH);
  }

  /** Ile płatków ta kaczka ma na grzbiecie. */
  countOn(duck: unknown): number {
    let n = 0;
    if (this.perched) for (const p of this.pellets) if (p.perch?.on === duck) n++;
    return n;
  }

  /** Czy jest coś, czym ta kaczka może się teraz zająć. */
  hasFor(duck: { position: Point }): boolean {
    return this.pellets.length > this.perched || this.pellets.some((p) => this.open(p, duck));
  }

  /**
   * `onSplash` dostaje najwyżej MAX_SPLASHES miejsc na krok: ziarna obok siebie robią wspólny krąg.
   * `ducks` to kaczki na wodzie: na ich grzbietach płatki mogą zostać.
   */
  update(dt: number, onSplash: (at: Point, grains: number) => void, ducks: readonly Carrier[] = []): void {
    this.time += dt;
    // Najstarsze są na początku, więc wystarczy zajrzeć tam. Te na kaczkach nie toną.
    for (let i = 0; i < this.pellets.length && this.time - this.pellets[i]!.born >= SINK_AFTER;) {
      if (this.pellets[i]!.perch) i++;
      else this.remove(this.pellets[i]!);
    }
    if (this.perched) this.rideDucks(dt, ducks);
    if (!this.falling) return;
    if (ducks.length) this.catchOnDucks(dt, ducks);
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

  private rideDucks(dt: number, ducks: readonly Carrier[]): void {
    // Od końca: spadający płatek wraca na koniec listy.
    for (let i = this.pellets.length - 1; i >= 0; i--) {
      const grain = this.pellets[i]!;
      const perch = grain.perch;
      if (!perch) continue;
      // Kaczka, której rodzic zabrał z wody, zostawia swoje płatki.
      const out = ducks.includes(perch.on) ? ride(perch, dt, grain.from, this.random)
        : { from: { ...grain.from }, velocity: { x: 0, y: 0, z: 0 } };
      if (out === 'eaten') {
        perch.on.eaten++;
        this.remove(grain);
      } else if (out) {
        this.relaunch(grain, out);
      } else {
        grain.target = { x: grain.from.x, z: grain.from.z };
        this.touch(grain);
      }
    }
  }

  private catchOnDucks(dt: number, ducks: readonly Carrier[]): void {
    const was = { x: 0, y: 0, z: 0 };
    const now = { x: 0, y: 0, z: 0 };
    const speed = { x: 0, y: 0, z: 0 };
    const at = (grain: Grain, t: number, out: Vec3) => {
      out.x = grain.from.x + grain.velocity.x * t;
      out.y = grain.from.y + grain.velocity.y * t - (GRAVITY / 2) * t * t;
      out.z = grain.from.z + grain.velocity.z * t;
    };
    for (let i = this.pellets.length - 1; i >= 0; i--) {
      const grain = this.pellets[i]!;
      const age = Math.min(grain.flight, this.time - grain.born);
      if (grain.landed || grain.perch || age <= 0) continue;
      at(grain, age, now);
      if (now.y > 0.5) continue;
      at(grain, Math.max(0, age - dt), was);
      speed.x = grain.velocity.x;
      speed.y = grain.velocity.y - GRAVITY * age;
      speed.z = grain.velocity.z;
      for (const duck of ducks) {
        const found = hit(duck, was, now, speed, 0.75 + ((grain.slot * 13) % 7) / 12);
        if (!found) continue;
        if ('on' in found) {
          grain.perch = found;
          grain.flight = Infinity;
          grain.splay.x = grain.splay.z = 0;
          Object.assign(grain.from, now);
          grain.target = { x: now.x, z: now.z };
          this.falling--;
          this.perched++;
          this.touch(grain);
        } else {
          this.relaunch(grain, found);
        }
        break;
      }
    }
  }

  /** Płatek rusza w nowy lot (spadł z kaczki albo odbił się od głowy). */
  private relaunch(grain: Grain, { from, velocity }: Launch): void {
    if (grain.perch) {
      grain.perch = null;
      this.perched--;
      this.falling++;
    }
    const flight = (velocity.y + Math.sqrt(velocity.y * velocity.y + 2 * GRAVITY * from.y)) / GRAVITY;
    const land = aim({ x: from.x + velocity.x * flight, z: from.z + velocity.z * flight });
    Object.assign(grain.from, from);
    grain.velocity.x = (land.x - from.x) / flight;
    grain.velocity.y = velocity.y;
    grain.velocity.z = (land.z - from.z) / flight;
    grain.splay.x = grain.splay.z = 0;
    grain.target = land;
    grain.born = this.time;
    grain.flight = flight;
    grain.landed = false;
    // Lista idzie od najstarszych.
    const i = this.pellets.indexOf(grain);
    this.pellets.copyWithin(i, i + 1);
    this.pellets[this.pellets.length - 1] = grain;
    this.touch(grain);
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
    if (grain.perch) {
      grain.perch = null;
      this.perched--;
    } else if (!grain.landed) this.falling--;
    this.free.push(grain);
    this.touch(grain);
  }

  private touch(grain: Grain): void {
    this.changed[grain.slot] = 1;
    this.version++;
  }
}
