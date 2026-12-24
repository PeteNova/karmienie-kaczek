import { CAMERA, VIEW } from '../game/pond.ts';
import * as THREE from 'three';
import { GRAVITY, MAX_PELLETS, type Food } from '../game/food.ts';

// Płatki owsiane: płaskie, postrzępione, jasne, z ciemniejszą bruzdką wzdłuż.
export const FLAKE_COLORS = [0xe6d3a8, 0xdcc28e, 0xf0e3c2, 0xcfae76, 0xe9d8b0];
export const FLAKE_SIZE = 0.021; // połowa długości płatka
const PER_PORTION = 16;

/** Płatek o połowie długości 1, leżący płasko; lekko wywinięty i nierówny na brzegu. */
export function flake(): THREE.BufferGeometry {
  const RIM = 12;
  const position = [0, 0.06, 0];
  const color = [0.62, 0.55, 0.45];
  const index: number[] = [];
  for (let i = 0; i < RIM; i++) {
    const a = (i / RIM) * Math.PI * 2;
    const ragged = 1 + 0.16 * Math.sin(i * 7.3) + 0.08 * Math.sin(i * 3.1 + 1);
    position.push(Math.cos(a) * ragged, 0.09 * Math.sin(i * 2.4), -Math.sin(a) * ragged * 0.68);
    // Końce bruzdki (przód i tył) ciemniejsze, boki jasne.
    const shade = i === 0 || i === RIM / 2 ? 0.75 : 1;
    color.push(shade, shade, shade);
    index.push(0, 1 + i, 1 + ((i + 1) % RIM));
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

export function flakeMaterial(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide });
}

/** Każda porcja to garść płatków: w locie rozchodzą się od siebie i trzepoczą. */
export class PelletView {
  readonly mesh: THREE.InstancedMesh;
  private readonly dummy = new THREE.Object3D();

  constructor() {
    const total = MAX_PELLETS * PER_PORTION;
    this.mesh = new THREE.InstancedMesh(flake(), flakeMaterial(), total);
    const color = new THREE.Color();
    for (let i = 0; i < total; i++) this.mesh.setColorAt(i, color.setHex(FLAKE_COLORS[i % FLAKE_COLORS.length]));
    this.mesh.count = 0; // bez karmy nic nie rysujemy
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
  }

  update(food: Food, time: number): void {
    let n = 0;
    // Kamera po obrocie; dalsze płatki są większe, żeby dziecko widziało, gdzie poleciały.
    const reach = CAMERA.z - CAMERA.pivot;
    const eyeX = Math.sin(VIEW.yaw) * reach;
    const eyeZ = CAMERA.pivot + Math.cos(VIEW.yaw) * reach;
    food.pellets.forEach((p, i) => {
      const far = Math.min(2.6, Math.max(1, Math.hypot(p.target.x - eyeX, p.target.z - eyeZ) / 4.5));
      for (let g = 0; g < PER_PORTION; g++) {
        const t = Math.min(p.flight, Math.max(0, p.age - g * 0.008));
        const k = t / p.flight;
        const landed = k >= 1;
        // Płatki porcji leżą w nieregularnej kępce (złoty kąt).
        const angle = g * 2.4 + i;
        const radius = 0.078 * far * Math.sqrt((g + 0.5) / PER_PORTION) * (0.25 + 0.75 * k);
        const flutter = landed ? 0 : Math.sin(t * 22 + g * 1.7) * 0.02 * Math.sin(k * Math.PI);
        const y = landed ? 0.004 + Math.sin(time * 2 + i + g) * 0.002 : p.from.y + p.velocity.y * t - (GRAVITY * t * t) / 2;
        this.dummy.position.set(p.from.x + p.velocity.x * t + Math.cos(angle) * radius + flutter, y, p.from.z + p.velocity.z * t + Math.sin(angle) * radius);
        this.dummy.rotation.set(landed ? Math.sin(g * 5) * 0.12 : g + t * 16, angle * 3, landed ? 0 : i + t * 9);
        this.dummy.scale.setScalar(t > 0 ? FLAKE_SIZE * far * (0.8 + 0.35 * ((g * 7) % 5) / 4) : 0);
        this.dummy.updateMatrix();
        this.mesh.setMatrixAt(n++, this.dummy.matrix);
      }
    });
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
