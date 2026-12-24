import * as THREE from 'three';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { ANIMATIONS, type AnimationName, type ModelConfig } from '../config/models.ts';
import type { DuckBrain, DuckState } from '../game/duck-brain.ts';
import { canDive } from '../game/pond.ts';
import { underwater } from './underwater.ts';

const IDLE: AnimationName[] = ['preen', 'quack', 'dive', 'preen', 'shake'];

export interface DuckLook {
  size: number;
  tint: [number, number, number];
  /** Nasycenie barw: 1 = jak w teksturze. */
  vivid?: number;
}

const SIDE = new THREE.Vector3(1, 0, 0);
const turn = new THREE.Quaternion();
const FORWARD = new THREE.Vector3(0, 0, 1);

interface Joint {
  bone: THREE.Object3D;
  rest: THREE.Quaternion;
}

/** Obrót w przód i w tył względem pozy spoczynkowej. */
function bend({ bone, rest }: Joint, angle: number): void {
  bone.quaternion.copy(rest).multiply(turn.setFromAxisAngle(SIDE, angle));
}

export class DuckView {
  readonly root = new THREE.Group();
  /** Kopie siatek rysowane pod wodą: nie mogą trafić do odbicia. */
  readonly sunken: THREE.Object3D[] = [];
  private readonly legs: { hip: Joint; foot: Joint }[] = [];
  private readonly tip = new THREE.Object3D();
  private phase = Math.random() * Math.PI * 2;
  private effort = 0;
  private readonly pushed = [false, false];
  /** Płetwy, które w tej klatce zaczęły odpychać wodę, i z jaką siłą. */
  readonly kicks: { at: THREE.Vector3; strength: number }[] = [];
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
        (o.material as THREE.Material).onBeforeCompile = (shader) => {
          shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
            diffuseColor.rgb = max(mix(vec3(dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722))), diffuseColor.rgb, ${vivid}), 0.0);`);
        };
        (o.material as THREE.Material).customProgramCacheKey = () => `vivid-${vivid}`;
      }
    });
    this.root.add(model);
    const skins: THREE.SkinnedMesh[] = [];
    model.traverse((o) => { if (o instanceof THREE.SkinnedMesh) skins.push(o); });
    for (const skin of skins) {
      const copy = underwater(skin, (look.vivid ?? 1).toFixed(2));
      skin.parent!.add(copy);
      this.sunken.push(copy);
    }
    const joint = (name: string): Joint => {
      const bone = model.getObjectByName(name);
      if (!bone) throw new Error(`brak kości ${name} w ${config.url}`);
      return { bone, rest: bone.quaternion.clone() };
    };
    for (const side of ['L', 'R']) this.legs.push({ hip: joint(`leg${side}`), foot: joint(`foot${side}`) });
    this.attachTip(model, skins[0]!);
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

  /** Czubek dzioba: najdalej wysunięty do przodu punkt modelu w pozie spoczynkowej, przypięty do głowy. */
  private attachTip(model: THREE.Object3D, skin: THREE.SkinnedMesh): void {
    this.root.updateMatrixWorld(true);
    const points = skin.geometry.attributes.position!;
    const point = new THREE.Vector3();
    const front = new THREE.Vector3(0, 0, -Infinity);
    for (let i = 0; i < points.count; i++) {
      skin.getVertexPosition(i, point).applyMatrix4(skin.matrixWorld);
      if (point.z > front.z) front.copy(point);
    }
    const head = model.getObjectByName('head')!;
    this.tip.position.copy(head.worldToLocal(front));
    head.add(this.tip);
  }

  /** Położenie czubka dzioba w świecie (po update). */
  bill(out: THREE.Vector3): THREE.Vector3 {
    return this.tip.getWorldPosition(out);
  }

  /** Wiosłowanie na przemian: im szybciej płynie, tym częściej i szerzej. */
  private paddle(speed: number, dt: number): void {
    this.effort += (Math.min(1, speed / 0.6) - this.effort) * Math.min(1, dt * 5);
    this.phase += dt * Math.PI * 2 * (0.45 + 1.5 * this.effort);
    // Pływanie, nie chód: nogi pracują za środkiem ciała, odepchnięcie jest krótkie, powrót długi i miękki.
    // Biodro i udo rusza się mało, większość pracy robi staw skokowy. W miejscu kaczka podkurcza nogi
    // pod brzuch i tylko czasem leniwie poprawia się jedną z nich.
    const go = this.effort;
    const PUSH = 0.38; // część cyklu na odepchnięcie
    this.legs.forEach(({ hip, foot }, i) => {
      const at = (this.phase / (Math.PI * 2) + i * 0.5) % 1;
      const pushing = at < PUSH;
      const t = pushing ? at / PUSH : (at - PUSH) / (1 - PUSH);
      const ease = t * t * (3 - 2 * t);
      const back = pushing ? ease : 1 - ease; // 0 = noga pod brzuchem, 1 = wyprostowana w tył
      const power = pushing ? Math.sin(Math.PI * t) : 0;
      const fold = pushing ? 0 : Math.sin(Math.PI * t);
      // W spoczynku: co kilka sekund jedna noga robi powolny, słaby ruch.
      const idle = Math.max(0, Math.sin(this.phase * 0.23 + i * Math.PI)) ** 6 * 0.45;
      const work = Math.max(go, idle);
      const swing = THREE.MathUtils.lerp(1.1, 0.25 + 0.55 * back, work); // dodatni kąt: stopa z tyłu
      bend(hip, swing);
      // Na boki przy odepchnięciu.
      hip.bone.quaternion.multiply(turn.setFromAxisAngle(FORWARD, (i ? -1 : 1) * 0.3 * power * work));
      hip.bone.scale.y = THREE.MathUtils.lerp(0.45, 1 - 0.35 * fold, work); // podkurczona
      // Płetwa: przy odepchnięciu zagarnia od przodu do tyłu, wraca wleczona palcami w tył.
      const stroke = pushing ? THREE.MathUtils.lerp(0.7, 2.3, ease) : THREE.MathUtils.lerp(2.3, 2.8, fold) - 1.6 * t ** 3;
      bend(foot, THREE.MathUtils.lerp(2.8, stroke, work) - swing);
      foot.bone.scale.x = 0.35 + 0.75 * Math.min(1, power * 1.5) * work;
      // Środek odepchnięcia: tu płetwa rusza wodę najmocniej.
      const kicking = pushing && t > 0.4;
      if (kicking && !this.pushed[i] && work > 0.15) {
        this.kicks.push({ at: foot.bone.getWorldPosition(new THREE.Vector3()), strength: 0.12 + 0.35 * work });
      }
      this.pushed[i] = kicking;
    });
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
        // Pionowo dziobem w dół tylko tam, gdzie głowa się zmieści; inaczej czyści pióra.
        const picked = IDLE[Math.floor(Math.random() * IDLE.length)]!;
        const ahead = { x: brain.position.x + Math.sin(brain.heading) * 0.45, z: brain.position.z + Math.cos(brain.heading) * 0.45 };
        const dive = picked === 'dive' && canDive(brain.position) && canDive(ahead);
        if (dive) brain.tipping = this.actions.dive.getClip().duration;
        this.play(picked === 'dive' && !dive ? 'preen' : picked, 0.3);
      }
    }
    // Szybkie odtwarzanie kołysało kadłubem na boki; tempo płynięcia widać po nogach.
    this.actions.swim.timeScale = Math.min(1.3, 1 + brain.speed * 0.25);
    this.mixer.update(dt);
    this.kicks.length = 0;
    this.paddle(brain.speed, dt);
  }
}
