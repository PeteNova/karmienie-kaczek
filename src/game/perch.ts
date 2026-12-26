// Płatki na kaczce: leżą na piórach, zsuwają się ze stromizn i przy szarpnięciach, spadają. Sama fizyka.
// Układ kaczki: u w bok (w jej lewo), v do przodu, wysokość liczona od tafli.
import type { Outline } from './bump.ts';
import type { Point } from './pond.ts';

const G = 9.81;
/** Tarcie płatka o pióra: leży do nachylenia ok. 35 stopni; sunąc, hamuje trochę słabiej. */
const GRIP = 0.7;
const SLIDE = 0.55;
/** Stromiej niż tyle nie ma już grzbietu, tylko bok. */
const CLIFF = 1.8;
/** O tyle nad powierzchnią modelu leży płatek, żeby pióra go nie zasłaniały. */
const REST = 0.008;
const HEAD = 0.075; // promień głowy, od której płatek się odbija

export interface Spot { x: number; y: number; z: number }

/** Kształt grzbietu widziany z góry: siatka wysokości; -Infinity tam, gdzie obok jest już woda. */
export class Back {
  readonly u0: number;
  readonly v0: number;
  readonly cell: number;
  readonly cols: number;
  readonly rows: number;
  readonly heights: Float32Array;

  constructor(u0: number, v0: number, cell: number, cols: number, rows: number, heights: Float32Array) {
    this.u0 = u0;
    this.v0 = v0;
    this.cell = cell;
    this.cols = cols;
    this.rows = rows;
    this.heights = heights;
  }

  private at(i: number, j: number): number {
    return i < 0 || j < 0 || i >= this.cols || j >= this.rows ? -Infinity : this.heights[j * this.cols + i]!;
  }

  height(u: number, v: number): number {
    const x = (u - this.u0) / this.cell;
    const y = (v - this.v0) / this.cell;
    const i = Math.floor(x);
    const j = Math.floor(y);
    const fx = x - i;
    const fy = y - j;
    const a = this.at(i, j);
    const b = this.at(i + 1, j);
    const c = this.at(i, j + 1);
    const d = this.at(i + 1, j + 1);
    // Na brzegu siatki liczy się najbliższy punkt: dalej od niego nie ma już nic.
    if (!Number.isFinite(a + b + c + d)) return this.at(Math.round(x), Math.round(y));
    return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
  }

  /** Nachylenie (wzrost wysokości na metr) w obu kierunkach; za krawędzią jest przepaść. */
  slope(u: number, v: number): { u: number; v: number } {
    const e = this.cell;
    const h = this.height(u, v);
    const along = (less: number, more: number) => {
      if (Number.isFinite(less) && Number.isFinite(more)) return (more - less) / (2 * e);
      if (Number.isFinite(more)) return CLIFF;
      return Number.isFinite(less) ? -CLIFF : 0;
    };
    if (!Number.isFinite(h)) return { u: 0, v: 0 };
    return { u: along(this.height(u - e, v), this.height(u + e, v)), v: along(this.height(u, v - e), this.height(u, v + e)) };
  }
}

/** To, co fizyka musi wiedzieć o kaczce. */
export interface Carrier {
  position: Point;
  heading: number;
  speed: number;
  spin: number;
  /** Jak naprawdę się przesuwa (m/s), razem ze spychaniem przez inne. */
  moved: Point;
  back: Back | null;
  /** Obrys na linii wody, ustawia widok. */
  outline: Outline | null;
  /** Na ile kadłub wyszedł z wody (0..1). */
  lift: number;
  /** Przechył całej kaczki (rad), ustawia widok. */
  tilt: { pitch: number; roll: number };
  /** Otrzepuje się, macha skrzydłami albo czyści pióra. */
  gesture: 'shake' | 'flap' | 'preen' | null;
  /** Sekundy nurkowania. */
  tipping: number;
  /** Środek głowy w świecie, ustawia widok. */
  head: Spot | null;
  /** Płatków zjedzonych. */
  eaten: number;
}

