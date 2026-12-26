// Nieruchoma część sceny (teren, kamienie, głazy, drewno) rysowana raz na rozmiar okna, razem z głębią.
// Kamera i słońce stoją, więc wynik jest taki sam jak przy rysowaniu co klatkę, a słaba karta ma czas na wodę i kaczki.
import * as THREE from 'three';
import { waterUniforms } from './wet.ts';

/** Warstwa rzeczy ruchomych, rysowanych co klatkę. Wszystko na warstwie 0 jest nieruchome. */
export const LIVE_LAYER = 1;
/** Ruchome, które odbijają się w wodzie (kaczki i karma w locie). */
export const MIRROR_LAYER = 2;
/** Zanurzone części kaczek: rysowane do osobnego obrazu, który woda pokazuje przez taflę. */
export const SUNKEN_LAYER = 3;

/** Nieruchome rzeczy wystające z wody (głazy, gałęzie): rysowane też osobno, żeby miały gładkie brzegi na tle wody. */
export const ABOVE_LAYER = 4;

export interface Still {
  /** Kolor (liniowy) i głębia tego, co jest pod wodą, oraz dna; z nich woda liczy załamanie światła. */
  target: THREE.WebGLRenderTarget;
  /** Do wywołania po zmianie rozmiaru okna, kamery albo nieruchomej sceny. */
  refresh(camera: THREE.PerspectiveCamera): void;
  render(camera: THREE.PerspectiveCamera): void;
}

export function createStill(renderer: THREE.WebGLRenderer, scene: THREE.Scene): Still {
  const depth = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType);
  const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4, depthTexture: depth });
  // Część nad wodą na przezroczystym tle: alfa mówi, jaką część piksela zajmuje przedmiot.
  const aboveDepth = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType);
  const above = new THREE.WebGLRenderTarget(1, 1, { colorSpace: THREE.SRGBColorSpace, samples: 4, depthTexture: aboveDepth });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const uniforms = { uColor: { value: target.texture }, uDepth: { value: depth }, uAbove: { value: above.texture }, uAboveDepth: { value: aboveDepth } };
  const vertexShader = 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }';
  const copy = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    uniforms,
    vertexShader,
    fragmentShader: /* glsl */ `
      uniform sampler2D uColor, uAbove;
      uniform highp sampler2D uDepth, uAboveDepth;
      void main() {
        ivec2 p = ivec2(gl_FragCoord.xy);
        // Piksele zajęte tylko częściowo zostawiamy dnu i wodzie: brzeg przedmiotu dochodzi na nie na końcu.
        vec4 top = texelFetch(uAbove, p, 0);
        bool full = top.a > 0.99;
        gl_FragDepth = full ? texelFetch(uAboveDepth, p, 0).r : texelFetch(uDepth, p, 0).r;
        gl_FragColor = vec4(full ? top.rgb : texelFetch(uColor, p, 0).rgb, 1.0);
        #include <colorspace_fragment>
      }`,
    depthFunc: THREE.AlwaysDepth,
  }));
  copy.frustumCulled = false;
  copy.renderOrder = -1;
  copy.layers.set(LIVE_LAYER);
  scene.add(copy);
  // Brzegi przedmiotów wtopione w gotową wodę i kaczki, które płyną za nimi.
  const rim = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    uniforms,
    vertexShader,
    fragmentShader: /* glsl */ `
      uniform sampler2D uAbove;
      uniform highp sampler2D uAboveDepth;
      void main() {
        ivec2 p = ivec2(gl_FragCoord.xy);
        vec4 top = texelFetch(uAbove, p, 0);
        if (top.a < 0.01 || top.a > 0.99) discard;
        // Głębia na brzegu bywa głębią tła, więc bierzemy najbliższą z sąsiedztwa.
        ivec2 last = textureSize(uAbove, 0) - 1;
        float depth = 1.0;
        for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) depth = min(depth, texelFetch(uAboveDepth, clamp(p + ivec2(x, y), ivec2(0), last), 0).r);
        gl_FragDepth = depth;
        gl_FragColor = vec4(top.rgb / top.a, top.a);
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
  }));
  rim.frustumCulled = false;
  rim.renderOrder = 0.5;
  rim.layers.set(LIVE_LAYER);
  scene.add(rim);
  const size = new THREE.Vector2();
  return {
    target,
    refresh(camera) {
      renderer.getDrawingBufferSize(size);
      target.setSize(size.x, size.y);
      above.setSize(size.x, size.y);
      waterUniforms.uPart.value = -1;
      camera.layers.set(0);
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);

      const color = renderer.getClearColor(new THREE.Color());
      const alpha = renderer.getClearAlpha();
      waterUniforms.uPart.value = 1;
      camera.layers.set(ABOVE_LAYER);
      renderer.setClearColor(0x000000, 0);
      renderer.setRenderTarget(above);
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      renderer.setClearColor(color, alpha);
      waterUniforms.uPart.value = 0;
    },
    render(camera) {
      camera.layers.set(LIVE_LAYER);
      renderer.render(scene, camera);
    },
  };
}
