// Zachowanie kaczki: pływanie (czasem zaciekawienie wiaderkiem) -> zauważenie -> podpłynięcie -> jedzenie -> radość.
import type { Food, Pellet } from './food.ts';
import { POND, swimmable, type Point } from './pond.ts';

export type DuckState = 'swim' | 'curious' | 'notice' | 'approach' | 'eat' | 'happy';

const BILL_REACH = 0.56;
/** Z tej odległości przygląda się kaczka, której ziarno zajęła inna. */
const WATCH_DISTANCE = 1.35;
const EAT_TIME = 0.6;
const HAPPY_TIME = 0.9;
const MAX_TURN = 3.5; // rad/s

export class DuckBrain {
  state: DuckState = 'swim';
  stateTime = 0;
  position: Point;
  heading = 0.6; // obrót wokół Y; 0 = przodem do kamery (+Z)
  speed = 0;
  /** Sekundy, przez które nurkuje w miejscu (ustawia widok kaczki). */
  tipping = 0;
  /** Płynne schodzenie innym z drogi (liczy stado). */
  readonly drift = { x: 0, z: 0 };
  eaten = 0;
  noticeTime = 0.15;
  /** Ziarno przydzielone przez stado; samotna kaczka bierze najbliższe. */
  claim: Pellet | null = null;
  /** Ustawiane przez stado: ta kaczka tylko się przygląda. */
  watching = false;
  /** Ustawiane przez ciekawość: dokąd podpłynąć i na co patrzeć. */
  interest: { spot: Point; look: Point; speed: number } | null = null;
  private wander: Point;
  private stuck = 0; // jak długo płynie bez postępu
  private through = 0; // przez tyle sekund przepływa przez przeszkody, żeby wydostać się z kąta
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

    if (this.state === 'swim' && this.interest) this.set('curious');
    else if (this.state === 'curious' && !this.interest) this.set('swim');
    if ((this.state === 'swim' || this.state === 'curious') && food.pellets.length > 0) this.set('notice');

    switch (this.state) {
      case 'swim': {
        if ((this.tipping -= dt) > 0) { this.speed = 0; break; }
        if (Math.hypot(this.wander.x - this.position.x, this.wander.z - this.position.z) < 0.25) {
          const a = this.random() * Math.PI * 2;
          const r = Math.sqrt(this.random()) * 0.6;
          this.wander = { x: POND.cx + Math.cos(a) * POND.rx * r, z: POND.cz + Math.sin(a) * POND.rz * r };
        }
        // Z dalekiej wody wraca żwawiej, żeby nie zniknęła na długo.
        const away = Math.hypot((this.position.x - POND.cx) / POND.rx, (this.position.z - POND.cz) / POND.rz);
        this.steer(this.wander, dt, 0.22 + Math.min(0.7, Math.max(0, away - 1) * 0.4));
        break;
      }
      case 'curious': {
        const { spot, look, speed } = this.interest!;
        const distance = Math.hypot(spot.x - this.position.x, spot.z - this.position.z);
        // Dopłynęła: stoi i przygląda się. Rusza znów dopiero, gdy wiaderko wyraźnie się odsunie.
        if (distance > (this.speed > 0 ? 0.15 : 0.4)) {
          this.turnTowards(spot, dt, 2.5);
          this.speed = Math.min(speed, 0.1 + distance);
          this.move(dt);
        } else {
          this.speed = 0;
          this.turnTowards(look, dt, 2);
        }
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
        this.speed = distance > reach * 0.8 && (aligned || distance > 0.6) ? Math.min(2.2, 0.3 + distance) : 0;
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

  /** Przesunięcie z zewnątrz (rozpychanie w stadzie). */
  shove(p: Point): void {
    this.position = this.through > 0 ? p : swimmable(p);
  }

  private turnTowards(target: Point, dt: number, rate: number): boolean {
    const wanted = Math.atan2(target.x - this.position.x, target.z - this.position.z);
    const diff = Math.atan2(Math.sin(wanted - this.heading), Math.cos(wanted - this.heading));
    const step = diff * Math.min(1, rate * dt);
    this.heading += Math.max(-MAX_TURN * dt, Math.min(MAX_TURN * dt, step));
    return Math.abs(diff) < 0.5;
  }

  private steer(target: Point, dt: number, speed: number): void {
    this.turnTowards(target, dt, 1.2);
    this.speed = speed;
    this.move(dt);
  }

  private move(dt: number): void {
    const ahead = { x: Math.sin(this.heading), z: Math.cos(this.heading) };
    const next = { x: this.position.x + ahead.x * this.speed * dt, z: this.position.z + ahead.z * this.speed * dt };
    const clear = swimmable(next);
    if (this.through > 0) {
      // Kończy dopiero po wypłynięciu z przeszkody, inaczej wypchnęłaby ją skokiem.
      const inside = Math.hypot(clear.x - next.x, clear.z - next.z) > 0.05;
      this.through = inside ? Math.max(dt, this.through - dt) : this.through - dt;
      this.position = next;
      return;
    }
    const made = (clear.x - this.position.x) * ahead.x + (clear.z - this.position.z) * ahead.z;
    this.stuck = made < this.speed * dt * 0.4 ? this.stuck + dt : Math.max(0, this.stuck - dt * 0.5);
    if (this.stuck > 0.8) {
      this.stuck = 0;
      this.through = 1.2;
    }
    this.position = clear;
  }
}
