// Liście na stawie: pływające (gęsto przy brzegach, pojedyncze na środku) i co kilka sekund jeden
// spadający, który zostawia krąg, chwilę pływa i tonie.
import * as THREE from 'three';
import type { Point } from '../game/pond.ts';
import { spread } from '../game/spread.ts';
import { GRADE_GLSL } from './grade.ts';
import { seeded } from './random.ts';
import { LIVE_LAYER } from './still.ts';
import { SUN_GLSL, sunUniforms } from './sunlight.ts';
import { EYE } from './view.ts';

/** Skupiska odczytane z art/images/scene_2.jpeg (2576x1449): środek, rozrzut i liczba liści. */
const CLUSTERS: [px: number, py: number, rx: number, ry: number, count: number][] = [
  // lewy brzeg
  [130, 230, 130, 70, 34], [330, 250, 160, 60, 36], [180, 340, 170, 70, 30], [110, 460, 120, 90, 24], [220, 520, 110, 60, 10],
  [450, 220, 170, 45, 22], [500, 360, 180, 45, 12], [300, 590, 60, 35, 4],
  // daleki brzeg
  [640, 165, 220, 30, 24], [1950, 160, 200, 35, 24],
  // prawy brzeg
  [2150, 240, 170, 60, 28], [2330, 330, 140, 80, 26], [2430, 470, 130, 100, 20], [2220, 370, 130, 50, 12],
  [2500, 900, 70, 70, 9], [2520, 1040, 50, 60, 6],
  // pierwszy plan
  [230, 960, 40, 25, 2], [320, 1030, 40, 25, 1], [530, 1230, 30, 20, 1], [200, 1270, 60, 40, 2], [710, 1310, 30, 20, 1],
  [1990, 1075, 40, 25, 1], [2050, 1150, 40, 25, 1], [2000, 1315, 50, 30, 2], [2190, 1240, 40, 30, 1], [2150, 1420, 80, 30, 3],
  // pojedyncze na otwartej wodzie
  [1500, 260, 500, 120, 5],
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
const FALLING = 6;
/** Powyżej górnej krawędzi kadru, więc liść wlatuje w obraz, zamiast pojawiać się w powietrzu. */
const START = 2.2;
/** Sekundy pływania po upadku i tonięcia. */
const AFLOAT = 14;
const SINK = 4;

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
}

/** Lekko zwinięta kartka 1x1 z wycinkiem atlasu (4x2 pola) wybieranym na instancję. */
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
  update(time: number): void;
}

export async function loadFloating(onLand: (at: Point) => void): Promise<Floating> {
  const map = await new THREE.TextureLoader().loadAsync('/assets/v2/leaves.webp');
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
      // Klony (pola 0-2) są na zdjęciu częstsze od dębu; w głębi liście są trochę większe, żeby nie ginęły.
      const tile = random() < 0.65 ? Math.floor(random() * 3) : 3 + Math.floor(random() * 5);
      looks.set([(0.15 + 0.08 * random()) * (1 + Math.max(0, -z - 3) * 0.06), tile, 0.75 + 0.4 * random()], n * 3);
      n++;
    }
  }

  // Zderzenia: liść to koło trochę mniejsze niż jego kwadratowy wycinek.
  const radius = new Float32Array(count);
  const resting = Array.from({ length: total }, (_, i) => i);
  for (const i of resting) radius[i] = looks[i * 3]! * 0.44;
  for (let pass = 0; pass < 80 && spread(places, radius, resting); pass++);

  const geometry = leafGeometry();
  const aPlace = new THREE.InstancedBufferAttribute(places, 4).setUsage(THREE.DynamicDrawUsage);
  const aLook = new THREE.InstancedBufferAttribute(looks, 3).setUsage(THREE.DynamicDrawUsage);
  const aAir = new THREE.InstancedBufferAttribute(airs, 3).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('aPlace', aPlace);
  geometry.setAttribute('aLook', aLook);
  geometry.setAttribute('aAir', aAir);
  const time = { value: 0 };
  const material = new THREE.ShaderMaterial({
    uniforms: { uMap: { value: map }, uTime: time, ...sunUniforms },
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      attribute vec4 aPlace;
      attribute vec3 aLook, aAir;
      uniform float uTime;
      varying vec2 vUv2;
      varying vec3 vNormalW, vWorld;
      varying float vTone, vRed;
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
        vNormalW = nl;
        vWorld = p;
        float tile = aLook.y;
        vUv2 = vec2((mod(tile, 4.0) + 0.02 + 0.96 * uv.x) / 4.0, (floor(tile / 4.0) + 0.02 + 0.96 * (1.0 - uv.y)) / 2.0);
        vTone = aLook.z;
        // Część liści jest mocniej czerwona.
        vRed = step(5.1, aPlace.w) * 0.8 + 0.2 * step(3.6, aPlace.w);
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
    falling[slot] = {
      born: now, landed: false, x: between(-2.6, 2.6), z: between(-2.8, 0.9), turn: between(0, Math.PI * 2),
      spin: between(-0.7, 0.7), way: between(0, Math.PI), swing: between(2.2, 3.4), reach: between(0.1, 0.24), speed: between(0.3, 0.45),
    };
    const tile = Math.floor(random() * (random() < 0.7 ? 3 : 8));
    looks.set([between(0.17, 0.24), tile, between(0.85, 1.15)], i * 3);
    radius[i] = looks[i * 3]! * 0.44;
    places[i * 4 + 3] = between(0, Math.PI * 2);
    aLook.needsUpdate = true;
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
    if (!leaf.landed && height > 0) {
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
        onLand({ x: leaf.x, z: leaf.z });
      }
      const afloat = now - leaf.born;
      x = leaf.x + afloat * 0.006;
      z = leaf.z + afloat * 0.004;
      turn = leaf.turn + leaf.spin * 0.4 * (1 - Math.exp(-afloat));
      // Nasiąka i powoli znika pod taflą.
      height = -0.045 * THREE.MathUtils.clamp((afloat - AFLOAT) / SINK, 0, 1);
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

  const update = (now: number) => {
    time.value = now;
    if (next < 0) next = now + 1.5;
    if (now >= next) {
      const slot = falling.indexOf(undefined);
      if (slot >= 0) spawn(slot, now);
      next = now + between(3.5, 9);
    }
    for (let slot = 0; slot < FALLING; slot++) fall(slot, now);
    // Na wodzie (nie w locie i nie tonący) liście się rozpychają.
    const afloat = falling.flatMap((leaf, slot) => (leaf?.landed && airs[(total + slot) * 3]! > -0.005 ? [slot] : []));
    if (afloat.length) {
      const before = afloat.map((slot) => [places[(total + slot) * 4]!, places[(total + slot) * 4 + 1]!]);
      spread(places, radius, [...resting, ...afloat.map((slot) => total + slot)]);
      // Przesunięcie spadłego liścia zostaje na dalsze pływanie.
      afloat.forEach((slot, n) => {
        falling[slot]!.x += places[(total + slot) * 4]! - before[n]![0]!;
        falling[slot]!.z += places[(total + slot) * 4 + 1]! - before[n]![1]!;
      });
    }
    aPlace.needsUpdate = aAir.needsUpdate = true;
  };
  return { mesh, update };
}
