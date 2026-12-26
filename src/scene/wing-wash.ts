// Co podrywająca się samica robi z wodą. Wszystko wynika z prawdziwego ruchu kości w tej klatce:
// - podmuch: skrzydło bijące nad wodą wgniata ją powietrzem, tym mocniej, im jest szybsze i niżej,
// - uderzenie: koniec skrzydła, który dotknie tafli, robi krąg i rozbryzg w stronę zamachu,
// - wybicie: kadłub wychodzi z wody, która zapada się w puste miejsce (waves.ts), a z piór kapie,
// - siad: kadłub uderza w wodę, wypycha falę na boki i rozbryzguje ją nisko dookoła.
import * as THREE from 'three';
import type { DuckBrain } from '../game/duck-brain.ts';
import type { Spray } from '../game/spray.ts';

/** Koniec najdłuższej lotki w układzie jej kości (zmierzone w modelu z Duck Rig). */
const TIP = { bone: 'rib14', x: 0.194, y: -0.027, z: -0.051 };
const TOUCH = 0.03; // m: tak nisko lotki już zahaczają o wodę
const HIGH = 0.5; // m: powyżej skrzydło nie porusza tafli
const GUST_EVERY = 0.04; // s
const EMPTY = { from: 0.012, to: 0.075 }; // m wynurzenia: od lekkiego uniesienia do kadłuba nad wodą

export interface Kick { at: THREE.Vector3; strength: number; radius?: number }

const spot = new THREE.Vector3();
const palm = new THREE.Vector3();
const speed = new THREE.Vector3();

export class WingWash {
  /** Uderzenie o wodę przy siadaniu w tej klatce, 0..1 (dla dźwięku). */
  slam = 0;
  private readonly wings: { rib: THREE.Object3D; wrist: THREE.Object3D; side: number; last: THREE.Vector3; wet: boolean }[];
  private readonly body: THREE.Object3D;
  private seen = false;
  private gust = 0;
  private peak = 0;
  private out = 0; // s od wynurzenia, dopóki kapie
  private dripping = 0;
  private high = 0;
  private falling = 0; // m/s: jak szybko opada kadłub

  constructor(model: THREE.Object3D) {
    this.body = model.getObjectByName('body')!;
    this.wings = (['L', 'R'] as const).map((s) => ({
      rib: model.getObjectByName(`wing${s}_${TIP.bone}`)!, wrist: model.getObjectByName(`wing${s}_wrist`)!,
      side: s === 'L' ? 1 : -1, last: new THREE.Vector3(), wet: false,
    }));
  }

  /** `beating`: czy właśnie macha skrzydłami. Kręgi trafiają do `kicks`, krople do `spray`. */
  update(brain: DuckBrain, dt: number, beating: boolean, kicks: Kick[], spray: Spray): void {
    this.slam = 0;
    if (dt <= 0) return;
    const high = this.body.getWorldPosition(spot).y;
    this.falling += (Math.max(0, (this.high - high) / dt) - this.falling) * Math.min(1, dt * 20);
    this.high = high;
    const lift = beating ? THREE.MathUtils.smoothstep(high, EMPTY.from, EMPTY.to) : 0;
    this.hull(brain, lift, dt, kicks, spray);
    brain.lift = lift;
    if (!beating) {
      this.seen = false;
      return;
    }
    const blow = (this.gust -= dt) <= 0;
    if (blow) this.gust = GUST_EVERY;
    for (const wing of this.wings) {
      spot.set(TIP.x * wing.side, TIP.y, TIP.z);
      wing.rib.localToWorld(spot);
      speed.subVectors(spot, wing.last).divideScalar(dt);
      wing.last.copy(spot);
      if (!this.seen) continue;
      const fast = Math.min(14, speed.length());
      const wet = spot.y < TOUCH;
      if (wet && fast > 1.2) {
        const hit = !wing.wet;
        const at = new THREE.Vector3(spot.x, 0, spot.z);
        kicks.push({ at, strength: Math.min(1.3, (hit ? 0.17 : 0.08) * fast), radius: hit ? 0.075 : 0.055 });
        // Woda leci tam, dokąd szło skrzydło, ale dużo wolniej, i odbija się w górę.
        const k = Math.min(0.16, 1.3 / fast);
        spray.burst({ x: spot.x, y: 0.01, z: spot.z }, Math.round(fast * (hit ? 3 : 1.2)), { x: speed.x * k, y: 0.05 * fast, z: speed.z * k }, 0.25 + 0.05 * fast, 0.035);
      }
      wing.wet = wet;
      // Podmuch pcha wodę pod dłonią, gdy skrzydło idzie w dół albo do przodu.
      wing.wrist.getWorldPosition(palm).lerp(spot, 0.45);
      const ahead = speed.x * Math.sin(brain.heading) + speed.z * Math.cos(brain.heading);
      const near = 1 - palm.y / HIGH;
      if (blow && near > 0 && (speed.y < 0 || ahead > 0)) {
        const strength = Math.min(1.1, 0.075 * fast * near);
        if (strength > 0.015) {
          const at = new THREE.Vector3(palm.x + (Math.random() - 0.5) * 0.08, 0, palm.z + (Math.random() - 0.5) * 0.08);
          kicks.push({ at, strength, radius: 0.1 + 0.04 * Math.random() });
        }
      }
    }
    this.seen = true;
  }

