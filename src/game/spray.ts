// Krople wody w powietrzu: lecą po łuku, opór powietrza hamuje drobne mocniej, a po powrocie na taflę znikają
// i zostawiają małe kręgi. Same liczby; wygląd jest w scene/spray.ts.

export const DROPS = 420;
const GRAVITY = 9.81;

export interface Spot { x: number; y: number; z: number }

export class Spray {
  readonly at = new Float32Array(DROPS * 3);
  readonly velocity = new Float32Array(DROPS * 3);
  /** Promień kropli (m); 0 = wolne miejsce. */
  readonly size = new Float32Array(DROPS);
  private next = 0;
  private readonly random: () => number;

  constructor(random: () => number = Math.random) {
    this.random = random;
  }

  /** Rozbryzg `count` kropli z miejsca `from`; `push`: prędkość tego, co uderzyło (m/s), `wild`: jak bardzo się rozlatują. */
  burst(from: Spot, count: number, push: Spot, wild: number, spread = 0.02): void {
    const r = () => this.random() * 2 - 1;
    for (let n = 0; n < count; n++) {
      const i = this.next;
      this.next = (this.next + 1) % DROPS;
      // Dużo drobnych, mało grubych; drobne lecą najszybciej.
      const fine = this.random() ** 2.2;
      this.size[i] = 0.0022 + 0.0058 * fine;
      const quick = 1.15 - 0.5 * fine;
      this.at.set([from.x + r() * spread, Math.max(0.004, from.y + r() * spread * 0.5), from.z + r() * spread], i * 3);
      this.velocity.set([(push.x + r() * wild) * quick, Math.max(0, push.y + (0.35 + 0.65 * this.random()) * wild) * quick, (push.z + r() * wild) * quick], i * 3);
    }
  }

  /** Krople odrywające się od mokrych piór: spadają bez rozpędu. */
  drip(from: Spot, spread: number): void {
    this.burst(from, 1, { x: 0, y: -0.2, z: 0 }, 0.08, spread);
  }

  get flying(): number {
    return this.size.reduce((n, size) => n + (size > 0 ? 1 : 0), 0);
  }

  update(dt: number, onLand: (at: { x: number; z: number }, size: number) => void): void {
    for (let i = 0; i < DROPS; i++) {
      const size = this.size[i]!;
      if (size <= 0) continue;
      const slow = Math.exp((-0.004 / size) * dt);
      const k = i * 3;
      this.velocity[k] = this.velocity[k]! * slow;
      this.velocity[k + 1] = this.velocity[k + 1]! * slow - GRAVITY * dt;
      this.velocity[k + 2] = this.velocity[k + 2]! * slow;
      for (let a = 0; a < 3; a++) this.at[k + a] = this.at[k + a]! + this.velocity[k + a]! * dt;
      if (this.at[k + 1]! > 0) continue;
      this.size[i] = 0;
      onLand({ x: this.at[k]!, z: this.at[k + 2]! }, size);
    }
  }
}
