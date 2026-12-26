import { WaterMask } from './water-mask.ts';
// Kamienie, głazy, gałęzie i trawa jako instancje; układ z art/blender/build_props.py.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { GRADE_GLSL } from './grade.ts';
import { leafGrow, LEFT_ROCK, raised, ROCK_SHADOW_GLSL } from './bank.ts';
import { seeded } from './random.ts';
import { createCloudTexture } from './sky.ts';
import { deepen, sunk } from './terrain.ts';
import { BED_SHADOW, SHADOW_TONE, type Bed } from './bed.ts';
import { ABOVE_LAYER, LIVE_LAYER, SUNKEN_LAYER } from './still.ts';
import type { Rock } from './waves.ts';
import { SUN_GLSL, sunUniforms } from './sunlight.ts';
import { WET_GLSL, waterUniforms } from './wet.ts';

/** Dalej niż ta linia nie ma już brzegu: trawa, głazy i pień odpadają; gałęzie zostają na wodzie. */
const FAR_SHORE = -1.5;

/** Liczby na instancję: położenie 3, obrót 4, skala 3, kolor 3. */
const STRIDE = 13;

/** Kępa trawy między kamieniami w lewym dolnym rogu kadru: [model, x, z, wielkość, obrót]. */
const CORNER_TUFTS = [
  ['tuft_0', -1.6, 2.36, 0.42, 0.4], ['tuft_1', -1.52, 2.43, 0.36, 2.1], ['tuft_2', -1.67, 2.47, 0.34, 4.0],
  ['tuft_low_0', -1.5, 2.34, 0.2, 1.2], ['tuft_low_1', -1.66, 2.34, 0.2, 5.1],
] as const;
/** Liście leżące przy tej kępie od początku gry. */
const CORNER_LEAVES = [
  ['leaf_0', -1.36, 2.45, 0.15, 0.7], ['leaf_3', -1.47, 2.56, 0.13, 2.6], ['leaf_5', -1.24, 2.57, 0.12, 4.4],
  ['leaf_1', -1.4, 2.27, 0.11, 5.5], ['leaf_4', -1.72, 2.25, 0.13, 1.7], ['leaf_6', -1.17, 2.37, 0.1, 3.3],
] as const;
/** Zebrane między trawą a głazem: [pomniejszona gałąź ze sceny, x, z, długość, obrót]. */
const DRIFT_STICKS = [
  ['branch3', -1.83, 2.12, 0.24, 0.5], ['branch2', -1.6, 2.17, 0.2, 2.4], ['log', -1.9, 2.38, 0.17, 1.3], ['branch3', -1.4, 2.14, 0.16, 3.2],
  ['branch2', -1.95, 2.15, 0.22, 0.2], ['branch3', -1.72, 2.4, 0.19, 1.9], ['log', -1.52, 2.42, 0.15, 4.4],
  ['branch2', -1.3, 2.4, 0.17, 5.3], ['branch3', -2.05, 2.36, 0.2, 2.8],
  // Przesmyk między dużą kępą a lewym głazem.
  ['branch2', -2.12, 1.82, 0.2, 1.1], ['branch3', -2.02, 1.58, 0.17, 3.7], ['log', -2.2, 2.0, 0.14, 5.9], ['branch2', -2.08, 1.38, 0.15, 2.0],
] as const;
const DRIFT_LEAVES = [
  ['leaf_2', -1.7, 2.25, 0.12, 0.3], ['leaf_7', -1.98, 2.2, 0.11, 3.9], ['leaf_0', -1.48, 2.3, 0.1, 2.0],
  ['leaf_5', -1.86, 2.28, 0.11, 5.2], ['leaf_3', -1.73, 2.03, 0.1, 1.1], ['leaf_6', -1.5, 2.05, 0.09, 4.6],
  ['leaf_4', -1.3, 2.25, 0.1, 0.9], ['leaf_1', -2.0, 2.04, 0.1, 2.9],
  ['leaf_0', -1.9, 2.5, 0.12, 4.9], ['leaf_2', -1.34, 2.08, 0.11, 2.2], ['leaf_5', -1.45, 2.52, 0.1, 0.6],
  ['leaf_7', -1.22, 2.42, 0.11, 1.4], ['leaf_3', -2.12, 2.18, 0.1, 5.8], ['leaf_1', -1.65, 2.52, 0.11, 3.5],
  ['leaf_6', -1.8, 2.14, 0.09, 0.1], ['leaf_4', -1.56, 2.26, 0.09, 4.0], ['leaf_2', -2.14, 2.44, 0.11, 1.0],
  ['leaf_0', -1.14, 2.54, 0.1, 5.0], ['leaf_5', -1.96, 1.96, 0.1, 2.5], ['leaf_7', -1.34, 2.56, 0.09, 3.0],
  ['leaf_0', -2.1, 1.95, 0.12, 0.4], ['leaf_3', -2.02, 1.75, 0.1, 2.3], ['leaf_5', -2.18, 1.68, 0.11, 4.1], ['leaf_1', -2.06, 1.48, 0.1, 5.4],
  ['leaf_2', -2.24, 1.88, 0.1, 1.6], ['leaf_6', -1.98, 1.9, 0.09, 3.2], ['leaf_4', -2.14, 1.56, 0.1, 0.8], ['leaf_7', -2.0, 1.34, 0.09, 4.8],
  ['leaf_0', -2.22, 2.12, 0.11, 2.7], ['leaf_3', -2.06, 2.08, 0.1, 5.1], ['leaf_5', -2.16, 1.28, 0.1, 1.9], ['leaf_2', -1.98, 1.66, 0.09, 3.6],
] as const;

