// Symulacja fal na tafli, liczona na karcie graficznej. Jedna wspólna tafla dla wszystkiego: kręgów,
// śladów kaczek i odbić, więc fale same się nakładają (interferencja), odbijają i uginają na przeszkodach.
//
// Fale biegną tak, jak na głębokiej wodzie: ω² = g·|k|, czyli długie szybciej niż krótkie. Dlatego za
// płynącą kaczką powstaje prawdziwy ślad Kelvina: stały kąt, kolejne grzbiety jeden za drugim, wzór
// przyklejony do kaczki. Zwykłe równanie falowe (jedna prędkość) tego nie potrafi.
//
// |k| to filtr o dużym zasięgu. Zamiast liczyć go wprost, składamy go z różnic między taflą a jej coraz
// mocniej rozmytymi kopiami (połowa, ćwierć... rozdzielczości).
import * as THREE from 'three';

/**
 * Obszar symulacji w płaszczyźnie XZ (metry). Przy krawędziach fale są wygaszane, więc bliska krawędź leży
 * dobrze poza dołem kadru (z = 5): inaczej kręgi urywały się na poziomej linii.
 */
export const WAVE_AREA = { x: -10, z: -10, width: 20, depth: 15 };
/** Bok musi dzielić się przez 2^LEVELS: rozmyte kopie mają dokładnie połowę poprzedniej. */
const SIZE = { x: 640, y: 480 };
const CELL = WAVE_AREA.width / SIZE.x;
const GRAVITY = 9.81;
/**
 * Wagi dopasowane do |k| dla siatki 640: sąsiednie komórki, potem kolejne rozmyte kopie. Błąd prędkości
 * fali do 5% dla długości 7 cm - 1 m i do 7% przy 2-4 m. Po zmianie SIZE trzeba je dopasować od nowa.
 */
const FINE = 12.859;
const BLUR = [8.253, 11.06, 1.766, 0, 2.955];
const LEVELS = BLUR.length;
/** Najdłuższy krok: przy 30 kl./s i więcej wystarcza jeden na klatkę. */
const MAX_STEP = 1 / 29;
const DROPS = 14;
const DUCKS = 5;

export interface Rock { x: number; z: number; r: number }

export interface Waves {
  /** R = wysokość fali w metrach, G = jej prędkość w górę (m/s). */
  texture(): THREE.Texture;
  /** Wgłębienie o promieniu `radius` (m), z którego rozchodzi się krąg. */
  drop(x: number, z: number, strength: number, radius?: number): void;
  /** Kaczki: położenie, kierunek dziobem (xz) i na ile kadłub wyszedł z wody (0..1). */
  setDucks(ducks: readonly { position: { x: number; z: number }; heading: number; lift?: number }[]): void;
  /** `wind` 0..1: tyle fali rozbija się o przeszkody. */
  update(time: number, wind: number): void;
}

/** Mapa przeszkód na siatce fal: kamienie i miejsca, w których gałęzie przecinają taflę. */
function obstacles(rocks: readonly Rock[]): THREE.DataTexture {
  const data = new Uint8Array(SIZE.x * SIZE.y);
  const column = (x: number) => Math.max(0, Math.min(SIZE.x - 1, Math.floor((x - WAVE_AREA.x) / CELL)));
  const row = (z: number) => Math.max(0, Math.min(SIZE.y - 1, Math.floor((z - WAVE_AREA.z) / CELL)));
  for (const rock of rocks) {
    for (let j = row(rock.z - rock.r); j <= row(rock.z + rock.r); j++) {
      for (let i = column(rock.x - rock.r); i <= column(rock.x + rock.r); i++) {
        const d = Math.hypot(WAVE_AREA.x + (i + 0.5) * CELL - rock.x, WAVE_AREA.z + (j + 0.5) * CELL - rock.z);
        if (d < rock.r) data[j * SIZE.x + i] = 255;
      }
    }
  }
  const texture = new THREE.DataTexture(data, SIZE.x, SIZE.y, THREE.RedFormat);
  texture.needsUpdate = true;
  return texture;
}

const VERTEX = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

