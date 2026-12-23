// Kamienie, głazy, gałęzie i trawa jako instancje; układ z art/blender/build_props.py.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { GRADE_GLSL } from './grade.ts';
import { seeded } from './random.ts';
import { createCloudTexture } from './sky.ts';
import { LIVE_LAYER } from './still.ts';
import { SUN_GLSL, sunUniforms } from './sunlight.ts';

/** Liczby na instancję: położenie 3, obrót 4, skala 3, kolor 3. */
const STRIDE = 13;

const VERTEX_HEAD = /* glsl */ `
  varying vec3 vColor;
  varying vec3 vNormalW;
  varying vec3 vLocal;
  varying vec3 vWorld;
  varying vec2 vUv2;
  varying float vSeed;
  uniform float uTime;`;
const vertex = (move = '', end = '', head = '') => /* glsl */ `${VERTEX_HEAD}
  ${head}
  void main() {
    vec4 world = modelMatrix * instanceMatrix * vec4(position, 1.0);
    ${move}
    vLocal = position;
    vWorld = world.xyz;
    vNormalW = mat3(instanceMatrix) * normal;
    vUv2 = uv;
    vColor = instanceColor;
    vSeed = fract(dot(instanceMatrix[3].xz, vec2(12.71, 31.17)));
    #ifdef USE_COLOR
      vColor *= color.rgb;
    #endif
    ${end}
    gl_Position = projectionMatrix * viewMatrix * world;
  }`;
const FRAGMENT_HEAD = /* glsl */ `
  uniform sampler2D uMap;
  varying vec3 vColor;
  varying vec3 vNormalW;
  varying vec3 vLocal;
  varying vec3 vWorld;
  varying vec2 vUv2;
  varying float vSeed;
  ${GRADE_GLSL}
${SUN_GLSL}`;
const END = /* glsl */ `
    #include <colorspace_fragment>`;

function createMaterials(grain: THREE.Texture) {
  const uniforms = (map: THREE.Texture) => ({ uMap: { value: map }, ...sunUniforms, uTime: time });
  const time = { value: 0 };
  const stone = new THREE.ShaderMaterial({
    uniforms: uniforms(grain),
    vertexShader: vertex(),
    fragmentShader: `${FRAGMENT_HEAD}
      void main() {
        vec3 n = normalize(vNormalW);
        // Każdy kamień ma własny wycinek szumu i własny rodzaj rysunku.
        float kind = fract(vSeed * 7.13);
        vec2 p = vLocal.xz * 0.5 + vec2(vSeed, vSeed * 3.7) + vLocal.y * 0.45;
        p = mat2(0.8, 0.6, -0.6, 0.8) * p;
        float soft = texture2D(uMap, p).r - 0.5, fine = texture2D(uMap, p * 0.45 + 0.3).g - 0.5;
        vec3 color = vColor * (1.0 + soft * 0.9 + fine * 0.5);
        // Granit: jasne i ciemne ziarna.
        float speck = texture2D(uMap, p * 1.1).g - 0.5;
        color *= 1.0 + speck * (kind < 0.35 ? 1.5 : 0.4);
        // Nieliczne kamienie mają jasną, nierówną żyłkę.
        if (kind > 0.93) {
          float angle = vSeed * 40.0;
          float band = dot(vLocal.xz, vec2(cos(angle), sin(angle))) + vLocal.y * 0.8 + soft * 0.6;
          color = mix(color, vec3(0.3, 0.28, 0.23), smoothstep(0.03, 0.0, abs(band - 0.12 + vSeed * 0.2)) * (0.45 + fine));
        }
        // Rdzawe zacieki i zaschnięty muł, najwięcej przy ziemi.
        color = mix(color, color * vec3(1.35, 0.92, 0.6), smoothstep(0.02, 0.2, soft + kind * 0.1 - 0.04) * 0.6);
        float dirt = smoothstep(0.06, -0.06, vLocal.y + soft * 0.3 + fine * 0.1);
        color = mix(color, vec3(0.105, 0.07, 0.042) * (1.0 + fine), dirt * 0.65);
        // Nierówna powierzchnia załamuje światło.
        n = normalize(n + vec3(soft, 0.0, fine) * 0.45);
        float open = smoothstep(-0.075, 0.1, vLocal.y);
        vec3 light = daylight(n, sunlit(vWorld + normalize(vNormalW) * 0.012), mix(0.35, 1.0, open));
        gl_FragColor = vec4(grade(color * light, vWorld.z), 1.0);${END}
      }`,
  });
  const textured = (map: THREE.Texture, baked: number, tone: number) => new THREE.ShaderMaterial({
    uniforms: uniforms(map),
    vertexShader: vertex(),
    fragmentShader: `${FRAGMENT_HEAD}
      void main() {
        vec3 color = texture2D(uMap, vUv2).rgb * vColor * ${tone.toFixed(2)};
        // Tekstury z Tripo mają już część światła ze zdjęcia.
        vec3 n = normalize(vNormalW);
        vec3 light = mix(daylight(n, sunlit(vWorld + n * 0.012), 1.0), vec3(0.8), ${baked.toFixed(2)});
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
      world.z += k * k * 0.02 * sin(uTime * 0.8 + world.x * 0.5);`,
      'vSun = sunlit(world.xyz + uSun * 0.03);', `varying float vSun;\n${SUN_GLSL}`),
    fragmentShader: `${FRAGMENT_HEAD}
      varying float vSun;
      void main() {
        // Źdźbła prześwitują, więc od słońca świecą z obu stron.
        float facing = abs(dot(normalize(vNormalW), uSun));
        vec3 light = vec3(0.36, 0.38, 0.38) + vec3(1.0, 0.86, 0.6) * (0.35 + 1.1 * facing) * vSun;
        gl_FragColor = vec4(grade(vColor * light, 0.0), 1.0);${END}
      }`,
  });
  /** Liście i rośliny z kształtem wyciętym w teksturze; prześwitują pod słońce. */
  const leaf = (map: THREE.Texture) => new THREE.ShaderMaterial({
    uniforms: uniforms(map),
    side: THREE.DoubleSide,
    vertexShader: vertex(),
    fragmentShader: `${FRAGMENT_HEAD}
      void main() {
        vec4 texel = texture2D(uMap, vUv2);
        if (texel.a < 0.5) discard;
        vec3 n = normalize(vNormalW);
        gl_FragColor = vec4(grade(texel.rgb * vColor * daylight(n.y < 0.0 ? -n : n, sunlit(vWorld + vec3(0.0, 0.012, 0.0)), 0.9), 0.0), 1.0);${END}
      }`,
  });
  return { stone, textured, grass, leaf, time };
}

