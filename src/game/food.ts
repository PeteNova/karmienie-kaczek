// Ziarna poza kubkiem: spadające i pływające. Stała pula, więc w czasie gry nic nie powstaje.
import { hit, ride, type Carrier, type Launch } from './perch.ts';
import type { Perch } from './perch.ts';
import { hullReach, shoreOf } from './bump.ts';
import { aim, clampToView, driftTo, OBSTACLES, type Point } from './pond.ts';

export const MAX_GRAINS = 2880;
export const GRAVITY = 9.81;
const SINK_AFTER = 40;
/** Po płatki na grzbiecie innej kaczki podpływa się z takiej odległości (m). */
export const BACK_REACH = 2.2;
/** Ziarna, które wpadają bliżej siebie i prawie naraz, robią jeden krąg. */
const MERGE = 0.2;
const MERGE_TIME = 0.15;
/** Woda poruszona kadłubem: dalej od burty (m) nie rusza płatków, a w głąb słabnie tak szybko. */
const STIRRED = 0.12;
const STIR_FADE = 0.045;
export const MAX_SPLASHES = 3; // kręgów na klatkę

export interface Vec3 { x: number; y: number; z: number }

// Krótka droga po wodzie do zasięgu dzioba. Każdy krok sprawdza cały odcinek.
function waterPath(start: Point, duck: Point): Point[] {
  const queue = [{ ...start, parent: -1 }];
  const seen = new Set<number>();
  const path: Point[] = [];
  for (let i = 0; i < queue.length && i < 1800; i++) {
    const p = queue[i]!;
    if (Math.hypot(p.x - duck.x, p.z - duck.z) < 0.39) {
      for (let j = i; j > 0; j = queue[j]!.parent) path.push(queue[j]!);
      break;
    }
    for (let x = -1; x <= 1; x++) for (let z = -1; z <= 1; z++) {
      if (!x && !z) continue;
      const q = { x: p.x + x * 0.05, z: p.z + z * 0.05, parent: i };
      const id = Math.round(q.x * 20) * 1024 + Math.round(q.z * 20);
      if (seen.has(id) || driftTo(p, q) !== q) continue;
      seen.add(id);
      queue.push(q);
    }
  }
  return path;
}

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
  surface?: Vec3 | null;
  wood?: boolean;
  stranded?: boolean;
  /** Jak wyglądał, gdy wypadał z kubka: obrót, rozmiar (m; 0 = zwykły) i barwa. */
  readonly look: { turn: { x: number; y: number; z: number; w: number }; size: number; hue: number };
  /** Miejsce na grzbiecie kaczki, gdy tam leży; wtedy `from` to jego miejsce w świecie. */
  perch: Perch | null;
}

export class Food {
  hitSurface?: (from: Vec3, speed: Vec3, flight: number) => { time: number; normal: Vec3; wood: boolean } | null;
  private resting: Grain[] = [];
  private pursuit = new WeakMap<Grain, { best: number; since: number; retry: number; path?: Point[] }>();

  /** Przy przeszkodzie woda wciągana przez kaczkę może zabrać płatek bokiem. */
  approach(grain: Grain, duck: Point, dt: number): void {
    if (!grain.landed || !OBSTACLES.blocked || grain.stranded) return;
    const d = Math.hypot(grain.target.x - duck.x, grain.target.z - duck.z);
    let watch = this.pursuit.get(grain);
    if (!watch || (!watch.path && d < watch.best - 0.04)) {
      watch = { best: d, since: this.time, retry: 0 };
      this.pursuit.set(grain, watch);
    }
    const delay = this.time - watch.since;
    if (delay < 2) return;
    if (delay > 9) {
      grain.stranded = true;
      this.retire(grain);
      return;
    }
    if (d > 1.65 || d < 0.44) return;
    if (this.time >= watch.retry) {
      watch.path = waterPath(grain.target, duck);
      watch.retry = this.time + 1.5;
    }
    const next = watch.path?.at(-1);
    if (!next) return;
    this.tug(grain, next, dt * 0.18);
    if (Math.hypot(grain.target.x - next.x, grain.target.z - next.z) < 0.001) watch.path?.pop();
  }

