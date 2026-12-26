// Woda wersji 2: tafla na y = 0, przez którą widać zapamiętany obraz dna (załamanie, głębia barwy,
// refleksy) i w której odbija się brzeg (rysowany raz lustrzaną kamerą) oraz jesienne drzewa i niebo.
import * as THREE from 'three';
import { CAMERA, type Point } from '../game/pond.ts';
import { seeded } from './random.ts';
import { createCloudTexture } from './sky.ts';
import { createTrees } from './trees.ts';
import { LIVE_LAYER, MIRROR_LAYER, SUNKEN_LAYER, type Still } from './still.ts';
import { SUN_GLSL, sunUniforms } from './sunlight.ts';
import { createWaves, WAVE_AREA, type Rock } from './waves.ts';

const DUCK_SLOTS = 5;
const OVERLAP = 0.05; // m

function dataTexture(size: number, pixel: (x: number, y: number) => [r: number, g: number, b?: number]): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const [r, g, b = 0] = pixel(x, y);
      data.set([r, g, b, 255], (y * size + x) * 4);
    }
  }
  const texture = new THREE.DataTexture(data, size, size);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

/** Nachylenia fal (R, G) z bezszwowego szumu. */
function createSlopes(size = 256): THREE.DataTexture {
  const noise = createCloudTexture(size);
  const heights = noise.image.data as Uint8Array;
  const at = (x: number, y: number) => heights[(((y + size) % size) * size + ((x + size) % size)) * 4]!;
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(128 + v * 14)));
  const texture = dataTexture(size, (x, y) => [clamp(at(x + 2, y) - at(x - 2, y)), clamp(at(x, y + 2) - at(x, y - 2))]);
  noise.dispose();
  return texture;
}

/**
 * Zmarszczki od wiatru: kilkadziesiąt ciągów fal o losowych długościach i kierunkach, głównie w poprzek
 * widoku, z ostrzejszymi grzbietami niż dolinami. R, G to nachylenie w bok i w głąb, B jego kwadrat:
 * gdy z odległością fale zleją się w mipmapie, z różnicy B i G² wiadomo, jak mocno rozmyć odbicie.
 */
function createRipples(size = 256, trains = 44): THREE.DataTexture {
  const random = seeded(20261226);
  const cosine = Float32Array.from({ length: size }, (_, i) => Math.cos((i / size) * Math.PI * 2));
  const height = new Float32Array(size * size);
  const aside = new Float32Array(size * size);
  const inward = new Float32Array(size * size);
  for (let i = 0; i < trains; i++) {
    const cycles = 6 * 6 ** (i / (trains - 1));
    const turn = (random() + random() - 1) * 0.8;
    const kx = Math.round(cycles * Math.sin(turn));
    const ky = Math.max(1, Math.round(cycles * Math.cos(turn)));
    const phase = Math.floor(random() * size);
    const steep = (6 / cycles) ** 0.4;
    for (let y = 0, at = 0; y < size; y++) {
      for (let x = 0; x < size; x++, at++) {
        const n = kx * x + ky * y + phase;
        const rise = -cosine[(n - size / 4) & (size - 1)]! * steep;
        height[at]! += (cosine[n & (size - 1)]! * steep) / cycles;
        aside[at]! += (rise * kx) / cycles;
        inward[at]! += (rise * ky) / cycles;
      }
    }
  }
  const spread = (values: Float32Array) => Math.sqrt(values.reduce((sum, v) => sum + v * v, 0) / values.length);
  const tall = spread(height);
  const range = 3 * spread(inward);
  return dataTexture(size, (x, y) => {
    const at = y * size + x;
    const sharp = (1 + 0.35 * Math.max(-1.5, Math.min(2, height[at]! / tall))) / range;
    const [side, depth] = [aside, inward].map((v) => Math.max(-1, Math.min(1, v[at]! * sharp))) as [number, number];
    return [Math.round(127.5 + 127.5 * side), Math.round(127.5 + 127.5 * depth), Math.round(255 * depth * depth)];
  });
}

