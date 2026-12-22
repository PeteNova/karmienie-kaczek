import * as THREE from 'three';
import { POND, type Point } from '../game/pond.ts';

const RIPPLES = 16;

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
    };
    const material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      defines: { RIPPLES },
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
        varying vec3 vWorld;
        varying vec2 vLocal;

        vec2 wave(vec2 p, vec2 dir, float freq, float speed, float amp) {
          return dir * amp * cos(dot(p, dir) * freq + uTime * speed);
        }

        void main() {
          vec2 p = vWorld.xz;
          // Zawirowanie współrzędnych rozbija regularny wzór sumy fal.
          vec2 q = p + 0.28 * vec2(sin(p.y * 2.1 + uTime * 0.31) + sin(p.x * 3.7 + p.y * 1.3),
                                   sin(p.x * 1.6 - uTime * 0.23) + sin(p.y * 4.3 - p.x * 0.9));
          vec2 slope = wave(q, vec2(0.8, 0.6), 4.3, 1.1, 0.008)
                     + wave(q, vec2(-0.31, 0.95), 7.9, 1.6, 0.006)
                     + wave(q, vec2(0.99, -0.14), 12.3, 2.2, 0.004)
                     + wave(p, vec2(-0.74, -0.67), 19.7, 2.9, 0.003);
          for (int i = 0; i < RIPPLES; i++) {
            vec4 r = uRipples[i];
            float age = uTime - r.z;
            if (age < 0.0 || age > 2.5) continue;
            vec2 d = p - r.xy;
            float dist = length(d);
            float front = dist - age * 0.55;
            float envelope = exp(-front * front * 60.0) * (1.0 - age / 2.5) * r.w;
            slope += d / max(dist, 0.001) * sin(front * 38.0) * envelope * 0.22;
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
          // Miękki, nieregularny brzeg: płycizna prześwituje.
          float edge = length(vLocal) + 0.012 * sin(vLocal.x * 31.0) * sin(vLocal.y * 27.0);
          float alpha = 1.0 - smoothstep(0.9, 1.0, edge) * 0.9;
          gl_FragColor = vec4(color, alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(new THREE.CircleGeometry(1, 96), material);
    this.mesh.rotation.x = -Math.PI / 2;
    this.mesh.scale.set(POND.rx + 0.15, POND.rz + 0.15, 1);
    this.mesh.position.set(POND.cx, 0, POND.cz);
    this.mesh.renderOrder = 1;
  }

  ripple(p: Point, strength: number): void {
    this.ripples[this.next].set(p.x, p.z, this.uniforms.uTime.value, strength);
    this.next = (this.next + 1) % RIPPLES;
  }

  update(time: number): void {
    this.uniforms.uTime.value = time;
  }
}