interface Drifter { model: string; x: number; z: number; size: number; turn: number; r: number; stick: boolean }

/** O tyle większe od zwykłych są liście zatrzymane przy kępie. */
const LEAF_GROW = 1.5;

/** Skupisko na wodzie, rozsunięte tak, żeby nic na siebie nie nachodziło; głaz i kępa stoją w miejscu. */
const DRIFT: Drifter[] = (() => {
  const items: Drifter[] = [
    ...DRIFT_STICKS.map(([model, x, z, size, turn]) => ({ model, x, z, size, turn, r: size * 0.45, stick: true })),
    ...[...CORNER_LEAVES, ...DRIFT_LEAVES].map(([model, x, z, size, turn]) => ({ model, x, z, size: size * LEAF_GROW, turn, r: size * LEAF_GROW * 0.42, stick: false })),
  ];
  const fixed = [{ x: LEFT_ROCK.x, z: LEFT_ROCK.z, r: 0.42 }, { x: -1.6, z: 2.41, r: 0.13 }, { x: -2.4, z: 1.62, r: 0.16 }];
  const push = (item: Drifter, other: { x: number; z: number; r: number }, share: number) => {
    const dx = item.x - other.x, dz = item.z - other.z;
    const d = Math.hypot(dx, dz) || 0.001;
    const overlap = item.r + other.r - d;
    if (overlap <= 0) return;
    item.x += (dx / d) * overlap * share;
    item.z += (dz / d) * overlap * share;
  };
  const sticks = items.filter((i) => i.stick);
  for (let round = 0; round < 120; round++) {
    for (const item of items) {
      // Liść niesie woda, aż zatrzyma się na najbliższym patyku (albo na liściu, który już tam utknął).
      if (!item.stick && round < 90) {
        const near = sticks.reduce((a, b) => (Math.hypot(b.x - item.x, b.z - item.z) < Math.hypot(a.x - item.x, a.z - item.z) ? b : a));
        item.x += (near.x - item.x) * 0.06;
        item.z += (near.z - item.z) * 0.06;
      }
      for (const other of items) if (other !== item) push(item, other, 0.5);
      for (const other of fixed) push(item, other, 1);
    }
  }
  return items;
})();

/** Gdzie pływają patyki: tam woda też robi kręgi. */
export const DRIFT_SPOTS = DRIFT.filter((d) => d.stick).map(({ x, z, r }) => ({ x, z, r }));

/**
 * Dryf: całe skupisko przesuwa się razem (więc nic w nim na siebie nie najeżdża), a każda rzecz
 * osobno tylko lekko unosi się i opada.
 */
const DRIFTING = /* glsl */ `
  world.x += 0.035 * sin(uTime * 0.23) + 0.012 * sin(uTime * 0.61);
  world.z += 0.022 * sin(uTime * 0.17 + 1.3);
  world.y += 0.004 * sin(uTime * 1.3 + dot(instanceMatrix[3].xz, vec2(17.0, 11.0)));`;