/** Siatka jasnych linii (refleksy na dnie): granice komórek rozrzuconych punktów. */
function createCaustics(size = 256, cells = 7): THREE.DataTexture {
  const random = seeded(20261224);
  const points = Array.from({ length: cells * cells }, () => [random(), random()] as const);
  return dataTexture(size, (x, y) => {
    const px = (x / size) * cells;
    const py = (y / size) * cells;
    let near = 9;
    let next = 9;
    for (let j = -1; j <= 1; j++) {
      for (let i = -1; i <= 1; i++) {
        const cx = Math.floor(px) + i;
        const cy = Math.floor(py) + j;
        const p = points[((cy + cells) % cells) * cells + ((cx + cells) % cells)]!;
        const d = Math.hypot(cx + p[0] - px, cy + p[1] - py);
        if (d < near) [near, next] = [d, near];
        else if (d < next) next = d;
      }
    }
    return [Math.round(255 * Math.max(0, 1 - (next - near) * 3.2) ** 2), 0];
  });
}

/** Zakres panoramy: tangensy kierunku w bok (x / -z) i w górę (y / -z) odbitego promienia. */
// Powyżej najwyższej korony jest już tylko niebo (alfa 1 na brzegu tekstury).
const PANORAMA = { u: 1.7, v: 0.85 };

/**
 * Jesienne drzewa drugiego brzegu, narysowane raz do tekstury. W alfie jest to, ile przez nie widać
 * nieba: samo niebo z chmurami liczy woda co klatkę, bo chmury płyną.
 */
