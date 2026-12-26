// Płatki owsiane w locie i na wodzie: jedna instancjonowana siatka. Cały ruch (lot, plusk, kołysanie)
// liczy shader z danych zapisanych raz, przy wysypaniu, więc procesor nie rusza pływających płatków.
import * as THREE from 'three';
import { GRAVITY, MAX_GRAINS, type Food } from '../game/food.ts';
import { CAMERA, VIEW } from '../game/pond.ts';
import { SUN_LOW } from './sunlight.ts';
import { WAVE_AREA } from './waves.ts';

export const FLAKE_COLORS = [0xe6d3a8, 0xdcc28e, 0xf0e3c2, 0xcfae76, 0xe9d8b0];
export const FLAKE_SIZE = 0.021; // połowa długości płatka
const DUCKS = 5;
/** O tyle cień kaczki ucieka od słońca: mniej więcej wysokość grzbietu nad wodą (m). */
const SHADE_X = (-SUN_LOW.x / SUN_LOW.y) * 0.12, SHADE_Z = (-SUN_LOW.z / SUN_LOW.y) * 0.12;

/** Płatek o połowie długości 1, leżący płasko; lekko wywinięty i nierówny na brzegu. */
export function flake(): THREE.BufferGeometry {
  const RIM = 12;
  const position = [0, 0.06, 0];
  const color = [0.62, 0.55, 0.45];
  const index: number[] = [];
  for (let i = 0; i < RIM; i++) {
    const a = (i / RIM) * Math.PI * 2;
    const ragged = 1 + 0.16 * Math.sin(i * 7.3) + 0.08 * Math.sin(i * 3.1 + 1);
    position.push(Math.cos(a) * ragged, 0.09 * Math.sin(i * 2.4), -Math.sin(a) * ragged * 0.68);
    // Końce bruzdki (przód i tył) ciemniejsze, boki jasne.
    const shade = i === 0 || i === RIM / 2 ? 0.75 : 1;
    color.push(shade, shade, shade);
    index.push(0, 1 + i, 1 + ((i + 1) % RIM));
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

export function flakeMaterial(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide });
}

const PARS = /* glsl */ `
  attribute vec4 aStart; // skąd (xyz), kiedy
  attribute vec4 aFall;  // prędkość (xyz), czas lotu (ujemny = brak płatka, ogromny = leży na kaczce)
  attribute vec4 aLand;  // odpłynięcie (xz; na kaczce nachylenie pod płatkiem), rozmiar, los
  attribute vec4 aLook;  // obrót przy wypadaniu z kubka (xyz kwaternionu o w >= 0) i rozmiar, jaki tam miał
  uniform float uTime;
  uniform sampler2D uWaves;
  uniform vec4 uDucks[${DUCKS}]; // x, z, kierunek dziobem
  varying float vShade;

  // 1 = płatek schowany pod kaczką: kadłub razem z cieniem rzuconym w bok oraz głowa nad karmą.
  float duckShade(vec2 p) {
    float shade = 0.0;
    for (int i = 0; i < ${DUCKS}; i++) {
      vec2 dir = uDucks[i].zw, side = vec2(-dir.y, dir.x);
      vec2 d = p - uDucks[i].xy + dir * 0.05;
      vec2 drift = vec2(${SHADE_X.toFixed(3)}, ${SHADE_Z.toFixed(3)});
      d -= drift * clamp(dot(d, drift) / dot(drift, drift), 0.0, 1.0);
      float body = length(vec2(dot(d, dir) / 0.4, dot(d, side) / 0.23));
      vec2 head = p - uDucks[i].xy - dir * 0.38 - drift * 0.7;
      shade = max(shade, max(1.0 - smoothstep(0.75, 1.3, body), 1.0 - smoothstep(0.08, 0.2, length(head))));
    }
    return shade;
  }
`;

