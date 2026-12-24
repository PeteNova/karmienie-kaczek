// Nieruchoma część sceny (teren, kamienie, głazy, drewno) rysowana raz na rozmiar okna, razem z głębią.
// Kamera i słońce stoją, więc wynik jest taki sam jak przy rysowaniu co klatkę, a słaba karta ma czas na wodę i kaczki.
import * as THREE from 'three';

/** Warstwa rzeczy ruchomych, rysowanych co klatkę. Wszystko na warstwie 0 jest nieruchome. */
export const LIVE_LAYER = 1;
/** Ruchome, które odbijają się w wodzie (kaczki i karma w locie). */
export const MIRROR_LAYER = 2;
/** Zanurzone części kaczek: rysowane do osobnego obrazu, który woda pokazuje przez taflę. */
export const SUNKEN_LAYER = 3;

export interface Still {
  /** Kolor (liniowy) i głębia nieruchomej sceny; głębia posłuży też wodzie do załamania światła. */
  target: THREE.WebGLRenderTarget;
  /** Do wywołania po zmianie rozmiaru okna, kamery albo nieruchomej sceny. */
  refresh(camera: THREE.PerspectiveCamera): void;
  render(camera: THREE.PerspectiveCamera): void;
}

export function createStill(renderer: THREE.WebGLRenderer, scene: THREE.Scene): Still {
  const depth = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType);
  const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4, depthTexture: depth });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const copy = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    uniforms: { uColor: { value: target.texture }, uDepth: { value: depth } },
    vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: /* glsl */ `
      uniform sampler2D uColor;
      uniform highp sampler2D uDepth;
      void main() {
        ivec2 p = ivec2(gl_FragCoord.xy);
        gl_FragDepth = texelFetch(uDepth, p, 0).r;
        gl_FragColor = vec4(texelFetch(uColor, p, 0).rgb, 1.0);
        #include <colorspace_fragment>
      }`,
    depthFunc: THREE.AlwaysDepth,
  }));
  copy.frustumCulled = false;
  copy.renderOrder = -1;
  copy.layers.set(LIVE_LAYER);
  scene.add(copy);
  const size = new THREE.Vector2();
  return {
    target,
    refresh(camera) {
      renderer.getDrawingBufferSize(size);
      target.setSize(size.x, size.y);
      camera.layers.set(0);
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
    },
    render(camera) {
      camera.layers.set(LIVE_LAYER);
      renderer.render(scene, camera);
    },
  };
}
