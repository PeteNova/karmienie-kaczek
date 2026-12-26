// Liście na stawie: pływające (na początku tylko na pierwszym planie) i co kilka sekund jeden
// spadający (co jakiś czas dużo naraz, game/leaf-fall.ts), który zostawia krąg, chwilę pływa, a potem powoli opada na dno.
import * as THREE from 'three';
import { Drift, type Swimmer } from '../game/drift.ts';
import { LeafFall, LEAVES } from '../game/leaf-fall.ts';
import { diveAt, leafAt, leafCurl, leafPath, sinkHeight, type LeafPath } from '../game/leaf-path.ts';
import { keepOut, OBSTACLES, type Point } from '../game/pond.ts';
import { restOn, spread } from '../game/spread.ts';
import { GRADE_GLSL } from './grade.ts';
import { leafGrow } from './bank.ts';
import { seeded } from './random.ts';
import { BED_SHADOW, SHADOW_TONE, type Bed } from './bed.ts';
import { LIVE_LAYER, SUNKEN_LAYER } from './still.ts';
import { SUN_GLSL, sunUniforms } from './sunlight.ts';
import { WAVE_AREA } from './waves.ts';
import { EYE } from './view.ts';

/** Skupiska odczytane z art/images/scene_2.jpeg (2576x1449): środek, rozrzut i liczba liści (mniej niż na zdjęciu).
 * Bez skupisk z głębi zdjęcia: tamtego brzegu w scenie już nie ma. */
const CLUSTERS: [px: number, py: number, rx: number, ry: number, count: number][] = [
  // przy prawej kępie trawy
  [2500, 900, 70, 70, 3], [2520, 1040, 50, 60, 4],
  // pierwszy plan
  [230, 960, 40, 25, 1], [320, 1030, 40, 25, 1], [530, 1230, 30, 20, 1], [200, 1270, 60, 40, 1], [710, 1310, 30, 20, 1],
  [1990, 1075, 40, 25, 1], [2050, 1150, 40, 25, 1], [2000, 1315, 50, 30, 1], [2190, 1240, 40, 30, 1], [2150, 1420, 80, 30, 2],
];

/** Punkt lustra wody widoczny w pikselu zdjęcia (te same liczby co art/blender/layout.py). */
function onWater(px: number, py: number): [number, number] {
  const pitch = THREE.MathUtils.degToRad(29);
  const t = Math.tan(THREE.MathUtils.degToRad(25));
  const right = ((px / 2576) * 2 - 1) * t * (16 / 9);
  const up = (1 - (py / 1449) * 2) * t;
  const dy = up * Math.cos(pitch) - Math.sin(pitch);
  const k = -EYE.y / Math.min(dy, -1e-3);
  return [EYE.x + right * k, EYE.z - (up * Math.sin(pitch) + Math.cos(pitch)) * k];
}

/** Liście w powietrzu i na wodzie, a do tego zapas na leżące na dnie. */
const FALLING = LEAVES * 2;
/** Jaka część liści spada na pierwszym planie, blisko kamery, a jaka za bliższym głazem i na środku stawu; reszta pojedynczo w głębi. */
const CLOSE = 0.55;
const MIDDLE = 0.32;
/** Środek stawu (z): od linii bliższego głazu w głąb. */
const BEHIND = { from: -3.2, to: 1.1 };
/** Głębia stawu (z): liście rozrzucone po całej szerokości, bez skupisk po bokach. */
const DEEP = { from: -6.5, to: -3.2 };
/** Pierwszy plan (z): od dolnej części kadru daleko za jego dolną krawędź (2,05), więc wiele przelatuje tylko przed oczami; kamera jest w 3,5. */
const FRONT = { from: 1.2, to: 2.75 };
/** Powyżej górnej krawędzi kadru, więc liść wlatuje w obraz, zamiast pojawiać się w powietrzu. */
const START = 2.2;
/** Sekundy pływania po upadku; każdy liść nasiąka trochę inaczej długo. */
const AFLOAT = 12;
/** Leżący na innym liściu czeka, aż tamten zatonie, ale nie dłużej niż tyle razy swój czas pływania. */
const PATIENCE = 2.5;
/** Najszybszy ruch pływającego liścia (m/s): spod kaczki albo spomiędzy innych wysuwa się, zamiast przeskoczyć. */
const HURRY = 1.2;
/** Wchodzenie na inny liść i schodzenie z niego (m/s). */
const CLIMB = 0.12;
const SETTLE = 0.036;
/** Leżenie na dnie (s) i zanikanie na końcu, gdy przykrywa go muł. */
const LIE = { from: 22, to: 45 };
const FADE = 6;
/** Płycej (m) liść nie tonie, tylko osiada na mieliźnie i tam zanika. */
const SHOAL = 0.04;

