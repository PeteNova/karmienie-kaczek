// Słońce wersji 2: kierunek odczytany ze zdjęcia i cienie, które scena rzuca sama na siebie.
import * as THREE from 'three';

/** Kierunek do słońca: nisko z prawej, lekko zza sceny; to samo w art/blender/layout.py. */
export const SUN_LOW = new THREE.Vector3(0.8, 0.56, -0.16).normalize();
const SIZE = 4096;
/** Obszar z cieniami (x, z terenu); dalej kamienie są już za małe, żeby było je widać. */
const AREA = { x0: -10, x1: 10, z0: -12, z1: 4.2, y0: -1, y1: 1.6 };

/** Wspólne dla wszystkich materiałów sceny. */
export const sunUniforms = {
  uSun: { value: SUN_LOW },
  uSunMap: { value: null as THREE.Texture | null },
  uSunMatrix: { value: new THREE.Matrix4() },
};

/** daylight(n, s, o): ile światła dostaje powierzchnia; s = słońce 0..1, o = odsłonięcie od nieba 0..1. Płaski teren ma ok. 1. */
export const SUN_GLSL = /* glsl */ `
  uniform vec3 uSun;
  uniform highp sampler2DShadow uSunMap;
  uniform mat4 uSunMatrix;
  float sunTap(vec3 p) { return texture(uSunMap, p); }
  float sunlit(vec3 world) {
    vec3 p = (uSunMatrix * vec4(world, 1.0)).xyz;
    vec2 inside = step(0.0, p.xy) * step(p.xy, vec2(1.0));
    if (inside.x * inside.y < 0.5) return 0.85;
    const float e = 1.1 / ${SIZE.toFixed(1)};
    return (sunTap(p + vec3(e, e * 0.4, 0.0)) + sunTap(p + vec3(-e * 0.6, e, 0.0)) + sunTap(p - vec3(e * 0.4, e * 1.4, 0.0))) / 3.0;
  }
  vec3 daylight(vec3 n, float s, float o) {
    float direct = max(dot(n, uSun), 0.0) / uSun.y;
    return vec3(0.38, 0.39, 0.41) * (0.6 + 0.4 * n.y) * o + vec3(1.02, 0.89, 0.69) * direct * s;
  }`;

/** Rysuje mapę cieni. Wystarczy raz: słońce i dno się nie ruszają. */
export function castSunShadows(renderer: THREE.WebGLRenderer, scene: THREE.Scene): void {
  const light = new THREE.OrthographicCamera();
  light.position.copy(SUN_LOW).multiplyScalar(30);
  light.lookAt(0, 0, 0);
  light.updateMatrixWorld();
  light.layers.enableAll();
  const box = new THREE.Box3();
  for (const x of [AREA.x0, AREA.x1]) for (const y of [AREA.y0, AREA.y1]) for (const z of [AREA.z0, AREA.z1]) {
    box.expandByPoint(new THREE.Vector3(x, y, z).applyMatrix4(light.matrixWorldInverse));
  }
  Object.assign(light, { left: box.min.x, right: box.max.x, bottom: box.min.y, top: box.max.y, near: -box.max.z - 6, far: -box.min.z + 1 });
  light.updateProjectionMatrix();

  const depth = new THREE.DepthTexture(SIZE, SIZE, THREE.UnsignedIntType);
  depth.compareFunction = THREE.LessEqualCompare;
  depth.minFilter = depth.magFilter = THREE.LinearFilter;
  const target = new THREE.WebGLRenderTarget(SIZE, SIZE, { depthTexture: depth, generateMipmaps: false });
  const material = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      void main() {
        vec4 p = vec4(position, 1.0);
        #ifdef USE_INSTANCING
          p = instanceMatrix * p;
        #endif
        gl_Position = projectionMatrix * modelViewMatrix * p;
      }`,
    fragmentShader: 'void main() { gl_FragColor = vec4(1.0); }',
    polygonOffset: true,
    polygonOffsetFactor: 1.5,
    polygonOffsetUnits: 2,
  });
  // Liście to prostokąty z wyciętym kształtem i leżą płasko: bez własnego cienia.
  const hidden: THREE.Object3D[] = [];
  scene.traverse((o) => { if (o.visible && (o.name.startsWith('leaf') || o.userData.drifting)) hidden.push(o); });
  for (const o of hidden) o.visible = false;
  const previous = scene.overrideMaterial;
  scene.overrideMaterial = material;
  renderer.setRenderTarget(target);
  renderer.clear();
  renderer.render(scene, light);
  renderer.setRenderTarget(null);
  scene.overrideMaterial = previous;
  for (const o of hidden) o.visible = true;
  material.dispose();

  sunUniforms.uSunMatrix.value
    .set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
    .multiply(light.projectionMatrix).multiply(light.matrixWorldInverse);
  sunUniforms.uSunMap.value = depth;
}
