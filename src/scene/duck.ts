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
  /** Połysk piór w słońcu i opalizacja zielonej głowy (kaczor). */
  gloss?: boolean;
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
          if (gloss) {
            shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
              float facing = clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
              // Pióra świecą na krawędziach sylwetki, a zielona głowa mieni się szmaragdowo.
              totalEmissiveRadiance += diffuseColor.rgb * (0.12 + 0.7 * pow(1.0 - facing, 2.0));
              float green = clamp((diffuseColor.g - max(diffuseColor.r, diffuseColor.b)) * 9.0, 0.0, 1.0);
              totalEmissiveRadiance += green * mix(vec3(0.0, 0.03, 0.09), vec3(0.01, 0.26, 0.09), facing * facing);`);
          }
          shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
            diffuseColor.rgb = max(mix(vec3(dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722))), diffuseColor.rgb, ${vivid}), 0.0);`);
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
    this.actions.swim.timeScale = 1 + brain.speed * 1.5;
    this.mixer.update(dt);
  }
}