function createPanorama(renderer: THREE.WebGLRenderer, clouds: THREE.Texture, tree: THREE.Texture): THREE.Texture {
  // RGBA8 bez bufora głębokości; zapis w sRGB, bo w liniowym ciemne korony mają za mało stopni.
  // Mipmapy powstają tylko raz, po złożeniu warstw.
  const target = new THREE.WebGLRenderTarget(4096, 1024, {
    depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter,
    colorSpace: THREE.SRGBColorSpace, anisotropy: 2,
  });
  const material = new THREE.ShaderMaterial({
    uniforms: { uNoise: { value: clouds } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: /* glsl */ `
      uniform sampler2D uNoise;
      varying vec2 vUv;
      float n(vec2 p) { return textureLod(uNoise, p, 0.0).r; }
      void main() {
        float u = (vUv.x * 2.0 - 1.0) * ${PANORAMA.u.toFixed(1)};
        float v = vUv.y * ${PANORAMA.v.toFixed(2)};
        vec3 color = vec3(0.0);
        float open = 1.0;
        // Niskie zarośla drugiego brzegu; środek otwarty na niebo. Drzewa dokłada createTrees().
        float ragged = (n(vec2(u * 1.3, v * 1.1)) - 0.5) * 0.6 + (n(vec2(u * 5.0, v * 3.5) + 0.4) - 0.5) * 0.45
          + (n(vec2(u * 13.0, v * 11.0) + 0.7) - 0.5) * 0.3;
        float crown = (1.0 - smoothstep(0.08, 0.18, v - ragged * 0.3)) * smoothstep(0.1, 0.24, abs(u) + ragged * 0.15);
        float tint = 0.45, side = 0.6;
        float leaf = n(vec2(u * 9.0, v * 6.0)), tone = n(vec2(u * 1.7, v * 1.3) + 0.63);
        // Barwy jak opadłe liście: rdza, miedź i ciepły brąz, gdzieniegdzie bursztyn.
        float shade = tint + (tone - 0.5) * 1.2;
        vec3 foliage = mix(vec3(0.19, 0.045, 0.012), vec3(0.42, 0.095, 0.012), smoothstep(0.1, 0.4, shade));
        foliage = mix(foliage, vec3(0.6, 0.19, 0.016), smoothstep(0.4, 0.65, shade));
        foliage = mix(foliage, vec3(0.74, 0.33, 0.04), smoothstep(0.72, 1.0, shade));
        // Kępy liści w dwóch skalach, ciemne prześwity między nimi.
        float fine = n(vec2(u * 17.0, v * 15.0) + 0.17);
        foliage *= (0.3 + 1.35 * smoothstep(0.34, 0.66, leaf)) * (0.65 + 0.7 * smoothstep(0.35, 0.65, fine)) * mix(0.6, 1.25, side);
        // Jesienią korony są przerzedzone: między kępami liści widać niebo.
        float gaps = smoothstep(0.5, 0.62, n(vec2(u * 5.5, v * 4.2) + 0.83) * 0.65 + n(vec2(u * 15.0, v * 12.0) + 0.29) * 0.35);
        float holes = gaps * smoothstep(0.1, 0.3, v);
        // Przygaszone i prześwitujące, żeby nie odcinały się od przerzedzonych drzew przed nimi.
        foliage = mix(foliage, vec3(0.38, 0.35, 0.32), 0.16 + 0.18 * tone);
        float cover = 0.75 * crown * smoothstep(0.24, 0.4, leaf + crown * 0.25) * (1.0 - 0.92 * holes);
        color = mix(color, foliage, cover);
        open *= 1.0 - cover;
        // Drugi brzeg tuż nad horyzontem: ciemny pas ziemi i suchych traw.
        float bank = 1.0 - smoothstep(0.045, 0.075, v - (n(vec2(u * 3.0, 0.5)) - 0.5) * 0.06 - (n(vec2(u * 21.0, 0.2)) - 0.5) * 0.02);
        color = mix(color, mix(vec3(0.045, 0.03, 0.014), vec3(0.2, 0.12, 0.035), smoothstep(0.4, 0.65, n(vec2(u * 11.0, v * 14.0)))), bank);
        open *= 1.0 - bank;
        gl_FragColor = vec4(color, open);
      }`,
  });
  const scene = new THREE.Scene();
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  quad.frustumCulled = false;
  const trees = createTrees(tree, PANORAMA);
  quad.renderOrder = -1;
  scene.add(quad, trees);
  renderer.setRenderTarget(target);
  renderer.render(scene, new THREE.Camera());
  renderer.setRenderTarget(null);
  for (const o of trees.children as THREE.Mesh[]) {
    o.geometry.dispose();
    (o.material as THREE.Material).dispose();
  }
  quad.geometry.dispose();
  material.dispose();
  return target.texture;
}

export interface PondWater {
  mesh: THREE.Mesh;
  /** Po zmianie rozmiaru okna albo kamery, po still.refresh(). Odbicie brzegu rysuje się tylko tutaj. */
  /** Przy `shore = false` zostaje poprzednie odbicie brzegu (tańsza klatka w czasie obrotu). */
  refresh(camera: THREE.PerspectiveCamera, shore?: boolean): void;
  /** Krąg na wodzie (dziób, karma). */
  /** Odświeża odbicie kaczek; wołać po przesunięciu stada, przed rysowaniem klatki. */
  reflectDucks(): void;
  /** Obraz tego, co kaczki mają pod wodą; wołać co klatkę, przed rysowaniem. */
  renderSunken(camera: THREE.PerspectiveCamera): void;
  /** Położenie kaczek, pod którymi ciemnieje dno. */
  setDucks(ducks: readonly { position: Point; heading: number; speed: number; lift?: number }[]): void;
  ripple(p: Point, strength: number, radius?: number): void;
  update(time: number): void;
  /** Stan tafli dla rzeczy pływających: tekstura fal i siła wiatru 0..1. */
  surface(): { waves: THREE.Texture; wind: number };
}

export function createPondWater(renderer: THREE.WebGLRenderer, scene: THREE.Scene, still: Still, tree: THREE.Texture, rocks: readonly Rock[] = [], twigs: readonly Rock[] = []): PondWater {
  const waves = createWaves(renderer, [...rocks, ...twigs]);
  const ducks = Array.from({ length: DUCK_SLOTS }, () => new THREE.Vector4(999, 999, 0, 1));
  const lifts = new Array<number>(DUCK_SLOTS).fill(0);
  const reflection = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
  const live = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
  const sunken = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
  const mirror = new THREE.PerspectiveCamera();
  const liveProjection = new THREE.Matrix4();
  /** Ukośna bliska płaszczyzna: lustrzana kamera nie widzi tego, co niżej niż `height`. */
  const cutBelow = (projection: THREE.Matrix4, height: number) => {
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -height).applyMatrix4(mirror.matrixWorldInverse);
    const clip = new THREE.Vector4(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    const m = projection.elements;
    const q = new THREE.Vector4((Math.sign(clip.x) + m[8]!) / m[0]!, (Math.sign(clip.y) + m[9]!) / m[5]!, -1, (1 + m[10]!) / m[14]!);
    clip.multiplyScalar(2 / clip.dot(q));
    [m[2], m[6], m[10], m[14]] = [clip.x, clip.y, clip.z + 1, clip.w];
  };
  const clouds = createCloudTexture(256);
  const uniforms = {
    ...sunUniforms,
    uTime: { value: 0 },
    uColor: { value: still.target.texture },
    uDepth: { value: still.target.depthTexture },
    uSize: { value: new THREE.Vector2(1, 1) },
    uInverse: { value: new THREE.Matrix4() },
    uViewProjection: { value: new THREE.Matrix4() },
    uMirror: { value: reflection.texture },
    uLive: { value: live.texture },
    uSunken: { value: sunken.texture },
    uMirrorMatrix: { value: new THREE.Matrix4() },
    uReach: { value: 1 },
    uPanorama: { value: createPanorama(renderer, clouds, tree) },
    uClouds: { value: clouds },
    uWind: { value: 1 },
    uSlopes: { value: createSlopes() },
    uRipples: { value: createRipples() },
    uCaustics: { value: createCaustics() },
    uWaves: { value: waves.texture() },
    uDucks: { value: ducks },
    uLift: { value: lifts },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    defines: { DUCK_SLOTS },
    vertexShader: /* glsl */ `
      varying vec3 vWorld;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorld = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime, uWind, uReach;
      uniform sampler2D uClouds;
      uniform sampler2D uColor, uMirror, uLive, uSunken, uPanorama, uSlopes, uRipples, uCaustics, uWaves;
      uniform highp sampler2D uDepth;
      uniform vec2 uSize;
      uniform mat4 uInverse, uViewProjection, uMirrorMatrix;
      uniform float uLift[DUCK_SLOTS]; // na ile kadłub wyszedł z wody
      uniform vec4 uDucks[DUCK_SLOTS]; // xz oraz kierunek dziobem
      varying vec3 vWorld;
      ${SUN_GLSL}

      /** Punkt dna widoczny w danym miejscu zapamiętanego obrazu. */
      vec3 bedAt(vec2 uv) {
        float depth = texture2D(uDepth, uv).r;
        vec4 p = uInverse * vec4(vec3(uv, depth) * 2.0 - 1.0, 1.0);
        return p.xyz / p.w;
      }

      /** Niebo w kierunku panoramy (u w bok, v w górę); chmury płyną z wiatrem i powoli zmieniają kształt. */
      vec3 skyAt(float u, float v) {
        vec3 sky = mix(vec3(0.46, 0.61, 0.83), vec3(0.13, 0.24, 0.45), smoothstep(0.0, 0.9, v));
        float cloud = smoothstep(0.46, 0.66,
          texture2D(uClouds, vec2(u * 0.5 + uTime * 0.008, v * 1.9) + 0.21).r * 0.65
          + texture2D(uClouds, vec2(u * 1.6 + uTime * 0.019, v * 5.0 - uTime * 0.006)).r * 0.35);
        return mix(sky, vec3(0.82, 0.76, 0.68), cloud * 0.85);
      }

      /** Warstwa zmarszczek: xy nachylenie, z rozrzut nachyleń, których z tej odległości już nie widać. */
      vec3 ripples(vec2 p, vec2 heading, float tile, float drift) {
        mat2 turn = mat2(heading.x, -heading.y, heading.y, heading.x);
        vec3 s = texture2D(uRipples, (turn * p - vec2(0.0, uTime * drift)) / tile).rgb;
        vec2 g = s.rg * 2.0 - 1.0;
        return vec3(g * turn, max(s.b - g.y * g.y, 0.0));
      }

      void main() {
        vec2 p = vWorld.xz;
        // Drobne, łagodne fale; wyraźniejsze zmarszczki dochodzą niżej.
        vec2 slope = (texture2D(uSlopes, mat2(0.8, 0.6, -0.6, 0.8) * p * 0.34 + uTime * vec2(0.015, 0.01)).rg - 0.502) * 0.06;
        // W głębi drobne fale zlewają się w gładką taflę: bez tego odbicia drzew rwą się w ziarno.
        float away = length(cameraPosition - vWorld);
        float reach = smoothstep(3.5, 9.0, away);
        // Przy brzegu tafla prawie gładka (porusza ją to, co pływa i spada), w głębi lekko pomarszczona.
        // W głębi wiatr ma węższy zakres: bez mocnego wzburzenia i bez zupełnego lustra.
        float back = smoothstep(3.8, 6.5, away);
        float blow = mix(mix(0.05, 1.0, uWind), mix(0.18, 0.78, uWind), back);
        // Płaty wiatru, wydłużone w poprzek widoku, suną po stawie wolniej niż same grzbiety.
        // Między nimi tafla jest przez chwilę lustrem, w którym widać gałęzie i liście.
        float patchy = texture2D(uClouds, p * vec2(0.04, 0.11) - uTime * vec2(0.008, 0.005)).r;
        float breezeMask = smoothstep(0.38, 0.62, patchy);
        blow *= mix(1.0, 0.16 + 1.14 * breezeMask, back);
        slope *= mix(0.55, 0.15, reach) * blow;
        vec2 micro = slope;
        // Zmarszczki w poprzek widoku, jak na scene_2.jpeg: dwie warstwy tej samej tekstury w różnej skali,
        // każda płynie w swoją stronę i swoim tempem, więc wzór się nie powtarza.
        vec3 broad = ripples(p, vec2(0.995, 0.1), 8.7, 0.26);
        vec3 brief = ripples(p, vec2(0.985, -0.174), 4.1, 0.18);
        float gust = mix(0.010, 0.040, back) * blow;
        slope += gust * (broad.xy * 0.6 + brief.xy * 0.7);
        // Fale zbyt drobne, żeby je było widać, rozmywają odbicie w pionie.
        float haze = gust * sqrt(broad.z * 0.36 + brief.z * 0.49);
        float swell = slope.y;
        // Fale z symulacji: kręgi i ślady tego, co porusza wodę.
        vec2 grid = (p - vec2(${WAVE_AREA.x.toFixed(1)}, ${WAVE_AREA.z.toFixed(1)})) / vec2(${WAVE_AREA.width.toFixed(1)}, ${WAVE_AREA.depth.toFixed(1)});
        vec2 texel = vec2(1.0) / vec2(textureSize(uWaves, 0));
        vec2 wake = vec2(
          texture2D(uWaves, grid + vec2(texel.x, 0.0)).r - texture2D(uWaves, grid - vec2(texel.x, 0.0)).r,
          texture2D(uWaves, grid + vec2(0.0, texel.y)).r - texture2D(uWaves, grid - vec2(0.0, texel.y)).r
        ) / (2.0 * texel * vec2(${WAVE_AREA.width.toFixed(1)}, ${WAVE_AREA.depth.toFixed(1)}));
        if (grid.x < 0.0 || grid.x > 1.0 || grid.y < 0.0 || grid.y > 1.0) wake = vec2(0.0);
        // W głębi drobne kręgi łagodnieją, żeby nie iskrzyły.
        wake = clamp(wake, -0.28, 0.28) * (1.0 - 0.55 * smoothstep(7.0, 14.0, away));
        slope += wake * 1.8;
        vec3 normal = normalize(vec3(-slope.x, 1.0, -slope.y));
        vec3 view = normalize(cameraPosition - vWorld);
        vec2 uv = gl_FragCoord.xy / uSize;

        // Załamanie: oglądamy dno przesunięte według fali, na płyciźnie prawie wcale.
        vec3 bed = bedAt(uv);
        float deep = clamp(-bed.y, 0.0, 1.6);
        vec4 shifted = uViewProjection * vec4(bed + vec3(slope.x - wake.x * 0.75, 0.0, slope.y - wake.y * 0.75) * min(deep, 0.35) * 2.2, 1.0);
        vec2 to = shifted.xy / shifted.w * 0.5 + 0.5;
        vec3 hit = bedAt(to);
        // Przesunięcie nie może pokazać tego, co wystaje nad wodę.
        if (hit.y > 0.0) { to = uv; hit = bed; }
        deep = clamp(-hit.y, 0.0, 1.6);
        vec3 color = texture2D(uColor, to).rgb;

        // Siatka załamanego słońca: dwie przesuwające się warstwy, tylko tam, gdzie dno nie leży w cieniu.
        vec2 q = hit.xz + slope * 0.6;
        float a = texture2D(uCaustics, q * 0.62 + uTime * vec2(0.021, 0.013)).r;
        float b = texture2D(uCaustics, q * 0.79 - uTime * vec2(0.017, 0.024) + 0.37).r;
        float light = min(a, b) * 6.0 + (a + b) * 0.25;
        // Cień sprawdzamy tylko tam, gdzie siatkę widać: na głębszej wodzie i tak gaśnie.
        float shallow = smoothstep(0.015, 0.09, deep) * (1.0 - smoothstep(0.25, 0.6, deep));
        if (shallow > 0.0) color *= 1.0 + light * shallow * sunlit(hit + vec3(0.0, 0.02, 0.0));

        // Cienie kaczek padają na dno w stronę od słońca.
        for (int i = 0; i < DUCK_SLOTS; i++) {
          vec4 duck = uDucks[i];
          vec2 rel = hit.xz - (duck.xy - uSun.xz / uSun.y * min(deep, 0.15));
          if (dot(rel, rel) > 0.5) continue;
          float along = dot(rel, duck.zw), side = dot(rel, vec2(-duck.w, duck.z));
          color *= 1.0 - 0.2 * exp(-pow(along * along / 0.22 + side * side / 0.08, 1.5));
        }

        // Głębia barwy: czerwień i błękit giną szybciej niż zieleń, woda ma ciepły, oliwkowy odcień.
        // W średniej odległości woda jest przejrzystsza, żeby dno było widać pod odbiciami.
        float path = deep * (1.0 + 0.55 / max(view.y, 0.2)) * (1.0 - 0.4 * smoothstep(3.0, 5.0, length(cameraPosition - vWorld)));
        vec3 through = exp(-vec3(0.75, 0.62, 0.95) * path);
        color = color * through + vec3(0.052, 0.05, 0.022) * (1.0 - through);
        // Zanurzone części kaczek: załamane i pofalowane jak dno, a odbicie i fale niżej kładą się na nich.
        vec4 under = texture2D(uSunken, mix(uv, to, 0.6) + slope * 0.02);
        color = mix(color, under.rgb / max(under.a, 0.001) * 1.3, under.a * 0.95);

        // Odbicie: drzewa i niebo, a przed nimi brzeg z lustrzanej kamery.
        vec3 ray = reflect(-view, normal);
        float sunDot = max(dot(ray, uSun), 0.0);
        ray.y = abs(ray.y);
        vec2 far = vec2(ray.x, ray.y) / max(-ray.z, 0.25);
        // Grzbiety w poprzek widoku ściskają i rozciągają odbicie w pionie, a w bok przesuwają je pasmami:
        // pień rozpada się na poziome odcinki, a między nimi prześwituje niebo.
        vec2 ridge = slope - micro;
        far += mix(vec2(slope.x * 1.2, slope.y * 2.2),
                   vec2(ridge.x * 0.7, ridge.y * 1.5), back);
        // Z niskiej kamery drzewa sięgają w wodzie dalej ku patrzącemu.
        far.y *= uReach;
        // Drzewo się kołysze: pień i drugi brzeg przy dole stoją, korona buja się cała, a kępy w niej
        // poruszają się każda w swoim rytmie (faza z gładkiego szumu). Z wiatrem żywiej.
        float crownMask = smoothstep(0.13, 0.4, far.y), breeze = 0.45 + 0.55 * uWind;
        float clump = texture2D(uClouds, far * 1.7).r * 25.0;
        vec2 sway = breeze * crownMask * (
          vec2(0.009 * sin(uTime * 0.9 + far.y * 2.5 + far.x * 1.3), 0.0)
          + vec2(0.007 * sin(uTime * 2.1 + clump), 0.005 * sin(uTime * 2.7 + clump * 1.7)));
        vec2 treeUV = vec2((far.x + sway.x) / ${PANORAMA.u.toFixed(1)} * 0.5 + 0.5, (far.y + sway.y) / ${PANORAMA.v.toFixed(2)});
        // Ostrość liczona z gładkiej tafli, bez skoków między grzbietami. Wzburzona woda rozmywa tylko w pionie.
        vec2 plain = vec2(-view.x, view.y * uReach) / max(view.z, 0.25) * vec2(0.5 / ${PANORAMA.u.toFixed(1)}, 1.0 / ${PANORAMA.v.toFixed(2)});
        vec2 across = dFdx(plain), upward = dFdy(plain);
        upward.y = abs(upward.y) + 2.5 * haze + 0.5 * gust + 0.05 * length(wake);
        vec4 trees = textureGrad(uPanorama, treeUV, across * 0.7, upward * 0.7);
        vec3 mirrored = trees.rgb + skyAt(far.x, far.y) * trees.a;
        vec3 skyOnly = mirrored;
        vec4 at = uMirrorMatrix * vec4(vWorld, 1.0);
        at.xy += vec2(slope.x * 0.3 + slope.y * 0.18, slope.y * 0.4) * at.w; // słabiej niż drzewa: to przedmioty tuż nad wodą
        vec4 shore = texture2DProj(uMirror, at);
        mirrored = mix(mirrored, shore.rgb / max(shore.a, 0.001), shore.a);
        // Kaczki w odbiciu, rysowane co klatkę tą samą lustrzaną kamerą.
        vec4 calm = uMirrorMatrix * vec4(vWorld, 1.0);
        // Przesunięcie odbicia przez falę rośnie z odległością przedmiotu od tafli: przy samym kadłubie
        // jest zerowe, inaczej między kaczką a jej odbiciem prześwituje niebo.
        float hugging = 0.0, resting = 1.0;
        for (int i = 0; i < DUCK_SLOTS; i++) {
          vec2 rel = vWorld.xz - uDucks[i].xy;
          if (dot(rel, rel) > 1.0) continue;
          float along = dot(rel, uDucks[i].zw), side = dot(rel, vec2(-uDucks[i].w, uDucks[i].z));
          hugging = max(hugging, 1.0 - smoothstep(1.6, 3.2, along * along / 0.25 + side * side / 0.08));
          // Miękki cień przy samym kadłubie: kaczka siedzi w wodzie, a nie wisi nad nią.
          float small = 1.0 - 0.6 * uLift[i];
          resting *= 1.0 - 0.42 * exp(-pow((along * along / 0.3 + side * side / 0.1) / (small * small), 2.0));
        }
        calm.xy += slope * calm.w * vec2(0.12, 0.25) * (1.0 - hugging);
        vec4 duck = texture2DProj(uLive, calm);
        mirrored = mix(mirrored, duck.rgb / max(duck.a, 0.001), duck.a);
        // Fresnel wzmocniony: w głębi kadru rządzi odbicie, blisko kamery widać dno.
        // Liczy się kąt do grzbietu fali, nie do płaskiej tafli: stoki ku nam odsłaniają dno, a odwrócone lśnią.
        float facing = view.y + clamp(dot(view, normal) - view.y, -0.07, 0.07) * mix(1.0, 1.7, back);
        float grazing = 1.0 - clamp(facing, 0.0, 1.0);
        float fresnel = clamp(0.015 + 1.75 * pow(grazing, 3.4), 0.0, 0.85);
        // Blisko kamery (w głębi decyduje sam kąt): w ciepłym, ciemnym odbiciu koron mniej razi tafla niż w jasnym niebie, więc dno przebija wyraźniej.
        float warm = clamp((mirrored.r - mirrored.b) / (mirrored.r + mirrored.b + 0.001) * 1.6, 0.0, 1.0);
        fresnel *= 1.0 - mix(0.42, 0.0, back) * warm * uWind;
        // Ciemne korony prawie nie przesłaniają dna, jak na scene_2.jpeg.
        float dim = warm * (1.0 - smoothstep(0.15, 0.6, dot(mirrored, vec3(0.3, 0.6, 0.1))));
        fresnel *= 1.0 - mix(0.4, 0.0, back) * dim * uWind;
        // Przy samym brzegu tafla zanika.
        float edge = smoothstep(0.0, 0.035, deep);
        // Przedmiot odbija się mocniej niż niebo, ale tylko tam, gdzie naprawdę je zasłania: mieszanie już zmieszanych
        // kolorów dawało na krawędzi odbicia niebieskawą obwódkę.
        float filmed = mix(0.35, 1.0, edge);
        vec3 composed = mix(color, skyOnly, fresnel * filmed);
        composed = mix(composed, mix(color, shore.rgb / max(shore.a, 0.001), max(fresnel, 0.75) * filmed), shore.a);
        color = mix(composed, mix(color, duck.rgb / max(duck.a, 0.001), max(fresnel, 0.6) * filmed), duck.a);
        color *= resting;
        // Grzbiety łapią światło nieba, więc kręgi widać także w ciemnym odbiciu.
        color *= 1.0 + clamp(swell * 4.5 + wake.y * 1.6 + wake.x * 0.6, -0.24, 0.32) * edge;
        // Iskry słońca i cienka jasna obwódka wody przy kamieniach i brzegu.
        color += vec3(1.0, 0.86, 0.62) * pow(sunDot, 600.0) * 2.0;
        color += dot(mirrored, vec3(0.3, 0.6, 0.1)) * (1.0 - smoothstep(0.0, 0.022, deep)) * smoothstep(0.0, 0.003, deep) * mix(0.3, 0.09, smoothstep(3.5, 6.0, away));

        gl_FragColor = vec4(color, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(0, 0, -20);
  mesh.layers.set(LIVE_LAYER);

  const forward = new THREE.Vector3();
  return {
    mesh,
    refresh(camera, shore = true) {
      renderer.getDrawingBufferSize(uniforms.uSize.value);
      camera.updateMatrixWorld();
      uniforms.uViewProjection.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      // Im wyżej, tym krótsze odbicie robi się samo (patrzymy stromiej). Zjeżdżając w dół kamera się nie obraca,
      // więc bez tego drzewa stałyby w miejscu.
      uniforms.uReach.value = Math.min(1, (camera.position.y / CAMERA.y) ** 0.7);
      uniforms.uInverse.value.copy(uniforms.uViewProjection.value).invert();
      if (!shore) return;

      reflection.setSize(Math.round(uniforms.uSize.value.x / 2), Math.round(uniforms.uSize.value.y / 2));
      sunken.setSize(uniforms.uSize.value.x, uniforms.uSize.value.y);
      live.setSize(Math.round(uniforms.uSize.value.x / 3), Math.round(uniforms.uSize.value.y / 3));
      camera.getWorldDirection(forward);
      mirror.position.set(camera.position.x, -camera.position.y, camera.position.z);
      mirror.up.set(0, -1, 0);
      mirror.lookAt(mirror.position.x + forward.x, mirror.position.y - forward.y, mirror.position.z + forward.z);
      mirror.updateMatrixWorld();
      mirror.projectionMatrix.copy(camera.projectionMatrix);
      uniforms.uMirrorMatrix.value
        .set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
        .multiply(mirror.projectionMatrix)
        .multiply(mirror.matrixWorldInverse);
      // Odbicie kaczek sięga kawałek pod linię wody: ta zakładka chowa się za samą kaczką, a bez niej
      // na styku zostają piksele nieba.
      liveProjection.copy(mirror.projectionMatrix);
      cutBelow(liveProjection, -OVERLAP);
      cutBelow(mirror.projectionMatrix, 0);

      const color = renderer.getClearColor(new THREE.Color());
      const alpha = renderer.getClearAlpha();
      const hidden = [mesh, ...scene.children.filter((o) => o.renderOrder === -1 && o.visible)].filter((o) => o.visible);
      hidden.push(...scene.children.filter((o) => o.userData.noMirror && o.visible));
      for (const o of hidden) o.visible = false;
      renderer.setClearColor(0x000000, 0);
      renderer.setRenderTarget(reflection);
      renderer.clear();
      renderer.render(scene, mirror);
      renderer.setRenderTarget(null);
      renderer.setClearColor(color, alpha);
      for (const o of hidden) o.visible = true;
    },
    setDucks(flock) {
      waves.setDucks(flock);
      ducks.forEach((slot, i) => {
        const d = flock[i];
        lifts[i] = d?.lift ?? 0;
        if (d) slot.set(d.position.x, d.position.z, Math.sin(d.heading), Math.cos(d.heading));
        else slot.set(999, 999, 0, 1);
      });
    },
    renderSunken(camera) {
      const color = renderer.getClearColor(new THREE.Color());
      const alpha = renderer.getClearAlpha();
      camera.layers.set(SUNKEN_LAYER);
      renderer.setClearColor(0x000000, 0);
      renderer.setRenderTarget(sunken);
      renderer.clear();
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      renderer.setClearColor(color, alpha);
    },
    reflectDucks() {
      const color = renderer.getClearColor(new THREE.Color());
      const alpha = renderer.getClearAlpha();
      mirror.layers.set(MIRROR_LAYER);
      const shore = mirror.projectionMatrix.clone();
      mirror.projectionMatrix.copy(liveProjection);
      renderer.setClearColor(0x000000, 0);
      renderer.setRenderTarget(live);
      renderer.clear();
      renderer.render(scene, mirror);
      renderer.setRenderTarget(null);
      renderer.setClearColor(color, alpha);
      mirror.layers.set(0);
      mirror.projectionMatrix.copy(shore);
    },
    surface: () => ({ waves: waves.texture(), wind: uniforms.uWind.value }),
    ripple(p, strength, radius) {
      waves.drop(p.x, p.z, strength, radius);
    },
    update(time) {
      uniforms.uTime.value = time;
      // Wiatr faluje: co kilkadziesiąt sekund cichnie i woda robi się prawie lustrem.
      const gusts = Math.sin((time * Math.PI * 2) / 70) + 0.35 * Math.sin((time * Math.PI * 2) / 29);
      uniforms.uWind.value = THREE.MathUtils.smoothstep(gusts, -0.45, 0.35);
      waves.update(time, uniforms.uWind.value);
      uniforms.uWaves.value = waves.texture();
    },
  };
}