export class PelletView {
  readonly mesh: THREE.InstancedMesh;
  private readonly start = new THREE.InstancedBufferAttribute(new Float32Array(MAX_GRAINS * 4), 4);
  private readonly fall = new THREE.InstancedBufferAttribute(new Float32Array(MAX_GRAINS * 4).fill(-1), 4);
  private readonly land = new THREE.InstancedBufferAttribute(new Float32Array(MAX_GRAINS * 4), 4);
  private readonly look = new THREE.InstancedBufferAttribute(new Float32Array(MAX_GRAINS * 4), 4);
  private readonly time = { value: 0 };
  private readonly waves = { value: new THREE.Texture() };
  private readonly ducks = { value: Array.from({ length: DUCKS }, () => new THREE.Vector4(999, 999, 0, 1)) };
  private seen = 0;

  constructor() {
    const geometry = flake();
    geometry.setAttribute('aStart', this.start);
    geometry.setAttribute('aFall', this.fall);
    geometry.setAttribute('aLand', this.land);
    geometry.setAttribute('aLook', this.look);
    const material = flakeMaterial();
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.time;
      shader.uniforms.uWaves = this.waves;
      shader.uniforms.uDucks = this.ducks;
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vShade;')
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= 1.0 - 0.62 * vShade;');
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\n${PARS}`)
        .replace('#include <beginnormal_vertex>', /* glsl */ `
          #include <beginnormal_vertex>
          float age = uTime - aStart.w;
          bool perched = aFall.w > 1e5;
          float flown = perched ? 0.0 : clamp(age, 0.0, aFall.w);
          float wet = age - aFall.w; // ujemne w locie
          // W locie płatek koziołkuje, na wodzie leży prawie płasko.
          float yaw = aLand.w * 6.283 + flown * 7.0;
          bool flying = wet < 0.0 && !perched;
          if (flying) yaw = flown * 7.0;
          float tip = flying ? flown * 14.0 : 0.12 * sin(aLand.w * 40.0);
          mat3 turn = mat3(cos(yaw), 0.0, -sin(yaw), 0.0, 1.0, 0.0, sin(yaw), 0.0, cos(yaw))
            * mat3(1.0, 0.0, 0.0, 0.0, cos(tip), sin(tip), 0.0, -sin(tip), cos(tip));
          // Lot zaczyna się dokładnie tak obrócony, jak płatek leżał w kubku.
          if (flying) {
            vec3 q = aLook.xyz;
            float w = sqrt(max(0.0, 1.0 - dot(q, q)));
            turn = turn * mat3(
              1.0 - 2.0 * (q.y * q.y + q.z * q.z), 2.0 * (q.x * q.y + w * q.z), 2.0 * (q.x * q.z - w * q.y),
              2.0 * (q.x * q.y - w * q.z), 1.0 - 2.0 * (q.x * q.x + q.z * q.z), 2.0 * (q.y * q.z + w * q.x),
              2.0 * (q.x * q.z + w * q.y), 2.0 * (q.y * q.z - w * q.x), 1.0 - 2.0 * (q.x * q.x + q.y * q.y));
          }
          // Na kaczce płatek kładzie się płasko na piórach: jego „góra” to prostopadła do stoku pod nim.
          if (perched) {
            vec3 up = normalize(vec3(-aLand.x, 1.0, -aLand.y));
            vec3 along = normalize(vec3(1.0, aLand.x, 0.0));
            turn = mat3(along, up, cross(along, up)) * turn;
          }
          objectNormal = turn * objectNormal;
        `)
        .replace('#include <begin_vertex>', /* glsl */ `
          #include <begin_vertex>
          vec3 centre = aStart.xyz + aFall.xyz * flown;
          centre.y -= ${(GRAVITY / 2).toFixed(3)} * flown * flown;
          if (wet >= 0.0) {
            centre.xz += aLand.xy * (1.0 - exp(-2.5 * wet));
            float rise = texture2D(uWaves, (centre.xz - vec2(${WAVE_AREA.x.toFixed(1)}, ${WAVE_AREA.z.toFixed(1)}))
              / vec2(${WAVE_AREA.width.toFixed(1)}, ${WAVE_AREA.depth.toFixed(1)})).r * 1.8;
            // Plusk: płatek na moment nurkuje i wyskakuje, potem kołysze się na fali.
            centre.y = 0.004 + 0.007 * aLand.w + max(rise, -0.004) - 0.025 * sin(min(wet * 14.0, 6.283)) * exp(-wet * 6.0)
              + 0.002 * sin(uTime * 2.0 + aLand.w * 30.0);
          }
          vShade = perched ? 0.0 : duckShade(centre.xz);
          float size = aFall.w < 0.0 || age < 0.0 ? 0.0 : flying ? mix(aLook.w, aLand.z, flown / aFall.w) : aLand.z;
          transformed = turn * (transformed * size) + centre;
        `);
    };
    this.mesh = new THREE.InstancedMesh(geometry, material, MAX_GRAINS);
    const color = new THREE.Color();
    for (let i = 0; i < MAX_GRAINS; i++) this.mesh.setColorAt(i, color.setHex(FLAKE_COLORS[i % FLAKE_COLORS.length]!));
    // Do pierwszej karmy jeden niewidoczny płatek: shader powstaje przy wczytywaniu, a nie przy pierwszym
    // sypaniu (to były 2 s zacięcia). Potem bez karmy nic nie rysujemy.
    this.mesh.count = 1;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
  }

  update(food: Food, waves: THREE.Texture, ducks: readonly { position: { x: number; z: number }; heading: number }[]): void {
    this.ducks.value.forEach((slot, i) => {
      const d = ducks[i];
      if (d) slot.set(d.position.x, d.position.z, Math.sin(d.heading), Math.cos(d.heading));
      else slot.set(999, 999, 0, 1);
    });
    this.time.value = food.time;
    this.waves.value = waves;
    if (food.version === this.seen) return;
    this.seen = food.version;
    // Kamera po obrocie; dalsze płatki są większe, żeby dziecko widziało, gdzie poleciały.
    const reach = CAMERA.z - CAMERA.pivot;
    const eyeX = Math.sin(VIEW.yaw) * reach;
    const eyeZ = CAMERA.pivot + Math.cos(VIEW.yaw) * reach;
    const color = new THREE.Color();
    let used = 0;
    for (const p of food.slots) {
      if (p.alive) used = p.slot + 1;
      if (!food.changed[p.slot]) continue;
      food.changed[p.slot] = 0;
      if (!p.alive) {
        this.fall.setW(p.slot, -1);
        continue;
      }
      const far = Math.min(2.6, Math.max(1, Math.hypot(p.target.x - eyeX, p.target.z - eyeZ) / 4.5));
      const seed = (p.slot * 0.618) % 1;
      const n = p.landed && p.surface;
      const lie = p.perch?.lean ?? (n ? { x: -n.x / Math.max(0.001, Math.abs(n.y)), z: -n.z / Math.max(0.001, Math.abs(n.y)) } : null);
      this.start.setXYZW(p.slot, p.from.x, p.from.y, p.from.z, p.born);
      if (lie) this.fall.setXYZW(p.slot, 0, 0, 0, 1e6);
      else this.fall.setXYZW(p.slot, p.velocity.x, p.velocity.y, p.velocity.z, p.flight);
      this.land.setXYZW(p.slot, lie ? lie.x : p.splay.x, lie ? lie.z : p.splay.z, FLAKE_SIZE * far * (0.8 + 0.35 * ((p.slot * 7) % 5) / 4), seed);
      const { turn, size, hue } = p.look;
      const sign = turn.w < 0 ? -1 : 1;
      this.look.setXYZW(p.slot, turn.x * sign, turn.y * sign, turn.z * sign, size || this.land.getZ(p.slot));
      this.mesh.setColorAt(p.slot, color.setHex(FLAKE_COLORS[hue % FLAKE_COLORS.length]!));
    }
    this.mesh.count = used;
    this.start.needsUpdate = this.fall.needsUpdate = this.land.needsUpdate = this.look.needsUpdate = this.mesh.instanceColor!.needsUpdate = true;
  }
}
