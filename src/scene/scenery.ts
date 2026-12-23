// Kamienie, głazy, gałęzie i trawa jako instancje; układ z art/blender/build_props.py.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { GRADE_GLSL } from './grade.ts';
import { createCloudTexture, SUN } from './sky.ts';

/** Liczby na instancję: położenie 3, obrót 4, skala 3, kolor 3. */
const STRIDE = 13;

const VERTEX_HEAD = /* glsl */ `
  varying vec3 vColor;
  varying vec3 vNormalW;
  varying vec3 vLocal;
  varying vec3 vWorld;
  varying vec2 vUv2;
  uniform float uTime;`;
const vertex = (move = '') => /* glsl */ `${VERTEX_HEAD}
  void main() {
    vec4 world = modelMatrix * instanceMatrix * vec4(position, 1.0);
    ${move}
    vLocal = position;
    vWorld = world.xyz;
    vNormalW = mat3(instanceMatrix) * normal;
    vUv2 = uv;
    vColor = instanceColor;
    #ifdef USE_COLOR
      vColor *= color.rgb;
    #endif
    gl_Position = projectionMatrix * viewMatrix * world;
  }`;
const FRAGMENT_HEAD = /* glsl */ `
  uniform sampler2D uMap;
  uniform vec3 uSun;
  varying vec3 vColor;
  varying vec3 vNormalW;
  varying vec3 vLocal;
  varying vec3 vWorld;
  varying vec2 vUv2;
  ${GRADE_GLSL}
  // Światło jak w kaflach podłoża: 1 na płaskim, oświetlonym terenie.
  vec3 daylight(vec3 n) {
    float sun = max(dot(n, uSun), 0.0) / uSun.y;
    return vec3(0.27, 0.27, 0.26) * (0.55 + 0.45 * n.y) + vec3(0.8, 0.74, 0.63) * sun;
  }`;
const END = /* glsl */ `
    #include <colorspace_fragment>`;

function createMaterials(grain: THREE.Texture) {
  const uniforms = (map: THREE.Texture) => ({ uMap: { value: map }, uSun: { value: SUN }, uTime: time });
  const time = { value: 0 };
  const stone = new THREE.ShaderMaterial({
    uniforms: uniforms(grain),
    vertexShader: vertex(),
    fragmentShader: `${FRAGMENT_HEAD}
      void main() {
        vec3 n = normalize(vNormalW);
        vec2 p = vLocal.xz * 0.55 + vWorld.xz * 0.02 + vColor.rg * 3.0 + vLocal.y * 0.4;
        float soft = texture2D(uMap, p).r - 0.5, fine = texture2D(uMap, p * 5.0).r - 0.5;
        vec3 color = vColor * (1.0 + soft * 0.6 + fine * 0.8);
        // Przy ziemi kamień jest zasłonięty przez podłoże i sąsiadów.
        float open = smoothstep(-0.075, 0.1, vLocal.y);
        gl_FragColor = vec4(grade(color * daylight(n) * mix(0.3, 1.12, open), vWorld.z), 1.0);${END}
      }`,
  });
  const textured = (map: THREE.Texture, baked: number, tone: number) => new THREE.ShaderMaterial({
    uniforms: uniforms(map),
    vertexShader: vertex(),
    fragmentShader: `${FRAGMENT_HEAD}
      void main() {
        vec3 color = texture2D(uMap, vUv2).rgb * vColor * ${tone.toFixed(2)};
        // Tekstury z Tripo mają już część światła ze zdjęcia.
        vec3 light = mix(daylight(normalize(vNormalW)), vec3(1.0), ${baked.toFixed(2)});
        gl_FragColor = vec4(grade(color * light * mix(0.5, 1.0, smoothstep(0.02, 0.16, vLocal.y)), 0.0), 1.0);${END}
      }`,
  });
  const grass = new THREE.ShaderMaterial({
    uniforms: uniforms(grain),
    vertexColors: true,
    side: THREE.DoubleSide,
    vertexShader: vertex(/* glsl */ `
      float k = max(position.y, 0.0);
      world.x += k * k * 0.035 * sin(uTime * 1.1 + world.x * 0.9 + world.z * 0.6);
      world.z += k * k * 0.02 * sin(uTime * 0.8 + world.x * 0.5);`),
    fragmentShader: `${FRAGMENT_HEAD}
      void main() { gl_FragColor = vec4(grade(vColor * mix(0.55, 1.6, abs(dot(normalize(vNormalW), uSun))), 0.0), 1.0);${END} }`,
  });
  return { stone, textured, grass, time };
}

/** Kompresja zapisuje wierzchołki w innej skali; shadery liczą plamki i cień przy ziemi w skali modelu. */
function restoreScale(source: THREE.Mesh): void {
  const packed = source.geometry.getAttribute('position');
  const values = new Float32Array(packed.count * 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < packed.count; i++) v.fromBufferAttribute(packed, i).applyMatrix4(source.matrixWorld).toArray(values, i * 3);
  source.geometry.setAttribute('position', new THREE.BufferAttribute(values, 3));
}

export interface Scenery {
  root: THREE.Group;
  update(time: number): void;
}

export async function loadScenery(): Promise<Scenery> {
  const [gltf, placement] = await Promise.all([
    new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync('/assets/v2/props.glb'),
    fetch('/assets/v2/placement.json').then((r) => r.json() as Promise<Record<string, number[]>>),
  ]);
  const materials = createMaterials(createCloudTexture(256));
  const shared = new Map<THREE.Texture, THREE.ShaderMaterial>();
  const root = new THREE.Group();
  gltf.scene.updateMatrixWorld(true);
  const position = new THREE.Vector3();
  const rotation = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const matrix = new THREE.Matrix4();
  gltf.scene.traverse((source) => {
    if (!(source instanceof THREE.Mesh)) return;
    const rows = placement[source.name];
    if (!rows) return;
    let material = source.name.startsWith('tuft') ? materials.grass : materials.stone;
    const map = (source.material as THREE.MeshStandardMaterial).map;
    if (map) {
      material = shared.get(map) ?? (source.name === 'branch' ? materials.textured(map, 0.3, 1) : materials.textured(map, 0.45, 0.72));
      shared.set(map, material);
    }
    restoreScale(source);
    const count = rows.length / STRIDE;
    const mesh = new THREE.InstancedMesh(source.geometry, material, count);
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const r = rows.slice(i * STRIDE, (i + 1) * STRIDE);
      position.fromArray(r, 0);
      rotation.fromArray(r, 3);
      scale.fromArray(r, 7);
      mesh.setMatrixAt(i, matrix.compose(position, rotation, scale));
      colors.set(r.slice(10), i * 3);
    }
    mesh.instanceColor = new THREE.InstancedBufferAttribute(colors, 3);
    mesh.name = source.name;
    mesh.frustumCulled = false;
    root.add(mesh);
  });
  return { root, update: (time) => { materials.time.value = time; } };
}
