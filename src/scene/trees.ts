// Liściaste drzewa drugiego brzegu: jedno zdjęcie klonu (scripts/cut_tree.py) wstawione kilka razy do
// panoramy, która odbija się w wodzie. Współrzędne jak w panoramie: u w bok, v w górę.
import * as THREE from 'three';

/** Środek pnia (u), wysokość (v), czy w lustrze i ile drzewo ginie w mgiełce. */
const PLACES = [
  [-1.2, 0.56, true, 0.35], [1.15, 0.5, false, 0.4], [-0.52, 0.74, false, 0.12], [0.5, 0.82, true, 0.08],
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
          gl_FragColor = vec4(mix(tree.rgb, vec3(0.27, 0.22, 0.22), uHaze) * tree.a, tree.a);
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