/** Instancje stojące w miejscu (trawa) dla modelu o tej nazwie, jak wiersze z placement.json. */
function corner(name: string): number[] {
  const rows: number[] = [];
  for (const [model, x, z, size, turn] of CORNER_TUFTS) {
    if (model === name) rows.push(x, raised(x, z) - 0.025, z, 0, Math.sin(turn / 2), 0, Math.cos(turn / 2), size, size * 0.85, size, 0.9, 0.74, 0.55);
  }
  return rows;
}

/** Pływające patyki i liście dla modelu o tej nazwie. */
function drifting(name: string, source: THREE.Object3D): number[] {
  const rows: number[] = [];
  const box = new THREE.Box3().setFromObject(source);
  const middle = box.getCenter(new THREE.Vector3());
  const span = box.getSize(new THREE.Vector3());
  for (const { model, x, z, size, turn, stick } of DRIFT) {
    if (model !== name) continue;
    const spin = [0, Math.sin(turn / 2), 0, Math.cos(turn / 2)];
    if (!stick) {
      // Tuż nad taflą.
      rows.push(x, 0.012, z, ...spin, size, size, size, 0.95, 0.86, 0.72);
      continue;
    }
    // Gałąź zmniejszona do długości patyka; środek modelu trafia w podane miejsce.
    const scale = (1.6 * size) / Math.max(span.x, span.y, span.z);
    const off = middle.clone().multiplyScalar(scale).applyAxisAngle(new THREE.Vector3(0, 1, 0), turn);
    rows.push(x - off.x, 0.02 - off.y, z - off.z, ...spin, scale, scale, scale, 0.85, 0.72, 0.6);
  }
  return rows;
}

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
${SUN_GLSL}
${WET_GLSL}`;
const END = /* glsl */ `
    #include <colorspace_fragment>`;

