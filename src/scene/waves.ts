// Symulacja fal na tafli: równanie falowe na siatce, liczone na karcie graficznej. Kręgi rozchodzą się
// od tego, co porusza wodę, nakładają się (interferencja) i odbijają od kamieni.
import * as THREE from 'three';

/** Obszar symulacji w płaszczyźnie XZ (metry). Przy krawędziach fale są wygaszane. */
export const WAVE_AREA = { x: -10, z: -12, width: 20, depth: 15 };
const SIZE = { x: 720, y: 540 };
const CELL = WAVE_AREA.width / SIZE.x;
const STEP = 1 / 60;
const SPEED = 0.55; // m/s
/**
 * Ślad płynącej kaczki to osobna, wolniejsza fala z dyspersją (długie fale biegną szybciej, jak na wodzie).
 * Dzięki temu za płynącą kaczką układają się kolejne grzbiety w „V”, jeden za drugim: przybliżenie śladu
 * Kelvina. Kąt ramion to asin(WAKE_SPEED / prędkość kaczki), a odstęp grzbietów rośnie z prędkością.
 */
const WAKE_SPEED = 0.6; // m/s
const WAKE_PITCH = 16; // rad/s: im więcej, tym gęściej grzbiety
const DROPS = 12;
const DUCKS = 6;

export interface Rock { x: number; z: number; r: number }

export interface Waves {
  /** Wysokość fali w metrach to R (kręgi) + B (ślady płynących kaczek). */
  texture(): THREE.Texture;
  drop(x: number, z: number, strength: number): void;
  /** Kaczki: położenie, kierunek dziobem (xz) i prędkość. */
  setDucks(ducks: readonly { position: { x: number; z: number }; heading: number; speed: number }[]): void;
  /** `wind` 0..1: tyle fali rozbija się o przeszkody. */
  update(time: number, wind: number): void;
}

/**
 * Mapa przeszkód na siatce fal: R = wnętrze (fala się odbija), G = obwódka, od której rozchodzą się
 * pierścienie, gdy rozbija się o nią fala od wiatru.
 */
function obstacles(rocks: readonly Rock[]): THREE.DataTexture {
  const data = new Uint8Array(SIZE.x * SIZE.y * 4);
  const EDGE = 0.04;
  for (const rock of rocks) {
    const reach = rock.r + EDGE;
    const column = (x: number) => Math.max(0, Math.min(SIZE.x - 1, Math.floor((x - WAVE_AREA.x) / CELL)));
    const row = (z: number) => Math.max(0, Math.min(SIZE.y - 1, Math.floor((z - WAVE_AREA.z) / CELL)));
    for (let j = row(rock.z - reach); j <= row(rock.z + reach); j++) {
      for (let i = column(rock.x - reach); i <= column(rock.x + reach); i++) {
        const d = Math.hypot(WAVE_AREA.x + (i + 0.5) * CELL - rock.x, WAVE_AREA.z + (j + 0.5) * CELL - rock.z);
        const k = (j * SIZE.x + i) * 4;
        if (d < rock.r) data[k] = 255;
        else if (d < reach) data[k + 1] = 255;
      }
    }
  }
  const texture = new THREE.DataTexture(data, SIZE.x, SIZE.y);
  texture.needsUpdate = true;
  return texture;
}

