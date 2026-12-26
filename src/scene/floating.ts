// Liście na stawie: pływające (na początku tylko na pierwszym planie) i mniej więcej co sekundę jeden
// spadający, który zostawia krąg, chwilę pływa i tonie.
import * as THREE from 'three';
import { Drift, type Swimmer } from '../game/drift.ts';
import { keepOut, OBSTACLES, type Point } from '../game/pond.ts';
import { restOn, spread } from '../game/spread.ts';
import { GRADE_GLSL } from './grade.ts';
import { seeded } from './random.ts';
import { LIVE_LAYER } from './still.ts';
import { SUN_GLSL, sunUniforms } from './sunlight.ts';
import { WAVE_AREA } from './waves.ts';
import { EYE } from './view.ts';

/** Skupiska odczytane z art/images/scene_2.jpeg (2576x1449): środek, rozrzut i liczba liści (mniej niż na zdjęciu). */
const CLUSTERS: [px: number, py: number, rx: number, ry: number, count: number][] = [
  // przy prawej kępie trawy (bez skupisk z głębi zdjęcia: tamtego brzegu w scenie już nie ma)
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

/** Liście w powietrzu i świeżo po upadku naraz. */
const FALLING = 28;
/** Powyżej górnej krawędzi kadru, więc liść wlatuje w obraz, zamiast pojawiać się w powietrzu. */
const START = 2.2;
/** Sekundy pływania po upadku i tonięcia. */
const AFLOAT = 14;
const SINK = 4;

/**
 * Wielkość gatunków z pól 8-15 atlasu względem klonu i dębu (kolejność jak w scripts/draw_leaves.py):
 * brzoza, lipa, buk, osika, wierzba, kasztanowiec, jarzębina, miłorząb.
 */
const SPECIES = [0.85, 1, 0.9, 0.85, 1.05, 1.4, 1.3, 0.95];
const sizeOf = (tile: number) => (tile < 8 ? 1 : SPECIES[tile - 8]!);

/** Pole atlasu z dwóch losowań: klony (0-2) najczęstsze, potem nowe gatunki, reszta to pozostałe ze zdjęcia. */
const tileOf = (group: number, which: number) =>
  group < 0.4 ? Math.floor(which * 3) : group < 0.55 ? 3 + Math.floor(which * 5) : 8 + Math.floor(which * 8);

interface Falling {
  born: number;
  landed: boolean;
  x: number;
  z: number;
  turn: number;
  spin: number;
  /** Kierunek, częstość i zasięg wahania na boki. */
  way: number;
  swing: number;
  reach: number;
  speed: number;
  /** Który z kolei dotknął wody: późniejszy kładzie się na wcześniejszych. */
  order: number;
}

/** Lekko zwinięta kartka 1x1 z wycinkiem atlasu (4x4 pola) wybieranym na instancję. */
function leafGeometry(): THREE.BufferGeometry {
  const geometry = new THREE.PlaneGeometry(1, 1, 4, 4);
  geometry.rotateX(-Math.PI / 2);
  const p = geometry.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const z = p.getZ(i);
    p.setY(i, x * x * 0.22 + z * z * 0.1 + x * z * 0.12 - 0.02);
  }
  geometry.computeVertexNormals();
  return geometry;
}

export interface Floating {
  mesh: THREE.InstancedMesh;
  /** `waves` i `wind` to stan tafli (pond-water.ts): liście unoszą się na niej i przechylają. */
  update(time: number, waves?: THREE.Texture, wind?: number, ducks?: readonly Swimmer[]): void;
  /** Krąg na wodzie popycha liście. */
  ripple(at: Point, strength: number): void;
}

