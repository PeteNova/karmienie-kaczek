// Nogi z płetwami pod wodą: modele kaczek ich nie mają. Woda jest nieprzezroczysta, więc każdy punkt
// poniżej tafli dostaje głębię punktu na tafli (to samo miejsce na ekranie): noga przechodzi test głębi
// z wodą, a kadłub i liście dalej ją zasłaniają.
import * as THREE from 'three';

const HIP = { x: 0.095, y: -0.02, z: -0.05 };
const SHIN = 0.135;

const material = (color: number) => new THREE.ShaderMaterial({
  uniforms: { uColor: { value: new THREE.Color(color) }, uTime: { value: 0 } },
  side: THREE.DoubleSide,
  transparent: true,
  depthWrite: false,
  vertexShader: /* glsl */ `
    uniform float uTime;
    varying float vDeep, vLight;
    void main() {
      vec4 world = modelMatrix * vec4(position, 1.0);
      vDeep = max(-world.y, 0.0);
      vec3 n = normalize(mat3(modelMatrix) * normal);
      vLight = 0.6 + 0.4 * abs(dot(n, normalize(vec3(0.5, 0.7, 0.4))));
      // Fale lekko łamią obraz tego, co pod wodą.
      world.x += sin(uTime * 4.0 + world.z * 23.0 + world.y * 31.0) * 0.05 * min(vDeep, 0.2);
      vec4 clip = projectionMatrix * viewMatrix * world;
      if (world.y < 0.002) {
        float t = (cameraPosition.y - 0.002) / (cameraPosition.y - world.y);
        vec4 top = projectionMatrix * viewMatrix * vec4(mix(cameraPosition, world.xyz, t), 1.0);
        clip.z = top.z / top.w * clip.w;
      }
      gl_Position = clip;
    }`,
  fragmentShader: /* glsl */ `
    uniform vec3 uColor;
    varying float vDeep, vLight;
    void main() {
      // Im głębiej, tym bardziej w barwie wody.
      float murk = 1.0 - exp(-vDeep * 3.5);
      vec3 color = mix(uColor * vLight, vec3(0.06, 0.055, 0.025), murk);
      gl_FragColor = vec4(color, 0.9 - 0.35 * murk);
      #include <colorspace_fragment>
    }`,
});

/** Płetwa: trzy palce spięte błoną, pięta w zerze, palce w stronę +Z. */
function webGeometry(): THREE.BufferGeometry {
  const outline = [[0, 0], [-0.1, 0.12], [-0.045, 0.112], [0, 0.16], [0.045, 0.112], [0.1, 0.12]];
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(outline.flatMap(([x, z]) => [x!, 0, z!]), 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5]);
  geometry.computeVertexNormals();
  return geometry;
}

const shinGeometry = new THREE.CylinderGeometry(0.032, 0.018, SHIN, 7).translate(0, -SHIN / 2, 0);
const web = webGeometry();

export class DuckLegs {
  readonly root = new THREE.Group();
  private readonly legs: { hip: THREE.Group; foot: THREE.Mesh }[];
  private readonly material: THREE.ShaderMaterial;
  private phase = Math.random() * Math.PI * 2;
  private effort = 0;
  private time = 0;

  constructor(color: number, size: number) {
    this.material = material(color);
    this.root.scale.setScalar(size);
    this.legs = [-1, 1].map((side) => {
      const hip = new THREE.Group();
      hip.position.set(HIP.x * side, HIP.y, HIP.z);
      hip.rotation.z = 0.18 * side; // lekko na boki
      const shin = new THREE.Mesh(shinGeometry, this.material);
      const foot = new THREE.Mesh(web, this.material);
      foot.position.y = -SHIN;
      hip.add(shin, foot);
      this.root.add(hip);
      return { hip, foot };
    });
  }

  /** Wiosłowanie na przemian: im szybciej płynie, tym częściej i szerzej. */
  update(speed: number, dt: number): void {
    this.time += dt;
    this.effort += (Math.min(1, speed / 0.6) - this.effort) * Math.min(1, dt * 5);
    this.phase += dt * Math.PI * 2 * (0.45 + 1.5 * this.effort);
    this.material.uniforms.uTime!.value = this.time;
    const reach = 0.2 + 0.65 * this.effort;
    this.legs.forEach(({ hip, foot }, i) => {
      const at = this.phase + i * Math.PI;
      const swing = 0.15 + Math.sin(at) * reach; // dodatni kąt: stopa z tyłu
      // Odepchnięcie (noga idzie w tył): rozłożona płetwa w poprzek; powrót: złożona i wleczona.
      const push = THREE.MathUtils.smoothstep(Math.cos(at), -0.5, 0.5);
      hip.rotation.x = swing;
      foot.rotation.x = THREE.MathUtils.lerp(2.5, 1.25, push) - swing;
      foot.scale.x = 0.4 + 0.6 * push;
    });
  }
}