function createMaterials(grain: THREE.Texture) {
  const uniforms = (map: THREE.Texture) => ({ uMap: { value: map }, ...sunUniforms, ...waterUniforms, uTime: time });
  const time = { value: 0 };
  const stone = new THREE.ShaderMaterial({
    uniforms: uniforms(grain),
    vertexShader: vertex(),
    fragmentShader: `${FRAGMENT_HEAD}
      ${ROCK_SHADOW_GLSL}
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
        float sun = sunlit(vWorld + normalize(vNormalW) * 0.012);
        float h = aboveWater(vWorld);
        // Kamyki pod wodą w cieniu lewego głazu ciemnieją razem z dnem.
        float rock = h < 0.0 ? rockShadow(vWorld.xz) : 0.0;
        vec3 light = daylight(n, sun * (1.0 - 0.75 * rock), mix(0.35, 1.0, open) * (1.0 - 0.35 * rock));
        gl_FragColor = vec4(grade(wetColor(color, h) * light + wetGloss(vWorld, n, h, sun), vWorld.z), 1.0);${END}
      }`,
  });
  /** Drewno z Tripo; `normal` to mapa drobnych nierówności kory. */
  const textured = (map: THREE.Texture, baked: number, tone: number, normal?: THREE.Texture) => new THREE.ShaderMaterial({
    uniforms: { ...uniforms(map), uNormal: { value: normal ?? null } },
    vertexShader: vertex(),
    fragmentShader: `${FRAGMENT_HEAD}
      uniform sampler2D uNormal;
      void main() {
        keepPart(vWorld);
        vec3 color = texture2D(uMap, vUv2).rgb * vColor * ${tone.toFixed(2)};
        // Tekstury z Tripo mają już część światła ze zdjęcia.
        vec3 n = normalize(vNormalW);
        ${normal ? /* glsl */ `// Kierunki tekstury na powierzchni liczone z pochodnych, bo model nie ma stycznych.
        vec3 px = dFdx(vWorld), py = dFdy(vWorld);
        vec2 ux = dFdx(vUv2), uy = dFdy(vUv2);
        vec3 a = cross(py, n), b = cross(n, px);
        vec3 t = a * ux.x + b * uy.x, s = a * ux.y + b * uy.y;
        float size = max(dot(t, t), dot(s, s));
        vec3 bump = texture2D(uNormal, vUv2).xyz * 2.0 - 1.0;
        // Oś V tekstury w pliku GLB biegnie w dół.
        if (size > 0.0) n = normalize((t * bump.x - s * bump.y) * inversesqrt(size) + n * bump.z);` : ''}
        float sun = sunlit(vWorld + n * 0.012);
        float h = aboveWater(vWorld);
        vec3 light = mix(daylight(n, sun, 1.0), vec3(0.8), ${baked.toFixed(2)});
        color = wetColor(color, h) * light * mix(0.5, 1.0, smoothstep(0.02, 0.16, vLocal.y));
        gl_FragColor = vec4(grade(color + wetGloss(vWorld, n, h, sun), 0.0), 1.0);${END}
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
        keepPart(vWorld);
        vec4 texel = texture2D(uMap, vUv2);
        if (texel.a < 0.5) discard;
        vec3 n = normalize(vNormalW);
        gl_FragColor = vec4(grade(texel.rgb * vColor * daylight(n.y < 0.0 ? -n : n, sunlit(vWorld + vec3(0.0, 0.012, 0.0)), 0.9), 0.0), 1.0);${END}
      }`,
  });
  /** Głazy: kolor z modelu, ziarno i pęknięcia nałożone z trzech stron; suche, mokre tylko przy wodzie, omszałe od strony cienia. */
  const boulder = (map: THREE.Texture, detail: THREE.Texture, normal: THREE.Texture) => new THREE.ShaderMaterial({
    uniforms: { ...uniforms(map), uDetail: { value: detail }, uNormal: { value: normal } },
    vertexColors: true,
    vertexShader: vertex(),
    fragmentShader: `${FRAGMENT_HEAD}
      uniform sampler2D uDetail, uNormal;
      void main() {
        keepPart(vWorld);
        vec3 n = normalize(vNormalW);
        vec3 w = pow(abs(n), vec3(4.0));
        w /= w.x + w.y + w.z;
        vec3 p = vWorld * 1.25 + vSeed * 7.0;
        float grain = dot(texture2D(uDetail, p.zy).rgb * w.x + texture2D(uDetail, p.xz).rgb * w.y + texture2D(uDetail, p.xy).rgb * w.z, vec3(0.333));
        vec2 bx = texture2D(uNormal, p.zy).xy * 2.0 - 1.0, by = texture2D(uNormal, p.xz).xy * 2.0 - 1.0, bz = texture2D(uNormal, p.xy).xy * 2.0 - 1.0;
        vec3 bumped = normalize(n + (vec3(0.0, bx.y, bx.x) * w.x + vec3(by.x, 0.0, by.y) * w.y + vec3(bz, 0.0) * w.z) * 1.1);
        // Szary kamień (zieleń ze zdjęcia wygaszona); jasne i ciemne ziarna oraz pęknięcia ze skanu skały.
        vec3 color = texture2D(uMap, vUv2).rgb;
        color = mix(color, vec3(dot(color, vec3(0.3, 0.59, 0.11))), 0.9);
        color *= (0.3 + grain * 3.6) * vColor * vec3(1.02, 0.97, 0.9);
        float patchy = texture2D(uDetail, p.xz * 0.23 + p.y * 0.17).g;
        // Wygrzany w słońcu: jaśniejszy i cieplejszy ku górze.
        color *= mix(vec3(1.0), vec3(1.2, 1.16, 1.08), smoothstep(0.0, 0.25, vWorld.y));
        float sun = sunlit(vWorld + n * 0.014);
        float h = aboveWater(vWorld) - (patchy - 0.22) * 0.06;
        // Ciemniejszy tylko tam, gdzie dotyka go woda; bez zielonego nalotu, który ma reszta brzegu.
        color *= mix(1.0, mix(0.55, 0.72, 1.0 - smoothstep(-0.015, 0.004, h)), 1.0 - smoothstep(0.012, 0.055, h));
        // Od strony cienia lekki, zamszowy mech: matowy, z postrzępioną granicą, nad linią wody.
        float away = (1.0 - smoothstep(0.22, 0.75, dot(n, uSun) + (patchy - 0.2) * 0.35 + (grain - 0.2) * 0.3))
          * (1.0 - smoothstep(0.62, 0.86, n.y)); // wierzch zostaje goły
        float fuzz = texture2D(uDetail, p.xz * 3.1 + p.y * 2.3).g;
        float velvet = away * smoothstep(0.035, 0.09, h + (fuzz - 0.2) * 0.08);
        // Lewy głaz pokazuje kamerze słoneczny bok: mech zachodzi od strony cienia także na jego widoczną lewą część.
        float shade = (1.0 - smoothstep(0.45, 0.62, distance(vWorld.xz, vec2(${LEFT_ROCK.x}, ${LEFT_ROCK.z}))))
          * (1.0 - smoothstep(-1.78, -1.42, vWorld.x + (patchy - 0.22) * 0.35 + (fuzz - 0.2) * 0.25))
          * (1.0 - smoothstep(0.86, 0.995, n.y));
        velvet = max(velvet, shade * smoothstep(0.004, 0.04, h + (fuzz - 0.2) * 0.08));
        color = mix(color, vec3(0.15, 0.21, 0.045) * (0.55 + fuzz * 2.2), velvet * 0.8);
        vec3 light = daylight(normalize(mix(bumped, n, velvet)), sun, mix(0.7, 1.0, smoothstep(0.0, 0.2, vLocal.y)));
        // Meszek jaśnieje na obrzeżach, jak zamsz.
        color += vec3(0.08, 0.105, 0.027) * velvet * pow(1.0 - abs(dot(n, normalize(cameraPosition - vWorld))), 2.0);
        gl_FragColor = vec4(grade(color * light + wetGloss(vWorld, bumped, h, sun), vWorld.z), 1.0);${END}
      }`,
  });
  /** Ten sam wygląd (i te same uniformy, więc zegar chodzi), tylko wierzchołki dryfują. */
  const drift = (still: THREE.ShaderMaterial) => new THREE.ShaderMaterial({
    uniforms: still.uniforms, vertexShader: vertex(DRIFTING), fragmentShader: still.fragmentShader, side: still.side,
  });
  return { stone, textured, grass, leaf, boulder, drift, time };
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
  /** Przekroje kamieni i pni na poziomie wody: odbijają się od nich fale. */
  rocks: Rock[];
  mask: WaterMask;
  addShadows(bed: Bed): void;
  /** Przeszkody dla kaczek. */
  solid: Rock[];
  twigs: Rock[];
  /** Drobne punkty, w których gałęzie przecinają taflę: tam rozbijają się fale. */
  waterline: Rock[];
  update(time: number): void;
}