  private hull(brain: DuckBrain, lift: number, dt: number, kicks: Kick[], spray: Spray): void {
    const { x, z } = brain.position;
    const around = (r: number, a: number) => ({ x: x + Math.cos(a) * r, y: 0.01, z: z + Math.sin(a) * r });
    const before = brain.lift;
    if (lift > 0.35 && before <= 0.35) {
      // Pierś odrywa się od wody i pociąga ją za sobą.
      this.out = 0;
      this.dripping = 0;
      const ahead = { x: x + Math.sin(brain.heading) * 0.14, y: 0.015, z: z + Math.cos(brain.heading) * 0.14 };
      spray.burst(ahead, 26, { x: 0, y: 0.45, z: 0 }, 0.5, 0.1);
      kicks.push({ at: new THREE.Vector3(ahead.x, 0, ahead.z), strength: 0.7, radius: 0.12 });
    }
    if (lift > 0.35) {
      this.peak = Math.max(this.peak, lift);
      this.out += dt;
      // Najpierw ścieka gęsto, potem coraz rzadziej.
      this.dripping += dt * 110 * Math.exp(-this.out / 0.35);
      for (; this.dripping >= 1; this.dripping--) spray.drip({ x, y: 0.05 + 0.08 * Math.random(), z }, 0.1);
    } else if (this.peak > 0.35) {
      // Siad: fala wychodzi spod całego kadłuba, a woda pryska nisko na boki.
      // Łagodny siad tylko marszczy wodę, szybki ją rozbryzguje.
      const fast = THREE.MathUtils.clamp(this.falling / 0.35, 0.35, 1);
      this.peak *= fast;
      this.slam = this.peak;
      const { sin, cos } = { sin: Math.sin(brain.heading), cos: Math.cos(brain.heading) };
      kicks.push({ at: new THREE.Vector3(x, 0, z), strength: 1.3 * this.peak, radius: 0.17 });
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + Math.random() * 0.6;
        const along = Math.cos(a) * 0.32, side = Math.sin(a) * 0.19;
        const at = { x: x + sin * along + cos * side, y: 0.01, z: z + cos * along - sin * side };
        if (i % 2 === 0) kicks.push({ at: new THREE.Vector3(at.x, 0, at.z), strength: 0.7 * this.peak, radius: 0.08 });
        const away = around(1, Math.atan2(at.z - z, at.x - x));
        spray.burst(at, Math.round(12 * this.peak), { x: (away.x - x) * 0.75, y: 0.5, z: (away.z - z) * 0.75 }, 0.5, 0.05);
      }
      this.peak = 0;
    }
  }
}
