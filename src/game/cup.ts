// Fizyka kubka: ile w nim karmy, jak jest przechylony i ile ziaren z niego wypada. Ziaren w środku
// nie ma: jest tylko ich liczba, a z niej i z kąta wynika, gdzie leży powierzchnia.
import type { Point } from './pond.ts';

export const CAPACITY = 480;
/** Wnętrze kubka jako walec (metry); te same liczby ma model w scene/bucket.ts. */
export const CUP = { radius: 0.16, height: 0.33 };
/** Pełny kubek sięga tej części wysokości, więc stojąc prosto nie gubi ziaren. */
const LEVEL = 0.86;
export const TILT_MAX = 2.4; // rad: prawie dnem do góry
/** Płatki trzymają się siebie: zsuwają się dopiero o tyle później niż woda (rad). */
export const REPOSE = 0.3;
// Od razu szybko, żeby coś poleciało bez czekania; blisko pełnego wysypania ostrożnie.
const TILT_FAST = 2.6; // rad/s na początku przechylania
const TILT_SLOW = 0.6; // i przy końcu
/** Krótkie kliknięcie (do tylu sekund) przechyla kubek na chwilę i wysypuje parę płatków. */
const TAP_TIME = 0.25;
export const TAP = 8;
const TAP_TILT = 1.05; // tak daleko kubek się wtedy kładzie, żeby było widać, skąd lecą
const TAP_SPEED = 3.5; // rad/s
const TAP_HOLD = 0.3; // s: tyle zostaje przechylony, póki płatki widać przy krawędzi
/** Puszczony kubek stoi tym bardziej przechylony, im mniej w nim karmy (rad przy resztce). */
const REST_TILT = 1.3;
/** Przy mniejszym przechyle nic nie wypada: płatki przeleciałyby przez kubek i wyszły dnem. */
export const MIN_POUR = 0.55;
export const MAX_FLOW = 1040; // ziaren/s: cały kubek w ok. 0,5 s
/** O tyle radianów potrząsanie podbija powierzchnię przy krawędzi. */
const SHAKE_LIFT = 0.35;
const REFILL_AFTER = 0.7; // s po wyprostowaniu pustego
const REFILL_TIME = 0.7; // s

/** Średnia wysokość bryły karmy przy tylu ziarnach. */
export const depthOf = (count: number) => (count / CAPACITY) * LEVEL * CUP.height;

/**
 * Wysokość powierzchni przy wylewie, gdy jest nachylona względem dna o `slope` (tangens). Od wylewu
 * opada prosto, najniżej do dna.
 */
export function lipHeight(depth: number, slope: number): number {
  const { radius } = CUP;
  return depth >= slope * radius ? depth + slope * radius : Math.sqrt(4 * radius * slope * depth);
}

/** Kąt powierzchni, przy którym tyle ziaren sięga krawędzi. */
export function spillAngle(count: number): number {
  const { radius, height } = CUP;
  const depth = depthOf(count);
  if (depth <= 0) return Math.PI / 2;
  return Math.atan(depth >= height / 2 ? (height - depth) / radius : (height * height) / (4 * radius * depth));
}

/** Ile ziaren zostaje w kubku przy takim kącie powierzchni, gdy nikt nim nie rusza. */
export function holds(angle: number): number {
  const { radius, height } = CUP;
  if (angle <= 0) return CAPACITY;
  if (angle >= Math.PI / 2) return 0;
  const slope = Math.tan(angle);
  const depth = slope <= height / (2 * radius) ? height - slope * radius : (height * height) / (4 * radius * slope);
  return Math.min(CAPACITY, Math.floor((depth / (LEVEL * height)) * CAPACITY));
}

