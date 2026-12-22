import * as THREE from 'three';
import { POND } from '../game/pond.ts';

const VALUE_NOISE = /* glsl */ `
float hash2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float valueNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash2(i), hash2(i + vec2(1.0, 0.0)), f.x),
             mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), f.x), f.y);
}
`;

/** Prototypowy brzeg: niecka stawu z kamykami, błotem i trawą. W etapie 2 zastąpi go wypalony model. */
export function createGround(loader: THREE.TextureLoader): THREE.Mesh {
  const load = (url: string) => {
    const t = loader.load(url);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  };
  const radii = [0, 0.5, 0.82, 0.94, 1.0, 1.05, 1.12, 1.22, 1.4, 1.7, 2.3, 3.5, 6, 12];
  const heights = [-0.5, -0.42, -0.2, -0.08, -0.02, 0.03, 0.08, 0.11, 0.13, 0.14, 0.15, 0.16, 0.17, 0.18];
  const segments = 128;
  const position: number[] = [];
  const uv: number[] = [];
  const weight: number[] = [];
  const index: number[] = [];
  radii.forEach((r, i) => {
    for (let s = 0; s <= segments; s++) {
      const a = (s / segments) * Math.PI * 2;
      const wobble = r > 0.8 && r < 2 ? 1 + 0.025 * Math.sin(a * 7) + 0.015 * Math.sin(a * 17 + 1) : 1;
      const x = POND.cx + Math.cos(a) * POND.rx * r * wobble;
      const z = POND.cz + Math.sin(a) * POND.rz * r * wobble;
      const bump = r > 1.1 ? 0.025 * Math.sin(x * 3.1) * Math.sin(z * 2.7) : 0;
      // Za stawem teren się wznosi, żeby płynnie przejść w tło.
      const slope = Math.max(0, -Math.sin(a)) * Math.max(0, r - 1.5) * (0.075 + 0.02 * Math.sin(a * 9));
      position.push(x, heights[i] + bump + slope, z);
      uv.push(x * 0.7, z * 0.7);
      weight.push(r);
    }
  });
  for (let i = 0; i < radii.length - 1; i++) {
    for (let s = 0; s < segments; s++) {
      const a = i * (segments + 1) + s;
      const b = a + segments + 1;
      index.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setAttribute('ring', new THREE.Float32BufferAttribute(weight, 1));
  geometry.setIndex(index);
  geometry.computeVertexNormals();

  const mud = load('/assets/ground_mud.jpg');
  const grass = load('/assets/ground_grass.jpg');
  const pebbles = load('/assets/ground_pebbles.jpg');
  const material = new THREE.MeshStandardMaterial({ map: mud, roughness: 0.95 });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uGrass = { value: grass };
    shader.uniforms.uPebbles = { value: pebbles };
    shader.vertexShader = 'attribute float ring;\nvarying float vRing;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvRing = ring;');
    shader.fragmentShader = 'uniform sampler2D uGrass;\nuniform sampler2D uPebbles;\nvarying float vRing;\n' + VALUE_NOISE +
      shader.fragmentShader.replace('#include <map_fragment>', /* glsl */ `
        float noise = sin(vMapUv.x * 5.3) * sin(vMapUv.y * 4.1) + 0.5 * sin(vMapUv.x * 11.0 + vMapUv.y * 7.0);
        float ringN = vRing + noise * 0.07;
        vec3 ground = mix(texture2D(uPebbles, vMapUv).rgb, texture2D(map, vMapUv).rgb, smoothstep(0.96, 1.1, ringN));
        ground = mix(ground, texture2D(uGrass, vMapUv * 0.8).rgb, smoothstep(1.18, 1.45, ringN));
        float wet = mix(0.45, 1.0, smoothstep(1.0, 1.14, ringN));
        float patches = valueNoise(vMapUv * 0.8) * 0.65 + valueNoise(vMapUv * 2.3) * 0.35;
        ground = mix(ground, texture2D(map, vMapUv * 0.37).rgb, smoothstep(0.45, 0.75, patches));
        diffuseColor.rgb *= ground * wet * (0.35 + 0.45 * patches);`);
  };
  return new THREE.Mesh(geometry, material);
}