export async function loadScenery(): Promise<Scenery> {
  const textures = new THREE.TextureLoader();
  const [gltf, placement, leaves, rock, rockNormal, bark2, bark3] = await Promise.all([
    new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync('assets/v2/props.glb'),
    fetch('assets/v2/placement.json').then((r) => r.json() as Promise<Record<string, number[]>>),
    textures.loadAsync('assets/v2/leaves.webp'),
    textures.loadAsync('assets/v2/rock.webp'),
    textures.loadAsync('assets/v2/rock_nor.webp'),
    textures.loadAsync('assets/v2/branch2_nor.webp'),
    textures.loadAsync('assets/v2/branch3_nor.webp'),
  ]);
  const materials = createMaterials(createStoneNoise());
  leaves.flipY = false;
  leaves.colorSpace = THREE.SRGBColorSpace;
  const leaf = materials.leaf(leaves);
  for (const t of [rock, rockNormal]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
  }
  rock.colorSpace = THREE.SRGBColorSpace;
  const bark: Record<string, THREE.Texture> = { branch2: bark2, branch3: bark3 };
  for (const t of [bark2, bark3]) {
    t.flipY = false; // układ jak w pliku GLB
    t.anisotropy = 8;
  }
  const shared = new Map<THREE.Texture, THREE.ShaderMaterial>();
  const root = new THREE.Group();
  gltf.scene.updateMatrixWorld(true);
  const position = new THREE.Vector3();
  const rotation = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const matrix = new THREE.Matrix4();
  const mask = new WaterMask();
  const rocks: Rock[] = [];
  const tufts: Rock[] = [];
  const banks = new Map<string, Rock>();
  const twigs = new Map<string, Rock>();
  const waterline = new Map<string, Rock>();
  const vertex = new THREE.Vector3();
  gltf.scene.traverse((source) => {
    if (!(source instanceof THREE.Mesh)) return;
    // Kępki mchu z pliku pomijamy: głazy stoją suche i gołe.
    const placed = placement[source.name];
    if (!placed) return;
    // Drobiazgi dna opadają razem z dnem, reszta z dalszego planu znika.
    const onBed = /^(pebble|clod|twig|leaf)/.test(source.name);
    const rows: number[] = [];
    for (let i = 0; i < placed.length; i += STRIDE) {
      const row = placed.slice(i, i + STRIDE);
      // Liście z dawnego brzegu w głębi znikają razem z nim.
      if (source.name.startsWith('leaf') && row[2]! < FAR_SHORE) continue;
      // Na podniesionym dnie trawa i kamyki stoją na jego wierzchu; żaden kamyk nie wystaje nad wodę.
      if (source.name.startsWith('leaf')) for (const k of [7, 8, 9]) row[k]! *= leafGrow(row[2]!);
      const shallow = raised(row[0]!, row[2]!);
      if (source.name.startsWith('tuft')) row[1] = Math.max(row[1]!, shallow - 0.025);
      // Kamyk siada na podniesionym dnie do połowy zagrzebany; duży głębiej, żeby nie przebił tafli.
      if (onBed) row[1] = Math.max(deepen(row[0]!, row[1]!, row[2]!), Math.min(shallow, -0.015 - 0.2 * row[8]!));
      else if ((row[2]! < FAR_SHORE || sunk(row[0]!, row[2]!) > 0.5) && !/^(branch|log)/.test(source.name)) continue;
      rows.push(...row);
    }
    rows.push(...corner(source.name));
    const floats = drifting(source.name, source);
    if (!rows.length && !floats.length) return;
    let material = source.name.startsWith('tuft') ? materials.grass : source.name.startsWith('leaf') ? leaf : materials.stone;
    const map = (source.material as THREE.MeshStandardMaterial).map;
    if (map && /^(boulder|grey)/.test(source.name)) {
      material = shared.get(map) ?? materials.boulder(map, rock, rockNormal);
      shared.set(map, material);
    } else if (map) {
      material = shared.get(map) ?? (/^(fern|weed)/.test(source.name) ? materials.leaf(map)
        : /^(branch|stump|log)/.test(source.name) ? materials.textured(map, 0.12, 1.1, bark[source.name]) : materials.textured(map, 0.12, 0.85));
      shared.set(map, material);
    }
    // Bez tego kora widziana z ukosa się rozmazuje.
    if (map && /^(branch|log|stump)/.test(source.name)) map.anisotropy = 8;
    restoreScale(source);
    if (/^(boulder|grey|stump)/.test(source.name)) {
      source.geometry.computeBoundingBox();
      const box = source.geometry.boundingBox!;
      for (let i = 0; i < rows.length; i += STRIDE) {
        const [x, y, z] = [rows[i]!, rows[i + 1]!, rows[i + 2]!];
        const size = rows[i + 7]!;
        const r = 0.2 * (box.max.x - box.min.x + box.max.z - box.min.z) * size;
        if (y + box.max.y * size > 0 && y + box.min.y * size < 0 && r > 0.08) rocks.push({ x, z, r });
      }
    }
    if (rows.length) add(source, material, rows, material === materials.grass);
    if (floats.length) {
      const moving = materials.drift(material);
      add(source, moving, floats, true, true);
    }
    if (/^(boulder|grey|stump)/.test(source.name)) {
      // Kaczki omijają prawdziwy obrys na wodzie: kółko z rozmiaru modelu gubiło nieregularne i pochylone głazy.
      const points = source.geometry.getAttribute('position');
      for (let i = 0; i < rows.length; i += STRIDE) {
        const row = rows.slice(i, i + STRIDE);
        matrix.compose(position.fromArray(row, 0), rotation.fromArray(row, 3), scale.fromArray(row, 7));
        for (let j = 0; j < points.count; j++) {
          vertex.fromBufferAttribute(points, j).applyMatrix4(matrix);
          if (vertex.y < -0.05 || vertex.y > 0.3) continue;
          const x = Math.round(vertex.x / 0.12) * 0.12;
          const z = Math.round(vertex.z / 0.12) * 0.12;
          banks.set(`${x.toFixed(2)} ${z.toFixed(2)}`, { x, z, r: 0.09 });
        }
      }
    }
    if (source.name.startsWith('tuft')) {
      source.geometry.computeBoundingBox();
      const box = source.geometry.boundingBox!;
      for (let i = 0; i < rows.length; i += STRIDE) {
        const r = 0.2 * (box.max.x - box.min.x + box.max.z - box.min.z) * rows[i + 7]!;
        if (r > 0.08) tufts.push({ x: rows[i]!, z: rows[i + 2]!, r });
      }
    }
    if (/^(branch|log)/.test(source.name)) {
      // Gałąź jest długa i rozłożysta: zbieramy kratki, w których wystaje nad wodę.
      const points = source.geometry.getAttribute('position');
      for (let i = 0; i < rows.length; i += STRIDE) {
        const row = rows.slice(i, i + STRIDE);
        matrix.compose(position.fromArray(row, 0), rotation.fromArray(row, 3), scale.fromArray(row, 7));
        for (let j = 0; j < points.count; j += 3) {
          vertex.fromBufferAttribute(points, j).applyMatrix4(matrix);
          if (Math.abs(vertex.y) < 0.04) waterline.set(`${Math.round(vertex.x / 0.06)} ${Math.round(vertex.z / 0.06)}`, { x: vertex.x, z: vertex.z, r: 0.035 });
          if (vertex.y < -0.05 || vertex.y > 0.5) continue;
          const x = Math.round(vertex.x / 0.3) * 0.3;
          const z = Math.round(vertex.z / 0.3) * 0.3;
          twigs.set(`${x.toFixed(1)} ${z.toFixed(1)}`, { x, z, r: 0.18 });
        }
      }
    }
  });
  function add(source: THREE.Mesh, material: THREE.ShaderMaterial, rows: number[], moves: boolean, floating = false): void {
    const count = rows.length / STRIDE;
    const mesh = new THREE.InstancedMesh(source.geometry, material, count);
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const r = rows.slice(i * STRIDE, (i + 1) * STRIDE);
      position.fromArray(r, 0);
      rotation.fromArray(r, 3);
      scale.fromArray(r, 7);
      mesh.setMatrixAt(i, matrix.compose(position, rotation, scale));
      if (/^(boulder|grey|stump|branch|log|tuft)/.test(source.name)) {
        mask.add(source.geometry, matrix, source.name.startsWith('tuft'), /^(branch|log|stump)/.test(source.name));
      }
      colors.set(r.slice(10), i * 3);
    }
    mesh.instanceColor = new THREE.InstancedBufferAttribute(colors, 3);
    mesh.name = source.name;
    mesh.userData.drifting = floating;
    mesh.frustumCulled = false;
    // Trawa się kołysze, reszta stoi.
    if (moves) mesh.layers.set(LIVE_LAYER);
    else if (/^(boulder|grey|stump|branch|log|fern|weed)/.test(source.name)) mesh.layers.enable(ABOVE_LAYER);
    root.add(mesh);
  }
  // Symulacja bierze pod uwagę tylko największe.
  rocks.sort((a, b) => b.r - a.r);
  function addShadows(bed: Bed) {
    for (const mesh of [...root.children]) {
      if (!(mesh instanceof THREE.InstancedMesh) || !mesh.userData.drifting) continue;
      const leaf = mesh.name.startsWith('leaf');
      const shadow = new THREE.InstancedMesh(mesh.geometry, new THREE.ShaderMaterial({
        uniforms: { ...mesh.material.uniforms, uBed: { value: bed.depth } },
        side: THREE.DoubleSide, transparent: true, depthWrite: true,
        vertexShader: `
          uniform float uTime;
          varying vec2 vUv2;
          ${BED_SHADOW}
          void main() {
            vec4 world = modelMatrix * instanceMatrix * vec4(position, 1.0);
            ${mesh.userData.physics ? '' : DRIFTING}
            vUv2 = uv;
            gl_Position = projectionMatrix * viewMatrix * vec4(projectShadow(world.xyz), 1.0);
          }`,
        fragmentShader: `
          uniform sampler2D uMap;
          varying vec2 vUv2;
          ${SHADOW_TONE}
          void main() {
            float alpha = ${leaf ? 'texture2D(uMap, vUv2, min(2.4, vGap * 2.8)).a' : '1.0'};
            if (alpha < 0.06) discard;
            gl_FragColor = bedShadow(alpha);
          }`,
      }), mesh.count);
      shadow.instanceMatrix = mesh.instanceMatrix;
      shadow.frustumCulled = false;
      shadow.layers.set(SUNKEN_LAYER);
      shadow.userData.noMirror = true;
      shadow.renderOrder = -1;
      root.add(shadow);
    }
  }
  return { root, mask, addShadows, rocks, solid: [...rocks, ...tufts, ...banks.values()], twigs: [...twigs.values()], waterline: [...waterline.values()], update: (time) => { materials.time.value = time; } };
}
