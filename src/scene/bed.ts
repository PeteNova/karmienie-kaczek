// Wysokość dna razem z kamieniami, zdjęta raz z góry: dzięki niej zatopione liście kładą się na tym, co naprawdę pod nimi jest.
import * as THREE from 'three';

const AREA = { x: -7, z: -8, width: 14, depth: 11 };
const SIZE = { x: 448, z: 352 }; // ok. 3 cm na punkt
const LOWEST = -3;

export interface Bed {
  depth: THREE.DataTexture;
  /** Wysokość dna (m, ujemna pod wodą), trochę wygładzona. */
  height(x: number, z: number): number;
}

/** Wszystko, co nieruchome, musi już być w scenie, a rzeczy ruchome jeszcze nie. */
export function readBed(renderer: THREE.WebGLRenderer, scene: THREE.Scene): Bed {
  // Kamera tuż pod taflą patrzy w dół, więc korony i brzeg nad wodą jej nie zasłaniają.
  const camera = new THREE.OrthographicCamera(-AREA.width / 2, AREA.width / 2, AREA.depth / 2, -AREA.depth / 2, 0, -LOWEST);
  camera.position.set(AREA.x + AREA.width / 2, 0, AREA.z + AREA.depth / 2);
  camera.rotation.x = -Math.PI / 2;
  camera.updateMatrixWorld();
  const depth = new THREE.DepthTexture(SIZE.x, SIZE.z, THREE.UnsignedIntType);
  const shot = new THREE.WebGLRenderTarget(SIZE.x, SIZE.z, { depthTexture: depth });
  const out = new THREE.WebGLRenderTarget(SIZE.x, SIZE.z, { type: THREE.FloatType, depthBuffer: false });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: { uDepth: { value: depth } },
    vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `uniform highp sampler2D uDepth;
      void main() { gl_FragColor = vec4(texelFetch(uDepth, ivec2(gl_FragCoord.xy), 0).r, 0.0, 0.0, 1.0); }`,
    depthTest: false,
  }));
  quad.frustumCulled = false;
  const values = new Float32Array(SIZE.x * SIZE.z * 4);
  renderer.setRenderTarget(shot);
  renderer.clear();
  renderer.render(scene, camera);
  renderer.setRenderTarget(out);
  renderer.render(new THREE.Scene().add(quad), camera);
  renderer.readRenderTargetPixels(out, 0, 0, SIZE.x, SIZE.z, values);
  renderer.setRenderTarget(null);
  shot.dispose();
  depth.dispose();
  out.dispose();
  quad.geometry.dispose();
  quad.material.dispose();
  const at = (i: number, j: number) => {
    const u = THREE.MathUtils.clamp(i, 0, SIZE.x - 1), v = THREE.MathUtils.clamp(j, 0, SIZE.z - 1);
    return values[(v * SIZE.x + u) * 4]! * LOWEST;
  };
  const depths = new Uint8Array(SIZE.x * SIZE.z);
  for (let i = 0; i < depths.length; i++) depths[i] = Math.round(values[i * 4]! * 255);
  const texture = new THREE.DataTexture(depths, SIZE.x, SIZE.z, THREE.RedFormat);
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return {
    depth: texture,
    height(x, z) {
      // Wiersze obrazu idą od dołu, czyli od strony kamery gry (duże z).
      const i = Math.round(((x - AREA.x) / AREA.width) * SIZE.x - 0.5);
      const j = Math.round((1 - (z - AREA.z) / AREA.depth) * SIZE.z - 0.5);
      return (at(i, j) * 2 + at(i - 1, j) + at(i + 1, j) + at(i, j - 1) + at(i, j + 1)) / 6;
    },
  };
}

// Wspólny rzut na dno dla wszystkiego, co dryfuje lub tonie.
export const BED_SHADOW = /* glsl */ `
  uniform sampler2D uBed;
  uniform vec3 uSun;
  varying float vGap;
  float floorY(vec2 xz) {
    vec2 uvBed = (xz - vec2(${AREA.x.toFixed(1)}, ${AREA.z.toFixed(1)})) / vec2(${AREA.width.toFixed(1)}, ${AREA.depth.toFixed(1)});
    return texture2D(uBed, vec2(uvBed.x, 1.0 - uvBed.y)).r * ${LOWEST.toFixed(1)};
  }
  vec3 projectShadow(vec3 p) {
    float air = max(p.y, 0.0);
    vec2 surface = p.xz - uSun.xz * air / uSun.y;
    vec2 ray = uSun.xz / sqrt(1.333 * 1.333 - dot(uSun.xz, uSun.xz));
    float water = max(0.0, min(p.y, 0.0) - floorY(surface));
    water = max(0.0, min(p.y, 0.0) - floorY(surface - ray * water));
    vGap = air + water;
    return vec3(surface.x - ray.x * water, min(p.y, 0.0) - water, surface.y - ray.y * water);
  }`;

export const SHADOW_TONE = /* glsl */ `
  varying float vGap;
  vec4 bedShadow(float opacity) {
    return vec4(0.0, 0.0, 0.0, smoothstep(0.06, 0.82, opacity) * 0.88 * exp(-0.88 * vGap));
  }`;
