// Stado: o każdą kępkę ściga się do trzech najbliższych kaczek (która pierwsza, ta lepsza), reszta się przygląda.
import { Curiosity } from './curiosity.ts';
import { DuckBrain } from './duck-brain.ts';
import type { Food, Grain } from './food.ts';
import type { Point } from './pond.ts';

export const MIN_DISTANCE = 0.87;
const CLUSTER = 0.35;
const RIVALS = 3; // tyle kaczek naraz sięga po tę samą kępkę; więcej się wokół niej nie zmieści
const ELBOW = 0.92; // rywalki przy tej samej kępce odsuwają się dopiero z tak bliska (× MIN_DISTANCE)
const TOUCH = 0.68; // m: bliżej kadłuby by się przenikały, więc odsuwają się obie, także przy jedzeniu
const LOOK_AHEAD = 0.8; // na tyle sekund naprzód
const PUSH = 0.9; // prędkość rozchodzenia się przy pełnym nałożeniu, m/s
const STARTS: Point[] = [
  { x: -1.6, z: -1.1 }, { x: 0, z: -1.7 }, { x: 1.7, z: -0.8 }, { x: -1.1, z: 0.3 }, { x: 0.9, z: 0.4 }, { x: 0.1, z: -0.5 },
];

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);

export class Flock {
  /** Kaczki na wodzie; liczbę zmienia rodzic. */
  ducks: DuckBrain[];
  private readonly all: DuckBrain[];
  private readonly curiosity: Curiosity;

  constructor(random: () => number = Math.random) {
    this.all = STARTS.map((start) => {
      const duck = new DuckBrain(start, random);
      duck.heading = random() * Math.PI * 2;
      // Nie wszystkie reagują w tej samej chwili; rezerwująca reaguje najszybciej.
      duck.noticeTime = 0.1 + random() * 0.35;
      return duck;
    });
    this.ducks = this.all;
    this.curiosity = new Curiosity(this.all, random);
  }

  setCount(count: number): void {
    this.ducks = this.all.slice(0, Math.max(1, count));
    for (const duck of this.all) duck.claim = null;
  }

  get eaten(): number {
    return this.ducks.reduce((sum, d) => sum + d.eaten, 0);
  }

  /** `bucket` to miejsce na wodzie, nad którym ktoś trzyma wiaderko. */
  update(dt: number, food: Food, bucket: Point | null = null): void {
    this.curiosity.update(dt, this.ducks, bucket, food.pellets.length > 0);
    this.assign(food);
    for (const duck of this.ducks) duck.watching = !duck.claim;
    for (const duck of this.ducks) duck.update(dt, food);
    this.separate(dt);
  }

  private assign(food: Food): void {
    for (const duck of this.ducks) {
      if (duck.claim && (!duck.claim.alive || !food.open(duck.claim, duck))) duck.claim = null;
    }
    // Zachłannie od najkrótszej drogi: najbliższa wolna kaczka rusza po ziarno. Bez tworzenia tablic,
    // bo ziaren bywa kilkaset.
    for (;;) {
      let hungry: DuckBrain | null = null;
      let best: Grain | null = null;
      let shortest = Infinity;
      for (const duck of this.ducks) {
        if (duck.claim) continue;
        for (const grain of food.pellets) {
          if (!food.open(grain, duck)) continue;
          const d = distance(duck.position, grain.target);
          if (d >= shortest || this.taken(grain)) continue;
          [hungry, best, shortest] = [duck, grain, d];
        }
      }
      if (!hungry) return;
      hungry.claim = best;
    }
  }

  private taken(grain: Grain): boolean {
    let rivals = 0;
    for (const d of this.ducks) if (d.claim && distance(d.claim.target, grain.target) < CLUSTER) rivals++;
    return rivals >= RIVALS;
  }

  /**
   * Kaczki omijają się zawczasu i miękko: liczy się położenie za chwilę, odsuwanie zaczyna się przed
   * zetknięciem i narasta płynnie (bez skokowych popchnięć, od których kołysały się na boki).
   */
  private separate(dt: number): void {
    const weight = (d: DuckBrain) => (d.state === 'eat' ? 0 : d.claim || d.state === 'skim' ? 0.3 : 1);
    const ahead = (d: DuckBrain): Point => ({
      x: d.position.x + Math.sin(d.heading) * d.speed * LOOK_AHEAD,
      z: d.position.z + Math.cos(d.heading) * d.speed * LOOK_AHEAD,
    });
    const wanted = this.ducks.map(() => ({ x: 0, z: 0 }));
    for (let i = 0; i < this.ducks.length; i++) {
      for (let j = i + 1; j < this.ducks.length; j++) {
        const a = this.ducks[i];
        const b = this.ducks[j];
        let wa = weight(a);
        let wb = weight(b);
        // Do tej samej kępki pierwszeństwo ma bliższa: jej nikt nie odpycha, więc nie zagrodzą sobie drogi nawzajem.
        const race = !!a.claim && !!b.claim && distance(a.claim.target, b.claim.target) < CLUSTER;
        if (race && wa && wb) {
          if (distance(a.position, a.claim!.target) <= distance(b.position, b.claim!.target)) wa = 0;
          else wb = 0;
        }
        const gap = distance(a.position, b.position);
        if (gap < TOUCH) { wa = Math.max(wa, 0.3); wb = Math.max(wb, 0.3); }
        const total = wa + wb;
        const soon = ahead(a);
        const then = ahead(b);
        const near = race ? gap : Math.min(gap, distance(soon, then));
        const range = MIN_DISTANCE * (race ? ELBOW : 1.25);
        if (near >= range || total === 0) continue;
        const nx = gap > 0.001 ? (b.position.x - a.position.x) / gap : 1;
        const nz = gap > 0.001 ? (b.position.z - a.position.z) / gap : 0;
        const push = ((range - near) / range + Math.max(0, TOUCH - gap) * 4) * PUSH;
        const pa = (push * wa) / total;
        const pb = (push * wb) / total;
        wanted[i]!.x -= nx * pa;
        wanted[i]!.z -= nz * pa;
        wanted[j]!.x += nx * pb;
        wanted[j]!.z += nz * pb;
      }
    }
    const ease = Math.min(1, dt * 4);
    this.ducks.forEach((duck, i) => {
      const drift = duck.drift;
      drift.x += (wanted[i]!.x - drift.x) * ease;
      drift.z += (wanted[i]!.z - drift.z) * ease;
      if (Math.hypot(drift.x, drift.z) < 0.01) return;
      duck.shove({ x: duck.position.x + drift.x * dt, z: duck.position.z + drift.z * dt });
    });
  }
}
