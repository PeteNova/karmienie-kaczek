import * as THREE from 'three';
import { GRAVITY, type Vec3 } from '../game/food.ts';

// Przekrój modeli na wysokości tafli. Kółka do nawigacji kaczek obejmują też
// wystające konary i płycizny, po których płatek może swobodnie płynąć.
const CM = 100;
const key = (x: number, z: number) => z * 65536 + x;

export class WaterMask {
  private cells = new Set<number>();
  private faces = new Map<number, THREE.Triangle[]>();
  private wood = new WeakSet<THREE.Triangle>();
  private top = 0;

  // Trójkąty nad wodą w kratkach 5 cm. Sprawdzamy tylko kratki przecinane przez lot.
  private indexFace(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, wood: boolean): void {
    const face = new THREE.Triangle(a, b, c);
    if (wood) this.wood.add(face);
    this.top = Math.max(this.top, a.y, b.y, c.y);
    for (let x = Math.floor(Math.min(a.x, b.x, c.x) * 20); x <= Math.floor(Math.max(a.x, b.x, c.x) * 20); x++) {
      for (let z = Math.floor(Math.min(a.z, b.z, c.z) * 20); z <= Math.floor(Math.max(a.z, b.z, c.z) * 20); z++) {
        const id = key(x, z);
        const list = this.faces.get(id) ?? [];
        list.push(face);
        this.faces.set(id, list);
      }
    }
  }

  hit = (from: Vec3, speed: Vec3, flight: number) => {
    const ray = new THREE.Ray(), end = new THREE.Vector3(), point = new THREE.Vector3();
    const step = Math.min(0.025, 0.045 / Math.hypot(speed.x, speed.z));
    ray.origin.copy(from);
    for (let t = 0; t < flight; t += step) {
      const next = Math.min(t + step, flight);
      end.set(from.x + next * speed.x, from.y + next * (speed.y - GRAVITY * next / 2), from.z + next * speed.z);
      if (Math.min(ray.origin.y, end.y) <= this.top) {
        const length = ray.direction.subVectors(end, ray.origin).length();
        ray.direction.normalize();
        let closest = Infinity;
        let wood = false;
        const normal = new THREE.Vector3();
        for (let x = Math.floor(Math.min(ray.origin.x, end.x) * 20); x <= Math.floor(Math.max(ray.origin.x, end.x) * 20); x++) {
          for (let z = Math.floor(Math.min(ray.origin.z, end.z) * 20); z <= Math.floor(Math.max(ray.origin.z, end.z) * 20); z++) {
            const faces = this.faces.get(key(x, z));
            if (!faces) continue;
            for (const f of faces) {
              if (!ray.intersectTriangle(f.a, f.b, f.c, false, point)) continue;
              const d = ray.origin.distanceTo(point);
              if (d > length || d >= closest) continue;
              closest = d;
              wood = this.wood.has(f);
              f.getNormal(normal);
              if (normal.dot(ray.direction) > 0) normal.negate();
            }
          }
        }
        if (closest < Infinity) return { time: t + (next - t) * closest / length, normal, wood };
      }
      ray.origin.copy(end);
    }
    return null;
  };

  blocked = (x: number, z: number) => this.cells.has(key(Math.round(x * CM), Math.round(z * CM)));

  add(geometry: THREE.BufferGeometry, matrix: THREE.Matrix4, grass = false, wood = false): void {
    const pos = geometry.getAttribute('position');
    const index = geometry.index;
    const points = new Float32Array(pos.count * 3);
    const v = new THREE.Vector3();
    let low = Infinity, high = -Infinity;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(matrix).multiplyScalar(CM).toArray(points, i * 3);
      low = Math.min(low, v.y);
      high = Math.max(high, v.y);
    }
    if (high <= 0 || (grass && low > 0)) return;
    const vectors: THREE.Vector3[] = [];
    const world = (i: number) => vectors[i / 3] ??= new THREE.Vector3().fromArray(points, i).multiplyScalar(1 / CM);
    const rows = new Map<number, number[]>();
    const vertex = (i: number) => 3 * (index ? index.getX(i) : i);
    const cut = (a: number, b: number, axis: number) =>
      points[a + axis]! + (points[b + axis]! - points[a + axis]!) * points[a + 1]! / (points[a + 1]! - points[b + 1]!);
    for (let i = 0; i < (index?.count ?? pos.count); i += 3) {
      let a = vertex(i), b = vertex(i + 1), c = vertex(i + 2);
      const aboveA = points[a + 1]! > 0, aboveB = points[b + 1]! > 0, aboveC = points[c + 1]! > 0;
      if (!grass && (aboveA || aboveB || aboveC)) this.indexFace(world(a), world(b), world(c), wood);
      if (aboveA === aboveB && aboveB === aboveC) continue;
      // Wierzchołek a leży po przeciwnej stronie tafli niż b i c.
      if (aboveA === aboveB) [a, c] = [c, a];
      else if (aboveA === aboveC) [a, b] = [b, a];
      const x = cut(a, b, 0), z = cut(a, b, 2);
      const endX = cut(a, c, 0), endZ = cut(a, c, 2);
      const steps = Math.max(1, Math.ceil(Math.hypot(endX - x, endZ - z)));
      // Miejsce na sam płatek (ok. 2 cm od środka do brzegu).
      for (let j = 0; j <= steps; j++) {
        const centre = key(Math.round(x + (endX - x) * j / steps), Math.round(z + (endZ - z) * j / steps));
        for (let u = -2; u <= 2; u++) for (let w = -2; w <= 2; w++) {
          if (u * u + w * w <= 5) this.cells.add(centre + key(u, w));
        }
      }
      if (grass) continue; // źdźbła są otwartymi powierzchniami
      for (let row = Math.ceil(Math.min(z, endZ)); row < Math.max(z, endZ); row++) {
        const hits = rows.get(row) ?? [];
        hits.push(x + (endX - x) * (row - z) / (endZ - z));
        rows.set(row, hits);
      }
    }
    // Wypełnij wnętrze każdego modelu osobno, również gdy modele się nakładają.
    for (const [z, hits] of rows) {
      hits.sort((a, b) => a - b);
      for (let i = 1; i < hits.length; i += 2) {
        for (let x = Math.ceil(hits[i - 1]!); x <= hits[i]!; x++) this.cells.add(key(x, z));
      }
    }
  }
}
