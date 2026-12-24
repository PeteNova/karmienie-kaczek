// Symulacja fal na tafli: równanie falowe na siatce, liczone na karcie graficznej. Kręgi rozchodzą się
// od tego, co porusza wodę, nakładają się (interferencja) i odbijają od kamieni.
import * as THREE from 'three';

/** Obszar symulacji w płaszczyźnie XZ (metry). Przy krawędziach fale są wygaszane. */
export const WAVE_AREA = { x: -10, z: -12, width: 20, depth: 15 };
const SIZE = { x: 720, y: 540 };
const CELL = WAVE_AREA.width / SIZE.x;
const STEP = 1 / 60;
const SPEED = 0.55; // m/s
const DROPS = 12;
const DUCKS = 6;
const ROCKS = 12;

export interface Rock { x: number; z: number; r: number }

export interface Waves {
  /** R = wysokość fali w metrach. */
  texture(): THREE.Texture;
  drop(x: number, z: number, strength: number): void;
  /** Kaczki: położenie, kierunek dziobem (xz) i prędkość. */
  setDucks(ducks: readonly { position: { x: number; z: number }; heading: number; speed: number }[]): void;
  update(time: number): void;
}

export function createWaves(renderer: THREE.WebGLRenderer, rocks: readonly Rock[]): Waves {
  const target = () => new THREE.WebGLRenderTarget(SIZE.x, SIZE.y, { type: THREE.HalfFloatType, depthBuffer: false });
  let front = target();
  let back = target();
  const drops = Array.from({ length: DROPS }, () => new THREE.Vector4());
  const pending: THREE.Vector4[] = [];
  const now = Array.from({ length: DUCKS }, () => new THREE.Vector4(999, 999, 0, 1));
  const before = Array.from({ length: DUCKS }, () => new THREE.Vector4(999, 999, 0, 1));
  const walls = Array.from({ length: ROCKS }, (_, i) => {
    const rock = rocks[i];
    return new THREE.Vector3(rock?.x ?? 999, rock?.z ?? 999, rock?.r ?? 0);
  });
  const uniforms = {
    uState: { value: front.texture },
    uDrops: { value: drops },
    uNow: { value: now },
    uBefore: { value: before },
    uRocks: { value: walls },
    uTime: { value: 0 },
    uMoved: { value: 0 },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    defines: { DROPS, DUCKS, ROCKS },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: /* glsl */ `
      uniform sampler2D uState;
      uniform vec4 uDrops[DROPS]; // x, z, promień, wysokość
      uniform vec4 uNow[DUCKS], uBefore[DUCKS]; // x, z, kierunek
      uniform vec3 uRocks[ROCKS];
      uniform float uTime, uMoved;
      varying vec2 vUv;

      /** Zagłębienie pod kadłubem: podłużne, wzdłuż kierunku płynięcia. */
      float hull(vec2 p, vec4 duck, vec2 size) {
        vec2 d = p - duck.xy;
        if (dot(d, d) > 0.4) return 0.0;
        float along = dot(d, duck.zw) / size.x, side = dot(d, vec2(-duck.w, duck.z)) / size.y;
        return exp(-pow(along * along + side * side, 1.5));
      }

      void main() {
        vec2 p = vec2(${WAVE_AREA.x.toFixed(1)}, ${WAVE_AREA.z.toFixed(1)}) + vUv * vec2(${WAVE_AREA.width.toFixed(1)}, ${WAVE_AREA.depth.toFixed(1)});
        for (int i = 0; i < ROCKS; i++) {
          if (distance(p, uRocks[i].xy) < uRocks[i].z) { gl_FragColor = vec4(0.0); return; }
        }
        vec2 t = vec2(${(1 / SIZE.x).toFixed(8)}, ${(1 / SIZE.y).toFixed(8)});
        vec2 state = texture2D(uState, vUv).rg; // wysokość, prędkość
        float around = texture2D(uState, vUv + vec2(t.x, 0.0)).r + texture2D(uState, vUv - vec2(t.x, 0.0)).r
                     + texture2D(uState, vUv + vec2(0.0, t.y)).r + texture2D(uState, vUv - vec2(0.0, t.y)).r;
        float velocity = (state.g + (around * 0.25 - state.r) * ${(4 * ((SPEED * STEP) / CELL) ** 2).toFixed(5)}) * 0.997;
        float height = (state.r + velocity) * 0.9995;

        for (int i = 0; i < DROPS; i++) {
          vec4 drop = uDrops[i];
          if (drop.z <= 0.0) continue;
          vec2 d = (p - drop.xy) / drop.z;
          height -= drop.w * exp(-dot(d, d));
        }
        for (int i = 0; i < DUCKS; i++) {
          // Płynąca kaczka rozpycha wodę: z przodu wciska, z tyłu zwalnia. Stąd ślad w kształcie litery V.
          height += (hull(p, uBefore[i], vec2(0.2, 0.1)) - hull(p, uNow[i], vec2(0.2, 0.1))) * 0.009 * uMoved;
          // Kołysanie i wiosłowanie: drobne kręgi. U płynącej kaczki same gęstnieją przed dziobem,
          // a rzedną z tyłu (źródło goni własne fale).
          velocity += sin(uTime * 19.0 + float(i) * 2.1) * hull(p, uNow[i], vec2(0.11, 0.07)) * 0.00075;
        }
        // Gąbka przy brzegach obszaru, żeby fale nie wracały od niewidzialnej ściany.
        vec2 edge = min(vUv, 1.0 - vUv) * vec2(${WAVE_AREA.width.toFixed(1)}, ${WAVE_AREA.depth.toFixed(1)});
        float keep = mix(0.93, 1.0, smoothstep(0.0, 0.8, min(edge.x, edge.y)));
        gl_FragColor = vec4(height * keep, velocity * keep, 0.0, 1.0);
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
      });
    },
    update(time) {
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
