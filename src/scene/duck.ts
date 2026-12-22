import * as THREE from 'three';
import type { DuckBrain } from '../game/duck-brain.ts';

/** Uproszczona kaczka z brył (etap 1). Przód w stronę +Z, linia wody na y = 0. */
export class DuckView {
  readonly root = new THREE.Group();
  private readonly body = new THREE.Group();
  private readonly neck = new THREE.Group();
  private readonly tail: THREE.Mesh;

  constructor() {
    const mat = (color: number, roughness = 0.75) => new THREE.MeshStandardMaterial({ color, roughness });
    const sphere = new THREE.SphereGeometry(1, 32, 20);
    const part = (parent: THREE.Object3D, m: THREE.Material, scale: [number, number, number], pos: [number, number, number]) => {
      const mesh = new THREE.Mesh(sphere, m);
      mesh.scale.set(...scale);
      mesh.position.set(...pos);
      parent.add(mesh);
      return mesh;
    };
    const flank = mat(0xa9a398);
    const chest = mat(0x4a2b1e);
    const wing = mat(0x6d6257);
    const head = mat(0x0f4a32, 0.4);
    const bill = mat(0xe0b324, 0.45);
    const black = mat(0x0b0b0b, 0.25);

    part(this.body, flank, [0.19, 0.14, 0.29], [0, 0.07, 0]);
    part(this.body, chest, [0.165, 0.135, 0.14], [0, 0.085, 0.16]);
    for (const side of [-1, 1]) part(this.body, wing, [0.055, 0.085, 0.21], [0.15 * side, 0.11, -0.04]);
    this.tail = part(this.body, black, [0.07, 0.04, 0.11], [0, 0.13, -0.28]);
    this.tail.rotation.x = 0.5;

    this.neck.position.set(0, 0.13, 0.2);
    part(this.neck, head, [0.065, 0.12, 0.065], [0, 0.08, 0.02]);
    part(this.neck, mat(0xe8e4da), [0.068, 0.012, 0.068], [0, 0.045, 0.012]);
    part(this.neck, head, [0.095, 0.09, 0.11], [0, 0.18, 0.05]);
    part(this.neck, bill, [0.05, 0.022, 0.085], [0, 0.16, 0.17]);
    for (const side of [-1, 1]) part(this.neck, black, [0.014, 0.014, 0.014], [0.082 * side, 0.2, 0.1]);
    this.body.add(this.neck);

    this.root.add(this.body, contactShadow());
  }

  update(brain: DuckBrain, time: number): void {
    this.root.position.set(brain.position.x, 0, brain.position.z);
    this.root.rotation.y = brain.heading;
    const t = brain.stateTime;
    let neck = Math.sin(time * 1.3) * 0.05 + brain.speed * 0.15;
    let roll = Math.sin(time * 2.1) * 0.025 + Math.sin(time * 7) * 0.03 * brain.speed;
    let lift = Math.sin(time * 1.7) * 0.008;
    let wag = 0;
    if (brain.state === 'notice') neck = -0.25;
    if (brain.state === 'eat') neck = Math.sin(Math.min(1, t / 0.6) * Math.PI) * 1.9;
    if (brain.state === 'happy') {
      wag = Math.sin(t * 28) * 0.45;
      lift += Math.abs(Math.sin(t * 9)) * 0.035;
      roll += Math.sin(t * 14) * 0.08;
      neck = -0.2;
    }
    this.neck.rotation.x += (neck - this.neck.rotation.x) * 0.35;
    this.body.rotation.z = roll;
    this.body.rotation.x = brain.state === 'eat' ? this.neck.rotation.x * 0.12 : 0;
    this.body.position.y = lift;
    this.tail.rotation.y = wag;
  }
}

function contactShadow(): THREE.Mesh {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const g = canvas.getContext('2d')!;
  const gradient = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, 'rgba(0,0,0,0.65)');
  gradient.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gradient;
  g.fillRect(0, 0, 64, 64);
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(0.75, 1),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(canvas), transparent: true, depthWrite: false }),
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.004;
  mesh.renderOrder = 2;
  return mesh;
}
