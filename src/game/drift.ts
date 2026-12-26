// Ruch rzeczy pływających: niesie je wiatr, woda trzyma je przy brzegu (`home`), popycha czoło kręgu na wodzie i rozsuwa kadłub kaczki,
// a opór wody szybko je wyhamowuje. Płaszczyzna XZ; `places[i * 4]` i `[i * 4 + 1]` to położenie.
import type { Point } from './pond.ts';

const RING_SPEED = 0.55; // m/s, jak w symulacji fal
const RING_WIDTH = 0.12;
const RING_LIFE = 3;
const HULL = 0.34;
const DRAG = 1.4; // 1/s
const SHORE = 0.25; // 1/s²: jak mocno woda odprowadza liść z powrotem do brzegu

export interface Swimmer { position: Point; heading: number; speed: number }

export class Drift {
  readonly velocity: Float32Array;
  private rings: { x: number; z: number; strength: number; age: number }[] = [];

  constructor(count: number) {
    this.velocity = new Float32Array(count * 2);
  }

  ripple(p: Point, strength: number): void {
    this.rings.push({ x: p.x, z: p.z, strength, age: 0 });
    if (this.rings.length > 24) this.rings.shift();
  }

  update(dt: number, places: Float32Array, bodies: readonly number[], ducks: readonly Swimmer[], wind: Point | ((x: number, z: number) => Point), home?: Float32Array): void {
    for (const ring of this.rings) ring.age += dt;
    this.rings = this.rings.filter((r) => r.age < RING_LIFE);
    const slow = Math.exp(-DRAG * dt);
    const v = this.velocity;
    for (const i of bodies) {
      let x = places[i * 4]!;
      let z = places[i * 4 + 1]!;
      // Do prędkości wiatru liść dochodzi stopniowo.
      const flow = typeof wind === 'function' ? wind(x, z) : wind;
      let vx = flow.x + (v[i * 2]! - flow.x) * slow;
      let vz = flow.z + (v[i * 2 + 1]! - flow.z) * slow;
      if (home) {
        vx += (home[i * 2]! - x) * SHORE * dt;
        vz += (home[i * 2 + 1]! - z) * SHORE * dt;
      }
      for (const ring of this.rings) {
        const dx = x - ring.x;
        const dz = z - ring.z;
        const d = Math.hypot(dx, dz);
        const off = Math.abs(d - ring.age * RING_SPEED);
        if (off >= RING_WIDTH || d < 0.001) continue;
        // Krąg słabnie z promieniem i z czasem.
        const push = (ring.strength * 0.6 * (1 - off / RING_WIDTH) * (1 - ring.age / RING_LIFE) * dt) / (0.3 + d);
        vx += (dx / d) * push;
        vz += (dz / d) * push;
      }
      for (const duck of ducks) {
        const dx = x - duck.position.x;
        const dz = z - duck.position.z;
        const d = Math.hypot(dx, dz);
        if (d >= HULL || d < 0.001) continue;
        // Nie wpływa pod kadłub i zabiera część prędkości kaczki.
        x += (dx / d) * (HULL - d);
        z += (dz / d) * (HULL - d);
        vx += (Math.sin(duck.heading) * duck.speed * 0.5 - vx) * Math.min(1, dt * 4) + (dx / d) * duck.speed * dt;
        vz += (Math.cos(duck.heading) * duck.speed * 0.5 - vz) * Math.min(1, dt * 4) + (dz / d) * duck.speed * dt;
      }
      v[i * 2] = vx;
      v[i * 2 + 1] = vz;
      places[i * 4] = x + vx * dt;
      places[i * 4 + 1] = z + vz * dt;
    }
  }
}
