import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';

const VALUE_NOISE = /* glsl */ `
float hash2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float valueNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash2(i), hash2(i + vec2(1.0, 0.0)), f.x),
             mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), f.x), f.y);
}
`;

/**
 * Brzeg z Blendera (art/blender/build_bank.py). Światło jest wypalone: teren ma
 * lightmapę, a rośliny i kamienie atrybut _light w wierzchołkach.
 */
export async function loadBank(): Promise<THREE.Group> {
  const textures = new THREE.TextureLoader();
  const tile = async (url: string) => {
    const t = await textures.loadAsync(url);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    t.flipY = false;
    t.anisotropy = 4;
    return t;
  };
  const [gltf, lightMap, mud, grass, pebbles] = await Promise.all([
    new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync('/assets/bank.glb'),
    new HDRLoader().loadAsync('/assets/lightmap.hdr'),
    tile('/assets/ground_mud.jpg'),
    tile('/assets/ground_grass.jpg'),
    tile('/assets/ground_pebbles.jpg'),
  ]);
  lightMap.flipY = false;
  lightMap.channel = 1;

  gltf.scene.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    const source = object.material as THREE.MeshStandardMaterial;
    const light = object.geometry.getAttribute('_light');
    if (!light) {
      object.material = groundMaterial(mud, grass, pebbles, lightMap);
      return;
    }
    object.geometry.setAttribute('color', light);
    object.material = new THREE.MeshBasicMaterial({
      map: source.map,
      color: source.color,
      vertexColors: true,
      side: THREE.DoubleSide,
      alphaTest: source.alphaTest > 0 || source.transparent ? 0.5 : 0,
    });
  });
  return gltf.scene;
}

function groundMaterial(
  mud: THREE.Texture, grass: THREE.Texture, pebbles: THREE.Texture, lightMap: THREE.Texture,
): THREE.MeshBasicMaterial {
  // Cycles zapisuje luminancję dla albedo 1, a three.js dzieli lightmapę przez PI.
  const material = new THREE.MeshBasicMaterial({ map: mud, lightMap, lightMapIntensity: Math.PI });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uGrass = { value: grass };
    shader.uniforms.uPebbles = { value: pebbles };
    shader.vertexShader = 'attribute float _ring;\nvarying float vRing;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvRing = _ring;');
    shader.fragmentShader = 'uniform sampler2D uGrass;\nuniform sampler2D uPebbles;\nvarying float vRing;\n' + VALUE_NOISE +
      shader.fragmentShader.replace('#include <map_fragment>', /* glsl */ `
        float patches = valueNoise(vMapUv * 0.8) * 0.65 + valueNoise(vMapUv * 2.3) * 0.35;
        float ringN = vRing + (patches - 0.5) * 0.16;
        vec3 ground = mix(texture2D(uPebbles, vMapUv).rgb, texture2D(map, vMapUv).rgb, smoothstep(0.96, 1.1, ringN));
        ground = mix(ground, texture2D(uGrass, vMapUv * 0.8).rgb, smoothstep(1.18, 1.45, ringN));
        ground = mix(ground, texture2D(map, vMapUv * 0.37).rgb, smoothstep(0.55, 0.85, patches) * step(1.1, ringN));
        float wet = mix(0.45, 1.0, smoothstep(1.0, 1.14, ringN));
        diffuseColor.rgb *= ground * wet * (0.6 + 0.4 * patches);`);
  };
  return material;
}
