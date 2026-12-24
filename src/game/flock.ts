// Stado: każde ziarno (kępkę) „rezerwuje” jedna kaczka, reszta się przygląda; kaczki się rozpychają.
import { Curiosity } from './curiosity.ts';
import { DuckBrain } from './duck-brain.ts';
import type { Food, Pellet } from './food.ts';
import type { Point } from './pond.ts';

export const MIN_DISTANCE = 0.87;
const CLUSTER = 0.25;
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
      if (duck.claim && !food.pellets.includes(duck.claim)) duck.claim = null;
    }
    const claimed = this.ducks.flatMap((d) => (d.claim ? [d.claim] : []));
    const taken = (p: Pellet) => claimed.some((c) => distance(c.target, p.target) < CLUSTER);
    // Zachłannie od najkrótszej drogi: najbliższa wolna kaczka dostaje ziarno.
    const pairs = this.ducks
      .filter((d) => !d.claim)
      .flatMap((duck) => food.pellets.map((pellet) => ({ duck, pellet, d: distance(duck.position, pellet.target) })))
      .sort((a, b) => a.d - b.d);
    for (const { duck, pellet } of pairs) {
      if (duck.claim || taken(pellet)) continue;
      duck.claim = pellet;
      claimed.push(pellet);
    }
  }

  private separate(dt: number): void {
    const weight = (d: DuckBrain) => (d.state === 'eat' ? 0 : d.claim ? 0.3 : 1);
    for (let i = 0; i < this.ducks.length; i++) {
      for (let j = i + 1; j < this.ducks.length; j++) {
        const a = this.ducks[i];
        const b = this.ducks[j];
        const d = distance(a.position, b.position);
        const total = weight(a) + weight(b);
        if (d >= MIN_DISTANCE || total === 0) continue;
        const nx = d > 0.001 ? (b.position.x - a.position.x) / d : 1;
        const nz = d > 0.001 ? (b.position.z - a.position.z) / d : 0;
        const push = (MIN_DISTANCE - d) * Math.min(1, dt * 6);
        const pa = (push * weight(a)) / total;
        const pb = (push * weight(b)) / total;
        a.shove({ x: a.position.x - nx * pa, z: a.position.z - nz * pa });
        b.shove({ x: b.position.x + nx * pb, z: b.position.z + nz * pb });
      }
    }
  }
}
