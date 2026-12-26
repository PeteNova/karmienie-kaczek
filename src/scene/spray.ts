// Wygląd kropli (game/spray.ts): małe, przejrzyste, wydłużone wzdłuż lotu, z jasnym odbiciem słońca.
import * as THREE from 'three';
import { DROPS, Spray } from '../game/spray.ts';
import { LIVE_LAYER } from './still.ts';

const BLUR = 0.014; // s: tak długi odcinek lotu rozmywa się w smugę

export function createSpray(): { mesh: THREE.Points; spray: Spray; update(dt: number, onLand: (at: { x: number; z: number }, size: number) => void): void } {
  const spray = new Spray();
  const geometry = new THREE.BufferGeometry();
  const at = new THREE.BufferAttribute(spray.at, 3).setUsage(THREE.DynamicDrawUsage);
  const velocity = new THREE.BufferAttribute(spray.velocity, 3).setUsage(THREE.DynamicDrawUsage);
  const size = new THREE.BufferAttribute(spray.size, 1).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', at);
  geometry.setAttribute('aVelocity', velocity);
  geometry.setAttribute('aSize', size);
  const height = { value: 800 };
  const material = new THREE.ShaderMaterial({
    uniforms: { uHeight: height },
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      attribute vec3 aVelocity;
      attribute float aSize;
      uniform float uHeight;
      varying vec2 vWay;
      varying float vThin, vFade;
      void main() {
        vec4 here = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        vec4 there = projectionMatrix * modelViewMatrix * vec4(position + aVelocity * ${BLUR}, 1.0);
        float aspect = projectionMatrix[1][1] / projectionMatrix[0][0];
        vec2 way = (there.xy / there.w - here.xy / here.w) * vec2(aspect, 1.0) * 0.5 * uHeight; // smuga w pikselach
        float wide = aSize * projectionMatrix[1][1] * uHeight / here.w; // średnica w pikselach
        float shown = max(wide, 1.6);
        float whole = shown + length(way);
        vWay = length(way) > 0.01 ? normalize(way) : vec2(0.0, 1.0);
        vThin = whole / shown;
        // Kropla mniejsza niż piksel albo rozmazana na długą smugę jest słabsza, a nie grubsza.
        vFade = min(1.0, wide / shown) * mix(1.0, 0.55, clamp((vThin - 1.0) / 4.0, 0.0, 1.0));
        gl_PointSize = aSize > 0.0 ? min(whole, 90.0) : 0.0;
        gl_Position = aSize > 0.0 ? here : vec4(2.0, 2.0, 2.0, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vWay;
      varying float vThin, vFade;
      void main() {
        vec2 q = vec2(gl_PointCoord.x, 1.0 - gl_PointCoord.y) * 2.0 - 1.0;
        vec2 p = vec2(dot(q, vec2(vWay.y, -vWay.x)) * vThin, dot(q, vWay));
        float r = length(p);
        if (r > 1.0) discard;
        // Szkło: ciemniejszy brzeg, przejrzysty środek i błysk słońca z góry.
        vec3 color = mix(vec3(0.62, 0.68, 0.72), vec3(0.3, 0.33, 0.33), smoothstep(0.45, 1.0, r));
        float glint = 1.0 - smoothstep(0.0, 0.55, length(p - vec2(-0.25, 0.3)));
        color += vec3(1.0, 0.93, 0.8) * glint * 0.7;
        gl_FragColor = vec4(color, (0.5 + 0.45 * glint) * (1.0 - smoothstep(0.75, 1.0, r)) * vFade);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Points(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  mesh.layers.set(LIVE_LAYER);
  mesh.userData.noMirror = true;
  const buffer = new THREE.Vector2();
  mesh.onBeforeRender = (renderer) => {
    height.value = renderer.getRenderTarget()?.height ?? renderer.getDrawingBufferSize(buffer).y;
    (material as THREE.ShaderMaterial).uniformsNeedUpdate = true;
  };
  return {
    mesh,
    spray,
    update(dt, onLand) {
      spray.update(dt, onLand);
      at.needsUpdate = velocity.needsUpdate = size.needsUpdate = true;
    },
  };
}