export function createWaves(renderer: THREE.WebGLRenderer, rocks: readonly Rock[]): Waves {
  const target = (level: number, format: THREE.PixelFormat) => new THREE.WebGLRenderTarget(SIZE.x >> level, SIZE.y >> level, {
    type: THREE.HalfFloatType, format, depthBuffer: false, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter,
  });
  let front = target(0, THREE.RGFormat);
  let back = target(0, THREE.RGFormat);
  /** Coraz mocniej rozmyte kopie tafli i ich ważona suma, składana od najgrubszej do najdrobniejszej. */
  const blurred = BLUR.map((_, i) => target(i + 1, THREE.RedFormat));
  const summed = BLUR.slice(1).map((_, i) => target(i + 1, THREE.RedFormat));

  const drops = Array.from({ length: DROPS }, () => new THREE.Vector4());
  const pending: THREE.Vector4[] = [];
  const slots = () => Array.from({ length: DUCKS }, () => new THREE.Vector4(999, 999, 0, 1));
  const goal = slots(); // gdzie kaczki są w tej klatce
  const origin = slots(); // gdzie były w poprzedniej
  const now = slots(); // początek i koniec bieżącego kroku
  const before = slots();
  // Wynurzenie: cel, stan z poprzedniej klatki oraz początek i koniec bieżącego kroku.
  const [raised, wasRaised, liftNow, liftBefore] = Array.from({ length: 4 }, () => new Array<number>(DUCKS).fill(0)) as [number[], number[], number[], number[]];
  const still = new Array<number>(DUCKS).fill(1); // 1 = kaczka w miejscu, 0 = płynie

  const down = new THREE.ShaderMaterial({
    uniforms: { uFrom: { value: null as THREE.Texture | null }, uTexel: { value: new THREE.Vector2() } },
    vertexShader: VERTEX,
    // Wagi 1 3 3 1 w każdą stronę: dokładne odwrócenie dwuliniowego powiększania. Bez tej symetrii
    // tafla sama nabierałaby energii.
    fragmentShader: /* glsl */ `
      uniform sampler2D uFrom;
      uniform vec2 uTexel;
      varying vec2 vUv;
      void main() {
        vec2 t = uTexel * 0.75;
        gl_FragColor = vec4((texture2D(uFrom, vUv + t).r + texture2D(uFrom, vUv - t).r
          + texture2D(uFrom, vUv + vec2(t.x, -t.y)).r + texture2D(uFrom, vUv + vec2(-t.x, t.y)).r) * 0.25, 0.0, 0.0, 1.0);
      }`,
  });
  const up = new THREE.ShaderMaterial({
    uniforms: { uSame: { value: null as THREE.Texture | null }, uCoarse: { value: null as THREE.Texture | null }, uWeights: { value: new THREE.Vector2() } },
    vertexShader: VERTEX,
    fragmentShader: /* glsl */ `
      uniform sampler2D uSame, uCoarse;
      uniform vec2 uWeights;
      varying vec2 vUv;
      void main() { gl_FragColor = vec4(texture2D(uSame, vUv).r * uWeights.x + texture2D(uCoarse, vUv).r * uWeights.y, 0.0, 0.0, 1.0); }`,
  });

  const uniforms = {
    uState: { value: front.texture },
    uSmooth: { value: summed[0]!.texture },
    uDrops: { value: drops },
    uNow: { value: now },
    uBefore: { value: before },
    uStill: { value: still },
    uLift: { value: liftNow },
    uLiftBefore: { value: liftBefore },
    uObstacles: { value: obstacles(rocks) },
    uWind: { value: 0 },
    uTime: { value: 0 },
    uStep: { value: 0 },
  };
  const step = new THREE.ShaderMaterial({
    uniforms,
    defines: { DROPS, DUCKS },
    vertexShader: VERTEX,
    fragmentShader: /* glsl */ `
      uniform sampler2D uState, uSmooth, uObstacles;
      uniform vec4 uDrops[DROPS]; // x, z, promień, wysokość
      uniform vec4 uNow[DUCKS], uBefore[DUCKS]; // x, z, kierunek
      uniform float uStill[DUCKS], uLift[DUCKS], uLiftBefore[DUCKS];
      uniform float uTime, uWind, uStep;
      varying vec2 vUv;

      const vec2 HULL = vec2(0.36, 0.18); // połowa długości i szerokości kaczki na linii wody (z modelu)

      /** Odległość od środka kadłuba w jego własnych promieniach: 1 = linia wody. */
      float hull(vec2 p, vec4 duck) {
        vec2 d = p - duck.xy + duck.zw * 0.05; // środek kadłuba jest trochę za środkiem kaczki
        return length(vec2(dot(d, duck.zw) / HULL.x, dot(d, vec2(-duck.w, duck.z)) / HULL.y));
      }
      /**
       * Woda wyparta przez kadłub (m). Pierś rozgarnia wodę na boki, więc najwięcej jest jej przy ramionach:
       * stąd wyraźne „V”, a nie poprzeczne pasy. Za ogonem woda wpada w puste miejsce.
       */
      float displaced(vec2 p, vec4 duck) {
        vec2 d = p - duck.xy;
        float along = dot(d, duck.zw), side = abs(dot(d, vec2(-duck.w, duck.z)));
        float body = hull(p, duck);
        vec2 breast = vec2(along - 0.34, side) / 0.08, shoulder = vec2(along - 0.22, side - 0.15) / 0.08, tail = vec2(along + 0.4, side) / 0.1;
        return 0.0075 * exp(-body * body * body * body * 0.55) + 0.0075 * exp(-dot(breast, breast))
          + 0.026 * exp(-dot(shoulder, shoulder)) + 0.004 * exp(-dot(tail, tail));
      }

      void main() {
        vec2 p = vec2(${WAVE_AREA.x.toFixed(1)}, ${WAVE_AREA.z.toFixed(1)}) + vUv * vec2(${WAVE_AREA.width.toFixed(1)}, ${WAVE_AREA.depth.toFixed(1)});
        if (texture2D(uObstacles, vUv).r > 0.5) {
          // Na przeszkodzie tafla stoi, więc fala się od niej odbija. Drobna fala od wiatru nie jest częścią
          // symulacji, dlatego przeszkoda oddaje jej odwrotność: stąd słabe fale rozproszone za gałęziami.
          // Tylko gdy wieje i dochodzi grzbiet; w bezruchu nic.
          float crest = 0.5 + 0.5 * sin(p.y * 13.0 - uTime * 2.6);
          float chop = sin(dot(p, vec2(1.4, 19.95)) - uTime * 14.0) * crest * uWind * uWind;
          gl_FragColor = vec4(-chop * 0.0012, 0.0, 0.0, 1.0);
          return;
        }
        vec2 t = vec2(${(1 / SIZE.x).toFixed(8)}, ${(1 / SIZE.y).toFixed(8)});
        vec2 state = texture2D(uState, vUv).rg;
        vec2 around = texture2D(uState, vUv + vec2(t.x, 0.0)).rg + texture2D(uState, vUv - vec2(t.x, 0.0)).rg
                    + texture2D(uState, vUv + vec2(0.0, t.y)).rg + texture2D(uState, vUv - vec2(0.0, t.y)).rg;
        vec2 bend = state * 4.0 - around;
        float pull = state.r * ${BLUR.reduce((a, b) => a + b, 0).toFixed(4)} + bend.r * ${FINE.toFixed(4)} - texture2D(uSmooth, vUv).r;
        float velocity = state.g - uStep * (${GRAVITY.toFixed(2)} * pull + bend.g * ${(0.0006 / CELL ** 2).toFixed(4)}); // lepkość gasi najpierw krótkie fale
        velocity *= exp(-0.3 * uStep);
        float height = state.r + velocity * uStep;

        for (int i = 0; i < DROPS; i++) {
          vec4 drop = uDrops[i];
          if (drop.z <= 0.0) continue;
          vec2 d = (p - drop.xy) / drop.z;
          height -= drop.w * exp(-dot(d, d));
        }
        float solid = 0.0; // 1 pod kadłubem którejś kaczki
        for (int i = 0; i < DUCKS; i++) {
          vec2 d = p - uNow[i].xy;
          if (dot(d, d) > 0.7) continue;
          // Podrywająca się kaczka dotyka wody już tylko kuprem i nogami.
          float body = hull(p, uNow[i]) / (1.0 - 0.6 * uLift[i]);
          // Ruszający się kadłub wypycha wodę przed sobą i zostawia za sobą miejsce, w które ona wpada.
          // To całe źródło śladu: rośnie z prędkością, a przy kaczce w miejscu jest dokładnie zerem.
          // Gdy kadłub się wynurza, woda zapada się w puste miejsce, a gdy siada, znów ją wypycha.
          height += displaced(p, uNow[i]) * (1.0 - uLift[i]) - displaced(p, uBefore[i]) * (1.0 - uLiftBefore[i]);
          // Kaczka w miejscu lekko się kołysze: delikatne kręgi od obwodu kadłuba.
          velocity += sin(uTime * 19.0 + float(i) * 2.1) * exp(-pow((body - 1.25) / 0.22, 2.0)) * 0.7 * uStep * uStill[i] * (1.0 - uLift[i]);
          // Pod kadłubem tafla ma kształt kadłuba, więc cudze fale odbijają się od niego i uginają za nim.
          solid = max(solid, 1.0 - smoothstep(0.75, 1.0, body));
        }
        height *= 1.0 - solid;
        velocity *= 1.0 - solid;
        // Gąbka przy brzegach obszaru, żeby fale nie wracały od niewidzialnej ściany.
        vec2 edge = min(vUv, 1.0 - vUv) * vec2(${WAVE_AREA.width.toFixed(1)}, ${WAVE_AREA.depth.toFixed(1)});
        float keep = exp(-5.0 * uStep * (1.0 - smoothstep(0.0, 1.0, min(edge.x, edge.y))));
        gl_FragColor = vec4(height * keep, velocity * keep, 0.0, 1.0);
      }`,
  });

  const scene = new THREE.Scene();
  const quad = new THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>(new THREE.PlaneGeometry(2, 2), step);
  quad.frustumCulled = false;
  scene.add(quad);
  const camera = new THREE.Camera();
  const draw = (material: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget) => {
    quad.material = material;
    renderer.setRenderTarget(to);
    renderer.render(scene, camera);
  };
  let last = -1;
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

  /** Rozmyte kopie bieżącej tafli i ich ważona suma w summed[0]. */
  const blur = () => {
    let from = front;
    for (const to of blurred) {
      down.uniforms.uFrom.value = from.texture;
      down.uniforms.uTexel.value.set(1 / from.width, 1 / from.height);
      draw(down, to);
      from = to;
    }
    for (let i = LEVELS - 2; i >= 0; i--) {
      const coarsest = i === LEVELS - 2;
      up.uniforms.uSame.value = blurred[i]!.texture;
      up.uniforms.uCoarse.value = (coarsest ? blurred[i + 1]! : summed[i + 1]!).texture;
      up.uniforms.uWeights.value.set(BLUR[i]!, coarsest ? BLUR[i + 1]! : 1);
      draw(up, summed[i]!);
    }
  };

  return {
    texture: () => front.texture,
    drop(x, z, strength, radius = 0.055) {
      if (pending.length < DROPS) pending.push(new THREE.Vector4(x, z, radius, strength * 0.02));
    },
    setDucks(ducks) {
      goal.forEach((slot, i) => {
        const d = ducks[i];
        raised[i] = d?.lift ?? 0;
        if (d) slot.set(d.position.x, d.position.z, Math.sin(d.heading), Math.cos(d.heading));
        else slot.set(999, 999, 0, 1);
      });
    },
    update(time, wind) {
      uniforms.uWind.value = wind;
      if (!started) {
        started = true;
        clear();
        goal.forEach((slot, i) => origin[i]!.copy(slot));
      }
      const elapsed = last < 0 ? 0 : Math.min(time - last, 0.05);
      last = time;
      if (elapsed <= 0) return;
      goal.forEach((slot, i) => {
        const moved = Math.hypot(slot.x - origin[i]!.x, slot.y - origin[i]!.y);
        // Kaczka przestawiona skokiem (zmiana liczby kaczek) nie robi fali.
        if (moved > 0.3) origin[i]!.copy(slot);
        // Kołysanie cichnie, gdy tylko kaczka ruszy, a wraca powoli, gdy już stoi.
        const rest = 1 - THREE.MathUtils.smoothstep(moved / elapsed, 0.04, 0.25);
        still[i]! += (rest - still[i]!) * (1 - Math.exp(-elapsed * (rest < still[i]! ? 10 : 1.5)));
      });
      // Kroki kończą się dokładnie na bieżącej klatce, a kaczka przesuwa się w każdym z nich: fala i to,
      // co ją robi, są zawsze w tym samym miejscu i czasie.
      const steps = Math.ceil(elapsed / MAX_STEP);
      uniforms.uStep.value = elapsed / steps;
      for (let n = 1; n <= steps; n++) {
        drops.forEach((slot, i) => {
          const d = n === 1 ? pending[i] : undefined;
          if (d) slot.copy(d);
          else slot.z = 0;
        });
        if (n === 1) pending.length = 0;
        goal.forEach((slot, i) => {
          before[i]!.lerpVectors(origin[i]!, slot, (n - 1) / steps);
          now[i]!.lerpVectors(origin[i]!, slot, n / steps);
          liftBefore[i] = THREE.MathUtils.lerp(wasRaised[i]!, raised[i]!, (n - 1) / steps);
          liftNow[i] = THREE.MathUtils.lerp(wasRaised[i]!, raised[i]!, n / steps);
        });
        blur();
        uniforms.uTime.value = time - elapsed * (1 - n / steps);
        uniforms.uState.value = front.texture;
        draw(step, back);
        [front, back] = [back, front];
      }
      goal.forEach((slot, i) => {
        origin[i]!.copy(slot);
        wasRaised[i] = raised[i]!;
      });
      renderer.setRenderTarget(null);
    },
  };
}