/**
 * Wielkość gatunków z pól 8-15 atlasu względem klonu i dębu (kolejność jak w scripts/draw_leaves.py):
 * brzoza, lipa, buk, osika, wierzba, kasztanowiec, jarzębina, miłorząb.
 */
const SPECIES = [0.85, 1, 0.9, 0.85, 1.05, 1.4, 1.3, 0.95];
const sizeOf = (tile: number) => (tile < 8 ? 1 : SPECIES[tile - 8]!);

/**
 * Pole atlasu z dwóch losowań: najczęściej klony, potem dęby, reszta to lipa, buk i osika.
 * Najjaśniejsze (żółty klon 0, blady klon 3, jasne dęby 6 i 7) są pominięte: w słońcu wyglądały nienaturalnie.
 */
const MAPLES = [1, 2];
const OAKS = [4, 5];
const OTHERS = [9, 10, 11];
const tileOf = (group: number, which: number) => {
  const kind = group < 0.4 ? MAPLES : group < 0.68 ? OAKS : OTHERS;
  return kind[Math.floor(which * kind.length)]!;
};

interface Falling {
  born: number;
  landed: boolean;
  x: number;
  z: number;
  turn: number;
  /** Tor opadania (game/leaf-path.ts), a po upadku obrót, który jeszcze wytraca (rad/s). */
  path: LeafPath;
  spin: number;
  /** Pochylenie z chwili dotknięcia wody, które potem łagodnie się wyrównuje. */
  lean: [number, number];
  /** Jak wysoko sterczą wygięte brzegi (m): o tyle głębiej musi zatonąć. */
  tall: number;
  /** Który z kolei dotknął wody: późniejszy kładzie się na wcześniejszych. */
  order: number;
  /** Ile pływa (s), a po zatonięciu: dno pod nim, jego nachylenie i ile na nim leży; `down` to chwila osiągnięcia dna. */
  soak: number;
  rest: number;
  bottom: { y: number; pitch: number; roll: number } | null;
  down: number | null;
  sway: number;
}

/** Najniższy punkt wygiętego liścia (jego brzeg to mniej więcej koło w kwadracie 1x1). */
function lowest([a, b, twist, wave]: readonly number[]): number {
  let low = 0;
  for (let i = 0; i < 16; i++) {
    const x = 0.45 * Math.cos((i / 8) * Math.PI);
    const z = 0.45 * Math.sin((i / 8) * Math.PI);
    low = Math.min(low, a! * x * x + b! * z * z + twist! * x * z + wave! * z * z * z);
  }
  return low;
}

/** Kartka 1x1 z wycinkiem atlasu (4x4 pola); wycinek i wygięcie ma każda instancja własne. */
function leafGeometry(): THREE.BufferGeometry {
  const geometry = new THREE.PlaneGeometry(1, 1, 6, 6);
  geometry.rotateX(-Math.PI / 2);
  geometry.deleteAttribute('normal');
  return geometry;
}