export interface Perch {
  on: Carrier;
  u: number;
  v: number;
  /** Prędkość zsuwania w układzie kaczki. */
  du: number;
  dv: number;
  /** Prędkość kaczki w poprzednim kroku: z różnicy wychodzi szarpnięcie. */
  speed: number;
  /** Jak mocno ten płatek trzyma się piór (ok. 1). */
  grip: number;
  /** Nachylenie pod płatkiem w świecie: tak się na nim układa. */
  lean: Point;
}

export interface Launch { from: Spot; velocity: Spot }

const toLocal = (duck: Carrier, x: number, z: number) => {
  const c = Math.cos(duck.heading);
  const s = Math.sin(duck.heading);
  const dx = x - duck.position.x;
  const dz = z - duck.position.z;
  return { u: dx * c - dz * s, v: dx * s + dz * c };
};

const turned = (duck: Carrier, u: number, v: number): Point => {
  const c = Math.cos(duck.heading);
  const s = Math.sin(duck.heading);
  return { x: u * c + v * s, z: -u * s + v * c };
};

/** Gdzie w świecie leży płatek i jak jest pochylony. */
export function place(perch: Perch, out: Spot): void {
  const { on, u, v } = perch;
  const back = on.back!;
  const h = back.height(u, v) + REST;
  const { pitch, roll } = on.tilt;
  const at = turned(on, u - h * roll, v + h * pitch);
  out.x = on.position.x + at.x;
  out.y = h + u * roll - v * pitch;
  out.z = on.position.z + at.z;
  const slope = back.slope(u, v);
  const lean = turned(on, Math.max(-1.5, Math.min(1.5, slope.u + roll)), Math.max(-1.5, Math.min(1.5, slope.v - pitch)));
  perch.lean.x = lean.x;
  perch.lean.z = lean.z;
}

/** Płatek spada z grzbietu: dostaje prędkość kaczki, zsuwania i ewentualny rzut. */
function launch(perch: Perch, at: Spot, kick: number, random: () => number): Launch {
  const { on, du, dv } = perch;
  const slide = turned(on, du, dv + on.speed);
  const a = random() * Math.PI * 2;
  const out = kick * (0.5 + random());
  return {
    from: { x: at.x, y: Math.max(0.01, at.y), z: at.z },
    velocity: { x: slide.x + Math.cos(a) * out, y: kick * (0.8 + random()), z: slide.z + Math.sin(a) * out },
  };
}

/** Otrzepująca się kaczka zsypuje płatki na boki, lekkim rzutem tuż poza własny grzbiet. */
function fling(perch: Perch, at: Spot, random: () => number): Launch {
  const side = Math.abs(perch.u) > 0.02 ? Math.sign(perch.u) : random() < 0.5 ? -1 : 1;
  const away = turned(perch.on, side * (0.6 + random() * 0.5), (random() - 0.5) * 0.7);
  return {
    from: { x: at.x, y: Math.max(0.01, at.y), z: at.z },
    velocity: { x: away.x * 0.6, y: 0.35 + random() * 0.25, z: away.z * 0.6 },
  };
}

/**
 * Jeden krok płatka na grzbiecie. Zwraca rzut, gdy płatek spada, 'eaten', gdy kaczka go wydłubie z piór,
 * a inaczej null (leży albo sunie dalej).
 * `at` dostaje jego miejsce w świecie.
 */
