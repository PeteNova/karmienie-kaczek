import * as THREE from 'three';
import { GRAVITY, MAX_PELLETS, type Food } from '../game/food.ts';

// Ziarna dobre dla dzikich kaczek: pszenica, jęczmień, łamana kukurydza, groch.
// [kolor, długość, grubość, x, z, obrót]
export const GRAINS: [number, number, number, number, number, number][] = [
  [0xd29a52, 0.036, 0.02, 0, 0, 0.3],
  [0xe6c27a, 0.042, 0.016, 0.055, 0.03, 1.9],
  [0xf0ab2a, 0.027, 0.024, -0.05, 0.036, 1.1],
  [0xe6c27a, 0.04, 0.016, -0.018, -0.058, 2.6],
  [0x93a24a, 0.02, 0.02, 0.046, -0.04, 0],
];

/** Każda porcja to kilka osobnych ziaren: w locie rozchodzą się od siebie. */
export class PelletView {
  readonly mesh: THREE.InstancedMesh;
  private readonly dummy = new THREE.Object3D();

  constructor() {
    this.mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ roughness: 0.6 }), MAX_PELLETS * GRAINS.length);
    const color = new THREE.Color();
    for (let i = 0; i < MAX_PELLETS * GRAINS.length; i++) this.mesh.setColorAt(i, color.setHex(GRAINS[i % GRAINS.length][0]));
    this.mesh.count = 0; // bez karmy nic nie rysujemy
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
  }

  update(food: Food, time: number): void {
    let n = 0;
    food.pellets.forEach((p, i) => {
      GRAINS.forEach(([, long, thick, x, z, turn], g) => {
        const t = Math.min(p.flight, Math.max(0, p.age - g * 0.015));
        const k = t / p.flight;
        const open = 0.2 + 0.8 * k;
        const y = k >= 1 ? 0.008 + Math.sin(time * 2 + i + g) * 0.003 : p.from.y + p.velocity.y * t - (GRAVITY * t * t) / 2;
        this.dummy.position.set(p.from.x + p.velocity.x * t + x * open, y, p.from.z + p.velocity.z * t + z * open);
        // W locie ziarna koziołkują, na wodzie leżą płasko.
        this.dummy.rotation.set(k >= 1 ? 0 : i + g + t * 14, turn + i * 2.3, 0);
        if (t > 0) this.dummy.scale.set(long, thick, thick);
        else this.dummy.scale.setScalar(0);
        this.dummy.updateMatrix();
        this.mesh.setMatrixAt(n++, this.dummy.matrix);
      });
    });
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
