import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { ANIMATIONS, type AnimationName, type ModelConfig } from '../config/models.ts';
import type { DuckBrain, DuckState } from '../game/duck-brain.ts';

const IDLE: AnimationName[] = ['preen', 'quack', 'dive', 'preen', 'shake'];

export class DuckView {
  readonly root = new THREE.Group();
  private readonly mixer: THREE.AnimationMixer;
  private readonly actions = {} as Record<AnimationName, THREE.AnimationAction>;
  private current: THREE.AnimationAction;
  private state: DuckState = 'swim';
  private idleIn = 6;

  private constructor(model: THREE.Object3D, clips: THREE.AnimationClip[], config: ModelConfig) {
    model.scale.setScalar(config.scale);
    // Siatka ze szkieletem ma sferę z pozy spoczynkowej, więc nurkowanie mogłoby ją „zgubić”.
    model.traverse((o) => { o.frustumCulled = false; });
    this.root.add(model);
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
    this.mixer.addEventListener('finished', () => this.play('swim'));
  }

  static async load(config: ModelConfig): Promise<DuckView> {
    const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(config.url);
    return new DuckView(gltf.scene, gltf.animations, config);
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