export function ride(perch: Perch, dt: number, at: Spot, random: () => number): Launch | 'eaten' | null {
  const { on } = perch;
  const back = on.back!;
  place(perch, at);
  if (on.tipping > 0) return launch(perch, at, 0.1, random);
  // Machanie skrzydłami strąca prawie wszystko; lekkie otrząśnięcie zrzuca luźniejsze płatki, część może zostać.
  if (on.gesture === 'flap' && random() < 1 - Math.exp(-5.5 * dt)) return fling(perch, at, random);
  if (on.gesture === 'shake') {
    const loose = Math.max(0.18, 1.35 - perch.grip) + Math.abs(perch.u) * 3;
    if (random() < 1 - Math.exp(-1.15 * loose * dt)) return fling(perch, at, random);
  }
  // Czyszcząc pióra, sięga dziobem po płatki na swoim grzbiecie.
  if (on.gesture === 'preen' && random() < 1 - Math.exp(-1.5 * dt)) return 'eaten';

  const slope = back.slope(perch.u, perch.v);
  const gu = slope.u + on.tilt.roll;
  const gv = slope.v - on.tilt.pitch;
  const steep = Math.hypot(gu, gv);
  if (steep >= CLIFF) return launch(perch, at, 0, random);
  // Ciężar ciągnie w dół stoku, a ruszanie, hamowanie i skręt szarpią płatkiem w przeciwną stronę.
  const push = Math.max(-4, Math.min(4, (on.speed - perch.speed) / Math.max(dt, 1e-3)));
  perch.speed = on.speed;
  const cos = 1 / Math.sqrt(1 + steep * steep);
  const au = -G * gu * cos * cos - on.speed * on.spin;
  const av = -G * gv * cos * cos - push;
  const pull = Math.hypot(au, av);
  const moving = Math.hypot(perch.du, perch.dv);
  // Płatek trzyma się, póki tangens nachylenia nie przekroczy tarcia (tu w rzucie z góry, stąd cos dwa razy).
  if (moving < 0.005 && pull <= GRIP * perch.grip * G * cos * cos) {
    perch.du = perch.dv = 0;
    return null;
  }
  const brake = SLIDE * perch.grip * G * cos * cos * dt;
  let du = perch.du + au * dt;
  let dv = perch.dv + av * dt;
  const speed = Math.hypot(du, dv);
  const kept = speed > brake ? (speed - brake) / speed : 0;
  du *= kept;
  dv *= kept;
  perch.du = du;
  perch.dv = dv;
  perch.u += du * dt;
  perch.v += dv * dt;
  const h = back.height(perch.u, perch.v);
  if (!Number.isFinite(h) || h < 0.01) {
    // Zsunął się za krawędź: rusza z ostatniego miejsca na grzbiecie.
    return launch(perch, at, 0, random);
  }
  place(perch, at);
  return null;
}

/**
 * Czy płatek, który w tym kroku przeleciał od `was` do `now`, trafił w kaczkę. Zwraca miejsce na grzbiecie
 * albo rzut po odbiciu od głowy.
 */
export function hit(duck: Carrier, was: Spot, now: Spot, velocity: Spot, grip: number): Perch | Launch | null {
  // Z otrzepującej się kaczki nic nie da się złapać na pióra.
  if (!duck.back || duck.gesture === 'shake' || duck.gesture === 'flap' || Math.hypot(now.x - duck.position.x, now.z - duck.position.z) > 0.7) return null;
  const head = duck.head;
  if (head) {
    const x = now.x - head.x;
    const y = now.y - head.y;
    const z = now.z - head.z;
    const d = Math.hypot(x, y, z);
    if (d < HEAD && velocity.y < 0) {
      const out = 0.5 / Math.max(d, 0.001);
      return { from: { x: now.x, y: now.y, z: now.z }, velocity: { x: x * out, y: 0.25, z: z * out } };
    }
  }
  if (duck.tipping > 0) return null;
  const { u, v } = toLocal(duck, now.x, now.z);
  const h = duck.back.height(u, v);
  if (!Number.isFinite(h) || h < 0.01) return null;
  const top = h + u * duck.tilt.roll - v * duck.tilt.pitch + REST;
  if (now.y > top || was.y <= top + 0.001) return null;
  // Pióra tłumią uderzenie: z rozpędu zostaje niewielka część.
  const fly = toLocal(duck, duck.position.x + velocity.x, duck.position.z + velocity.z);
  return { on: duck, u, v, du: fly.u * 0.15, dv: (fly.v - duck.speed) * 0.15, speed: duck.speed, grip, lean: { x: 0, z: 0 } };
}
