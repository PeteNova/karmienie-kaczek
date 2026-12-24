import { aim, type Point } from './pond.ts';

export const MAX_PELLETS = 60;
export const GRAVITY = 9.81;
const SINK_AFTER = 40;

export interface Vec3 { x: number; y: number; z: number }

export interface Pellet {
  target: Point;
  from: Vec3;
  /** Prędkość początkowa; razem z grawitacją wyznacza cały lot. */
  velocity: Vec3;
  /** Czas lotu do wody w sekundach. */
  flight: number;
  age: number;
  landed: boolean;
}

export class Food {
  pellets: Pellet[] = [];
  private readonly random: () => number;

  constructor(random: () => number = Math.random) {
    this.random = random;
  }

  /**
   * Jedyna akcja gry: rzuć karmę na staw. `hand` to prędkość ręki po wodzie: im gwałtowniejszy
   * ruch, tym więcej ziarna wylatuje, leci dalej w tym kierunku i rozsypuje się szerzej.
   */
  throwFood(place: Point, amount: number, from?: Vec3, hand: Point = { x: 0, z: 0 }): void {
    const center = aim(place);
    const speed = Math.min(5, Math.hypot(hand.x, hand.z));
    const carry = speed > 0 ? speed / Math.hypot(hand.x, hand.z) : 0;
    const count = Math.max(1, Math.min(8, Math.round(amount * (1 + 0.4 * speed))));
    const start = from ?? { x: center.x * 0.4, y: 1.3, z: 3.2 };
    for (let i = 0; i < count; i++) {
      const spread = i === 0 && speed === 0 ? 0 : 0.16 + 0.11 * speed;
      const angle = this.random() * Math.PI * 2;
      const radius = spread * Math.sqrt(this.random());
      // Szybka ręka także lekko podrzuca.
      const up = speed * 0.3 * this.random() - 0.15;
      const flight = (up + Math.sqrt(up * up + 2 * GRAVITY * start.y)) / GRAVITY;
      const target = aim({
        x: center.x + Math.cos(angle) * radius + hand.x * carry * 0.22,
        z: center.z + Math.sin(angle) * radius + hand.z * carry * 0.22,
      });
      this.pellets.push({
        target,
        from: start,
        velocity: { x: (target.x - start.x) / flight, y: up, z: (target.z - start.z) / flight },
        flight,
        // Z wiaderka pierwsze płatki lecą, gdy zdąży się przechylić.
        age: -i * 0.035 - (from ? 0.1 : 0),
        landed: false,
      });
    }
    if (this.pellets.length > MAX_PELLETS) this.pellets.splice(0, this.pellets.length - MAX_PELLETS);
  }

  update(dt: number, onSplash: (p: Point) => void): void {
    for (const p of this.pellets) {
      p.age += dt;
      if (!p.landed && p.age >= p.flight) {
        p.landed = true;
        onSplash(p.target);
      }
    }
    this.pellets = this.pellets.filter((p) => p.age < SINK_AFTER);
  }

  remove(pellet: Pellet): void {
    const i = this.pellets.indexOf(pellet);
    if (i >= 0) this.pellets.splice(i, 1);
  }
}