export function createWaves(renderer: THREE.WebGLRenderer, rocks: readonly Rock[]): Waves {
  const target = () => new THREE.WebGLRenderTarget(SIZE.x, SIZE.y, { type: THREE.HalfFloatType, depthBuffer: false });
  let front = target();
  let back = target();
  const drops = Array.from({ length: DROPS }, () => new THREE.Vector4());
  const pending: THREE.Vector4[] = [];
  const now = Array.from({ length: DUCKS }, () => new THREE.Vector4(999, 999, 0, 1));
  const before = Array.from({ length: DUCKS }, () => new THREE.Vector4(999, 999, 0, 1));
  const still = new Array<number>(DUCKS).fill(1); // 1 = kaczka w miejscu, mniej = płynie
  const uniforms = {
    uState: { value: front.texture },
    uDrops: { value: drops },
    uNow: { value: now },
    uBefore: { value: before },
    uStill: { value: still },
    uObstacles: { value: obstacles(rocks) },
    uWind: { value: 0 },
    uTime: { value: 0 },
    uMoved: { value: 0 },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    defines: { DROPS, DUCKS },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: /* glsl */ `
      uniform sampler2D uState;
      uniform vec4 uDrops[DROPS]; // x, z, promień, wysokość
      uniform vec4 uNow[DUCKS], uBefore[DUCKS]; // x, z, kierunek
      uniform sampler2D uObstacles;
      uniform float uStill[DUCKS];
      uniform float uTime, uMoved, uWind;
      varying vec2 vUv;

      /** Zagłębienie pod kadłubem: podłużne, wzdłuż kierunku płynięcia. */
      float hull(vec2 p, vec4 duck, vec2 size) {
        vec2 d = p - duck.xy;
        if (dot(d, d) > 0.4) return 0.0;
        float along = dot(d, duck.zw) / size.x, side = dot(d, vec2(-duck.w, duck.z)) / size.y;
        return exp(-pow(along * along + side * side, 1.5));
      }

      const vec2 HULL = vec2(0.36, 0.18); // połowa długości i szerokości kaczki na linii wody (z modelu)

      void main() {
        vec2 p = vec2(${WAVE_AREA.x.toFixed(1)}, ${WAVE_AREA.z.toFixed(1)}) + vUv * vec2(${WAVE_AREA.width.toFixed(1)}, ${WAVE_AREA.depth.toFixed(1)});
        vec2 obstacle = texture2D(uObstacles, vUv).rg;
        if (obstacle.r > 0.5) { gl_FragColor = vec4(0.0); return; }
        vec2 t = vec2(${(1 / SIZE.x).toFixed(8)}, ${(1 / SIZE.y).toFixed(8)});
        vec4 state = texture2D(uState, vUv); // kręgi: wysokość, prędkość; ślad: wysokość, prędkość
        vec4 around = texture2D(uState, vUv + vec2(t.x, 0.0)) + texture2D(uState, vUv - vec2(t.x, 0.0))
                    + texture2D(uState, vUv + vec2(0.0, t.y)) + texture2D(uState, vUv - vec2(0.0, t.y));
        float velocity = (state.g + (around.r * 0.25 - state.r) * ${(4 * ((SPEED * STEP) / CELL) ** 2).toFixed(5)}) * 0.997;
        float height = (state.r + velocity) * 0.9995;
        float wakeVelocity = (state.a + (around.b * 0.25 - state.b) * ${(4 * ((WAKE_SPEED * STEP) / CELL) ** 2).toFixed(5)}
                              - state.b * ${((WAKE_PITCH * STEP) ** 2).toFixed(5)}) * 0.992;
        float wakeHeight = (state.b + wakeVelocity) * 0.998;

        for (int i = 0; i < DROPS; i++) {
          vec4 drop = uDrops[i];
          if (drop.z <= 0.0) continue;
          vec2 d = (p - drop.xy) / drop.z;
          height -= drop.w * exp(-dot(d, d));
        }
        float solid = 0.0; // 1 pod kadłubem którejś kaczki
        float anchored = 0.0; // to samo tylko dla stojących: własny ślad płynącej nie może ginąć pod nią
        for (int i = 0; i < DUCKS; i++) {
          // Ślad: dziób pcha przed sobą punkt nacisku. Na postoju przed == teraz, więc nic nie powstaje,
          // a wolne dreptanie prawie go nie budzi.
          float swimming = (1.0 - uStill[i]) / 0.9;
          wakeHeight += (hull(p, vec4(uBefore[i].xy + uBefore[i].zw * 0.32, uBefore[i].zw), vec2(0.07))
                       - hull(p, vec4(uNow[i].xy + uNow[i].zw * 0.32, uNow[i].zw), vec2(0.07))) * 0.06 * swimming * swimming * uMoved;
          // Delikatny ruch w miejscu: kręgi wychodzą z obwodu kadłuba. U płynącej gasną, żeby nie
          // zagłuszały śladu.
          vec2 rel = p - uNow[i].xy + uNow[i].zw * 0.05; // środek kadłuba jest trochę za środkiem kaczki
          if (dot(rel, rel) > 0.6) continue;
          float body = length(vec2(dot(rel, uNow[i].zw) / HULL.x, dot(rel, vec2(-uNow[i].w, uNow[i].z)) / HULL.y));
          velocity += sin(uTime * 19.0 + float(i) * 2.1) * exp(-pow((body - 1.25) / 0.22, 2.0)) * 0.0001 * uStill[i];
          // Sam kadłub to przeszkoda dla kręgów i dla śladu z dyspersją: fale odbijają się od niego, uginają
          // się za nim i nakładają.
          float cover = 1.0 - smoothstep(0.9, 1.05, body);
          solid = max(solid, cover);
          anchored = max(anchored, cover * clamp((uStill[i] - 0.1) / 0.9, 0.0, 1.0));
        }
        height *= 1.0 - solid;
        velocity *= 1.0 - solid;
        wakeHeight *= 1.0 - anchored;
        wakeVelocity *= 1.0 - anchored;
        // Fala od wiatru rozbija się o gałęzie i kamienie: słabe pierścienie tylko wtedy, gdy dochodzi
        // grzbiet, tym słabsze, im spokojniejsza woda; w bezruchu żadnych.
        float crest = max(sin(p.y * 13.0 - uTime * 2.6), 0.0);
        velocity += sin(uTime * 13.0) * crest * crest * obstacle.g * uWind * uWind * 0.00012;
        // Gąbka przy brzegach obszaru, żeby fale nie wracały od niewidzialnej ściany.
        vec2 edge = min(vUv, 1.0 - vUv) * vec2(${WAVE_AREA.width.toFixed(1)}, ${WAVE_AREA.depth.toFixed(1)});
        float keep = mix(0.93, 1.0, smoothstep(0.0, 0.8, min(edge.x, edge.y)));
        gl_FragColor = vec4(height, velocity, wakeHeight, wakeVelocity) * keep;
      }`,
  });
  const scene = new THREE.Scene();
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  quad.frustumCulled = false;
  scene.add(quad);
  const camera = new THREE.Camera();
  let last = -1;
  let owed = 0;
  let started = false;

  const clear = () => {
    const color = renderer.getClearColor(new THREE.Color());
    const alpha = renderer.getClearAlpha();
    renderer.setClearColor(0x000000, 0);
    for (const t of [front, back]) {
      renderer.setRenderTarget(t);
      renderer.clear();
    }
    renderer.setClearColor(color, alpha);
  };

  return {
    texture: () => front.texture,
    drop(x, z, strength) {
      if (pending.length < DROPS) pending.push(new THREE.Vector4(x, z, 0.055, strength * 0.02));
    },
    setDucks(ducks) {
      now.forEach((slot, i) => {
        const d = ducks[i];
        if (d) slot.set(d.position.x, d.position.z, Math.sin(d.heading), Math.cos(d.heading));
        else slot.set(999, 999, 0, 1);
        // Od razu, bez wygładzania w czasie: ślad ma iść za kaczką od pierwszej klatki ruchu.
        still[i] = 1 - 0.9 * THREE.MathUtils.smoothstep(d?.speed ?? 0, 0.05, 0.4);
      });
    },
    update(time, wind) {
      uniforms.uWind.value = wind;
      if (!started) {
        started = true;
        clear();
        now.forEach((slot, i) => before[i]!.copy(slot));
      }
      // Stały krok, żeby fale biegły tak samo przy 30 i 60 klatkach; po przerwie bez nadrabiania.
      owed = Math.min(owed + (last < 0 ? 0 : time - last), 3 * STEP);
      last = time;
      for (let first = true; owed >= STEP; owed -= STEP, first = false) {
        drops.forEach((slot, i) => {
          const d = first ? pending[i] : undefined;
          if (d) slot.copy(d);
          else slot.z = 0;
        });
        if (first) pending.length = 0;
        // Kaczka przestawiona skokiem (zmiana liczby kaczek) nie robi fali.
        const jumped = now.some((slot, i) => Math.hypot(slot.x - before[i]!.x, slot.y - before[i]!.y) > 0.3);
        uniforms.uMoved.value = first && !jumped ? 1 : 0;
        uniforms.uTime.value = time;
        uniforms.uState.value = front.texture;
        renderer.setRenderTarget(back);
        renderer.render(scene, camera);
        [front, back] = [back, front];
        if (first) now.forEach((slot, i) => before[i]!.copy(slot));
      }
      renderer.setRenderTarget(null);
    },
  };
}
