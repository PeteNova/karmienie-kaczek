import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

/** Bok kafla podłoża w jednostkach gry; to samo w art/blender/build_terrain.py. */
const TILE = 2;

/** Model 3D terenu z kaflami mułu, piasku i żwiru (art/blender/build_terrain.py). */
export async function loadTerrain(anisotropy: number): Promise<THREE.Mesh> {
  const textures = new THREE.TextureLoader();
  const [gltf, ...tiles] = await Promise.all([
    new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync('/assets/v2/terrain.glb'),
    ...['mud', 'sand', 'gravel'].map((name) => textures.loadAsync(`/assets/v2/bed_${name}.jpg`)),
  ]);
  for (const tile of tiles) {
    tile.colorSpace = THREE.SRGBColorSpace;
    tile.wrapS = tile.wrapT = THREE.RepeatWrapping;
    tile.anisotropy = anisotropy;
  }
  let mesh: THREE.Mesh | undefined;
  gltf.scene.traverse((o) => { if (o instanceof THREE.Mesh) mesh = o; });
  if (!mesh) throw new Error('brak siatki terenu');
  mesh.geometry.setAttribute('weights', mesh.geometry.getAttribute('_weights'));
  mesh.geometry.deleteAttribute('_weights');
  mesh.material = new THREE.ShaderMaterial({
    uniforms: { uMud: { value: tiles[0] }, uSand: { value: tiles[1] }, uGravel: { value: tiles[2] } },
    vertexShader: /* glsl */ `
      attribute vec4 weights; // światło, muł, żwir, ląd
      varying vec4 vWeights;
      varying vec3 vWorld;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorld = world.xyz;
        vWeights = weights;
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMud, uSand, uGravel;
      varying vec4 vWeights;
      varying vec3 vWorld;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), f.x), f.y);
      }
      float luma(vec3 c) { return dot(c, vec3(0.3, 0.59, 0.11)); }
      void main() {
        vec2 p = vWorld.xz;
        vec2 uv = p / ${TILE.toFixed(1)};
        // Druga, przesunięta próbka przełączana szumem ukrywa powtarzanie kafli.
        vec2 uv2 = uv + vec2(0.37, 0.61);
        float swap = smoothstep(0.42, 0.58, noise(p * 0.9));
        vec3 mud = mix(texture2D(uMud, uv).rgb, texture2D(uMud, uv2).rgb, swap);
        vec3 sand = mix(texture2D(uSand, uv).rgb, texture2D(uSand, uv2).rgb, swap);
        vec3 gravel = mix(texture2D(uGravel, uv).rgb, texture2D(uGravel, uv2).rgb, swap);
        // Przejścia według jasności: kamyki wystają z mułu, zamiast się w nim rozpływać.
        float g = smoothstep(0.35, 0.65, vWeights.z + (luma(gravel) - 0.1) * 2.2);
        float m = smoothstep(0.35, 0.65, vWeights.y + (0.12 - luma(sand)) * 2.2);
        vec3 color = mix(sand, gravel, g * step(0.001, vWeights.z));
        color = mix(color, mud, m * step(0.001, vWeights.y));
        // Ląd: ciemniejsza, ciepła ziemia, na której w kolejnym etapie stanie trawa.
        vec3 soil = mix(mud, sand, 0.4 + 0.4 * noise(p * 3.0)) * vec3(0.62, 0.55, 0.4) * (0.75 + 0.5 * noise(p * 1.3 + 9.0));
        color = mix(color, soil, smoothstep(0.2, 0.8, vWeights.w));
        // Duże, łagodne różnice odcienia.
        color *= mix(vec3(0.86, 0.84, 0.8), vec3(1.12, 1.1, 1.04), noise(p * 0.55 + 4.0) * 0.6 + noise(p * 1.7) * 0.4);
        gl_FragColor = vec4(color * vWeights.x, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  mesh.removeFromParent();
  return mesh;
}
