import * as THREE from 'three';
import { POND, type Point } from '../game/pond.ts';

const RIPPLES = 16;
/** Tafla wystaje poza nominalny brzeg; linię brzegową wyznacza teren. */
const SPREAD = 1.25;

export class Water {
  readonly mesh: THREE.Mesh;
  private readonly ripples = Array.from({ length: RIPPLES }, () => new THREE.Vector4(0, 0, -100, 0));
  private next = 0;
  private readonly uniforms;

  constructor(env: THREE.Texture, envRotation: number) {
    this.uniforms = {
      uTime: { value: 0 },
      uEnv: { value: env },
      uEnvRotation: { value: envRotation },
      uRipples: { value: this.ripples },
      uDuck: { value: new THREE.Vector4(0, 0, 0, 1) },
    };
    const material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      defines: { RIPPLES, SPREAD: SPREAD.toFixed(2) },
      transparent: true,
      vertexShader: /* glsl */ `
        varying vec3 vWorld;
        varying vec2 vLocal;
        void main() {
          vLocal = position.xy;
          vec4 world = modelMatrix * vec4(position, 1.0);
          vWorld = world.xyz;
          gl_Position = projectionMatrix * viewMatrix * world;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uEnvRotation;
        uniform sampler2D uEnv;
        uniform vec4 uRipples[RIPPLES];
        uniform vec4 uDuck; // xz oraz kierunek dziobem
        varying vec3 vWorld;
        varying vec2 vLocal;

        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

        // Nachylenie (gradient) szumu wartościowego: fale bez powtarzalnego wzoru.
        vec2 noiseSlope(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
          vec2 du = 30.0 * f * f * (f * (f - 2.0) + 1.0);
          float a = hash(i), b = hash(i + vec2(1.0, 0.0)), c = hash(i + vec2(0.0, 1.0)), d = hash(i + vec2(1.0, 1.0));
          return du * (vec2(b - a, c - a) + (a - b - c + d) * u.yx);
        }

        void main() {
          vec2 p = vWorld.xz;
          // Trzy warstwy szumu płynące w różne strony, każda obrócona względem siatki.
          mat2 r1 = mat2(0.8, 0.6, -0.6, 0.8), r2 = mat2(0.28, 0.96, -0.96, 0.28);
          vec2 slope = noiseSlope(r1 * p * 2.3 + uTime * vec2(0.21, 0.13)) * r1 * 0.011
                     + noiseSlope(r2 * p * 4.9 - uTime * vec2(0.17, 0.31)) * r2 * 0.008
                     + noiseSlope(p * 11.0 + uTime * vec2(-0.42, 0.37)) * 0.0035;
          for (int i = 0; i < RIPPLES; i++) {
            vec4 r = uRipples[i];
            float age = uTime - r.z;
            if (age < 0.0 || age > 2.5) continue;
            vec2 d = p - r.xy;
            float dist = length(d);
            float front = dist - age * 0.55;
            float envelope = exp(-front * front * 60.0) * (1.0 - age / 2.5) * r.w;
            slope += d / max(dist, 0.001) * sin(front * 26.0) * envelope * 0.16;
          }
          vec3 normal = normalize(vec3(-slope.x, 1.0, -slope.y));
          vec3 view = normalize(cameraPosition - vWorld);
          vec3 ray = reflect(-view, normal);
          ray.y = max(ray.y, 0.02);
          float c = cos(uEnvRotation), s = sin(uEnvRotation);
          ray = vec3(c * ray.x - s * ray.z, ray.y, s * ray.x + c * ray.z);
          vec2 uv = vec2(atan(ray.z, ray.x) * 0.15915494 + 0.5, asin(clamp(ray.y, -1.0, 1.0)) * 0.31830989 + 0.5);
          vec3 sky = min(texture2D(uEnv, uv).rgb, vec3(4.0));
          float fresnel = 0.06 + 0.94 * pow(1.0 - max(dot(normal, view), 0.0), 4.0);
          vec3 deep = vec3(0.022, 0.038, 0.020);
          vec3 color = mix(deep, sky, clamp(fresnel * 1.5, 0.0, 1.0));
          // Odbicie kaczki: ciemna, falująca plama od kaczki w stronę kamery.
          vec2 toCamera = normalize(cameraPosition.xz - uDuck.xy);
          vec2 rel = p + slope * 1.6 - uDuck.xy;
          float along = dot(rel, toCamera);
          float side = dot(rel, vec2(-toCamera.y, toCamera.x));
          float wide = 0.17 + 0.13 * abs(dot(uDuck.zw, vec2(-toCamera.y, toCamera.x)));
          float mirror = exp(-pow(side / wide, 4.0) - pow((along - 0.27) / 0.32, 4.0));
          color *= 1.0 - 0.6 * mirror;
          // Nieregularny brzeg: przy samej krawędzi prześwituje ciemne dno.
          float a = atan(-vLocal.y, vLocal.x);
          float shore = 1.0 + 0.055 * sin(a * 3.0 + 0.5) + 0.035 * sin(a * 7.0) + 0.018 * sin(a * 17.0 + 1.0);
          float edge = length(vLocal) * SPREAD / shore;
          color = mix(color, vec3(0.028, 0.022, 0.012), smoothstep(0.84, 1.02, edge) * 0.75);
          float alpha = 1.0 - smoothstep(1.02, 1.07, edge);
          gl_FragColor = vec4(color, alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(new THREE.CircleGeometry(1, 96), material);
    this.mesh.rotation.x = -Math.PI / 2;
    this.mesh.scale.set(POND.rx * SPREAD, POND.rz * SPREAD, 1);
    this.mesh.position.set(POND.cx, 0, POND.cz);
    this.mesh.renderOrder = 1;
  }

  setDuck(duck: { position: Point; heading: number }): void {
    this.uniforms.uDuck.value.set(duck.position.x, duck.position.z, Math.sin(duck.heading), Math.cos(duck.heading));
  }

  ripple(p: Point, strength: number): void {
    this.ripples[this.next].set(p.x, p.z, this.uniforms.uTime.value, strength);
    this.next = (this.next + 1) % RIPPLES;
  }

  update(time: number): void {
    this.uniforms.uTime.value = time;
  }
}
