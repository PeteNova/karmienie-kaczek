import * as THREE from 'three';
import { seeded } from './random.ts';

/** Kierunek do słońca; ten sam co w art/blender/build_water.py. */
export const SUN = new THREE.Vector3(0.45, 0.8, 0.35).normalize();

/** Bezszwowy szum dla chmur, liczony raz przy starcie. */
export function createCloudTexture(size = 512): THREE.DataTexture {
  const random = seeded(7);
  const lattice = (period: number) => Float32Array.from({ length: period * period }, random);
  const octaves = [4, 8, 16, 32, 64].map((period, i) => ({ period, values: lattice(period), weight: 0.5 ** i }));
  const total = octaves.reduce((sum, o) => sum + o.weight, 0);
  const data = new Uint8Array(size * size * 4);
  const smooth = (t: number) => t * t * (3 - 2 * t);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let v = 0;
      for (const { period, values, weight } of octaves) {
        const fx = (x / size) * period;
        const fy = (y / size) * period;
        const x0 = Math.floor(fx);
        const y0 = Math.floor(fy);
        const x1 = (x0 + 1) % period;
        const y1 = (y0 + 1) % period;
        const u = smooth(fx - x0);
        const w = smooth(fy - y0);
        const top = values[y0 * period + x0] * (1 - u) + values[y0 * period + x1] * u;
        const bottom = values[y1 * period + x0] * (1 - u) + values[y1 * period + x1] * u;
        v += (top * (1 - w) + bottom * w) * weight;
      }
      data.fill(Math.round((v / total) * 255), (y * size + x) * 4, (y * size + x) * 4 + 4);
    }
  }
  const texture = new THREE.DataTexture(data, size, size);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

/** Niebo z chmurami; wymaga uniformów uClouds i uTime. */
export const SKY_GLSL = /* glsl */ `
uniform sampler2D uClouds;
vec3 skyColor(vec3 dir, float time) {
  float h = max(dir.y, 0.0);
  vec3 blue = mix(vec3(0.36, 0.58, 0.9), vec3(0.03, 0.13, 0.45), pow(h, 0.55));
  vec2 p = dir.xz / (h + 0.22) * 0.55 + vec2(time * 0.004, time * 0.0015);
  float n = texture2D(uClouds, p).r * 0.72 + texture2D(uClouds, p * 2.7 + 0.37).r * 0.28;
  float cover = smoothstep(0.5, 0.64, n);
  vec3 cloud = mix(vec3(1.25, 1.22, 1.18), vec3(0.45, 0.52, 0.68), smoothstep(0.6, 0.78, n));
  return mix(blue, cloud, cover);
}
`;

/** Mapa otoczenia z tego samego nieba: oświetla kaczki. Dół to kolor wody. */
export function createSkyEnvironment(renderer: THREE.WebGLRenderer, clouds: THREE.Texture): THREE.Texture {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: { uClouds: { value: clouds }, uSun: { value: SUN } },
    vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `${SKY_GLSL}
      uniform vec3 uSun;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        vec3 color = mix(vec3(0.16, 0.2, 0.14), skyColor(d, 0.0), smoothstep(-0.08, 0.08, d.y));
        color += vec3(6.0, 5.2, 4.0) * pow(max(dot(d, uSun), 0.0), 400.0);
        gl_FragColor = vec4(color, 1.0);
      }`,
  });
  const scene = new THREE.Scene();
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 48, 24), material));
  const pmrem = new THREE.PMREMGenerator(renderer);
  const texture = pmrem.fromScene(scene).texture;
  pmrem.dispose();
  material.dispose();
  return texture;
}
