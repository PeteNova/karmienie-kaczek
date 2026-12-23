// Zachowanie kaczki: pływanie -> zauważenie -> podpłynięcie -> jedzenie -> radość.
import type { Food, Pellet } from './food.ts';
import { clampToPond, POND, type Point } from './pond.ts';

export type DuckState = 'swim' | 'notice' | 'approach' | 'eat' | 'happy';

const BILL_REACH = 0.56;
/** Z tej odległości przygląda się kaczka, której ziarno zajęła inna. */
const WATCH_DISTANCE = 1.35;
const EAT_TIME = 0.6;
const HAPPY_TIME = 0.9;

export class DuckBrain {
  state: DuckState = 'swim';
  stateTime = 0;
  position: Point;
  heading = 0.6; // obrót wokół Y; 0 = przodem do kamery (+Z)
  speed = 0;
  eaten = 0;
  noticeTime = 0.15;
  /** Ziarno przydzielone przez stado; samotna kaczka bierze najbliższe. */
  claim: Pellet | null = null;
  /** Ustawiane przez stado: ta kaczka tylko się przygląda. */
  watching = false;
  private wander: Point;
  private food: Pellet | null = null;
  private readonly random: () => number;

  constructor(start: Point = { x: -0.8, z: -0.7 }, random: () => number = Math.random) {
    this.position = { ...start };
    this.wander = { ...start };
    this.random = random;
  }

  private set(state: DuckState): void {
    this.state = state;
    this.stateTime = 0;
  }

  private nearest(food: Food): Pellet | null {
    if (this.claim && food.pellets.includes(this.claim)) return this.claim;
    let best: Pellet | null = null;
    let bestDistance = Infinity;
    for (const p of food.pellets) {
      const d = Math.hypot(p.target.x - this.position.x, p.target.z - this.position.z);
      if (d < bestDistance) [best, bestDistance] = [p, d];
    }
    return best;
  }

  update(dt: number, food: Food): void {
    this.stateTime += dt;
    if (this.food && !food.pellets.includes(this.food)) this.food = null;

    if (this.state === 'swim' && food.pellets.length > 0) this.set('notice');

    switch (this.state) {
      case 'swim': {
        if (Math.hypot(this.wander.x - this.position.x, this.wander.z - this.position.z) < 0.25) {
          const a = this.random() * Math.PI * 2;
          const r = Math.sqrt(this.random()) * 0.6;
          this.wander = { x: POND.cx + Math.cos(a) * POND.rx * r, z: POND.cz + Math.sin(a) * POND.rz * r };
        }
        this.steer(this.wander, dt, 0.22);
        break;
      }
      case 'notice': {
        this.food = this.nearest(food);
        if (!this.food) { this.set('swim'); break; }
        this.turnTowards(this.food.target, dt, 8);
        if (this.stateTime >= this.noticeTime) this.set('approach');
        break;
      }
      case 'approach': {
        this.food = this.nearest(food);
        if (!this.food) { this.set('swim'); break; }
        const t = this.food.target;
        const distance = Math.hypot(t.x - this.position.x, t.z - this.position.z);
        const aligned = this.turnTowards(t, dt, 5);
        const reach = this.watching ? WATCH_DISTANCE : BILL_REACH;
        if (!this.watching && distance <= reach && this.food.landed) { this.set('eat'); break; }
        // Kaczka nie krąży wokół bliskiego ziarna: najpierw się obraca, potem płynie.
        this.speed = distance > reach * 0.8 && (aligned || distance > 0.6) ? Math.min(1.2, 0.3 + distance) : 0;
        this.move(dt);
        break;
      }
      case 'eat': {
        this.speed = 0;
        if (this.stateTime < EAT_TIME / 2) break;
        if (this.food) {
          // Zjada całą kępkę w zasięgu dzioba.
          const near = food.pellets.filter((p) => p.landed &&
            Math.hypot(p.target.x - this.food!.target.x, p.target.z - this.food!.target.z) < 0.22);
          for (const p of near) food.remove(p);
          this.eaten += near.length;
          this.food = null;
        }
        if (this.stateTime >= EAT_TIME) this.set(food.pellets.length ? 'notice' : 'happy');
        break;
      }
      case 'happy': {
        this.speed = 0;
        if (food.pellets.length) this.set('notice');
        else if (this.stateTime >= HAPPY_TIME) this.set('swim');
        break;
      }
    }
  }

  private turnTowards(target: Point, dt: number, rate: number): boolean {
    const wanted = Math.atan2(target.x - this.position.x, target.z - this.position.z);
    const diff = Math.atan2(Math.sin(wanted - this.heading), Math.cos(wanted - this.heading));
    this.heading += diff * Math.min(1, rate * dt);
    return Math.abs(diff) < 0.5;
  }

  private steer(target: Point, dt: number, speed: number): void {
    this.turnTowards(target, dt, 1.2);
    this.speed = speed;
    this.move(dt);
  }

  private move(dt: number): void {
    this.position = clampToPond({
      x: this.position.x + Math.sin(this.heading) * this.speed * dt,
      z: this.position.z + Math.cos(this.heading) * this.speed * dt,
    }, 0.55);
  }
}