  private trace(grain: Grain): void {
    const { from, velocity } = grain;
    const hit = this.hitSurface?.(from, velocity, grain.flight);
    grain.surface = hit?.normal;
    grain.wood = hit?.wood;
    if (hit) {
      grain.flight = hit.time;
      grain.target = { x: from.x + velocity.x * hit.time, z: from.z + velocity.z * hit.time };
      grain.splay.x = grain.splay.z = 0;
    }
  }

  private retire(grain: Grain): void {
    this.pellets.splice(this.pellets.indexOf(grain), 1);
    this.resting.push(grain);
  }

  /** Ziarna w powietrzu i na wodzie, od najstarszych. */
  readonly pellets: Grain[] = [];
  readonly slots: readonly Grain[];
  /** Miejsca w puli, które widok musi przepisać; `version` rośnie przy każdej zmianie. */
  private readonly shore = { gap: 0, x: 0, z: 0 };
  private turn = 0; // które płatki niesie teraz woda przy kadłubie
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
      target: { x: 0, z: 0 }, from: { x: 0, y: 0, z: 0 }, velocity: { x: 0, y: 0, z: 0 }, splay: { x: 0, z: 0 }, look: { turn: { x: 0, y: 0, z: 0, w: 1 }, size: 0, hue: slot },
    }));
    this.free = [...this.slots].reverse();
  }

  /**
   * Ziarno wylatuje z `from` z prędkością `velocity` (±`scatter`) i spada. Kończy zawsze na widocznej
   * wodzie. `late`: ile sekund temu wyleciało (żeby strumień był ciągły, a nie porcjami co klatkę).
   */
  spawn(from: Vec3, velocity: Vec3, scatter = 0, late = 0): Grain {
    if (!this.free.length) this.remove(this.resting[0] ?? this.pellets[0]!); // najstarsze tonie
    const grain = this.free.pop()!;
    this.pursuit.delete(grain);
    grain.stranded = false;
    const noise = () => (this.random() + this.random() - 1) * scatter;
    const vy = velocity.y + noise() * 0.5;
    const flight = (vy + Math.sqrt(vy * vy + 2 * GRAVITY * from.y)) / GRAVITY;
    const thrown = { x: from.x + (velocity.x + noise()) * flight, z: from.z + (velocity.z + noise()) * flight };
    let land = clampToView(thrown);
    // To, co poleciałoby za bliską granicę, rozsypuje się przed nią, a nie w równy rząd.
    if (thrown.z - land.z > 0.02) land = clampToView({ x: land.x, z: land.z - this.random() * 0.3 });
    const angle = this.random() * Math.PI * 2;
    const drift = this.random() * 0.16;
    Object.assign(grain.from, from);
    grain.velocity.x = (land.x - from.x) / flight;
    grain.velocity.y = vy;
    grain.velocity.z = (land.z - from.z) / flight;
    grain.flight = flight;
    this.trace(grain);
    if (!grain.surface) {
      land = aim(land);
      grain.velocity.x = (land.x - from.x) / flight;
      grain.velocity.z = (land.z - from.z) / flight;
      grain.target = driftTo(land, clampToView({ x: land.x + Math.cos(angle) * drift, z: land.z + Math.sin(angle) * drift }));
      grain.splay.x = grain.target.x - land.x;
      grain.splay.z = grain.target.z - land.z;
    }
    grain.born = this.time - late;
    grain.landed = false;
    grain.look.size = 0;
    grain.alive = true;
    this.falling++;
    this.pellets.push(grain);
    this.touch(grain);
    return grain;
  }

  /**
   * Czy ta kaczka może się teraz zająć tym płatkiem: na wodzie i w locie zawsze, na grzbiecie tylko gdy
   * naszła ją na to ochota (`treat`), u innej w pobliżu, która akurat się nie otrzepuje i nie nurkuje.
   */
  open(grain: Grain, duck: { position: Point; treat: number }): boolean {
    if (grain.surface || grain.stranded) return false;
    const on = grain.perch?.on;
    return !on || (duck.treat > 0 && (on as unknown) !== duck && on.gesture !== 'shake' && on.gesture !== 'flap' && on.tipping <= 0 && Math.hypot(grain.target.x - duck.position.x, grain.target.z - duck.position.z) <= BACK_REACH);
  }

  /** Ile płatków ta kaczka ma na grzbiecie. */
  countOn(duck: unknown): number {
    let n = 0;
    if (this.perched) for (const p of this.pellets) if (p.perch?.on === duck) n++;
    return n;
  }

  /** Ile płatków leży na grzbietach kaczek. */
  get carried(): number {
    return this.perched;
  }

  /** Czy jest coś poza grzbietami kaczek. */
  get loose(): boolean {
    return this.pellets.length > this.perched;
  }

  /** Czy jest coś, czym ta kaczka może się teraz zająć. */
  hasFor(duck: { position: Point; treat: number }): boolean {
    return this.pellets.length > this.perched || this.pellets.some((p) => this.open(p, duck));
  }

  /**
   * `onSplash` dostaje najwyżej MAX_SPLASHES miejsc na krok: ziarna obok siebie robią wspólny krąg.
   * `ducks` to kaczki na wodzie: na ich grzbietach płatki mogą zostać.
   */
  update(dt: number, onSplash: (at: Point, grains: number) => void, ducks: readonly Carrier[] = []): void {
    this.time += dt;
    for (let i = this.resting.length - 1; i >= 0; i--) {
      const grain = this.resting[i]!;
      if (this.time - grain.born >= SINK_AFTER) this.remove(grain);
    }
    // Najstarsze są na początku, więc wystarczy zajrzeć tam. Te na kaczkach nie toną.
    for (let i = 0; i < this.pellets.length && this.time - this.pellets[i]!.born >= SINK_AFTER;) {
      if (this.pellets[i]!.perch) i++;
      else this.remove(this.pellets[i]!);
    }
    if (this.perched) this.rideDucks(dt, ducks);
    if (ducks.length) this.part(dt, ducks);
    if (!this.falling) return;
    if (ducks.length) this.catchOnDucks(dt, ducks);
    const first = this.next;
    let made = 0;
    for (let i = 0; i < this.pellets.length; i++) {
      const grain = this.pellets[i]!;
      if (grain.landed || this.time - grain.born < grain.flight) continue;
      grain.landed = true;
      this.falling--;
      if (grain.surface) {
        const t = grain.flight;
        const n = grain.surface;
        const v = grain.velocity;
        const vy = v.y - GRAVITY * t;
        const inward = Math.min(0, v.x * n.x + vy * n.y + v.z * n.z);
        const y = grain.from.y + t * (grain.velocity.y - GRAVITY * t / 2);
        // Na drewnie płatek potrzebuje oparcia także po bokach. Szybki lot kończy
        // się najpierw krótkim odbiciem, nawet na płaskiej części gałęzi.
        const rest = grain.wood
          ? n.y >= 0.945 && -inward < 1.35 && Math.hypot(v.x, v.z) < 0.6 && this.supported(grain.target, y)
          : n.y >= 0.87;
        const offset = rest ? 0.004 : 0.012;
        grain.from.x = grain.target.x + n.x * offset;
        grain.from.z = grain.target.z + n.z * offset;
        grain.from.y = Math.max(0.002, y + n.y * offset);
        if (!rest) {
          // Drewno tłumi ruch wzdłuż powierzchni. W poprzek zostaje małe odbicie.
          const bounce = grain.wood ? 0.045 + 0.12 * ((grain.slot * 0.618) % 1) : 0.2;
          const push = 0.09 - (0.36 + bounce) * inward;
          const velocity = { x: 0.36 * v.x + push * n.x, y: 0.36 * vy + push * n.y, z: 0.36 * v.z + push * n.z };
          if (grain.wood && n.y > 0.65) {
            const spin = grain.slot * 2.4 + grain.target.z * 17;
            const kick = Math.min(0.35, 0.11 - 0.07 * inward);
            velocity.x += Math.cos(spin) * kick;
            velocity.z += Math.sin(spin) * kick;
          }
          grain.landed = false;
          this.falling++;
          this.relaunch(grain, { from: grain.from, velocity });
          i--;
          continue;
        }
        this.retire(grain);
        this.touch(grain);
        i--;
        continue;
      }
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

  private supported(at: Point, y: number): boolean {
    const holds = (dx: number, dz: number) => {
      const below = this.hitSurface?.({ x: at.x + dx, y: y + 0.013, z: at.z + dz }, { x: 0, y: -1, z: 0 }, 0.02);
      return below && below.normal.y > 0.62;
    };
    const across = (x: number, z: number) => holds(x, z) && holds(-x, -z);
    return !!((across(0.012, 0) && across(0, 0.006)) || (across(0, 0.012) && across(0.006, 0)));
  }

  /**
   * Płatek dotyka dopiero prawdziwej burty. Dalej niesie go tylko woda, którą płynąca kaczka rozpycha
   * piersią i która zamyka się za kuprem; przy stojącej płatki leżą tam, gdzie były.
   */
  private part(dt: number, ducks: readonly Carrier[]): void {
    this.turn = (this.turn + 1) % 4;
    const { shore } = this;
    for (const duck of ducks) {
      const { x, z } = duck.position;
      const { x: vx, z: vz } = duck.moved;
      const near = (hullReach(duck) + STIRRED) ** 2;
      const moving = Math.hypot(vx, vz) > 0.01;
      const fx = Math.sin(duck.heading), fz = Math.cos(duck.heading);
      for (const grain of this.pellets) {
        const at = grain.target;
        const dx = at.x - x, dz = at.z - z;
        if (!grain.landed || dx * dx + dz * dz > near) continue;
        shoreOf(duck, at, shore, fx, fz);
        const stirred = moving && shore.gap < STIRRED && grain.slot % 4 === this.turn; // ruch wody wystarczy liczyć co czwarty krok
        if (!stirred && shore.gap > 0.018) continue;
        // Płatki są różnej wielkości i nachodzą na siebie, więc przy burcie nie układają się w sznurek.
        const share = ((grain.slot * 37) % 101) / 100;
        const deep = 0.002 + 0.016 * share * share - shore.gap;
        let ox = 0, oz = 0;
        if (deep > 0.0005) {
          // Z kadłuba wychodzi od razu, a resztę odstępu nabiera łagodnie.
          const by = Math.max(-shore.gap, deep * Math.min(1, 5 * dt));
          ox = shore.x * by;
          oz = shore.z * by;
        }
        if (stirred) {
          const fade = Math.exp(-Math.max(0, shore.gap) / STIR_FADE) * (1 - Math.max(0, shore.gap) / STIRRED);
          const facing = vx * shore.x + vz * shore.z;
          const push = facing * (facing > 0 ? 0.9 : 0.6) * fade * 4 * dt;
          const drag = 0.15 * fade * fade * 4 * dt; // cienka warstwa wody płynie razem z kaczką
          ox += shore.x * push + vx * drag;
          oz += shore.z * push + vz * drag;
        }
        if (ox || oz) this.move(grain, { x: at.x + ox, z: at.z + oz });
      }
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
          grain.surface = null;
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
    const land = { x: from.x + velocity.x * flight, z: from.z + velocity.z * flight };
    Object.assign(grain.from, from);
    grain.velocity.x = (land.x - from.x) / flight;
    grain.velocity.y = velocity.y;
    grain.velocity.z = (land.z - from.z) / flight;
    grain.splay.x = grain.splay.z = 0;
    grain.target = land;
    grain.born = this.time;
    grain.flight = flight;
    grain.landed = false;
    this.trace(grain);
    if (!grain.surface) {
      grain.target = aim(land);
      grain.velocity.x = (grain.target.x - from.x) / flight;
      grain.velocity.z = (grain.target.z - from.z) / flight;
    }
    // Lista idzie od najstarszych.
    const i = this.pellets.indexOf(grain);
    this.pellets.splice(i, 1);
    this.pellets.push(grain);
    this.touch(grain);
  }

  /** Przysuwa pływający płatek o najwyżej `step` m w stronę `to` (woda wciągana przez dziób). */
  tug(grain: Grain, to: Point, step: number): void {
    const dx = to.x - grain.target.x;
    const dz = to.z - grain.target.z;
    const d = Math.hypot(dx, dz);
    if (!grain.alive || !grain.landed || d < 1e-4) return;
    const part = Math.min(1, step / d);
    this.move(grain, { x: grain.target.x + dx * part, z: grain.target.z + dz * part });
  }

  private move(grain: Grain, point: Point): void {
    const at = grain.target;
    const to = driftTo(at, point);
    grain.splay.x += to.x - at.x;
    grain.splay.z += to.z - at.z;
    grain.target = to;
    this.touch(grain);
  }

  remove(grain: Grain): void {
    if (!grain.alive) return;
    const i = this.pellets.indexOf(grain);
    if (i >= 0) this.pellets.splice(i, 1);
    else this.resting.splice(this.resting.indexOf(grain), 1);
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
