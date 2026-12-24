import * as THREE from 'three';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { ANIMATIONS, type AnimationName, type ModelConfig } from '../config/models.ts';
import type { DuckBrain, DuckState } from '../game/duck-brain.ts';

const IDLE: AnimationName[] = ['preen', 'quack', 'dive', 'preen', 'shake'];

export interface DuckLook {
  size: number;
  tint: [number, number, number];
  /** Nasycenie barw: 1 = jak w teksturze. */
  vivid?: number;
  /** Kaczor: gładsze pióra i opalizująca zielona głowa. */
  gloss?: boolean;
}

/**
 * Zielona głowa krzyżówki to barwa strukturalna: warstwy melanosomów i keratyny w promykach piór odbijają
 * wąski zakres światła (Stavenga i in. 2017, doi 10.1098/rsif.2017.0407). Jak w każdej cienkiej warstwie
 * ten zakres przesuwa się ku niebieskiemu, gdy światło pada i jest oglądane bardziej z boku, a poza
 * kierunkiem odbicia zostaje prawie czarna melanina. Liczby (545 nm na wprost, współczynnik załamania 1,7)
 * są przybliżone.
 */
function iridescence(shader: { fragmentShader: string }): void {
  shader.fragmentShader = shader.fragmentShader
    .replace('void main() {', `
      /** Barwa odbicia przy kącie o cosinusie c między okiem a normalną warstw. */
      vec3 featherColor(float c) {
        float wave = 545.0 * sqrt(1.0 - (1.0 - c * c) / (1.7 * 1.7));
        vec3 band = (vec3(wave) - vec3(610.0, 540.0, 455.0)) / vec3(42.0, 42.0, 45.0);
        float violet = (wave - 420.0) / 25.0;
        return exp(-band * band) + vec3(0.35 * exp(-violet * violet), 0.0, 0.0);
      }
      void main() {`)
    .replace('#include <map_fragment>', `#include <map_fragment>
      // Pióra głowy to te wyraźnie zielone na teksturze; pod barwą strukturalną jest ciemna melanina.
      float feather = clamp((diffuseColor.g - max(diffuseColor.r, diffuseColor.b)) / max(diffuseColor.g, 0.001) * 2.5 - 0.35, 0.0, 1.0);
      float grain = clamp(diffuseColor.g * 5.0, 0.35, 1.0); // zostawia rysunek piórek
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.004, 0.012, 0.008), feather * 0.9);`)
    .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      {
        vec3 eye = normalize(vViewPosition);
        vec3 sunward = directionalLights[0].direction;
        vec3 halfway = normalize(sunward + eye);
        // Od słońca: tylko w okolicy kierunku lustrzanego. Od nieba: słabiej, ku brzegom sylwetki fiolet.
        float facing = clamp(dot(normal, eye), 0.0, 1.0);
        vec3 shine = featherColor(dot(eye, halfway)) * pow(max(dot(normal, halfway), 0.0), 9.0)
            * smoothstep(0.0, 0.25, dot(normal, sunward)) * 0.85
          + featherColor(facing) * (0.05 + 0.13 * facing + 0.12 * pow(1.0 - facing, 2.0));
        totalEmissiveRadiance += shine * feather * grain;
      }`);
}

export class DuckView {
  readonly root = new THREE.Group();
  private readonly mixer: THREE.AnimationMixer;
  private readonly actions = {} as Record<AnimationName, THREE.AnimationAction>;
  private current: THREE.AnimationAction;
  private state: DuckState = 'swim';
  private idleIn: number;

  private constructor(model: THREE.Object3D, clips: THREE.AnimationClip[], config: ModelConfig, look: DuckLook) {
    model.scale.setScalar(config.scale * look.size);
    model.traverse((o) => {
      // Siatka ze szkieletem ma sferę z pozy spoczynkowej, więc nurkowanie mogłoby ją „zgubić”.
      o.frustumCulled = false;
      if (o instanceof THREE.Mesh) {
        o.material = (o.material as THREE.MeshStandardMaterial).clone();
        o.material.color.multiply(new THREE.Color(...look.tint));
        const vivid = (look.vivid ?? 1).toFixed(2);
        const gloss = look.gloss ? 1 : 0;
        if (look.gloss) (o.material as THREE.MeshStandardMaterial).roughness *= 0.55;
        (o.material as THREE.Material).onBeforeCompile = (shader) => {
          shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
            diffuseColor.rgb = max(mix(vec3(dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722))), diffuseColor.rgb, ${vivid}), 0.0);`);
          if (gloss) iridescence(shader);
        };
        (o.material as THREE.Material).customProgramCacheKey = () => `vivid-${vivid}-${gloss}`;
      }
    });
    this.root.add(model);
    this.idleIn = 2 + Math.random() * 12;
    this.mixer = new THREE.AnimationMixer(model);
    for (const name of ANIMATIONS) {
      const clip = THREE.AnimationClip.findByName(clips, config.animations[name]);
      if (!clip) throw new Error(`brak animacji ${name} w ${config.url}`);
      const action = this.mixer.clipAction(clip);
      if (name !== 'swim') {
        action.setLoop(THREE.LoopOnce, 1);
        action.clampWhenFinished = true;
      }
      this.actions[name] = action;
    }
    this.current = this.actions.swim;
    this.current.play();
    this.current.time = Math.random() * 2;
    this.mixer.addEventListener('finished', () => this.play('swim'));
  }

  /** Wczytuje model raz i zwraca fabrykę kaczek o różnym wyglądzie. */
  static async load(config: ModelConfig): Promise<(look: DuckLook) => DuckView> {
    const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(config.url);
    return (look) => new DuckView(clone(gltf.scene), gltf.animations, config, look);
  }

  private play(name: AnimationName, fade = 0.15): void {
    const next = this.actions[name];
    if (next === this.current && next.isRunning()) return;
    next.reset().play();
    if (next !== this.current) next.crossFadeFrom(this.current, fade, false);
    this.current = next;
  }

  update(brain: DuckBrain, dt: number): void {
    this.root.position.set(brain.position.x, 0, brain.position.z);
    this.root.rotation.y = brain.heading;
    if (brain.state !== this.state) {
      this.state = brain.state;
      if (brain.state === 'notice') this.play('quack', 0.08);
      else if (brain.state === 'eat') this.play('eat', 0.08);
      else if (brain.state === 'happy') this.play('shake');
      else this.play('swim');
    }
    if (brain.state === 'swim') {
      this.idleIn -= dt;
      if (this.idleIn <= 0) {
        this.idleIn = 7 + Math.random() * 8;
        this.play(IDLE[Math.floor(Math.random() * IDLE.length)], 0.3);
      }
    }
    this.actions.swim.timeScale = Math.min(2.8, 1 + brain.speed * 1.5);
    this.mixer.update(dt);
  }
}
