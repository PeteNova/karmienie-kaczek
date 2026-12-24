import { clampToPond, type Point } from './pond.ts';

export const MAX_PELLETS = 60;
export const FLIGHT_TIME = 0.45;
const SINK_AFTER = 40;

export interface Pellet {
  target: Point;
  from: { x: number; y: number; z: number };
  age: number;
  landed: boolean;
}

export class Food {
  pellets: Pellet[] = [];
  private readonly random: () => number;

  constructor(random: () => number = Math.random) {
    this.random = random;
  }

  /** Jedyna akcja gry: rzuć karmę na staw. */
  throwFood(place: Point, amount: number, from?: Pellet['from']): void {
    const center = clampToPond(place);
    const count = Math.max(1, Math.min(8, Math.round(amount)));
    for (let i = 0; i < count; i++) {
      const spread = i === 0 ? 0 : 0.18;
      this.pellets.push({
        target: clampToPond({
          x: center.x + (this.random() - 0.5) * spread * 2,
          z: center.z + (this.random() - 0.5) * spread * 2,
        }),
        from: from ?? { x: center.x * 0.4, y: 1.3, z: 3.2 },
        age: -i * 0.035,
        landed: false,
      });
    }
    if (this.pellets.length > MAX_PELLETS) this.pellets.splice(0, this.pellets.length - MAX_PELLETS);
  }

  update(dt: number, onSplash: (p: Point) => void): void {
    for (const p of this.pellets) {
      p.age += dt;
      if (!p.landed && p.age >= FLIGHT_TIME) {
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
