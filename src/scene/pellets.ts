import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { FLIGHT_TIME, MAX_PELLETS, type Food } from '../game/food.ts';

// Ziarna dobre dla dzikich kaczek: pszenica, jęczmień, łamana kukurydza, groch.
// [kolor, długość, grubość, x, z, obrót]
const GRAINS: [number, number, number, number, number, number][] = [
  [0xd29a52, 0.04, 0.022, 0, 0, 0.3],
  [0xe6c27a, 0.046, 0.018, 0.048, 0.026, 1.9],
  [0xf0ab2a, 0.03, 0.027, -0.044, 0.03, 1.1],
  [0xe6c27a, 0.044, 0.018, -0.016, -0.05, 2.6],
  [0x93a24a, 0.022, 0.022, 0.04, -0.034, 0],
];

/** Jedna porcja to kilka drobnych ziaren obok siebie. */
function portion(): THREE.BufferGeometry {
  return mergeGeometries(
    GRAINS.map(([color, long, thick, x, z, turn]) => {
      const g = new THREE.IcosahedronGeometry(1, 1).scale(long, thick, thick).rotateY(turn).translate(x, 0, z);
      const c = new THREE.Color(color);
      const count = g.getAttribute('position').count;
      g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(Array.from({ length: count }, () => [c.r, c.g, c.b]).flat()), 3));
      return g;
    }),
  );
}

export class PelletView {
  readonly mesh: THREE.InstancedMesh;
  private readonly dummy = new THREE.Object3D();

  constructor() {
    this.mesh = new THREE.InstancedMesh(portion(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }), MAX_PELLETS);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
  }

  update(food: Food, time: number): void {
    food.pellets.forEach((p, i) => {
      const k = Math.min(1, Math.max(0, p.age / FLIGHT_TIME));
      const y = p.landed ? 0.008 + Math.sin(time * 2 + i) * 0.004 : p.from.y * (1 - k) + Math.sin(k * Math.PI) * 0.45;
      this.dummy.position.set(p.from.x + (p.target.x - p.from.x) * k, y, p.from.z + (p.target.z - p.from.z) * k);
      // W locie ziarna koziołkują, na wodzie leżą płasko.
      this.dummy.rotation.set(p.landed ? 0 : i + p.age * 9, i * 2.3, 0);
      this.dummy.scale.setScalar(p.age < 0 ? 0 : 1);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
    });
    this.mesh.count = food.pellets.length;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