/** Kompresja zapisuje wierzchołki w innej skali; shadery liczą plamki i cień przy ziemi w skali modelu. */
function restoreScale(source: THREE.Mesh): void {
  const packed = source.geometry.getAttribute('position');
  const values = new Float32Array(packed.count * 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < packed.count; i++) v.fromBufferAttribute(packed, i).applyMatrix4(source.matrixWorld).toArray(values, i * 3);
  source.geometry.setAttribute('position', new THREE.BufferAttribute(values, 3));
}

/** Szum kamieni: R - miękkie plamy, G - nieregularne ziarno bez kratki. */
function createStoneNoise(size = 256): THREE.DataTexture {
  const texture = createCloudTexture(size);
  const data = texture.image.data as Uint8Array;
  const random = seeded(20261223);
  const raw = Float32Array.from({ length: size * size }, () => random() - 0.5);
  const at = (x: number, y: number) => raw[((y + size) % size) * size + ((x + size) % size)]!;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let v = 0;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) v += at(x + i, y + j) / ((1 + Math.abs(i)) * (1 + Math.abs(j)));
      data[(y * size + x) * 4 + 1] = Math.max(0, Math.min(255, 128 + v * 90));
    }
  }
  texture.needsUpdate = true;
  return texture;
}

export interface Scenery {
  root: THREE.Group;
  update(time: number): void;
}

export async function loadScenery(): Promise<Scenery> {
  const [gltf, placement, leaves] = await Promise.all([
    new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync('/assets/v2/props.glb'),
    fetch('/assets/v2/placement.json').then((r) => r.json() as Promise<Record<string, number[]>>),
    new THREE.TextureLoader().loadAsync('/assets/v2/leaves.webp'),
  ]);
  const materials = createMaterials(createStoneNoise());
  leaves.flipY = false;
  leaves.colorSpace = THREE.SRGBColorSpace;
  const leaf = materials.leaf(leaves);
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
    let material = source.name.startsWith('tuft') ? materials.grass : source.name.startsWith('leaf') ? leaf : materials.stone;
    const map = (source.material as THREE.MeshStandardMaterial).map;
    if (map) {
      material = shared.get(map) ?? (/^(fern|weed)/.test(source.name) ? materials.leaf(map)
        : /^(branch|stump|log)/.test(source.name) ? materials.textured(map, 0.12, 1.1) : materials.textured(map, 0.12, 0.85));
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
    // Trawa się kołysze, reszta stoi.
    if (material === materials.grass) mesh.layers.set(LIVE_LAYER);
    root.add(mesh);
  });
  return { root, update: (time) => { materials.time.value = time; } };
}
