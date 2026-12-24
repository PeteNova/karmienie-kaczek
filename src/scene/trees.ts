// Liściaste drzewa drugiego brzegu jesienią: model budowany kodem (pień, konary, gałęzie, gałązki, resztka
// liści), rysowany raz do panoramy, która odbija się w wodzie. Oko stoi w (0, 0, 0) i patrzy w -z.
import * as THREE from 'three';

/** Miejsce pnia (x, z), wysokość drzewa i ziarno losowe. Im dalej, tym drzewo mniejsze i bledsze. */
const PLACES = [
  [-46, -52, 31, 3], [-26, -58, 27, 11], [-13, -70, 24, 23], [21, -55, 32, 5],
  [37, -50, 27, 17], [9, -82, 19, 29], [58, -56, 30, 41], [-68, -60, 33, 53],
] as const;

const BARK = new THREE.Color(0.11, 0.058, 0.028);
const HAZE = new THREE.Color(0.28, 0.25, 0.27);
const LEAVES = [new THREE.Color(0.6, 0.19, 0.016), new THREE.Color(0.74, 0.33, 0.04), new THREE.Color(0.42, 0.095, 0.012)];
const UP = new THREE.Vector3(0, 1, 0);

export function createTrees(): THREE.Mesh {
  const positions: number[] = [];
  const colors: number[] = [];
  let seed = 1;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const scatter = () => new THREE.Vector3(random() - 0.5, random() - 0.5, random() - 0.5);
  const vertex = (p: THREE.Vector3, c: THREE.Color) => {
    positions.push(p.x, p.y, p.z);
    colors.push(c.r, c.g, c.b);
  };

  for (const [x, z, height, start] of PLACES) {
    seed = start;
    const haze = THREE.MathUtils.clamp((-z - 40) / 90, 0, 0.4);
    const shade = BARK.clone().lerp(HAZE, haze);
    const lit = shade.clone().multiplyScalar(1.7);
    const tones = LEAVES.map((c) => c.clone().lerp(HAZE, haze * 0.8));

    /** Kawałek gałęzi: pasek zwrócony do oka, z prawej jaśniejszy od słońca. */
    const piece = (a: THREE.Vector3, b: THREE.Vector3, ra: number, rb: number) => {
      const side = b.clone().sub(a).cross(a).normalize();
      if (side.x < 0) side.negate();
      const at = [a.clone().addScaledVector(side, -ra), a.clone().addScaledVector(side, ra),
        b.clone().addScaledVector(side, rb), b.clone().addScaledVector(side, -rb)];
      for (const i of [0, 1, 2, 0, 2, 3]) vertex(at[i]!, i === 1 || i === 2 ? lit : shade);
    };
    const leaf = (p: THREE.Vector3) => {
      const tone = tones[Math.floor(random() * tones.length)]!;
      const r = 0.2 + 0.18 * random();
      // Kępka kilku liści wokół końca gałązki.
      for (let n = 0; n < 4; n++) {
        const at = p.clone().addScaledVector(scatter(), 1.6);
        for (let i = 0; i < 3; i++) vertex(at.clone().addScaledVector(scatter(), r * 3), tone);
      }
    };
    /** Gałąź w kilku załamanych odcinkach; boczne wyrastają po drodze, dwie na końcu. */
    const branch = (from: THREE.Vector3, direction: THREE.Vector3, length: number, radius: number, level: number) => {
      const way = direction.clone();
      let at = from;
      const steps = level > 1 ? 3 : 2;
      for (let i = 0; i < steps; i++) {
        way.addScaledVector(scatter(), 0.35).addScaledVector(UP, 0.09).normalize();
        const next = at.clone().addScaledVector(way, length / steps);
        const thin = (k: number) => Math.max(0.028, radius * (1 - (0.4 * k) / steps));
        piece(at, next, thin(i), thin(i + 1));
        at = next;
        if (level > 0 && i < steps - 1) {
          const out = way.clone().addScaledVector(scatter().normalize(), 1.1).normalize();
          branch(at, out, length * 0.55, radius * 0.4, level - 1);
        }
      }
      if (level === 0) {
        if (random() < 0.3) leaf(at);
        return;
      }
      for (const turn of [0.55, 0.85]) {
        const out = way.clone().addScaledVector(scatter().normalize(), turn).normalize();
        branch(at, out, length * (0.66 + 0.14 * random()), radius * 0.55, level - 1);
      }
    };
    branch(new THREE.Vector3(x, 0, z), UP, height * 0.34, height * 0.017, 5);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('tone', new THREE.Float32BufferAttribute(colors, 3));
  const trees = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    vertexShader: 'attribute vec3 tone; varying vec3 vTone; void main() { vTone = tone; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
    // Alfa 0: drzewo zasłania niebo, które woda dokłada za panoramą.
    fragmentShader: 'varying vec3 vTone; void main() { gl_FragColor = vec4(vTone, 0.0); }',
    side: THREE.DoubleSide,
  }));
  trees.frustumCulled = false;
  return trees;
}