const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export class Cup {
  count = CAPACITY;
  tilt = 0;
  /** Ziaren na sekundę w ostatnim kroku. */
  flow = 0;
  /** 0..1: jak mocno ręka potrząsa. */
  shake = 0;
  /** Powierzchnia karmy goni rękę z opóźnieniem: nachylenie w poziomie (rad). */
  readonly slosh = { x: 0, z: 0 };
  private readonly sloshSpeed = { x: 0, z: 0 };
  private readonly usual = { x: 0, z: 0 }; // prędkość ręki bez szarpnięć
  private part = 0; // ułamek ziarna, który jeszcze nie wypadł
  private empty = 0;
  private filling = false;
  private filled = 0;
  private pressedFor = 0; // jak długo trwa naciśnięcie
  private poured = false; // czy przy nim coś już wypadło
  private tapping = false; // po kliknięciu kubek jeszcze się kładzie, płatki czekają
  private quiet = false; // po kliknięciu wraca bez dosypywania
  private hold = 0; // ile jeszcze zostaje przechylony

  /**
   * Przechył puszczonego kubka: pełny stoi prosto, z każdą porcją kładzie się mocniej, ale tak, że nic się
   * nie wysypie, także przy potrząsaniu. Pusty (i właśnie napełniany) się prostuje.
   */
  get rest(): number {
    if (this.count === 0 || this.filling) return 0;
    const safe = spillAngle(this.count) + REPOSE - SHAKE_LIFT - 0.05;
    return Math.max(0, Math.min(safe, REST_TILT * (1 - this.count / CAPACITY) - 0.1));
  }

  /**
   * `press`: 0 = puszczony, 1 = przytrzymany (rysik mocniej przyciśnięty daje więcej). `hand` to
   * prędkość kubka po wodzie (m/s). Zwraca, ile ziaren wypadło w tym kroku: dokładnie tyle ubyło.
   */
  update(dt: number, press: number, hand: Point): number {
    if (dt <= 0) return 0;
    const tapped = press === 0 && this.pressedFor > 0 && this.pressedFor <= TAP_TIME && !this.poured;
    this.pressedFor = press > 0 ? this.pressedFor + dt : 0;
    if (press === 0) this.poured = false;
    if (tapped && this.count > 0) this.tapping = this.quiet = true;
    // Przy małej ilości płatki sięgają krawędzi dopiero przy większym przechyle.
    const tapAt = this.tapping ? Math.min(TILT_MAX, Math.max(TAP_TILT, spillAngle(this.count) + REPOSE + 0.05)) : 0;
    if (press > 0 && !this.tapping) {
      this.quiet = false;
      this.hold = 0;
    }
    const speed = TILT_FAST + (TILT_SLOW - TILT_FAST) * smooth(0.8, 1.7, this.tilt);
    if (press > 0) this.tilt = Math.min(TILT_MAX, this.tilt + Math.max(speed * press, this.tapping ? TAP_SPEED : 0) * dt);
    else if (this.tapping) this.tilt = Math.min(tapAt, this.tilt + TAP_SPEED * dt);
    else if (this.hold > 0) this.hold -= dt;
    else if (this.tilt > this.rest) this.tilt = Math.max(this.rest, this.tilt - (this.quiet ? 3 : Math.max(1.2, this.tilt * 6)) * dt);
    else this.tilt = Math.min(this.rest, this.tilt + 1.5 * dt);
    if (!this.tapping && this.hold <= 0 && this.tilt <= this.rest) this.quiet = false;
    this.move(dt, hand);
    this.refill(dt, press);

    // Sypie się tyle, ile nie ma prawa leżeć przy tym kącie; bez ruchu nadmiar się kończy i sypanie ustaje.
    const surface = this.tilt - REPOSE;
    const excess = this.count - holds(surface);
    let flow = excess > 0 ? excess * (2.5 + 20 * smooth(1.2, 2.1, this.tilt)) + 24 : 0;
    // Potrząsanie przerzuca przez krawędź to, co jest blisko niej: mało przy małym przechyle, dużo przy dużym.
    if (this.shake > 0.05 && surface + SHAKE_LIFT * this.shake > spillAngle(this.count)) {
      flow += this.shake * (40 + 520 * (this.tilt / TILT_MAX) ** 2);
    }
    this.flow = this.count > 0 && this.tilt >= MIN_POUR && !this.quiet ? Math.min(MAX_FLOW, flow) : 0;
    let out = 0;
    if (this.tapping && this.tilt >= tapAt - 1e-6) {
      out = Math.min(this.count, TAP);
      this.tapping = false;
      this.hold = TAP_HOLD;
    }
    if (this.flow === 0) this.part = 0;
    else {
      this.part += this.flow * dt;
      out = Math.min(this.count, out + Math.floor(this.part));
      this.part -= Math.floor(this.part);
    }
    if (out > 0 && press > 0) this.poured = true;
    this.count -= out;
    return out;
  }

  private move(dt: number, hand: Point): void {
    // Potrząsanie to zmiany prędkości: równe przesuwanie kubka się nie liczy.
    const k = Math.min(1, dt * 6);
    this.usual.x += (hand.x - this.usual.x) * k;
    this.usual.z += (hand.z - this.usual.z) * k;
    const jolt = Math.hypot(hand.x - this.usual.x, hand.z - this.usual.z);
    const shake = Math.min(1, Math.max(0, (jolt - 0.2) / 0.8));
    this.shake += (shake - this.shake) * Math.min(1, dt * (shake > this.shake ? 14 : 4));
    for (const axis of ['x', 'z'] as const) {
      const wanted = Math.max(-0.35, Math.min(0.35, -hand[axis] * 0.12));
      this.sloshSpeed[axis] += ((wanted - this.slosh[axis]) * 90 - this.sloshSpeed[axis] * 7) * dt;
      this.slosh[axis] += this.sloshSpeed[axis] * dt;
    }
  }

  /** Pusty kubek po wyprostowaniu sam się napełnia. */
  private refill(dt: number, press: number): void {
    const upright = press === 0 && this.tilt < 0.2;
    this.empty = this.count === 0 && upright ? this.empty + dt : 0;
    if (this.empty >= REFILL_AFTER) this.filling = true;
    if (!this.filling || !upright) return;
    this.filled += (CAPACITY / REFILL_TIME) * dt;
    this.count = Math.min(CAPACITY, this.count + Math.floor(this.filled));
    this.filled %= 1;
    if (this.count === CAPACITY) this.filling = false;
  }
}
