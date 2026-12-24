import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { bowl } from '../game/pond.ts';
import { bank, raised, ROCK_SHADOW_GLSL } from './bank.ts';
import { GRADE_GLSL } from './grade.ts';
import { createCloudTexture } from './sky.ts';
import { SUN_GLSL, sunUniforms } from './sunlight.ts';
import { WET_GLSL, waterUniforms } from './wet.ts';

/** Bok kafla podłoża w jednostkach gry; to samo w art/blender/build_terrain.py. */
const TILE = 2;
/** Brzeg po bokach znika pod wodą między tymi liniami (z maleje w głąb sceny). */
const SINK_FROM = -0.7;
const SINK_TO = -2.1;
const SHALLOW_Y = -0.38;
/** Im dalej w głąb, tym głębiej: dno schodzi od środka stawu do końca sceny. */
const DEEP_FROM = -0.6;
const DEEP_TO = -6;
const DEEP_Y = -2.2;
/** O tyle głębsza od płycizny jest niecka na środku (bowl w game/pond.ts). */
const BOWL = 0.38;

/** 0..1: jak bardzo brzeg w tym miejscu ma zniknąć: w głębi oraz daleko po bokach (widać tam po obrocie). */
export const sunk = (x: number, z: number) => Math.max(
  THREE.MathUtils.smoothstep(-z, -SINK_FROM, -SINK_TO),
  THREE.MathUtils.smoothstep(Math.abs(x), 2.9, 3.7) * THREE.MathUtils.smoothstep(-z, -1.2, -0.2),
);

/** Wysokość punktu dna po zmianie dalszego planu; tak samo dla terenu i kamyków. */
export function deepen(x: number, y: number, z: number): number {
  // Najpierw sam suchy brzeg schodzi na płyciznę (dno zostaje, jak było), potem wszystko w głąb.
  y += sunk(x, z) * THREE.MathUtils.smoothstep(y, -0.2, 0) * Math.min(0, SHALLOW_Y - y);
  y += THREE.MathUtils.smoothstep(-z, -DEEP_FROM, -DEEP_TO) * Math.min(0, DEEP_Y - y);
  // Niecka tylko tam, gdzie już jest woda; suchy brzeg zostaje.
  return y - BOWL * bowl(x, z) * THREE.MathUtils.smoothstep(-y, 0.05, 0.3);
}

/** Zakres mapy cieni; te same liczby ma art/blender/build_props.py. */
const SHADOW = { x0: -8.5, x1: 8.5, z0: -9, z1: 4.5 };