export interface Floating {
  mesh: THREE.InstancedMesh;
  /** Te same liście pod wodą: rysowane do obrazu, który woda załamuje (jak nogi kaczek). */
  sunken: THREE.InstancedMesh;
  shadows: THREE.InstancedMesh;
  /** `waves` i `wind` to stan tafli (pond-water.ts): liście unoszą się na niej i przechylają. */
  update(time: number, waves?: THREE.Texture, wind?: number, ducks?: readonly Swimmer[]): void;
  /** Krąg na wodzie popycha liście. */
  ripple(at: Point, strength: number): void;
}

export async function loadFloating(bed: Bed, onLand: (at: Point) => void): Promise<Floating> {
  const map = await new THREE.TextureLoader().loadAsync('assets/v2/leaves_water.webp');
  map.flipY = false;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;

  const random = seeded(20261225);
  const total = CLUSTERS.reduce((sum, c) => sum + c[4], 0);
  const count = total + FALLING;
  const places = new Float32Array(count * 4); // x, z, obrót, faza
  const looks = new Float32Array(count * 4); // wielkość, pole atlasu, jasność, najniższy punkt
  const curls = new Float32Array(count * 4); // wygięcie: game/leaf-path.ts
  const airs = new Float32Array(count * 3); // wysokość, pochylenie w przód i na bok
  // Widoczność (0 = zniknął w mule), jak mocno porusza nim tafla i jak głęboko już się w nią zanurzył (wszystko 0..1).
  const states = new Float32Array(count * 3);
  const bendLeaf = (i: number, strength: number) => {
    const curl = leafCurl(random, strength);
    curls.set(curl, i * 4);
    looks[i * 4 + 3] = lowest(curl);
  };
  let n = 0;
  for (const [px, py, rx, ry, count] of CLUSTERS) {
    for (let i = 0; i < count; i++) {
      const angle = random() * Math.PI * 2;
      const r = Math.sqrt(random());
      let u = px + Math.cos(angle) * r * rx;
      let v = py + Math.sin(angle) * r * ry;
      // Lewy przedni głaz (elipsa w pikselach zdjęcia): liść odpływa na wodę obok, zamiast w nim tkwić.
      const inRock = 1 - ((v - 1240) / 190) ** 2;
      if (inRock > 0 && Math.abs(u - 330) < 270 * Math.sqrt(inRock)) { u = 330 + 270 * Math.sqrt(inRock) + 30 + ((n * 83) % 170); v += ((n * 59) % 130) - 90; }
      const [x, z] = onWater(u, v);
      places.set([x, z, random() * Math.PI * 2, random() * Math.PI * 2], n * 4);
      // W głębi liście są trochę większe, żeby nie ginęły.
      const tile = tileOf(random(), random());
      looks.set([(0.18 + 0.05 * random()) * sizeOf(tile) * leafGrow(z) * (1 + Math.max(0, -z - 3) * 0.06), tile, 0.65 + 0.3 * random()], n * 4);
      // Namoknięte liście są bardziej płaskie niż te, które dopiero spadają.
      bendLeaf(n, 0.6);
      n++;
    }
  }

  // Zderzenia: liść to koło trochę mniejsze niż jego kwadratowy wycinek.
  const radius = new Float32Array(count);
  const resting = Array.from({ length: total }, (_, i) => i);
  for (const i of resting) radius[i] = looks[i * 4]! * 0.44;
  for (let pass = 0; pass < 80 && spread(places, radius, resting); pass++);
  // Na starcie żaden na żadnym nie leży; spadłe liście mogą.
  const rise = new Float32Array(count);
  let landings = 0;
  const drift = new Drift(count);
  let before = -1;
  let step = 0; // długość klatki (s)
  // Miejsce przy brzegu, do którego woda odprowadza liść po fali albo kaczce.
  const home = new Float32Array(count * 2);
  const settle = (i: number) => home.set([places[i * 4]!, places[i * 4 + 1]!], i * 2);
  resting.forEach(settle);
  for (const i of resting) states.set([1, 1, 0], i * 3);

  const geometry = leafGeometry();
  const aPlace = new THREE.InstancedBufferAttribute(places, 4).setUsage(THREE.DynamicDrawUsage);
  const aLook = new THREE.InstancedBufferAttribute(looks, 4).setUsage(THREE.DynamicDrawUsage);
  const aCurl = new THREE.InstancedBufferAttribute(curls, 4).setUsage(THREE.DynamicDrawUsage);
  const aAir = new THREE.InstancedBufferAttribute(airs, 3).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('aPlace', aPlace);
  geometry.setAttribute('aLook', aLook);
  geometry.setAttribute('aCurl', aCurl);
  const aState = new THREE.InstancedBufferAttribute(states, 3).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('aAir', aAir);
  geometry.setAttribute('aState', aState);
  const time = { value: 0 };
  const waves = { value: new THREE.Texture() };
  const wind = { value: 0 };
  const paint = (under: boolean, shadow = false) => new THREE.ShaderMaterial({
    defines: shadow ? { LEAF_SHADOW: '' } : under ? { UNDER: '' } : {},
    depthWrite: !shadow,
    transparent: under,
    // Liść na wodzie rozpływa się w swój obraz spod tafli. Mieszanie bez `transparent`, żeby rysował się przed kubkiem.
    ...(under ? {} : {
      blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    }),
    uniforms: { uBed: { value: bed.depth }, uMap: { value: map }, uTime: time, uWaves: waves, uWind: wind, ...sunUniforms },
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      attribute vec4 aPlace, aLook, aCurl;
      attribute vec3 aAir, aState;
      #ifdef LEAF_SHADOW
      ${BED_SHADOW}
      #endif
      varying float vFade;
      uniform float uTime, uWind;
      uniform sampler2D uWaves;
      varying vec2 vUv2;
      varying vec3 vNormalW, vWorld;
      varying float vTone, vRed;
      /** Wysokość tafli: kręgi z symulacji i dwa główne ciągi fal od wiatru (jak w pond-water.ts). */
      float surface(vec2 q) {
        vec2 grid = (q - vec2(${WAVE_AREA.x.toFixed(1)}, ${WAVE_AREA.z.toFixed(1)})) / vec2(${WAVE_AREA.width.toFixed(1)}, ${WAVE_AREA.depth.toFixed(1)});
        float rings = texture2D(uWaves, grid).r;
        float breeze = sin(dot(q, vec2(0.07, 0.998)) * 18.0 - uTime * 3.0) + 0.7 * sin(dot(q, vec2(-0.26, 0.966)) * 11.0 - uTime * 2.3);
        return rings * 1.8 + breeze * 0.0025 * uWind;
      }
      void main() {
        float turn = aPlace.z + 0.25 * sin(uTime * 0.21 + aPlace.w);
        mat2 spin = mat2(cos(turn), sin(turn), -sin(turn), cos(turn));
        vec3 p = position;
        p.y = aCurl.x * p.x * p.x + aCurl.y * p.z * p.z + aCurl.z * p.x * p.z + aCurl.w * p.z * p.z * p.z - aLook.w;
        vec3 nl = normalize(vec3(-2.0 * aCurl.x * p.x - aCurl.z * p.z, 1.0, -2.0 * aCurl.y * p.z - aCurl.z * p.x - 3.0 * aCurl.w * p.z * p.z));
        p *= aLook.x;
        mat2 pitch = mat2(cos(aAir.y), sin(aAir.y), -sin(aAir.y), cos(aAir.y));
        mat2 roll = mat2(cos(aAir.z), sin(aAir.z), -sin(aAir.z), cos(aAir.z));
        p.xz = spin * p.xz;
        p.yz = pitch * p.yz;
        p.yx = roll * p.yx;
        p.xz += aPlace.xy + 0.025 * vec2(sin(uTime * 0.33 + aPlace.y * 0.7), cos(uTime * 0.27 + aPlace.x * 0.9));
        p.y += aAir.x + 0.01 + 0.002 * sin(uTime * 1.3 + aPlace.w * 3.0);
        nl.xz = spin * nl.xz;
        nl.yz = pitch * nl.yz;
        nl.yx = roll * nl.yx;
        // Tylko liście na wodzie: unoszą się, przechylają i zsuwają ze zbocza fali. Przy upadku i tonięciu przechodzi to łagodnie.
        float hold = aState.y;
        if (hold > 0.0) {
          vec2 centre = aPlace.xy;
          vec2 grad = vec2(surface(centre + vec2(0.05, 0.0)) - surface(centre - vec2(0.05, 0.0)),
                           surface(centre + vec2(0.0, 0.05)) - surface(centre - vec2(0.0, 0.05))) / 0.1;
          grad = clamp(grad, -0.35, 0.35);
          p.xz -= grad * 0.16 * hold;
          // Pod nieprzezroczystą taflę liść nie może zejść, bo by zniknął.
          p.y += max(surface(p.xz), -0.007) * hold;
          nl = normalize(nl - vec3(grad.x, 0.0, grad.y) * 1.5 * hold);
        }
        #if !defined(UNDER) && !defined(LEAF_SHADOW)
        // Obraz na wodzie zostaje na tafli, dopóki nie zniknie: niżej nieprzezroczysta woda ucięłaby go w jednej klatce.
        p.y = max(p.y, 0.003);
        #endif
        vNormalW = nl;
        vWorld = p;
        #if defined(LEAF_SHADOW)
        vFade = aState.x;
        #elif defined(UNDER)
        vFade = aState.x * smoothstep(0.0, 0.3, aState.z);
        #else
        vFade = aState.x * (1.0 - smoothstep(0.15, 1.0, aState.z));
        #endif
        float tile = aLook.y;
        vUv2 = vec2((mod(tile, 4.0) + 0.02 + 0.96 * uv.x) / 4.0, (floor(tile / 4.0) + 0.02 + 0.96 * (1.0 - uv.y)) / 4.0);
        vTone = aLook.z;
        // Część liści ze zdjęcia jest mocniej czerwona; narysowane gatunki mają własne barwy.
        vRed = (step(5.1, aPlace.w) * 0.8 + 0.2 * step(3.6, aPlace.w)) * step(tile, 7.5);
        #ifdef LEAF_SHADOW
        p = projectShadow(p);
        #endif
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      varying vec2 vUv2;
      varying vec3 vNormalW, vWorld;
      varying float vTone, vRed, vFade;
      #ifdef LEAF_SHADOW
      ${SHADOW_TONE}
      #endif
      ${GRADE_GLSL}
      ${SUN_GLSL}
      void main() {
        #ifdef LEAF_SHADOW
        float opacity = texture2D(uMap, vUv2, min(2.4, vGap * 2.8)).a;
        gl_FragColor = bedShadow(opacity);
        gl_FragColor.a *= vFade;
        return;
        #endif
        vec4 texel = texture2D(uMap, vUv2);
        #ifndef UNDER
        if (texel.a < 0.5 || vFade <= 0.0) discard;
        #else
        if (texel.a < 0.03) discard;
        if (vFade <= 0.0) discard;
        #endif
        vec3 n = normalize(vNormalW);
        vec3 light = daylight(n.y < 0.0 ? -n : n, sunlit(vWorld + vec3(0.0, 0.012, 0.0)), 1.0);
        gl_FragColor = vec4(grade(texel.rgb * mix(vec3(1.0), vec3(1.05, 0.55, 0.45), vRed) * vTone * light, vWorld.z), vFade);
        #ifdef UNDER
        // Nasiąknięty jest ciemniejszy, a im głębiej, tym bardziej w barwie wody. Ten obraz jest liniowy, jak nogi kaczek.
        gl_FragColor.rgb = mix(gl_FragColor.rgb * 0.72, vec3(0.06, 0.055, 0.025), 1.0 - exp(min(vWorld.y, 0.0) * 1.3));
        gl_FragColor.a = vFade * smoothstep(0.08, 0.9, texel.a);
        #endif
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.InstancedMesh(geometry, paint(false), count);
  mesh.frustumCulled = false;
  mesh.layers.set(LIVE_LAYER);
  mesh.renderOrder = 1; // po wodzie, na którą się nakłada
  const sunken = new THREE.InstancedMesh(geometry, paint(true), count);
  sunken.frustumCulled = false;
  sunken.layers.set(SUNKEN_LAYER);
  sunken.userData.noMirror = true;
  const shadows = new THREE.InstancedMesh(geometry, paint(true, true), count);
  shadows.frustumCulled = false;
  shadows.layers.set(SUNKEN_LAYER);
  shadows.userData.noMirror = true;
  shadows.renderOrder = -1;
  // Ruchome: nie trafia do raz rysowanego odbicia brzegu.
  mesh.userData.noMirror = true;

  // Wolne miejsca leżą głęboko pod wodą, dopóki nic w nich nie spada.
  for (let i = total; i < count; i++) airs[(i * 3)] = -5;
  const falling: (Falling | undefined)[] = Array.from({ length: FALLING }, () => undefined);
  const leafFall = new LeafFall(random);
  let opened = -1;
  const between = (a: number, b: number) => a + (b - a) * random();

  const spawn = (slot: number, now: number, gust: number) => {
    const i = total + slot;
    const stray = random() < 0.03 + 0.07 * gust;
    const zone = stray ? 1 : random();
    const close = zone < CLOSE;
    const { from, to } = close ? FRONT : zone < CLOSE + MIDDLE ? BEHIND : DEEP;
    const z = between(from, to);
    const wide = (close ? 0.6 : 0.3) + 0.75 * (EYE.z - z); // połowa szerokości kadru w tym miejscu
    // Zbłąkany liść trafia na otwartą wodę przed kaczkami (w podmuchu trochę częściej).
    const spot = keepOut(stray ? { x: between(-2, 2), z: between(-2.5, 0.5) } : { x: between(-wide, wide), z }, OBSTACLES.solid, 0.12);
    falling[slot] = {
      born: now, landed: false,
      x: spot.x, z: spot.z, turn: between(0, Math.PI * 2),
      order: 0, spin: 0, lean: [0, 0], tall: 0, soak: AFLOAT * between(0.7, 1.5), rest: between(LIE.from, LIE.to), bottom: null, down: null, sway: between(0, Math.PI * 2),
      // W podmuchu pędzi ukosem nad stawem, z prawej do lewej, i spada tam, gdzie zwykle. Słabnący wiatr już nie porywa.
      path: leafPath(random, START, gust < 0.2 ? 0 : Math.min(1, gust * between(0.8, 1.15))),
    };
    const tile = tileOf(random(), random());
    looks.set([between(0.2, 0.24) * sizeOf(tile) * leafGrow(spot.z), tile, between(0.68, 0.95)], i * 4);
    bendLeaf(i, 1);
    const [across, along, twist] = [curls[i * 4]!, curls[i * 4 + 1]!, curls[i * 4 + 2]!].map(Math.abs) as [number, number, number];
    falling[slot]!.tall = looks[i * 4]! * 0.2 * (across + along + twist);
    states.set([1, 0, 0], i * 3);
    radius[i] = looks[i * 4]! * 0.44;
    places[i * 4 + 3] = between(0, Math.PI * 2);
    aLook.needsUpdate = aCurl.needsUpdate = true;
  };

  // Leżące na wodzie, od najwcześniej spadłego; liczone raz na klatkę, bo w podmuchu jest ich dużo.
  let floor: { i: number; order: number }[] = [];
  const lookAround = () => {
    floor = [];
    falling.forEach((leaf, slot) => {
      if (leaf?.landed && (!leaf.bottom || leaf.bottom.y > -SHOAL)) floor.push({ i: total + slot, order: leaf.order });
    });
    floor.sort((a, b) => a.order - b.order);
  };
  const below = (order: number) => {
    const found = resting.slice();
    for (const { i, order: earlier } of floor) {
      if (earlier >= order) break;
      found.push(i);
    }
    return found;
  };
  const support = (slot: number, x: number, z: number, order: number) => {
    const i = total + slot;
    places[i * 4] = x;
    places[i * 4 + 1] = z;
    return restOn(places, radius, rise, i, below(order));
  };

  /** Nasiąknięty opada, kołysząc się na boki, kładzie się na dnie według jego nachylenia i po dłuższym czasie zanika. */
  const sink = (slot: number, leaf: Falling, t: number, turn: number) => {
    const i = total + slot;
    const x = places[i * 4]!, z = places[i * 4 + 1]!;
    if (!leaf.bottom) {
      const slope = (dx: number, dz: number) => THREE.MathUtils.clamp((bed.height(x + dx, z + dz) - bed.height(x - dx, z - dz)) / 0.14, -0.9, 0.9);
      leaf.bottom = { y: bed.height(x, z), pitch: -Math.atan(slope(0, 0.07)), roll: -Math.atan(slope(0.07, 0)) };
      settle(i);
    }
    const { y, pitch, roll } = leaf.bottom;
    const shoal = y > -SHOAL;
    const dive = shoal ? 0 : diveAt(t);
    const height = shoal ? rise[i]! : sinkHeight(t, rise[i]!, leaf.tall, y + 0.004);
    if (!shoal) {
      // Resztka rozpędu z tafli wygasa już pod wodą.
      const v = drift.velocity;
      home[i * 2]! += v[i * 2]! * step;
      home[i * 2 + 1]! += v[i * 2 + 1]! * step;
      v[i * 2]! *= Math.exp(-1.5 * step);
      v[i * 2 + 1]! *= Math.exp(-1.5 * step);
    }
    const landed = shoal || height <= y + 0.0041;
    if (landed && leaf.down === null) leaf.down = t;
    // Kołysanie rośnie po oderwaniu i gaśnie tuż nad dnem; tam przechodzi w nachylenie dna.
    const lay = shoal ? 0 : (1 - THREE.MathUtils.smoothstep(height - y, 0, 0.08)) * THREE.MathUtils.smoothstep(t, 0, 2.5);
    const loose = shoal ? 0 : Math.min(1, t / 2.5) * (1 - lay);
    const swing = t * 1.9 + leaf.sway;
    const side = 0.03 * loose;
    const lying = leaf.down === null ? 0 : t - leaf.down;
    states.set([1 - THREE.MathUtils.smoothstep(lying, leaf.rest, leaf.rest + FADE), 1 - dive, dive], i * 3);
    if (lying > leaf.rest + FADE) {
      falling[slot] = undefined;
      airs[i * 3] = -5;
      states.fill(0, i * 3, i * 3 + 3);
      return;
    }
    places.set([home[i * 2]! + Math.cos(leaf.sway) * Math.sin(swing) * side, home[i * 2 + 1]! + Math.sin(leaf.sway) * Math.sin(swing) * side, turn], i * 4);
    airs.set([height, pitch * lay + 0.3 * loose * Math.cos(swing) * Math.sin(leaf.sway), roll * lay - 0.3 * loose * Math.cos(swing) * Math.cos(leaf.sway)], i * 3);
  };

  const fall = (slot: number, now: number) => {
    const leaf = falling[slot];
    if (!leaf) return;
    const i = total + slot;
    const age = now - leaf.born;
    const pose = leafAt(leaf.path, age);
    let { height } = pose;
    let { x, z, turn } = leaf;
    let [leanZ, leanX] = [pose.leanZ, pose.leanX];
    const under = !leaf.landed && height < 0.15 ? support(slot, x + pose.x, z + pose.z, Infinity) : 0;
    if (!leaf.landed && height > under) {
      x += pose.x;
      z += pose.z;
      turn += pose.turn;
    } else {
      if (!leaf.landed) {
        // Miejsce i obrót z chwili dotknięcia wody zostają na czas pływania.
        leaf.landed = true;
        leaf.x += pose.x;
        leaf.z += pose.z;
        leaf.turn += pose.turn;
        leaf.born = now;
        leaf.spin = THREE.MathUtils.clamp(leaf.path.spin, -1.5, 1.5);
        leaf.order = ++landings;
        leaf.lean = [leanZ, leanX];
        rise[i] = Math.max(0, height);
        places[i * 4] = leaf.x;
        places[i * 4 + 1] = leaf.z;
        settle(i);
        // Rozpęd z powietrza niesie go jeszcze kawałek po wodzie.
        const earlier = leafAt(leaf.path, age - 0.05);
        drift.velocity.set([(pose.x - earlier.x) * 20 * 0.35, (pose.z - earlier.z) * 20 * 0.35], i * 2);
        // Kręgi na wodzie tylko, gdy trafił w wodę, a nie w inny liść.
        if (under === 0) onLand({ x: leaf.x, z: leaf.z });
      }
      const afloat = now - leaf.born;
      x = places[i * 4]!;
      z = places[i * 4 + 1]!;
      turn = leaf.turn + leaf.spin * 0.4 * (1 - Math.exp(-afloat));
      if (!leaf.bottom && afloat > leaf.soak && (rise[i] === 0 || afloat > leaf.soak * PATIENCE)) {
        leaf.soak = afloat;
        return sink(slot, leaf, 0, turn);
      }
      if (leaf.bottom) return sink(slot, leaf, afloat - leaf.soak, turn);
      // Spod spodu może mu coś zniknąć albo może się na coś nasunąć: w górę szybciej, w dół wolniej.
      const rest = support(slot, x, z, leaf.order);
      rise[i] = THREE.MathUtils.clamp(rest, rise[i]! - SETTLE * step, rise[i]! + CLIMB * step);
      const level = Math.exp(-5 * afloat);
      [leanZ, leanX] = [leaf.lean[0] * level, leaf.lean[1] * level];
      states[i * 3 + 1] = THREE.MathUtils.smoothstep(afloat, 0, 0.6);
      height = rise[i]!;
    }
    places.set([x, z, turn], i * 4);
    airs.set([height, leanZ, leanX], i * 3);
  };

  const update = (now: number, surface?: THREE.Texture, breeze = 0, ducks: readonly Swimmer[] = []) => {
    const dt = before < 0 ? 0 : Math.min(0.05, now - before);
    before = now;
    step = dt;
    time.value = now;
    if (surface) waves.value = surface;
    wind.value = breeze;
    if (opened < 0) opened = now;
    if (leafFall.due(now - opened)) {
      const slot = falling.indexOf(undefined);
      if (slot >= 0) spawn(slot, now, leafFall.gust(now - opened));
    }
    lookAround();
    // Lekki prąd z wiatrem, którego kierunek powoli krąży, więc skupiska nie odpływają na stałe.
    const way = now * 0.045;
    const afloat = below(Infinity);
    const from = afloat.map((i) => [places[i * 4]!, places[i * 4 + 1]!] as const);
    drift.update(dt, places, afloat, ducks, { x: Math.cos(way) * 0.012 * breeze, z: Math.sin(way) * 0.007 * breeze }, home);
    // Zderzenia tylko między leżącymi na samej wodzie; te na wierzchu jadą po nich.
    const level = afloat.filter((i) => rise[i] === 0);
    spread(places, radius, level);
    for (const i of level) {
      const free = keepOut({ x: places[i * 4]!, z: places[i * 4 + 1]! }, OBSTACLES.solid, 0.02);
      places[i * 4] = free.x;
      places[i * 4 + 1] = free.z;
    }
    afloat.forEach((i, k) => {
      const [x, z] = from[k]!;
      const dx = places[i * 4]! - x, dz = places[i * 4 + 1]! - z;
      const part = Math.min(1, (HURRY * dt) / Math.max(1e-6, Math.hypot(dx, dz)));
      places[i * 4] = x + dx * part;
      places[i * 4 + 1] = z + dz * part;
    });
    for (let slot = 0; slot < FALLING; slot++) fall(slot, now);
    aPlace.needsUpdate = aAir.needsUpdate = aState.needsUpdate = true;
  };
  return { mesh, sunken, shadows, update, ripple: (at, strength) => drift.ripple(at, strength) };
}
