import * as THREE from 'three';
import { FLIGHT_TIME, MAX_PELLETS, type Food } from '../game/food.ts';

export class PelletView {
  readonly mesh: THREE.InstancedMesh;
  private readonly dummy = new THREE.Object3D();

  constructor() {
    this.mesh = new THREE.InstancedMesh(
      new THREE.IcosahedronGeometry(0.032, 1),
      new THREE.MeshStandardMaterial({ color: 0xd9a95b, roughness: 0.8 }),
      MAX_PELLETS,
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
  }

  update(food: Food, time: number): void {
    food.pellets.forEach((p, i) => {
      const k = Math.min(1, Math.max(0, p.age / FLIGHT_TIME));
      const y = p.landed ? 0.008 + Math.sin(time * 2 + i) * 0.004 : p.from.y * (1 - k) + Math.sin(k * Math.PI) * 0.45;
      this.dummy.position.set(p.from.x + (p.target.x - p.from.x) * k, y, p.from.z + (p.target.z - p.from.z) * k);
      this.dummy.rotation.set(i, i * 2.3, 0);
      this.dummy.scale.setScalar(p.age < 0 ? 0 : 1);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
    });
    this.mesh.count = food.pellets.length;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