/** Model 3D terenu z kaflami mułu, piasku i żwiru (art/blender/build_terrain.py). */
export async function loadTerrain(anisotropy: number): Promise<THREE.Mesh> {
  const textures = new THREE.TextureLoader();
  const [gltf, shadow, ...tiles] = await Promise.all([
    new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync('/assets/v2/terrain.glb'),
    textures.loadAsync('/assets/v2/shadow.jpg'),
    ...['mud', 'sand', 'gravel'].map((name) => textures.loadAsync(`/assets/v2/bed_${name}.jpg`)),
  ]);
  for (const tile of tiles) {
    tile.colorSpace = THREE.SRGBColorSpace;
    tile.wrapS = tile.wrapT = THREE.RepeatWrapping;
    tile.anisotropy = anisotropy;
  }
  shadow.anisotropy = 2;
  let mesh: THREE.Mesh | undefined;
  gltf.scene.traverse((o) => { if (o instanceof THREE.Mesh) mesh = o; });
  if (!mesh) throw new Error('brak siatki terenu');
  mesh.geometry.setAttribute('weights', mesh.geometry.getAttribute('_weights'));
  mesh.geometry.deleteAttribute('_weights');
  // Kompresja trzyma wierzchołki w innej skali: przeliczamy na świat i opuszczamy dalsze dno.
  mesh.updateWorldMatrix(true, false);
  const packed = mesh.geometry.getAttribute('position');
  const weights = mesh.geometry.getAttribute('weights');
  const values = new Float32Array(packed.count * 3);
  const dry = new Float32Array(packed.count * 4);
  const shallows = new Float32Array(packed.count);
  const v = new THREE.Vector3();
  for (let i = 0; i < packed.count; i++) {
    v.fromBufferAttribute(packed, i).applyMatrix4(mesh.matrixWorld);
    // Na zatopionym brzegu nie ma już lądu.
    const land = 1 - sunk(v.x, v.z);
    dry.set([weights.getX(i), weights.getY(i), weights.getZ(i), weights.getW(i) * land], i * 4);
    const shallow = bank(v.x, v.z);
    v.y = Math.max(deepen(v.x, v.y, v.z), raised(v.x, v.z));
    const up = THREE.MathUtils.smoothstep(shallow, -0.3, -0.08);
    shallows[i] = up;
    // Na płyciźnie leży żwir, nie muł.
    dry[i * 4 + 1] = dry[i * 4 + 1]! * (1 - up);
    dry[i * 4 + 2] = Math.max(dry[i * 4 + 2]!, up);
    dry[i * 4 + 3] = dry[i * 4 + 3]! * (1 - up);
    v.toArray(values, i * 3);
  }
  mesh.geometry.setAttribute('position', new THREE.BufferAttribute(values, 3));
  mesh.geometry.setAttribute('weights', new THREE.BufferAttribute(dry, 4));
  mesh.geometry.setAttribute('shallow', new THREE.BufferAttribute(shallows, 1));
  mesh.removeFromParent();
  mesh.position.set(0, 0, 0);
  mesh.quaternion.identity();
  mesh.scale.set(1, 1, 1);
  mesh.geometry.computeBoundingSphere();
  mesh.material = new THREE.ShaderMaterial({
    uniforms: { uMud: { value: tiles[0] }, uSand: { value: tiles[1] }, uGravel: { value: tiles[2] }, uShadow: { value: shadow }, uNoise: { value: createCloudTexture(256) }, ...sunUniforms, ...waterUniforms },
    vertexShader: /* glsl */ `
      attribute vec4 weights; // światło, muł, żwir, ląd
      attribute float shallow; // płycizna pod kępą
      varying float vShallow;
      varying vec4 vWeights;
      varying vec3 vWorld;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorld = world.xyz;
        vWeights = weights;
        vShallow = shallow;
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    // Kolejność i liczba próbek są ważne: podłoże zajmuje cały ekran, a karta jest słaba.
    fragmentShader: /* glsl */ `
      uniform sampler2D uMud, uSand, uGravel, uShadow, uNoise;
      varying vec4 vWeights;
      varying float vShallow;
      varying vec3 vWorld;
      ${GRADE_GLSL}
      ${SUN_GLSL}
      ${WET_GLSL}
      ${ROCK_SHADOW_GLSL}
      void main() {
        vec2 p = vWorld.xz;
        vec2 uv = p / ${TILE.toFixed(1)};
        // Duże, łagodne różnice odcienia i lekkie wygięcie kafli, które ukrywa ich powtarzanie.
        vec4 macro = texture2D(uNoise, p * 0.045);
        uv += (macro.r - 0.5) * 0.5;
        vec3 sand = texture2D(uSand, uv).rgb;
        vec3 gravel = texture2D(uGravel, uv).rgb;
        // Przejścia według jasności: kamyki wystają z mułu, zamiast się w nim rozpływać.
        float light = dot(gravel, vec3(0.3, 0.59, 0.11));
        float g = smoothstep(0.35, 0.65, vWeights.z + (light - 0.1) * 2.2);
        vec3 color = mix(sand, gravel, g * step(0.001, vWeights.z));
        // Prześwity między kamieniami są na zdjęciu ciemne i wilgotne.
        color *= vec3(0.74, 0.69, 0.62);
        if (vWeights.y + vWeights.w > 0.001) {
          vec3 mud = texture2D(uMud, uv + 0.37).rgb;
          float m = smoothstep(0.35, 0.65, vWeights.y + (0.12 - light) * 1.6);
          color = mix(color, mud * vec3(0.88, 0.8, 0.7), m * step(0.001, vWeights.y));
          // Brzeg: ciemna próchnica z oliwkowym mchem i jaśniejszymi resztkami liści.
          if (vWeights.w > 0.001) {
            float moss = texture2D(uNoise, p * 0.31).r, litter = texture2D(uNoise, p * 1.7 + 0.3).r;
            vec3 land = mix(vec3(0.052, 0.034, 0.017), vec3(0.062, 0.066, 0.018), smoothstep(0.35, 0.65, moss));
            land = mix(land, vec3(0.2, 0.105, 0.035), smoothstep(0.56, 0.72, litter) * 0.75) * (0.5 + litter);
            land *= 0.6 + 4.0 * dot(mud, vec3(0.33));
            color = mix(color, land, smoothstep(0.3, 0.55, vWeights.w + (litter - 0.5) * 0.7));
          }
        }
        color *= 0.55 + 0.9 * macro.r;
        // Im dalej w głąb, tym mniej piasku: zamiast niego i pod żwirem ciemny grunt.
        float far = (1.0 - smoothstep(-2.6, 0.8, p.y)) * (1.0 - vWeights.w);
        if (far > 0.001) {
          vec3 soil = texture2D(uMud, uv + 0.61).rgb * vec3(0.4, 0.33, 0.25);
          color = mix(color, soil, far * mix(0.9, 0.55, g));
        }
        // Miękkie zaciemnienie przy kamieniach i w szczelinach, wypalone w Blenderze.
        vec2 s = vec2((p.x - ${SHADOW.x0.toFixed(1)}) / ${(SHADOW.x1 - SHADOW.x0).toFixed(1)},
                      1.0 - (p.y - ${SHADOW.z0.toFixed(1)}) / ${(SHADOW.z1 - SHADOW.z0).toFixed(1)});
        vec2 edge = smoothstep(0.0, 0.06, s) * smoothstep(0.0, 0.06, 1.0 - s);
        float open = mix(0.8, max(texture2D(uShadow, s).r, 0.2), edge.x * edge.y);
        // Płycizna leży tuż pod taflą: słońce sięga tu dna mimo cieni liczonych dla głębi i kępy.
        open = mix(open, max(open, 0.85), vShallow);
        float sun = mix(vWeights.x, max(vWeights.x, 0.9), vShallow) * max(sunlit(vWorld + vec3(0.0, 0.012, 0.0)), 0.5 * vShallow);
        float rock = rockShadow(p);
        open *= 1.0 - 0.35 * rock;
        sun *= 1.0 - 0.75 * rock;
        // Kafle mają słońce w sobie; tu odejmuje się je tam, gdzie pada cień.
        vec3 daylit = vec3(0.34, 0.35, 0.37) * open + vec3(0.98, 0.89, 0.75) * sun * mix(0.6, 1.0, open);
        gl_FragColor = vec4(grade(wetColor(color, aboveWater(vWorld)) * daylit, p.y), 1.0);
        #include <colorspace_fragment>
      }`,
  });
  // Po kamieniach: zasłonięte piksele podłoża odpadają, zanim zacznie się liczenie koloru.
  mesh.renderOrder = 1;
  return mesh;
}
