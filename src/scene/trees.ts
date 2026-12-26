// Liściaste drzewa drugiego brzegu: jeden duży, daleki klon (scripts/cut_tree.py) wstawiony do
// panoramy, która odbija się w wodzie. Współrzędne jak w panoramie: u w bok, v w górę.
import * as THREE from 'three';

/** Środek pnia (u), wysokość (v), czy w lustrze i ile drzewo ginie w mgiełce. */
const PLACES = [
  [0.38, 0.56, false, 0.2],
] as const;

export async function loadTreeImage(): Promise<THREE.Texture> {
  const texture = await new THREE.TextureLoader().loadAsync('assets/v2/tree.webp');
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Prostokąty z drzewem; `range` to zakres panoramy. Alfa celu mówi, ile nieba zostaje widać. */
export function createTrees(image: THREE.Texture, range: { u: number; v: number }): THREE.Group {
  const { width, height } = image.image as { width: number; height: number };
  const group = new THREE.Group();
  for (const [u, tall, mirrored, haze] of PLACES) {
    const material = new THREE.ShaderMaterial({
      uniforms: { uTree: { value: image }, uHaze: { value: haze }, uFlip: { value: mirrored ? 1 : 0 } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = modelMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */ `
        uniform sampler2D uTree;
        uniform float uHaze, uFlip;
        varying vec2 vUv;
        void main() {
          vec4 tree = texture2D(uTree, vec2(mix(vUv.x, 1.0 - vUv.x, uFlip), vUv.y));
          // Odbicie potrzebuje mocniejszego rysunku niż zdjęcie: głębsze cienie między gałęziami,
          // jaśniejsze liście w słońcu, czyste prześwity. Dopiero na to kładzie się lekka mgiełka.
          float light = dot(tree.rgb, vec3(0.3, 0.6, 0.1));
          vec3 color = mix(vec3(light), tree.rgb, 0.85) * mix(0.55, 1.3, smoothstep(0.02, 0.3, light));
          float cover = smoothstep(0.1, 0.85, tree.a);
          gl_FragColor = vec4(mix(color, vec3(0.3, 0.29, 0.31), uHaze) * cover, cover);
        }`,
      // Kolor nakłada się na tło, a alfa (widoczne niebo) maleje o krycie drzewa.
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
      depthTest: false,
      depthWrite: false,
      transparent: true,
    });
    const tree = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material);
    const wide = (tall * width) / height;
    tree.scale.set(wide / range.u, (tall / range.v) * 2, 1);
    tree.position.set(u / range.u, ((0.03 + tall / 2) / range.v) * 2 - 1, 0);
    tree.frustumCulled = false;
    group.add(tree);
  }
  return group;
}