export async function loadFloating(onLand: (at: Point) => void): Promise<Floating> {
  const map = await new THREE.TextureLoader().loadAsync('assets/v2/leaves_water.webp');
  map.flipY = false;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;

  const random = seeded(20261225);
  const total = CLUSTERS.reduce((sum, c) => sum + c[4], 0);
  const count = total + FALLING;
  const places = new Float32Array(count * 4); // x, z, obrót, faza
  const looks = new Float32Array(count * 3); // wielkość, pole atlasu, jasność
  const airs = new Float32Array(count * 3); // wysokość, pochylenie w przód i na bok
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
      looks.set([(0.15 + 0.08 * random()) * sizeOf(tile) * (1 + Math.max(0, -z - 3) * 0.06), tile, 0.75 + 0.4 * random()], n * 3);
      n++;
    }
  }

  // Zderzenia: liść to koło trochę mniejsze niż jego kwadratowy wycinek.
  const radius = new Float32Array(count);
  const resting = Array.from({ length: total }, (_, i) => i);
  for (const i of resting) radius[i] = looks[i * 3]! * 0.44;
  for (let pass = 0; pass < 80 && spread(places, radius, resting); pass++);
  // Na starcie żaden na żadnym nie leży; spadłe liście mogą.
  const rise = new Float32Array(count);
  let landings = 0;
  const drift = new Drift(count);
  let before = -1;
  // Miejsce przy brzegu, do którego woda odprowadza liść po fali albo kaczce.
  const home = new Float32Array(count * 2);
  const settle = (i: number) => home.set([places[i * 4]!, places[i * 4 + 1]!], i * 2);
  resting.forEach(settle);

  const geometry = leafGeometry();
  const aPlace = new THREE.InstancedBufferAttribute(places, 4).setUsage(THREE.DynamicDrawUsage);
  const aLook = new THREE.InstancedBufferAttribute(looks, 3).setUsage(THREE.DynamicDrawUsage);
  const aAir = new THREE.InstancedBufferAttribute(airs, 3).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('aPlace', aPlace);
  geometry.setAttribute('aLook', aLook);
  geometry.setAttribute('aAir', aAir);
  const time = { value: 0 };
  const waves = { value: new THREE.Texture() };
  const wind = { value: 0 };
  const material = new THREE.ShaderMaterial({
    uniforms: { uMap: { value: map }, uTime: time, uWaves: waves, uWind: wind, ...sunUniforms },
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      attribute vec4 aPlace;
      attribute vec3 aLook, aAir;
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
        vec3 p = position * aLook.x;
        mat2 pitch = mat2(cos(aAir.y), sin(aAir.y), -sin(aAir.y), cos(aAir.y));
        mat2 roll = mat2(cos(aAir.z), sin(aAir.z), -sin(aAir.z), cos(aAir.z));
        p.xz = spin * p.xz;
        p.yz = pitch * p.yz;
        p.yx = roll * p.yx;
        p.xz += aPlace.xy + 0.025 * vec2(sin(uTime * 0.33 + aPlace.y * 0.7), cos(uTime * 0.27 + aPlace.x * 0.9));
        p.y += aAir.x + 0.01 + 0.002 * sin(uTime * 1.3 + aPlace.w * 3.0);
        vec3 nl = normal;
        nl.xz = spin * nl.xz;
        nl.yz = pitch * nl.yz;
        nl.yx = roll * nl.yx;
        // Tylko liście na wodzie: unoszą się, przechylają i zsuwają ze zbocza fali.
        if (aAir.x > -0.005 && aAir.x < 0.12 && aAir.y == 0.0 && aAir.z == 0.0) {
          vec2 centre = aPlace.xy;
          vec2 grad = vec2(surface(centre + vec2(0.05, 0.0)) - surface(centre - vec2(0.05, 0.0)),
                           surface(centre + vec2(0.0, 0.05)) - surface(centre - vec2(0.0, 0.05))) / 0.1;
          grad = clamp(grad, -0.35, 0.35);
          p.xz -= grad * 0.16;
          // Pod nieprzezroczystą taflę liść nie może zejść, bo by zniknął.
          p.y += max(surface(p.xz), -0.007);
          nl = normalize(nl - vec3(grad.x, 0.0, grad.y) * 1.5);
        }
        vNormalW = nl;
        vWorld = p;
        float tile = aLook.y;
        vUv2 = vec2((mod(tile, 4.0) + 0.02 + 0.96 * uv.x) / 4.0, (floor(tile / 4.0) + 0.02 + 0.96 * (1.0 - uv.y)) / 4.0);
        vTone = aLook.z;
        // Część liści ze zdjęcia jest mocniej czerwona; narysowane gatunki mają własne barwy.
        vRed = (step(5.1, aPlace.w) * 0.8 + 0.2 * step(3.6, aPlace.w)) * step(tile, 7.5);
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      varying vec2 vUv2;
      varying vec3 vNormalW, vWorld;
      varying float vTone, vRed;
      ${GRADE_GLSL}
      ${SUN_GLSL}
      void main() {
        vec4 texel = texture2D(uMap, vUv2);
        if (texel.a < 0.5) discard;
        vec3 n = normalize(vNormalW);
        vec3 light = daylight(n.y < 0.0 ? -n : n, sunlit(vWorld + vec3(0.0, 0.012, 0.0)), 1.0);
        gl_FragColor = vec4(grade(texel.rgb * mix(vec3(1.0), vec3(1.05, 0.55, 0.45), vRed) * vTone * light, vWorld.z), 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  mesh.frustumCulled = false;
  mesh.layers.set(LIVE_LAYER);
  // Ruchome: nie trafia do raz rysowanego odbicia brzegu.
  mesh.userData.noMirror = true;

  // Wolne miejsca leżą głęboko pod wodą, dopóki nic w nich nie spada.
  for (let i = total; i < count; i++) airs[(i * 3)] = -5;
  const falling: (Falling | undefined)[] = Array.from({ length: FALLING }, () => undefined);
  let next = -1;
  const between = (a: number, b: number) => a + (b - a) * random();

  const spawn = (slot: number, now: number) => {
    const i = total + slot;
    // Liść spada w głębi, gdziekolwiek na szerokości stawu, albo obok leżących na pierwszym planie;
    // na otwartą wodę przed kaczkami trafia tylko wyjątkowo.
    const near = Math.floor(random() * total) * 4;
    const stray = random() < 0.03;
    const z = between(-6.5, -3.2);
    const wide = 0.3 + 0.75 * (EYE.z - z); // połowa szerokości kadru w tym miejscu
    const spot = stray ? { x: between(-2, 2), z: between(-2.5, 0.5) }
      : random() < 0.75 ? { x: between(-wide, wide), z }
      : { x: places[near]! + between(-0.2, 0.2), z: places[near + 1]! + between(-0.2, 0.2) };
    falling[slot] = {
      born: now, landed: false,
      x: spot.x, z: spot.z, turn: between(0, Math.PI * 2),
      order: 0, spin: between(-0.7, 0.7), way: between(0, Math.PI), swing: between(2.2, 3.4), reach: between(0.1, 0.24), speed: between(0.3, 0.45),
    };
    const tile = tileOf(random(), random());
    looks.set([between(0.17, 0.24) * sizeOf(tile), tile, between(0.85, 1.15)], i * 3);
    radius[i] = looks[i * 3]! * 0.44;
    places[i * 4 + 3] = between(0, Math.PI * 2);
    aLook.needsUpdate = true;
  };

  const below = (order: number) => [...resting, ...falling.flatMap((leaf, slot) =>
    (leaf?.landed && leaf.order < order && airs[(total + slot) * 3]! > -0.005 ? [total + slot] : []))];
  const support = (slot: number, x: number, z: number, order: number) => {
    const i = total + slot;
    places[i * 4] = x;
    places[i * 4 + 1] = z;
    return restOn(places, radius, rise, i, below(order));
  };

  const fall = (slot: number, now: number) => {
    const leaf = falling[slot];
    if (!leaf) return;
    const i = total + slot;
    const age = now - leaf.born;
    // Liść opada wahadłowo: na końcach wahnięcia prawie staje, w środku przyspiesza i się przechyla.
    const down = (t: number) => leaf.speed * (t - (0.35 / (2 * leaf.swing)) * Math.sin(2 * leaf.swing * t));
    let height = START - down(age);
    // Przy samej wodzie wahanie gaśnie i liść kładzie się płasko.
    const calm = THREE.MathUtils.clamp(height / 0.35, 0, 1);
    const side = Math.sin(leaf.swing * age) * leaf.reach;
    let pitch = 0.35 * Math.sin(leaf.swing * age * 0.7 + 1) * calm;
    const roll = -0.85 * Math.cos(leaf.swing * age) * calm;
    let { x, z, turn } = leaf;
    const under = !leaf.landed && height < 0.15
      ? support(slot, x + Math.cos(leaf.way) * side, z + Math.sin(leaf.way) * side * 0.6, Infinity) : 0;
    if (!leaf.landed && height > under) {
      x += Math.cos(leaf.way) * side;
      z += Math.sin(leaf.way) * side * 0.6;
      turn += leaf.spin * age;
    } else {
      if (!leaf.landed) {
        // Miejsce i obrót z chwili dotknięcia wody zostają na czas pływania.
        leaf.landed = true;
        leaf.x += Math.cos(leaf.way) * side;
        leaf.z += Math.sin(leaf.way) * side * 0.6;
        leaf.turn += leaf.spin * age;
        leaf.born = now;
        leaf.speed = 0;
        leaf.order = ++landings;
        rise[i] = under;
        places[i * 4] = leaf.x;
        places[i * 4 + 1] = leaf.z;
        settle(i);
        drift.velocity.fill(0, i * 2, i * 2 + 2);
        // Kręgi na wodzie tylko, gdy trafił w wodę, a nie w inny liść.
        if (under === 0) onLand({ x: leaf.x, z: leaf.z });
      }
      const afloat = now - leaf.born;
      x = places[i * 4]!;
      z = places[i * 4 + 1]!;
      turn = leaf.turn + leaf.spin * 0.4 * (1 - Math.exp(-afloat));
      // Nasiąka i powoli znika pod taflą.
      const sinking = THREE.MathUtils.clamp((afloat - AFLOAT) / SINK, 0, 1);
      // Spod spodu może mu coś zniknąć albo może się na coś nasunąć: w górę od razu, w dół łagodnie.
      const rest = support(slot, x, z, leaf.order);
      rise[i] = Math.max(rest, rise[i]! - 0.0006);
      height = rise[i]! - 0.045 * sinking;
      if (sinking > 0) height = Math.min(height, -0.006);
      pitch = 0;
      if (afloat > AFLOAT + SINK) {
        falling[slot] = undefined;
        height = -5;
      }
    }
    const flat = leaf.landed ? 0 : roll;
    places.set([x, z, turn], i * 4);
    airs.set([height, leaf.landed ? 0 : pitch, flat], i * 3);
  };

  const update = (now: number, surface?: THREE.Texture, breeze = 0, ducks: readonly Swimmer[] = []) => {
    const dt = before < 0 ? 0 : Math.min(0.05, now - before);
    before = now;
    time.value = now;
    if (surface) waves.value = surface;
    wind.value = breeze;
    if (next < 0) next = now + 1.5;
    if (now >= next) {
      const slot = falling.indexOf(undefined);
      if (slot >= 0) spawn(slot, now);
      next = now + between(0.4, 1.4);
    }
    // Lekki prąd z wiatrem, którego kierunek powoli krąży, więc skupiska nie odpływają na stałe.
    const way = now * 0.045;
    drift.update(dt, places, below(Infinity), ducks, { x: Math.cos(way) * 0.012 * breeze, z: Math.sin(way) * 0.007 * breeze }, home);
    // Zderzenia tylko między leżącymi na samej wodzie; te na wierzchu jadą po nich.
    const level = below(Infinity).filter((i) => rise[i] === 0);
    spread(places, radius, level);
    for (const i of level) {
      const free = keepOut({ x: places[i * 4]!, z: places[i * 4 + 1]! }, OBSTACLES.solid, 0.02);
      places[i * 4] = free.x;
      places[i * 4 + 1] = free.z;
    }
    for (let slot = 0; slot < FALLING; slot++) fall(slot, now);
    aPlace.needsUpdate = aAir.needsUpdate = true;
  };
  return { mesh, update, ripple: (at, strength) => drift.ripple(at, strength) };
}
