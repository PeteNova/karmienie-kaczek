import * as THREE from 'three';
import type { Point } from '../game/pond.ts';
import { SKY_GLSL, SUN } from './sky.ts';

const RIPPLES = 20;
const DUCK_SLOTS = 6;
// Zakres obrazu dna; te same liczby ma art/blender/build_water.py.
const BOTTOM = { x0: -11, x1: 11, z0: -11, z1: 4 };

/**
 * Cała przestrzeń gry: jedna nieprzezroczysta płaszczyzna, której shader sam liczy
 * dno (załamany promień trafia w obraz dna), odbicie nieba i roślin oraz kręgi.
 */
export class Water {
  readonly mesh: THREE.Mesh;
  private readonly ripples = Array.from({ length: RIPPLES }, () => new THREE.Vector4(0, 0, -100, 0));
  private next = 0;
  private readonly uniforms;
  private readonly target = new THREE.WebGLRenderTarget(512, 512, { type: THREE.HalfFloatType });
  private readonly mirror = new THREE.PerspectiveCamera();
  private readonly clip = [new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)];

  constructor(bottom: THREE.Texture, clouds: THREE.Texture) {
    this.uniforms = {
      uTime: { value: 0 },
      uBottom: { value: bottom },
      uClouds: { value: clouds },
      uSun: { value: SUN },
      uMirror: { value: this.target.texture },
      uMirrorMatrix: { value: new THREE.Matrix4() },
      uRipples: { value: this.ripples },
      uDucks: { value: Array.from({ length: DUCK_SLOTS }, () => new THREE.Vector4(999, 999, 0, 1)) },
    };
    this.mirror.layers.set(1);
    const material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      defines: { RIPPLES, DUCK_SLOTS },
      vertexShader: /* glsl */ `
        varying vec3 vWorld;
        void main() {
          vec4 world = modelMatrix * vec4(position, 1.0);
          vWorld = world.xyz;
          gl_Position = projectionMatrix * viewMatrix * world;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uSun;
        uniform sampler2D uBottom;
        uniform sampler2D uMirror;
        uniform mat4 uMirrorMatrix;
        uniform vec4 uRipples[RIPPLES];
        uniform vec4 uDucks[DUCK_SLOTS]; // xz oraz kierunek dziobem
        varying vec3 vWorld;
        ${SKY_GLSL}

        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

        float valueNoise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
                     mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
        }

        // Nachylenie (gradient) szumu: fale bez powtarzalnego wzoru.
        vec2 noiseSlope(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
          vec2 du = 30.0 * f * f * (f * (f - 2.0) + 1.0);
          float a = hash(i), b = hash(i + vec2(1.0, 0.0)), c = hash(i + vec2(0.0, 1.0)), d = hash(i + vec2(1.0, 1.0));
          return du * (vec2(b - a, c - a) + (a - b - c + d) * u.yx);
        }

        // Jasna siatka załamanego światła na dnie.
        float caustics(vec2 p) {
          vec2 q = p + 0.25 * vec2(valueNoise(p * 1.7 + uTime * 0.23), valueNoise(p * 1.9 - uTime * 0.19));
          float a = 1.0 - abs(valueNoise(q * 3.1 + uTime * 0.31) * 2.0 - 1.0);
          float b = 1.0 - abs(valueNoise(q * 3.7 - uTime * 0.27) * 2.0 - 1.0);
          return pow(a * b, 4.0);
        }

        void main() {
          vec2 p = vWorld.xz;
          mat2 r1 = mat2(0.8, 0.6, -0.6, 0.8), r2 = mat2(0.28, 0.96, -0.96, 0.28);
          vec2 slope = noiseSlope(r1 * p * 1.7 + uTime * vec2(0.19, 0.11)) * r1 * 0.008
                     + noiseSlope(r2 * p * 4.3 - uTime * vec2(0.15, 0.27)) * r2 * 0.005
                     + noiseSlope(p * 9.0 + uTime * vec2(-0.36, 0.31)) * 0.0022;
          for (int i = 0; i < RIPPLES; i++) {
            vec4 r = uRipples[i];
            float age = uTime - r.z;
            if (age < 0.0 || age > 2.5) continue;
            vec2 d = p - r.xy;
            float dist = length(d);
            float front = dist - age * 0.55;
            if (abs(front) > 0.3) continue;
            float envelope = exp(-front * front * 60.0) * (1.0 - age / 2.5) * r.w;
            slope += d / max(dist, 0.001) * sin(front * 26.0) * envelope * 0.16;
          }
          vec3 normal = normalize(vec3(-slope.x, 1.0, -slope.y));
          vec3 view = normalize(cameraPosition - vWorld);

          // Dno: załamany promień opada na zmienną głębokość.
          vec3 down = refract(-view, normal, 0.75);
          float depth = 0.28 + 0.55 * smoothstep(0.25, 0.75, valueNoise(p * 0.42 + 3.1));
          vec2 hit = p + down.xz * (depth / max(-down.y, 0.2));
          vec2 uv = vec2((hit.x - ${BOTTOM.x0.toFixed(1)}) / ${(BOTTOM.x1 - BOTTOM.x0).toFixed(1)},
                         1.0 - (hit.y - ${BOTTOM.z0.toFixed(1)}) / ${(BOTTOM.z1 - BOTTOM.z0).toFixed(1)});
          vec3 floorColor = texture2D(uBottom, uv).rgb;
          // Łachy piasku i ciemne płaty glonów, żeby dno nie było jednolite.
          float patches = valueNoise(hit * 0.75) * 0.65 + valueNoise(hit * 2.1 + 7.0) * 0.35;
          vec3 tint = mix(vec3(0.2, 0.24, 0.1), vec3(0.78, 0.62, 0.38), smoothstep(0.3, 0.68, patches));
          floorColor = pow(floorColor, vec3(1.35)) * tint;
          floorColor *= 1.0 + caustics(hit) * 1.6 * (1.0 - depth * 0.6);
          // Cienie kaczek padają na dno w stronę od słońca.
          for (int i = 0; i < DUCK_SLOTS; i++) {
            vec4 duck = uDucks[i];
            vec2 rel = hit - (duck.xy - uSun.xz / uSun.y * depth);
            if (dot(rel, rel) > 0.6) continue;
            float along = dot(rel, duck.zw), side = dot(rel, vec2(-duck.w, duck.z));
            floorColor *= 1.0 - 0.5 * exp(-pow(along / 0.44, 4.0) - pow(side / 0.26, 4.0));
          }
          // Woda pochłania czerwień najszybciej: głębiej jest bardziej zielononiebiesko.
          vec3 through = exp(-vec3(1.15, 0.42, 0.5) * depth);
          vec3 body = floorColor * through + vec3(0.008, 0.07, 0.066) * (1.0 - through.g) * 2.0;

          vec3 ray = reflect(-view, normal);
          ray.y = abs(ray.y);
          vec3 reflection = skyColor(ray, uTime);
          vec4 mirrorUv = uMirrorMatrix * vec4(vWorld, 1.0);
          mirrorUv.xy += slope * mirrorUv.w * 0.9;
          vec4 mirrored = texture2DProj(uMirror, mirrorUv);
          reflection = mix(reflection, mirrored.rgb / max(mirrored.a, 0.001), mirrored.a);
          // Fizyczny Fresnel prawie nie pokazałby chmur, więc jest wzmocniony: w głębi
          // kadru niebo dominuje, blisko kamery widać dno.
          float grazing = 1.0 - clamp(view.y, 0.0, 1.0);
          float fresnel = clamp(0.03 + 1.6 * pow(grazing, 3.0), 0.0, 0.88);
          fresnel = max(fresnel, mirrored.a * 0.45);
          vec3 color = mix(body, reflection, fresnel);
          // Iskry słońca na falach.
          color += vec3(1.0, 0.92, 0.75) * pow(max(dot(reflect(-view, normal), uSun), 0.0), 900.0) * 3.0;

          gl_FragColor = vec4(color, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), material);
    this.mesh.rotation.x = -Math.PI / 2;
    this.mesh.position.set(0, 0, -10);
  }

  resize(width: number, height: number): void {
    this.target.setSize(Math.round(width / 2), Math.round(height / 2));
  }

  /** Lustrzana kamera widzi tylko warstwę 1 (rośliny, kamienie, kaczki) nad wodą. */
  renderReflection(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, focus: THREE.Vector3): void {
    this.mirror.position.set(camera.position.x, -camera.position.y, camera.position.z);
    this.mirror.up.set(0, -1, 0);
    this.mirror.lookAt(focus.x, -focus.y, focus.z);
    this.mirror.updateMatrixWorld();
    this.mirror.projectionMatrix.copy(camera.projectionMatrix);
    this.uniforms.uMirrorMatrix.value
      .set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
      .multiply(this.mirror.projectionMatrix)
      .multiply(this.mirror.matrixWorldInverse);
    renderer.clippingPlanes = this.clip;
    renderer.setClearColor(0x000000, 0);
    renderer.setRenderTarget(this.target);
    renderer.clear();
    renderer.render(scene, this.mirror);
    renderer.setRenderTarget(null);
    renderer.clippingPlanes = [];
  }

  setDucks(ducks: readonly { position: Point; heading: number }[]): void {
    this.uniforms.uDucks.value.forEach((slot, i) => {
      const d = ducks[i];
      if (d) slot.set(d.position.x, d.position.z, Math.sin(d.heading), Math.cos(d.heading));
      else slot.set(999, 999, 0, 1);
    });
  }

  ripple(p: Point, strength: number): void {
    this.ripples[this.next].set(p.x, p.z, this.uniforms.uTime.value, strength);
    this.next = (this.next + 1) % RIPPLES;
  }

  update(time: number): void {
    this.uniforms.uTime.value = time;
  }
}
