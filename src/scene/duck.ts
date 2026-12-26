import * as THREE from 'three';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { ANIMATIONS, type AnimationName, type ModelConfig } from '../config/models.ts';
import type { DuckBrain, DuckState } from '../game/duck-brain.ts';
import { BEATS, nextRise, type Beats, type Rise, longer, recoil, SITS, travelled } from '../game/rise.ts';
import { canDive } from '../game/pond.ts';
import type { Back } from '../game/perch.ts';
import { backOf, trunkOf, waterlineOf } from './back.ts';
import type { Outline } from '../game/bump.ts';
import { splitFolded, type Covers } from './folded.ts';
import { loadWings, Wings, type WingSet } from './wings.ts';
import { FLAP_TIME, NECK, PECK_REACH, SHAKE_TIME, WINGS, SHRUG_ROOM, WING_ROOM } from '../game/duck-brain.ts';
import { Turns, type Character } from '../game/character.ts';
import { BACK_AFTER, BOTH_SIDES, IdleChoice, PAUSE, SPREAD_HOLD, type RiggedIdle } from '../game/idle.ts';
import { openableBill } from './bill.ts';
import type { Voice } from '../audio/voice.ts';
import { calmed, calmTwin, isCalm, type Calm } from './calm.ts';
import { underwater } from './underwater.ts';
import { WingWash, type Kick } from './wing-wash.ts';
import type { Spray } from '../game/spray.ts';

/** `flap2`–`flap6`: podrywanie się z tyloma uderzeniami skrzydeł, `stretch`: machanie i czyszczenie piór (gra bierze z niego samo czyszczenie), `underL`, `underR`: czyszczenie pod skrzydłem, `spreadL`, `spreadR`: prostowanie jednego skrzydła; ma je tylko model z ruchomymi skrzydłami. */
type FlapName = `flap${Beats}`;
type IdleName = AnimationName | FlapName | 'stretch' | 'underL' | 'underR' | 'spreadL' | 'spreadR';
const RIGGED_CLIPS: IdleName[] = [...BEATS.map((beats): FlapName => `flap${beats}`), 'stretch', 'underL', 'underR', 'spreadL', 'spreadR'];
const SPREAD_AT = 1.55; // s klipu `spread`: skrzydło jest rozprostowane (`HOLD` w Duck Rig, tools/przeciaganie.py)
const IDLE: IdleName[] = ['preen', 'quack', 'dive', 'preen', 'shake'];
const AFTER = 1; // s: tyle klipu machania zostaje od początku najkrótszego siadania (`AFTER` w Duck Rig, tools/wstawanie.py)
const FOLDING = 0.69; // s od początku najkrótszego siadania do złożenia skrzydeł
const TO_BACK = 0.85; // po tej części siadu sięga dziobem do pleców
const LAUNCH = 1.49; // s klipu: pierwsze mocne uderzenie skrzydeł, dopiero ono unosi (Duck Rig, wstawanie.py: BURST)
const TO_BACK_LATE = 1; // to samo po słabym machaniu: nisko nad wodą sięga do pleców dopiero, gdy usiądzie, żeby się nie unosić
const FOLD_BACK = 0.75; // tak szybko (względem rozkładania) składa skrzydła, gdy rezygnuje z machania
const THRUST = 0.38; // część cyklu nóg, w której szyja wysuwa głowę; tyle trwa odepchnięcie
const BOB = 0.1; // rad: zakres ruchu szyi w przód i w tył (niecałe 2 cm: ma być ledwo widoczny)
const HESITATE = 0.35; // s: tyle trwa zawahanie
const TOES = 0.38; // rad: o tyle palce opadają względem kości stopy w modelu
const SHRUG = 2; // o tyle mocniejsze jest otrząśnięcie z karmy od dawnego
const CALM_HEAD = { shake: 0.3, flap: 0.12 }; // s: tak wolno głowa idzie za tułowiem, gdy ten się trzęsie albo macha skrzydłami
/** Pęd z zamachów niesie ją dalej po wodzie, także po siadzie: m/s z każdego metra odepchnięcia, najwyżej tyle m/s, i s do wytracenia. */
const COAST = { gain: 1.6, most: 0.1, time: 2 };
const ADRIFT = 3; // s po siadzie, przez które nie wiosłuje, tylko odpływa; po słabym machaniu, bez odepchnięcia, od razu płynie dalej
/** Odrzut tułowia przy najmocniejszym zamachu: odchylenie (rad), w tył i w górę (m). Potem tyle samo sprężyście oddaje. */
const JOLT = { pitch: 0.12, upright: 0.05, back: 0.022, up: 0.012 }; // `upright`: odchylenie, gdy stoi już pionowo, żeby się nie przewracała na plecy
const HEAD_DRIFT = 0.035; // m: tyle najwyżej szyja nadrabia za tułów
/** Po tułowiu głowa krótko otrząsa się sama: od kiedy i do kiedy (s od początku), jak szybko i jak mocno (rad). */
const HEAD_SHAKE = { from: 0.62, to: 1.25, rate: 6, roll: 0.13, turn: 0.05 };
const GENTLE = 0.25; // tyle zostaje z animacji otrzepywania modelu: ma być ledwo zaznaczone

/** Przyciąga każdą klatkę animacji ku pierwszej, więc ruch ma tę samą postać, tylko mniejszy. */
function soften(clip: THREE.AnimationClip, amount: number): void {
  for (const { values, times } of clip.tracks) {
    const size = values.length / times.length;
    const first = values.slice(0, size);
    for (let i = size; i < values.length; i += size) {
      if (size === 4) THREE.Quaternion.slerpFlat(values as unknown as number[], i, first as unknown as number[], 0, values as unknown as number[], i, amount);
      else for (let k = 0; k < size; k++) values[i + k] = first[k]! + (values[i + k]! - first[k]!) * amount;
    }
  }
}

export interface DuckLook {
  size: number;
  tint: [number, number, number];
  /** Nasycenie barw: 1 = jak w teksturze. */
  vivid?: number;
}

const SIDE = new THREE.Vector3(1, 0, 0);
const turn = new THREE.Quaternion();
const FORWARD = new THREE.Vector3(0, 0, 1);
const FORWARD_NOW = new THREE.Vector3();
const SWAY = Math.PI * 2 * 1.5; // rad/s: jak szybko kołysze się zwisająca płetwa
const WATER_DRAG = 8; // 1/s: jak mocno woda i powietrze zostawiają ją w tyle za nogą

interface Joint {
  bone: THREE.Object3D;
  rest: THREE.Quaternion;
}

/** Obrót w przód i w tył względem pozy spoczynkowej. */
function bend({ bone, rest }: Joint, angle: number): void {
  bone.quaternion.copy(rest).multiply(turn.setFromAxisAngle(SIDE, angle));
}

/** Wychylenie, które dochodzi do celu jak na sprężynie: z lekkim przebiegiem i kołysaniem po ruchu. */
class Sway {
  value = 0;
  private velocity = 0;
  private readonly rate: number;
  private readonly damping: number;
  constructor(rate: number, damping: number) {
    this.rate = rate;
    this.damping = damping;
  }
  update(target: number, dt: number): number {
    this.velocity += ((target - this.value) * this.rate ** 2 - 2 * this.damping * this.rate * this.velocity) * dt;
    return (this.value += this.velocity * dt);
  }
}

const UP = new THREE.Vector3(0, 1, 0);
const mouth = new THREE.Vector3();
const corner = new THREE.Vector3();
const worldUp = new THREE.Vector3();
const parentQuat = new THREE.Quaternion();
/**
 * O tyle radianów czubek dzioba jest niżej niż kącik: daleko sięga prawie płasko po tafli, tuż przy
 * piersi dziobie stromo w dół.
 */
const FLAT = -0.08;
const STEEP = -1.1;
const CALLS = 0.4; // jak często odzywa się na widok karmy
const CALM_CALL = 0.35; // głośność kwaknięcia bez powodu; przy karmie głośniej
const CALL_WIDE = 1.15; // przy kwakaniu otwiera dziób trochę szerzej niż przy jedzeniu
const CHATTER = 6; // otwarć dzioba na sekundę
/** Zakresy zgięcia przy zbieraniu: nasada szyi, jej środek, głowa (rad). */
const BENDS: [number, number][] = [[-0.3, 2.2], [-1.3, 1.5], [-2.3, 0.5]];
const POSES = 7; // tyle odległości od szyi cofniętej do wyciągniętej ma zapamiętaną pozę
const WATER = 0.027; // wysokość czubka dzioba nad taflą przy zbieraniu
const BACK_TOP = 0.23; // mniej więcej tak wysoko leży karma na grzbiecie innej kaczki
const NIBBLE = -0.03; // przy kęsie dziób zanurza się trochę, głowa zostaje nad wodą
const GRAB_HEIGHT = 0.075; // wyżej czubek nie łapie płatków
/** Pochylenie tułowia: po dalekie płatki pochyla się cały. */
const leanFor = (reach: number) => THREE.MathUtils.lerp(0.04, 0.36, THREE.MathUtils.smoothstep(reach, 0.48, NECK.far));
/** Nad cudzy grzbiet kaczka sięga samą szyją, prawie bez pochylania tułowia. */
const craneFor = (reach: number) => THREE.MathUtils.lerp(0.01, 0.06, THREE.MathUtils.smoothstep(reach, PECK_REACH.above.near, PECK_REACH.flat.far));
/** Dziobie z góry, na ile pozwala szyja: im dalej, tym mniej stromo. */
const downFor = (reach: number) => THREE.MathUtils.lerp(-0.75, -0.5, THREE.MathUtils.smoothstep(reach, PECK_REACH.above.near, PECK_REACH.above.far));
/** Przekręcenie głowy na bok przy chwytaniu płasko (rad); tyle z tego bierze na siebie szyja. */
const TWIST = 0.85;
const NECK_TWIST = 0.35;
const pitchFor = (reach: number) => THREE.MathUtils.lerp(STEEP, FLAT, THREE.MathUtils.smoothstep(reach, NECK.near, 0.53));

const turnAt = new THREE.Vector3();
const scaled = new THREE.Vector3();
const solve = new THREE.Matrix3();
const ikCols = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
const ikWant = new THREE.Vector3();
const ikTry = [0, 0, 0, 0];
const ikStep = [0, 0, 0, 0];
/** Wagi 4 stopni swobody szyi (nasada, środek, kąt głowy, skręt w bok): najpierw pracuje szyja, głowa dopina wysokość. */
const IK_WEIGHTS = [1, 1, 0.35, 1] as const;
const IK_BOUNDS: readonly [number, number][] = [[-1.2, 1.2], [-1.2, 1.2], [-0.55, 0.45], [-1.2, 1.2]];
const joint = new THREE.Vector3();
const headNow = new THREE.Quaternion();
const headAim = new THREE.Quaternion();
const rootTurn = new THREE.Quaternion();
const from = new THREE.Vector3();
const to = new THREE.Vector3();
const origin = new THREE.Vector3();
const raised = new THREE.Quaternion();
const move = new THREE.Matrix4();
const spin = new THREE.Matrix4();

/** Ciemne wnętrze otwartego dzioba i nasycenie barw. */
function darkMouth(material: THREE.Material, vivid: string): void {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('void main() {', 'attribute float inside;\nvarying float vInside;\nvoid main() {\nvInside = inside;');
    shader.fragmentShader = shader.fragmentShader.replace('void main() {', 'varying float vInside;\nvoid main() {')
      .replace('#include <map_fragment>', `#include <map_fragment>
        diffuseColor.rgb = max(mix(vec3(dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722))), diffuseColor.rgb, ${vivid}), 0.0);
        diffuseColor.rgb *= mix(vec3(1.0), vec3(0.35, 0.2, 0.16), vInside);`);
  };
  material.customProgramCacheKey = () => `rigged-${vivid}`;
}

export class DuckView {
  readonly root = new THREE.Group();
  /** Przechyły całej kaczki; oś leży na linii wody. */
  private readonly pose = new THREE.Group();
  private readonly pitch = new Sway(5.5, 0.72);
  private readonly roll = new Sway(5.5, 0.75);
  private readonly look = new Sway(6.5, 0.85);
  private readonly reach = new Sway(5.5, 0.8);
  private readonly rudder = new Sway(8, 0.8);
  private readonly bones: Record<'neck1' | 'neck2' | 'head' | 'tail', Joint>;
  private speed = 0;
  private push = 0; // wygładzone przyspieszenie, m/s²
  private free = 1; // 1 = szyja wolna, 0 = zajęta animacją (jedzenie, czyszczenie piór)
  private wag = 9; // sekundy od zatrzymania: kaczka merda wtedy ogonem
  private grazing = 0; // 0..1: na ile kaczka jest w pozie zbierania z powierzchni
  /** Zgięcia szyi i głowy przy zbieraniu: pozy dla kolejnych odległości i bieżąca korekta. */
  private readonly poses: number[][];
  /** To samo do sięgania po płatki leżące wyżej, na grzbiecie innej kaczki. */
  private readonly highPoses: { above: number[][]; flat: number[][] };
  private readonly peckGoal = [0, 0, 0];
  private twist = 0; // przekręcenie głowy na bok, ze znakiem strony
  private twistTo = 1;
  private readonly beak = new THREE.Vector3(); // kierunek dzioba w układzie głowy
  private jabbing = 0; // 0..1: na ile głowa jest przy płatku na cudzym grzbiecie
  private readonly jabAt = new THREE.Vector3(); // ten płatek w układzie kaczki
  /** Poprawka pozy, z którą czubek dzioba trafia dokładnie: nasada szyi, jej środek, kąt głowy, skręt w bok. */
  private readonly fix = [0, 0, 0, 0];
  private readonly peckFrom = [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion()];
  private readonly tipChain: THREE.Object3D[] = [];
  private swing = 0; // odchylenie szyi w bok, dobierane do celu
  private lift = 0; // poprawka wysokości dzioba
  private settled = false; // czy zgięcia są już dobrane do bieżącego sięgnięcia
  private readonly bent = [0, 0, 0]; // zgięcia w tej chwili: dochodzą do pozy płynnie
  private readonly hinge = new THREE.Object3D(); // kącik dzioba
  private voice: Voice | null = null; // trwające kwaknięcie
  private readonly jaws: { influences: number[]; at: number }[] = [];
  private sip = 0;
  /** Czy strzepywanie ma część ze skrzydłami; warsztat (lab.html) włącza ją u siebie. */
  static wings = WINGS;
  private shaking = 0; // 0..1: siła otrzepywania (tułowiem albo skrzydłami) w tej chwili
  private steady = 0; // 0..1: na ile głowa trzyma się własnej, spokojnej drogi zamiast iść za tułowiem
  private readonly headTurn = new THREE.Quaternion(); // ta droga, w układzie kaczki
  private readonly headPlace = new THREE.Vector3();
  private readonly coast = { x: 0, z: 0 }; // m/s: swobodne odpływanie w tył po machaniu
  private joltPitch = 0; // rad: o tyle odrzut odchyla teraz tułów
  private jolt = 0; // odrzut tułowia po zamachu skrzydeł, -1..1
  private headShake = Infinity; // s od początku otrząsania się
  private drip = 0; // s do następnego kręgu od otrzepywania
  /** Kopie siatek rysowane pod wodą: nie mogą trafić do odbicia. */
  readonly sunken: THREE.Object3D[] = [];
  private readonly legs: { hip: Joint; foot: Joint }[] = [];
  /** Staw skokowy i palce: ma je tylko model z dodatkowymi stawami (Duck Anatomy). */
  private readonly toes: { ankle: Joint; joints: Joint[] }[] = [];
  /** Zwisające płetwy: kąt pod poziomem (rad), jego prędkość oraz położenie, prędkość i przyspieszenie stawu. */
  private readonly webs = [0, 1].map(() => ({ angle: Math.PI / 2, speed: 0, at: new THREE.Vector3(), pace: new THREE.Vector3(), jerk: new THREE.Vector3() }));
  private readonly tip = new THREE.Object3D();
  private phase = Math.random() * Math.PI * 2;
  private effort = 0;
  private bob = 0; // wysunięcie szyi w rytm nóg przy szybkim płynięciu (rad)
  private readonly pushed = [false, false];
  /** Płetwy, które w tej klatce zaczęły odpychać wodę, i z jaką siłą. */
  readonly kicks: Kick[] = [];
  private readonly wash: WingWash | null;
  private readonly mixer: THREE.AnimationMixer;
  private readonly actions = {} as Record<AnimationName, THREE.AnimationAction> & Partial<Record<IdleName, THREE.AnimationAction>>;
  private current: THREE.AnimationAction;
  /** Kształt grzbietu dla płatków; liczony raz. */
  private readonly back: Back;
  private readonly outline: Outline;
  private readonly headAt = { x: 0, y: 0, z: 0 };
  private readonly wings: Wings | null = null;
  private readonly rigged: boolean;
  private readonly trunk: THREE.Object3D | null; // kość tułowia modelu, który sam się wynurza
  /** 0..1: na ile namalowane lusterko na boku jest teraz schowane. */
  private readonly bare = { value: 0 };
  /** Płaty złożonych skrzydeł: te same trójkąty co na tułowiu, unoszone przy rozkładaniu. */
  private readonly covers: { mesh: THREE.SkinnedMesh; side: number; local: THREE.Matrix4; lift: { value: THREE.Matrix4 } }[] = [];
  private readonly pivot = new THREE.Vector3(); // bark w jednostkach modelu (lewy; prawy ma ujemne x)
  private coverWarm = 2;
  /** Siatki z ruchomymi skrzydłami i ich lżejsze zamienniki na czas, gdy skrzydła są złożone. */
  private readonly calms: { calm: Calm; influences: number[]; full: THREE.Object3D[]; light: THREE.Object3D[] }[] = [];
  private calmWarm = 2;
  private state: DuckState = 'swim';
  private idleIn: number;
  private other: 'L' | 'R' | null = null; // druga strona do wyczyszczenia zaraz po pierwszej
  private choice = new IdleChoice();
  private character: Character | null = null;
  private wish: IdleName | RiggedIdle | null = null; // ruch, na który czeka, bo inna kaczka właśnie taki zaczęła
  private static readonly turns = new Turns();
  private static readonly now = () => performance.now() / 1000;
  private rise: Rise | null = null; // trwające podrywanie się
  private lastSide: 'L' | 'R' = Math.random() < 0.5 ? 'L' : 'R';
  private hold = 0; // s przytrzymania rozprostowanego skrzydła
  private lastBeats: Beats | null = null;
  private thenBack = false; // po nim dziobie plecy

  private constructor(model: THREE.Object3D, clips: THREE.AnimationClip[], wings: WingSet | null, back: THREE.Texture | null, config: ModelConfig, look: DuckLook) {
    this.rigged = config.rigged ?? false;
    model.scale.setScalar(config.scale * look.size);
    model.traverse((o) => {
      // Siatka ze szkieletem ma sferę z pozy spoczynkowej, więc nurkowanie mogłoby ją „zgubić”.
      o.frustumCulled = false;
      if (o instanceof THREE.Mesh) {
        o.material = (o.material as THREE.MeshStandardMaterial).clone();
        o.material.color.multiply(new THREE.Color(...look.tint));
        const vivid = (look.vivid ?? 1).toFixed(2);
        if (config.rigged) {
          darkMouth(o.material as THREE.Material, vivid);
          return;
        }
        // Skrzydła w powietrzu: samica dostaje grzbiet ze zdjęcia, kaczor na razie szarobrązowy bok z rysunkiem.
        const feathers = back
          ? 'diffuseColor.rgb = mix(diffuseColor.rgb, texture2D(uBack, vBackUv).rgb * vec3(1.05, 0.95, 0.86), vBack);'
          : `float grain = clamp(dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)) / 0.12, 0.7, 1.3);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.18, 0.15) * grain, uBare * vFolded);`;
        (o.material as THREE.Material).onBeforeCompile = (shader) => {
          shader.uniforms.uBare = this.bare;
          shader.uniforms.uBack = { value: back };
          shader.vertexShader = shader.vertexShader.replace('void main() {', `attribute float inside;
            attribute float folded;
            attribute vec3 openShift;
            attribute vec3 openNormal;
            attribute float openWeight;
            attribute vec2 backUv;
            varying float vInside;
            varying float vFolded;
            varying float vBack;
            varying vec2 vBackUv;
            uniform float uBare;
            void main() {
            vInside = inside;
            vFolded = folded;
            vBack = uBare * smoothstep(0.15, 0.5, openWeight);
            vBackUv = backUv;`)
            .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal = normalize(mix(objectNormal, openNormal, uBare * openWeight));')
            .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed += openShift * uBare;');
          // Wnętrze otwartego dzioba jest ciemne.
          shader.fragmentShader = shader.fragmentShader.replace('void main() {', 'varying float vInside;\nvarying float vFolded;\nvarying float vBack;\nvarying vec2 vBackUv;\nuniform float uBare;\nuniform sampler2D uBack;\nvoid main() {').replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.95, vBack);')
            .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor *= 1.0 - vBack;')
            .replace('#include <map_fragment>', `#include <map_fragment>
            ${feathers}
            diffuseColor.rgb = max(mix(vec3(dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722))), diffuseColor.rgb, ${vivid}), 0.0);
            diffuseColor.rgb *= mix(vec3(1.0), vec3(0.35, 0.2, 0.16), vInside);`);
        };
        (o.material as THREE.Material).customProgramCacheKey = () => `vivid-${vivid}-${config.plumage}`;
      }
    });
    this.pose.add(model);
    this.root.add(this.pose);
    const skins: THREE.SkinnedMesh[] = [];
    model.traverse((o) => { if (o instanceof THREE.SkinnedMesh) skins.push(o); });
    for (const skin of skins) {
      const copy = underwater(skin, (look.vivid ?? 1).toFixed(2));
      if (skin.morphTargetInfluences) {
        copy.morphTargetInfluences = skin.morphTargetInfluences;
        const at = skin.geometry.userData.jaw as number | undefined;
        if (at !== undefined) this.jaws.push({ influences: skin.morphTargetInfluences, at });
      }
      skin.parent!.add(copy);
      this.sunken.push(copy);
      const calm = skin.geometry.userData.calm as Calm | undefined;
      if (!calm) continue;
      const light = [calmTwin(skin, calm), calmTwin(copy, calm)] as const;
      const jaw = light[0].morphTargetInfluences;
      if (jaw) {
        light[1].morphTargetInfluences = jaw;
        this.jaws.push({ influences: jaw, at: 0 });
      }
      skin.parent!.add(...light);
      this.sunken.push(light[1]);
      this.calms.push({ calm, influences: skin.morphTargetInfluences!, full: [skin, copy], light: [...light] });
    }
    const joint = (name: string): Joint => {
      const bone = model.getObjectByName(name);
      if (!bone) throw new Error(`brak kości ${name} w ${config.url}`);
      return { bone, rest: bone.quaternion.clone() };
    };
    this.trunk = this.rigged ? joint('body').bone : null;
    this.wash = this.rigged ? new WingWash(model) : null;
    this.bones = { neck1: joint('neck1'), neck2: joint('neck2'), head: joint('head'), tail: joint('tail') };
    for (const side of ['L', 'R']) this.legs.push({ hip: joint(`leg${side}`), foot: joint(`foot${side}`) });
    if (model.getObjectByName('skokL')) {
      for (const side of ['L', 'R']) {
        this.toes.push({ ankle: joint(`skok${side}`), joints: ['II', 'III', 'IV'].flatMap((t) => [joint(`palec${t}1${side}`), joint(`palec${t}2${side}`)]) });
      }
    }
    this.attachTip(model, skins[0]!);
    for (let o: THREE.Object3D | null = this.tip; o && o !== this.root; o = o.parent) this.tipChain.unshift(o);
    const [z, y] = config.mouth[0]!;
    this.root.updateMatrixWorld(true);
    const head = model.getObjectByName('head')!;
    this.hinge.position.copy(head.worldToLocal(model.localToWorld(new THREE.Vector3(0, y, z))));
    head.add(this.hinge);
    this.poses = this.findPoses(WATER, NECK, leanFor, pitchFor);
    this.highPoses = {
      above: this.findPoses(BACK_TOP, PECK_REACH.above, craneFor, downFor, true),
      flat: this.findPoses(BACK_TOP, PECK_REACH.flat, craneFor, () => -0.06, true),
    };
    this.root.updateMatrixWorld(true);
    this.beak.copy(head.worldToLocal(this.tip.getWorldPosition(new THREE.Vector3()))).sub(this.hinge.position).normalize();
    this.idleIn = 2 + Math.random() * 12;
    this.mixer = new THREE.AnimationMixer(model);
    for (const name of [...ANIMATIONS, ...(config.rigged ? RIGGED_CLIPS : [])]) {
      const clip = THREE.AnimationClip.findByName(clips, name in config.animations ? config.animations[name as AnimationName] : name);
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
    this.mixer.update(0);
    this.back = backOf(this.root, skins);
    this.outline = waterlineOf(this.root, skins);
    this.mixer.addEventListener('finished', ({ action }) => {
      if (action === this.current) this.play('swim'); // dogasająca poprzednia nie przerywa nowej
    });
    if (!wings) {
      this.idleIn = 3 + Math.random() * 3;
      return;
    }
    // Bark: z boku tułowia, trochę przed środkiem i wysoko.
    const trunk = trunkOf(this.root, skins);
    const shoulder = new THREE.Vector3(0, 0, 0.1);
    for (let i = 0; i < trunk.length; i += 3) {
      if (Math.abs(trunk[i + 2]! - shoulder.z) > 0.08) continue;
      shoulder.x = Math.max(shoulder.x, Math.abs(trunk[i]!));
      shoulder.y = Math.max(shoulder.y, trunk[i + 1]!);
    }
    shoulder.x *= 0.5;
    shoulder.y *= 0.72;
    this.wings = new Wings(wings, config.plumage, look.size, shoulder, back);
    this.pose.add(this.wings.root);
    this.pivot.copy(shoulder).divideScalar(config.scale * look.size);
    for (const skin of skins) this.addCovers(model, skin);
  }

  /** Płaty skrzydeł na tym samym szkielecie co tułów; widać je tylko w czasie rozkładania i składania. */
  private addCovers(model: THREE.Object3D, skin: THREE.SkinnedMesh): void {
    const covers = skin.geometry.userData.covers as Covers;
    model.updateMatrixWorld(true);
    const local = model.matrixWorld.clone().invert().multiply(skin.matrixWorld);
    covers.sides.forEach((geometry, i) => {
      const lift = { value: new THREE.Matrix4() };
      const source = skin.material as THREE.MeshStandardMaterial;
      const material = source.clone();
      material.side = THREE.DoubleSide;
      const look = source.onBeforeCompile;
      material.onBeforeCompile = (shader, renderer) => {
        look.call(material, shader, renderer);
        shader.uniforms.uBare = { value: 0 }; // płat zachowuje swoje pióra
        shader.uniforms.uLift = lift;
        shader.vertexShader = shader.vertexShader.replace('void main() {', 'uniform mat4 uLift;\nvoid main() {')
          .replace('#include <skinning_vertex>', '#include <skinning_vertex>\ntransformed = (uLift * vec4(transformed, 1.0)).xyz;');
      };
      material.customProgramCacheKey = () => `cover-${source.customProgramCacheKey()}`;
      const mesh = new THREE.SkinnedMesh(geometry, material);
      mesh.position.copy(skin.position);
      mesh.quaternion.copy(skin.quaternion);
      mesh.scale.copy(skin.scale);
      mesh.bind(skin.skeleton, skin.bindMatrix);
      mesh.frustumCulled = false;
      skin.parent!.add(mesh);
      this.covers.push({ mesh, side: i, local, lift });
    });
  }

  /** `open` 0..1: płat idzie za ramieniem i chowa się w barku, gdy spod niego wysunie się pełne skrzydło. */
  private liftCovers(open: number): void {
    const left = 1 - THREE.MathUtils.smoothstep(open, 0.06, 0.24);
    // Dwie pierwsze klatki rysują płaty w punkcie, żeby shader nie przyciął przy pierwszym machnięciu.
    const warming = this.coverWarm > 0;
    if (warming) this.coverWarm--;
    for (const { mesh, side, local, lift } of this.covers) {
      mesh.visible = warming || (open > 0.001 && left > 0);
      if (!mesh.visible) continue;
      const at = turnAt.copy(this.pivot);
      const out = side === 0 ? 1 : -1;
      at.x *= out;
      const size = warming && open <= 0.001 ? 0 : left;
      lift.value.copy(local).invert()
        .multiply(move.makeTranslation(at.x, at.y, at.z))
        // Tylko część obrotu ramienia: pełny wystawiałby z boku postrzępione rogi płata.
        .multiply(spin.compose(origin, raised.identity().slerp(this.wings!.lift[side]!, 0.22), scaled.setScalar(size)))
        .multiply(move.makeTranslation(-at.x, -at.y, -at.z))
        .multiply(local);
    }
  }

  /** Pełne siatki tylko wtedy, gdy skrzydła się ruszają. */
  private calmWings(): void {
    // Dwie pierwsze klatki rysują obie wersje, żeby shader nie przyciął przy pierwszym machnięciu.
    const warming = this.calmWarm > 0;
    if (warming) this.calmWarm--;
    for (const { calm, influences, full, light } of this.calms) {
      const still = isCalm(calm, influences);
      for (const o of full) o.visible = warming || !still;
      for (const o of light) o.visible = warming || still;
    }
  }

  /** Wczytuje model raz i zwraca fabrykę kaczek o różnym wyglądzie. */
  static async load(config: ModelConfig): Promise<(look: DuckLook) => DuckView> {
    const [gltf, wings, back] = await Promise.all([
      new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(config.url), config.rigged ? null : loadWings(),
      config.plumage === 'hen' && !config.rigged ? new THREE.TextureLoader().loadAsync('assets/back.webp') : null,
    ]);
    if (back) {
      back.flipY = false;
      back.colorSpace = THREE.SRGBColorSpace;
    }
    soften(THREE.AnimationClip.findByName(gltf.animations, config.animations.shake)!, GENTLE);
    gltf.scene.updateMatrixWorld(true);
    // Raz na model: kopie kaczek dzielą siatkę.
    gltf.scene.traverse((o) => {
      if (!(o instanceof THREE.SkinnedMesh)) return;
      // Skrzydła ruchomego modelu to osobna siatka, bez głowy i dzioba.
      if (!config.rigged || o.name === 'cialo') openableBill(o, config.mouth);
      if (!config.rigged) splitFolded(o, config.plumage);
      else if (o.morphTargetInfluences) o.geometry.userData.calm = calmed(o.geometry, o.morphTargetInfluences);
    });
    return (look) => new DuckView(clone(gltf.scene), gltf.animations, wings, back, config, look);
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

  /**
   * Sprawdza raz, przy wczytaniu, co potrafi ta kaczka: dla kilku odległości szuka zgięć szyi i głowy, przy
   * których czubek dzioba jest tam i przy tafli, pod właściwym kątem. Sąsiednie pozy są do siebie podobne,
   * więc przejścia między nimi są płynne.
   */
  private findPoses(height: number, range: { near: number; far: number }, tilt: (reach: number) => number, slant: (reach: number) => number, high = false): number[][] {
    const chain = [this.bones.neck1, this.bones.neck2, this.bones.head];
    const poses: number[][] = [];
    const bounds: [number, number][] = high ? [[-0.3, 0.85], [-0.4, 1.5], [-1.4, 0.5]] : BENDS;
    // Od najdalszej, bo tam szyja jest wyprostowana i dziób płaski; bliższe pozy wychodzą z niej płynnie.
    let previous = high ? [0.4, 0.2, -0.6] : [1.2, 0, -1.6];
    for (let n = POSES - 1; n >= 0; n--) {
      const reach = THREE.MathUtils.lerp(range.near, range.far, n / (POSES - 1));
      // Tuż przed piersią przy wodzie to inny ruch: szyja cofnięta, dziób w dół.
      if (!high && n === 1) previous = [0.1, 1.3, -0.5];
      this.pose.rotation.x = tilt(reach);
      this.root.updateMatrixWorld(true);
      const cost = (angles: number[]) => {
        chain.forEach((joint, i) => bend(joint, angles[i]!));
        chain[0]!.bone.updateWorldMatrix(false, true);
        this.tip.getWorldPosition(mouth);
        this.hinge.getWorldPosition(corner);
        const pitch = Math.atan2(mouth.y - corner.y, mouth.z - corner.z);
        const far = angles.reduce((sum, a, i) => sum + (a - previous[i]!) ** 2, 0);
        return (mouth.z - reach) ** 2 + (2 * (mouth.y - height)) ** 2 + (0.11 * (pitch - slant(reach))) ** 2 + 0.002 * far;
      };
      let best = previous;
      let least = cost(best);
      // Najpierw cała siatka, potem coraz drobniej wokół najlepszego.
      let spacing = 0.3;
      let middle = bounds.map(([low, highEnd]) => (low + highEnd) / 2);
      let spans = bounds.map(([low, highEnd]) => Math.ceil((highEnd - low) / 2 / spacing));
      for (let round = 0; round < 4; round++) {
        for (let i = -spans[0]!; i <= spans[0]!; i++) for (let j = -spans[1]!; j <= spans[1]!; j++) for (let k = -spans[2]!; k <= spans[2]!; k++) {
          const angles = [i, j, k].map((v, at) => THREE.MathUtils.clamp(middle[at]! + v * spacing, ...bounds[at]!));
          const c = cost(angles);
          if (c < least) [best, least] = [angles, c];
        }
        middle = best;
        spacing /= 3;
        spans = [2, 2, 2];
      }
      poses.unshift(best);
      previous = best;
    }
    for (const joint of chain) joint.bone.quaternion.copy(joint.rest);
    this.pose.rotation.x = 0;
    return poses;
  }

  /**
   * Ruch ciała przy manewrach, dokładany do animacji: przy ruszaniu dziób idzie w górę i szyja w przód,
   * przy hamowaniu odwrotnie; w skręcie kaczka się przechyla, patrzy tam, dokąd skręca, i steruje ogonem.
   * Głowa zostaje przy tym prosto, jak u ptaków. Po zatrzymaniu kaczka merda ogonem.
   */
  private maneuver(speed: number, spin: number, dt: number): void {
    if (dt <= 0) return;
    const clamp = THREE.MathUtils.clamp;
    this.push += (clamp((speed - this.speed) / dt, -2.2, 2.2) - this.push) * Math.min(1, dt * 8);
    if (this.speed >= 0.06 && speed < 0.06) this.wag = 0;
    this.speed = speed;
    this.wag += dt;
    const busy = this.current !== this.actions.swim;
    this.free += (((busy ? 0 : 1) * (1 - this.jabbing) * (1 - this.grazing)) - this.free) * Math.min(1, dt * 8);

    const pitch = this.pitch.update(clamp(-this.push * 0.065 - speed * 0.045, -0.11, 0.1), dt);
    const roll = this.roll.update(clamp(-spin * 0.055, -0.11, 0.11), dt);
    this.pose.rotation.set(pitch, 0, roll);

    const look = this.look.update(clamp(spin * 0.3, -0.55, 0.55), dt) * this.free;
    // Szyja wysuwa się z prędkością i lekko pracuje w rytm odepchnięć.
    const stroke = Math.sin(this.phase * 2) * 0.03 * this.effort;
    // W zrywie głowa pracuje jak u perkozów i nurów: gdy nogi się odpychają, szyja szybko ją wysuwa, a gdy wracają,
    // głowa prawie stoi w miejscu i to ciało ją dogania (Clifton i Biewener 2018).
    const hurry = THREE.MathUtils.smoothstep(speed, 0.5, 0.75);
    const beat = (this.phase / (Math.PI * 2)) % 1;
    const thrust = beat < THRUST ? THREE.MathUtils.smoothstep(beat, 0, THRUST) : 1 - (beat - THRUST) / (1 - THRUST);
    this.bob += ((thrust - 0.5) * BOB * hurry - this.bob) * Math.min(1, dt * 22);
    const reach = (this.reach.update(clamp(speed * 0.2 + this.push * 0.1, -0.14, 0.32), dt) + stroke * (1 - hurry) + this.bob) * this.free;
    // Ciało równoważy ruch głowy: gdy ta idzie w przód, pierś minimalnie się unosi.
    this.pose.rotation.x -= this.bob * 0.09 * this.free;
    const wag = Math.sin(this.wag * 24) * 0.22 * Math.exp(-this.wag * 3);
    const tail = this.rudder.update(clamp(-spin * 0.15, -0.32, 0.32), dt) + wag;
    const add = (joint: Joint, axis: THREE.Vector3, angle: number) => joint.bone.quaternion.multiply(turn.setFromAxisAngle(axis, angle));
    const { neck1, neck2, head, tail: rump } = this.bones;
    add(neck1, UP, look * 0.25);
    add(neck1, SIDE, reach);
    add(neck2, UP, look * 0.35);
    add(neck2, SIDE, -reach * 0.35);
    add(head, UP, look * 0.4);
    add(head, SIDE, -reach * 0.65 - pitch * this.free);
    add(head, FORWARD, -roll * this.free);
    add(rump, UP, tail);
    add(rump, SIDE, clamp(this.push * 0.12, -0.2, 0.1));
  }

  /** Wiosłowanie na przemian: im szybciej płynie, tym częściej i szerzej; w skręcie mocniej nogą zewnętrzną. */
  private paddle(speed: number, spin: number, dt: number): void {
    // Wynurzona kaczka wiosłuje już tylko lekko: unoszą ją skrzydła, a nogi zwisają.
    const rear = this.trunk ? Math.max(0, -2 * Math.atan2(this.trunk.quaternion.x, this.trunk.quaternion.w)) : 0;
    this.effort += (Math.min(1, speed / 0.6 + Math.abs(spin) * 0.3 + 0.4 * rear) - this.effort) * Math.min(1, dt * 5);
    this.phase += dt * Math.PI * 2 * (0.45 + 1.5 * this.effort + 0.35 * THREE.MathUtils.smoothstep(speed, 0.5, 0.75));
    // Pływanie, nie chód: nogi pracują za środkiem ciała, odepchnięcie jest krótkie, powrót długi i miękki.
    // Biodro i udo rusza się mało, większość pracy robi staw skokowy. W miejscu kaczka podkurcza nogi
    // pod brzuch i tylko czasem leniwie poprawia się jedną z nich.
    const go = this.effort;
    // W pionie pod biodrami jest kuper, więc nogi wychodzą z przodu brzucha i schodzą do wody przed nim:
    // nad taflą widać krótki odcinek skoku, a płetwy zwisają luźno ze stawów.
    const stand = THREE.MathUtils.smoothstep(rear, 0.1, 0.6);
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
      const outer = THREE.MathUtils.clamp(1 + (i ? 1 : -1) * spin * 0.35, 0.35, 1.25); // skręt w lewo pcha prawa noga
      const work = Math.max(Math.min(1, go * outer), idle);
      const swing = THREE.MathUtils.lerp(THREE.MathUtils.lerp(1.1, 0.25 + 0.55 * back, work), Math.max(0.2, rear - 0.7) + 0.12 * back, stand); // dodatni kąt: stopa z tyłu
      bend(hip, swing);
      // Na boki przy odepchnięciu.
      hip.bone.quaternion.multiply(turn.setFromAxisAngle(FORWARD, (i ? -1 : 1) * 0.3 * power * work));
      hip.bone.scale.y = THREE.MathUtils.lerp(THREE.MathUtils.lerp(0.45, 1 - 0.35 * fold, work), 1, stand); // podkurczona
      // Płetwa: przy odepchnięciu zagarnia od przodu do tyłu, wraca wleczona palcami w tył.
      const stroke = pushing ? THREE.MathUtils.lerp(0.7, 2.3, ease) : THREE.MathUtils.lerp(2.3, 2.8, fold) - 1.6 * t ** 3;
      const hang = this.dangle(i, foot.bone, dt) - TOES + rear;
      // Przy powrocie nogi staw skokowy lekko się ugina, a palce podwijają; stopa nadrabia kąt stawu.
      const tuck = fold * work * (1 - stand);
      const own = this.toes[i];
      if (own) {
        bend(own.ankle, 0.25 * tuck);
        for (const toe of own.joints) bend(toe, 0.45 * tuck);
      }
      bend(foot, THREE.MathUtils.lerp(THREE.MathUtils.lerp(2.8, stroke, work), hang, stand) - swing - (own ? 0.25 * tuck : 0));
      // Luźna płetwa jest trochę złożona.
      foot.bone.scale.x = THREE.MathUtils.lerp(0.35 + 0.75 * Math.min(1, power * 1.5) * work, 0.7, stand);
      // Wysoko wyniesiona kaczka prostuje nogi, żeby stopy zostały w wodzie.
      if (stand === 1) {
        const top = hip.bone.getWorldPosition(joint).y;
        const low = foot.bone.getWorldPosition(joint).y;
        if (low > 0 && top > low) hip.bone.scale.y = Math.min(1.25, top / (top - low));
      }
      // Środek odepchnięcia: tu płetwa rusza wodę najmocniej.
      const kicking = pushing && t > 0.4;
      if (kicking && !this.pushed[i] && work > 0.15) {
        // Tylko w miejscu: krąg zostaje tam, gdzie powstał, więc za płynącą kaczką rozchodziłby się obok
        // niej. Gdy płynie, wodę porusza sam kadłub.
        const strength = (0.12 + 0.35 * work) * (1 - Math.min(1, speed / 0.25)) ** 2;
        if (strength > 0.03) this.kicks.push({ at: foot.bone.getWorldPosition(new THREE.Vector3()), strength });
      }
      this.pushed[i] = kicking;
    });
  }

  /**
   * Luźna płetwa jak wahadło w stawie skokowym: ciężar ciągnie palce w dół, a gdy noga rusza albo hamuje,
   * zostają w tyle, przelatują i się uspokajają. Zwraca, jak nisko pod poziomem celują palce (rad; pi/2 = prosto w dół).
   */
  private dangle(i: number, foot: THREE.Object3D, dt: number): number {
    const web = this.webs[i]!;
    foot.getWorldPosition(joint);
    if (dt <= 0) return web.angle;
    const smooth = Math.min(1, dt * 14);
    // Prędkość i przyspieszenie stawu, wygładzone; skok (nowe miejsce kaczki) się nie liczy.
    const jump = web.at.distanceToSquared(joint) > 0.04;
    for (const axis of ['x', 'y', 'z'] as const) {
      const pace = jump ? 0 : (joint[axis] - web.at[axis]) / dt;
      const was = web.pace[axis];
      web.pace[axis] += (pace - was) * smooth;
      web.jerk[axis] += ((web.pace[axis] - was) / dt - web.jerk[axis]) * smooth;
    }
    web.at.copy(joint);
    const { x, z } = FORWARD_NOW.set(0, 0, 1).applyQuaternion(this.root.quaternion);
    const ahead = web.jerk.x * x + web.jerk.z * z + WATER_DRAG * (web.pace.x * x + web.pace.z * z);
    const down = 9.8 + web.jerk.y + WATER_DRAG * web.pace.y;
    const rest = THREE.MathUtils.clamp(Math.atan2(Math.max(2, down), -ahead), 0.9, 2.3);
    // Krótkie kroki: przy wolnych klatkach sprężyna się nie rozbuja.
    for (let left = Math.min(dt, 0.1); left > 0; left -= 0.01) {
      const step = Math.min(left, 0.01);
      web.speed += (SWAY * SWAY * (rest - web.angle) - 2 * 0.3 * SWAY * web.speed) * step;
      web.angle += web.speed * step;
    }
    return web.angle;
  }

  /**
   * Zbieranie z powierzchni jak u krzyżówki: szyja wyciągnięta nisko, dziób płasko na wodzie przeczesuje
   * ją na boki, szybko otwierając i zamykając, ogon się kołysze.
   */
  private graze(brain: DuckBrain, dt: number): void {
    const skimming = brain.state === 'skim';
    const eating = brain.state === 'eat';
    // Kęs ma własny, miękki przebieg z gry; tu tylko płynne przejście z innej pozy.
    this.grazing += ((skimming ? 1 : brain.dab) - this.grazing) * Math.min(1, dt * (eating ? 16 : 7));
    this.sip += dt;
    // Dziobanie kępki też otwiera dziób, w chwili gdy sięga po karmę.
    const biting = eating ? THREE.MathUtils.smoothstep(brain.dab, 0.4, 0.95) * 0.7 : 0;
    // Nie zawsze tak samo szeroko.
    const wide = 0.7 + 0.3 * Math.sin(this.sip * 8.3 + this.phase);
    // Przy zbieraniu dziób kłapie w tym samym rytmie, w którym gra łapie płatki.
    const gape = skimming ? brain.gape * wide : (eating ? biting : this.grazing) * wide * (0.5 - 0.5 * Math.cos(this.sip * Math.PI * 2 * CHATTER));
    // Głos ma pierwszeństwo przed kłapaniem, ale nie z dziobem w wodzie.
    const call = this.voice?.update(dt) ?? null;
    if (call === null) this.voice = null;
    const open = call === null || skimming || eating ? gape : call * CALL_WIDE;
    for (const { influences, at } of this.jaws) influences[at] = open > 0.02 ? open : 0;
    if (this.grazing < 0.01) {
      this.swing = this.lift = 0;
      this.settled = false;
      return;
    }
    const k = this.grazing;
    const { neck1, neck2, head, tail } = this.bones;
    const add = (joint: Joint, axis: THREE.Vector3, angle: number) => joint.bone.quaternion.multiply(turn.setFromAxisAngle(axis, angle));
    const sweep = this.swing * k;
    this.pose.rotation.x += leanFor(brain.reach) * k;
    // Zgięcia z zapamiętanych póz, płynnie według odległości do płatka.
    const at = THREE.MathUtils.clamp((brain.reach - NECK.near) / (NECK.far - NECK.near), 0, 1) * (POSES - 1);
    const low = Math.min(POSES - 2, Math.floor(at));
    for (let i = 0; i < 3; i++) {
      const goal = THREE.MathUtils.lerp(this.poses[low]![i]!, this.poses[low + 1]![i]!, at - low);
      // Na początku ruchu poza jest od razu właściwa: płynność daje samo opuszczanie głowy.
      this.bent[i]! += (goal - this.bent[i]!) * (this.settled ? Math.min(1, dt * 9) : 1);
    }
    this.settled = true;
    const turnBy = (joint: Joint, angle: number) => joint.bone.quaternion.multiply(turn.setFromAxisAngle(SIDE, angle * k));
    turnBy(neck1, this.bent[0]! + this.lift);
    turnBy(neck2, this.bent[1]!);
    // Kąt dzioba gra delikatnie w rytm przeczesywania.
    turnBy(head, this.bent[2]! + (eating ? 0.035 : 0.055) * Math.sin(this.sip * 6.5));
    // Przeczesywanie na boki wokół pionu świata, żeby pochylona szyja nie przekręcała głowy i dzioba wokół ich osi.
    if (Math.abs(sweep) > 0.0005) {
      this.root.updateMatrixWorld(true);
      const yawWorld = (joint: Joint, angle: number) => {
        joint.bone.parent!.getWorldQuaternion(parentQuat).invert();
        worldUp.copy(UP).applyQuaternion(parentQuat);
        joint.bone.quaternion.premultiply(turn.setFromAxisAngle(worldUp, angle));
        joint.bone.updateMatrixWorld(true);
      };
      yawWorld(neck1, sweep * 0.5);
      yawWorld(neck2, sweep * 0.3);
      yawWorld(head, sweep * 0.2);
    }
    // Tylko subtelne, wolne kołysanie głową wokół osi dzioba (bez częstego i mocnego kręcenia).
    add(head, FORWARD, Math.sin(this.sip * 2.8 + this.phase) * (eating ? 0.012 : 0.024) * k);
    add(tail, UP, Math.sin(this.sip * 8.5) * 0.09 * k);
    if (!skimming && !eating) return;
    // Sprawdzenie, gdzie czubek naprawdę trafił, i drobna poprawka w bok i w pionie.
    this.root.updateMatrixWorld(true);
    this.tip.getWorldPosition(mouth);
    brain.bill = { x: mouth.x, z: mouth.z, wet: mouth.y < GRAB_HEIGHT };
    const aside = (mouth.x - brain.position.x) * Math.cos(brain.heading) - (mouth.z - brain.position.z) * Math.sin(brain.heading);
    // Poprawka dopiero przy tafli: liczona już w drodze w dół wpychała cały dziób pod wodę.
    if (k < 0.85) return;
    const level = eating ? NIBBLE : WATER;
    this.swing = THREE.MathUtils.clamp(this.swing + (brain.side - aside) * Math.min(1, dt * 9) * 3, -1.2, 1.2);
    this.lift = THREE.MathUtils.clamp(this.lift + (mouth.y - level) * Math.min(1, dt * 9) * 1.5, -0.35, 0.35);
  }

  /**
   * Dziobnięcie w płatek na cudzym grzbiecie. Poza jest liczona od nowa w każdej klatce tak, żeby czubek dzioba
   * trafiał dokładnie w cel; ruch to przejście od zwykłej postawy do niej.
   */
  private peck(brain: DuckBrain, dt: number): void {
    const wanted = brain.jab ? brain.poise : 0;
    const idle = this.jabbing === 0;
    this.jabbing += THREE.MathUtils.clamp(wanted - this.jabbing, -9 * dt, 12 * dt);
    if (this.jabbing < 0.004 && !brain.jab) {
      this.jabbing = 0;
      this.fix.fill(0);
      return;
    }
    this.root.updateMatrixWorld(true);
    const pecking = brain.state === 'peck';
    const range = PECK_REACH[brain.flat ? 'flat' : 'above'];
    if (brain.jab) {
      this.root.worldToLocal(ikWant.set(brain.jab.x, brain.jab.y, brain.jab.z));
      // W podejściu cel zostaje pewnie w środku zasięgu (bez szarpania na granicy); przy dziobnięciu idzie dokładnie w płatek.
      const maxFar = pecking ? range.far : range.far - 0.015;
      const maxSide = pecking ? 0.32 : 0.22;
      const far = THREE.MathUtils.clamp(Math.hypot(ikWant.x, ikWant.z), pecking ? range.near - 0.01 : range.near, maxFar);
      const aside = THREE.MathUtils.clamp(Math.atan2(ikWant.x, ikWant.z), -maxSide, maxSide);
      ikWant.set(Math.sin(aside) * far, ikWant.y + (brain.flat ? 0.005 : 0), Math.cos(aside) * far);
      if (idle || pecking) this.jabAt.copy(ikWant);
      else this.jabAt.lerp(ikWant, Math.min(1, dt * 12));
    }
    if (idle) this.twistTo = Math.random() < 0.5 ? -TWIST : TWIST;
    this.twist += ((brain.flat ? this.twistTo : 0) - this.twist) * (idle ? 1 : Math.min(1, dt * 14));
    if (pecking) for (const { influences, at } of this.jaws) influences[at] = brain.gape;

    const { neck1, neck2, head } = this.bones;
    const chain = [neck1, neck2, head];
    const from = this.peckFrom;
    for (let i = 0; i < 3; i++) from[i]!.copy(chain[i]!.bone.quaternion);
    const lean = this.pose.rotation.x;
    const reach = Math.hypot(this.jabAt.x, this.jabAt.z);
    const at = THREE.MathUtils.clamp((reach - range.near) / (range.far - range.near), 0, 1) * (POSES - 1);
    const low = Math.min(POSES - 2, Math.floor(at));
    const poses = this.highPoses[brain.flat ? 'flat' : 'above'];
    const goal = this.peckGoal;
    for (let i = 0; i < 3; i++) goal[i]! += (THREE.MathUtils.lerp(poses[low]![i]!, poses[low + 1]![i]!, at - low) - goal[i]!) * (idle ? 1 : Math.min(1, dt * 14));
    const along = scaled.copy(head.bone.position).normalize(); // oś środka szyi
    const fix = this.fix;
    const pose = (k: number) => {
      this.pose.rotation.x = lean + craneFor(reach) * k;
      const bends = [goal[0]! + fix[0]!, goal[1]! + fix[1]!, goal[2]! - fix[0]! - fix[1]! + fix[2]!];
      chain.forEach(({ bone }, i) => bone.quaternion.copy(from[i]!)
        .multiply(turn.setFromAxisAngle(UP, fix[3]! * [0.45, 0.3, 0.25][i]! * k))
        .multiply(turn.setFromAxisAngle(SIDE, bends[i]! * k)));
      if (Math.abs(this.twist) < 0.001) return;
      // Głowa obraca się wokół dzioba; część skrętu rozkłada się na szyję, bez zmiany kierunku dzioba.
      const share = this.twist * NECK_TWIST * k;
      neck2.bone.quaternion.multiply(turn.setFromAxisAngle(along, share));
      head.bone.quaternion.premultiply(turn.setFromAxisAngle(along, -share)).multiply(turn.setFromAxisAngle(this.beak, this.twist * k));
    };
    // Aktualizacja tylko łańcucha szyi (zamiast całej siatki kaczki), żeby dziobanie nie przycinało klatek.
    const tipAt = (out: THREE.Vector3) => {
      pose(1);
      for (const node of this.tipChain) {
        node.updateMatrix();
        node.matrixWorld.multiplyMatrices(node.parent!.matrixWorld, node.matrix);
      }
      return this.root.worldToLocal(out.setFromMatrixPosition(this.tip.matrixWorld));
    };
    // Ważony krok Levenberga-Marquardta z akceptacją tylko przy spadku błędu: zero drgań i trafienie co do milimetra.
    const rounds = pecking ? 5 : 2;
    for (let round = 0; round < rounds; round++) {
      tipAt(mouth);
      joint.copy(this.jabAt).sub(mouth);
      const errSq = joint.lengthSq();
      if (errSq < 1e-6) break;
      let m00 = 0.0015, m01 = 0, m02 = 0, m11 = 0.0015, m12 = 0, m22 = 0.0015;
      for (let i = 0; i < 4; i++) {
        fix[i]! += 0.02;
        const c = tipAt(ikCols[i]!).sub(mouth).divideScalar(0.02);
        fix[i]! -= 0.02;
        const w = IK_WEIGHTS[i]!;
        m00 += w * c.x * c.x; m01 += w * c.x * c.y; m02 += w * c.x * c.z;
        m11 += w * c.y * c.y; m12 += w * c.y * c.z; m22 += w * c.z * c.z;
      }
      solve.set(m00, m01, m02, m01, m11, m12, m02, m12, m22).invert();
      corner.copy(joint).applyMatrix3(solve);
      for (let i = 0; i < 4; i++) {
        ikTry[i] = fix[i]!;
        ikStep[i] = THREE.MathUtils.clamp(IK_WEIGHTS[i]! * ikCols[i]!.dot(corner), -0.25, 0.25);
      }
      let accepted = false;
      for (let scale = 1; scale >= 0.25; scale *= 0.5) {
        for (let i = 0; i < 4; i++) fix[i] = THREE.MathUtils.clamp(ikTry[i]! + ikStep[i]! * scale, IK_BOUNDS[i]![0], IK_BOUNDS[i]![1]);
        tipAt(mouth);
        if (this.jabAt.distanceToSquared(mouth) < errSq) { accepted = true; break; }
      }
      if (!accepted) {
        for (let i = 0; i < 4; i++) fix[i] = ikTry[i]!;
        break;
      }
    }
    pose(this.jabbing);
  }

  private play(name: IdleName, fade = 0.15): void {
    const next = this.actions[name]!;
    if (next === this.current && next.isRunning()) return;
    next.reset().play();
    if (name === 'shake') this.headShake = 0;
    if (next !== this.current) next.crossFadeFrom(this.current, fade, false);
    this.current = next;
  }

  /** Kiedy (s klipu) kaczka zaczyna siadać; `stretch` ma cztery uderzenia, więc siada jak `flap4`. */
  private settles(beats: Beats): number {
    return this.actions[`flap${beats}`]!.getClip().duration - AFTER - longer(beats);
  }

  /** Podrywa się z machaniem, za każdym razem trochę inaczej; `back`: potem dziobie plecy, `loaded`: strzepuje karmę (bez rezygnacji). Zwraca czas samego machania (s). */
  private takeOff(back: boolean, fade: number, loaded = false): number {
    const rise = nextRise(this.lastBeats, Math.random, this.character!.vigor);
    if (loaded) {
      // Strzepywanie karmy ma tę samą różnorodność co zwykłe machanie, tylko bez rozmyślania się i z mniejszym odepchnięciem.
      rise.back *= 0.8;
      rise.side *= 0.8;
      rise.quits = null;
    }
    rise.tempo *= 1 + (this.character!.tempo - 1) / 2;
    this.rise = rise;
    this.lastBeats = rise.beats;
    this.thenBack = back;
    const name: FlapName = `flap${rise.beats}`;
    this.actions[name]!.timeScale = rise.tempo;
    this.play(name, fade);
    if (!loaded && rise.quits !== null) {
      this.thenBack = false;
      rise.back = rise.side = 0;
      return rise.quits * (1 + 1 / FOLD_BACK) + 2 * HESITATE;
    }
    rise.quits = null;
    return (this.settles(rise.beats) + FOLDING + longer(rise.beats)) / rise.tempo;
  }

  /** Bieżąca chwila machania liczona od początku siadania (ujemna: jeszcze się wznosi); null, gdy nie macha. */
  private sinking(): number | null {
    return this.rise && this.current === this.actions[`flap${this.rise.beats}`] ? this.current.time - this.settles(this.rise.beats) : null;
  }

  /** Rozmyśla się, zanim się rozpędzi: skrzydła zwalniają, na chwilę zawisają i tą samą drogą wracają na grzbiet. */
  private giveUp(dt: number): void {
    const rise = this.rise;
    if (!rise || rise.quits === null || this.sinking() === null) return;
    const { current } = this;
    if (current.timeScale > 0 && current.time < rise.quits) return;
    current.timeScale = Math.max(-FOLD_BACK, current.timeScale - (dt * (rise.tempo + FOLD_BACK)) / HESITATE);
    if (current.timeScale > 0 || current.time > 0.04) return;
    rise.quits = null;
    this.play('swim', 0.2);
  }

  /** Jaka część przesunięcia przy podrywaniu się już za nią (0..1): rośnie zrywami, z każdym zamachem skrzydeł. */
  private shifted(): number {
    return this.sinking() === null ? 0 : travelled(this.rise!.beats, this.current.time);
  }

  /** Odepchnięta skrzydłami siada odrobinę dalej w tył i w bok, niż się poderwała. */
  private shift(brain: DuckBrain, part: number): void {
    if (part <= 0) return;
    const back = this.rise!.back * part, side = this.rise!.side * part;
    const sin = Math.sin(brain.heading), cos = Math.cos(brain.heading);
    const x = -sin * back + cos * side, z = -cos * back - sin * side;
    brain.shove({ x: brain.position.x + x, z: brain.position.z + z });
    this.coast.x += x * COAST.gain;
    this.coast.z += z * COAST.gain;
    const over = COAST.most / Math.max(COAST.most, Math.hypot(this.coast.x, this.coast.z));
    this.coast.x *= over;
    this.coast.z *= over;
    // Szarpnięcie bierze na siebie tułów: głowa zostaje na chwilę w miejscu i dopiero go dogania.
    this.headPlace.x -= side;
    this.headPlace.z += back;
  }

  /** Po odepchnięciu nie staje jak wryta: odpływa swobodnie w tył i powoli wytraca pęd na wodzie. */
  private float(brain: DuckBrain, dt: number): void {
    const { coast } = this;
    if (dt <= 0 || (coast.x === 0 && coast.z === 0)) return;
    // Odliczanie rusza dopiero, gdy usiądzie i złoży skrzydła.
    if (this.sinking() !== null && Math.hypot(coast.x, coast.z) > 0.025) brain.adrift = ADRIFT;
    // Gdy rusza do przodu albo celuje dziobem w karmę, nogi hamują ją szybciej.
    const braking = brain.speed > 0.05 || brain.state === 'eat' || brain.state === 'peck' || brain.state === 'skim';
    const keep = Math.exp(-dt / (braking ? COAST.time / 4 : COAST.time));
    brain.shove({ x: brain.position.x + coast.x * dt, z: brain.position.z + coast.z * dt });
    coast.x *= keep;
    coast.z *= keep;
    if (this.sinking() === null && Math.hypot(coast.x, coast.z) < 0.002) coast.x = coast.z = 0;
  }

  /** Kiedy (s od początku siadania z tyloma uderzeniami) sięga do pleców. */
  private toBack(beats = this.rise!.beats): number {
    return SITS[beats] * (this.rise!.beats < 4 ? TO_BACK_LATE : TO_BACK);
  }

  /** Każda odmiana siada tak samo, tylko w innym tempie, więc dziobanie pleców wchodzi w tej samej części siadu. */
  private reachBack(): void {
    const sinking = this.sinking();
    if (!this.thenBack || sinking === null || sinking < this.toBack()) return;
    this.thenBack = false;
    this.play('stretch', 0.25);
    this.current.time = this.settles(4) + this.toBack(4);
  }

  /** Czyszczenie pod skrzydłem, w miejscu; `both`: potem to samo po drugiej stronie. */
  private preenUnder(brain: DuckBrain, side: 'L' | 'R', both: boolean): void {
    const action = this.actions[`under${side}`]!;
    this.other = both ? (side === 'L' ? 'R' : 'L') : null;
    action.timeScale = this.character!.tempo;
    brain.resting = action.getClip().duration / action.timeScale;
    this.idleIn = brain.resting * (both ? 2 : 1) + 5 + Math.random() * 6;
    this.play(`under${side}`, 0.3);
  }

  /** Prostuje jedno skrzydło i za każdym razem inaczej długo je przytrzymuje, przechylona lekko w drugą stronę. */
  private spreadWing(brain: DuckBrain): void {
    this.lastSide = Math.random() < 0.7 ? (this.lastSide === 'L' ? 'R' : 'L') : this.lastSide;
    const name = `spread${this.lastSide}` as const;
    const action = this.actions[name]!;
    action.timeScale = this.character!.tempo * (0.92 + Math.random() * 0.16);
    this.hold = SPREAD_HOLD.from + Math.random() * (SPREAD_HOLD.to - SPREAD_HOLD.from);
    brain.resting = action.getClip().duration / action.timeScale + this.hold;
    this.idleIn += brain.resting;
    this.play(name, 0.25);
  }

  /** Przytrzymuje rozprostowane skrzydło: klip prawie staje, więc zostaje tylko drobne drżenie. */
  private holdWing(dt: number): number {
    const spread = this.current === this.actions.spreadL || this.current === this.actions.spreadR;
    if (!spread || this.hold <= 0 || this.current.time < SPREAD_AT) return dt;
    this.hold -= dt;
    return dt * 0.02;
  }

  /** `spray`: krople, które wzbija podrywająca się kaczka; `quack`: odzywa się, o ile nie robi tego już inna. */
  update(brain: DuckBrain, dt: number, spray?: Spray, quack?: (gain?: number) => Voice | null): void {
    this.root.position.set(brain.position.x, 0, brain.position.z);
    this.root.rotation.y = brain.heading;
    const flaps = this.rigged && brain.vigorous; // dużo karmy na grzbiecie: macha skrzydłami, mało: tylko się otrząsa
    if (brain.character !== this.character) {
      this.character = brain.character;
      this.choice = new IdleChoice(Math.random, brain.character.odds);
    }
    const alone = (move: string, gap?: number) => DuckView.turns.take(move, DuckView.now(), gap);
    const say = (gain?: number) => (this.voice = quack?.(gain) ?? this.voice) !== null;
    if (brain.state !== this.state) {
      this.state = brain.state;
      // Nie wszystkie naraz kwaczą na widok karmy ani otrząsają się po niej.
      if (brain.state === 'notice') this.play(Math.random() < CALLS && alone('call', 1.2) && say() ? 'quack' : 'swim', 0.08);
      else if (brain.state === 'happy') {
        const said = say();
        this.play(alone('happy', 1.6) ? 'shake' : said ? 'quack' : 'swim');
      }
      else if (brain.state === 'shake') {
        if (flaps) brain.flapping = brain.shakeTime = this.takeOff(false, 0.1, true);
        else if (brain.reaction === 'preen' || brain.reaction === 'dive') {
          const action = this.actions[brain.reaction];
          brain.shakeTime = action.getClip().duration / action.timeScale;
          if (brain.reaction === 'dive') brain.tipping = brain.shakeTime;
          this.play(brain.reaction, 0.2);
        } else {
          brain.shakeTime = SHAKE_TIME;
          this.play('shake', 0.1);
        }
      }
      else this.play('swim');
    }
    if (brain.state !== 'swim') this.other = null;
    if (brain.state === 'swim') {
      if (this.other && this.current === this.actions.swim) this.preenUnder(brain, this.other, false);
      if (!brain.dashing) this.idleIn -= dt;
      const wish = this.idleIn > 0 ? null : this.wish ?? (this.rigged ? this.choice.next() : IDLE[Math.floor(Math.random() * IDLE.length)]!);
      // Na otwarcie skrzydeł czeka, aż będzie miała obok miejsce.
      const cramped = (wish === 'stretch' || wish === 'spread' || wish === 'under') && brain.room < (wish === 'stretch' ? SHRUG_ROOM : WING_ROOM); // machającej inne ustępują
      if (wish && (cramped || !alone(wish))) {
        this.wish = wish;
        this.idleIn = 1 + Math.random() * 2.5;
      } else if (wish) {
        this.wish = null;
        const { pause, tempo: pace } = brain.character;
        this.idleIn = pause * (this.rigged ? PAUSE.from + Math.random() * (PAUSE.to - PAUSE.from) : 7 + Math.random() * 8);
        // Pionowo dziobem w dół tylko tam, gdzie głowa się zmieści; inaczej czyści pióra.
        const picked = wish;
        for (const name of ['preen', 'quack', 'dive', 'shake'] as const) this.actions[name].timeScale = pace * (0.95 + Math.random() * 0.1);
        const ahead = { x: brain.position.x + Math.sin(brain.heading) * 0.45, z: brain.position.z + Math.cos(brain.heading) * 0.45 };
        const dive = picked === 'dive' && canDive(brain.position) && canDive(ahead);
        if (dive) brain.tipping = this.actions.dive.getClip().duration / this.actions.dive.timeScale;
        if (picked === 'stretch') {
          const back = Math.random() < BACK_AFTER;
          brain.tipping = brain.flapping = this.takeOff(back, 0.3);
          const { beats, tempo } = this.rise!;
          this.rise!.back += brain.speed ** 2 / 3.2; // zanim wyhamuje, podpłynie jeszcze tyle do przodu
          if (this.thenBack) brain.tipping = (this.settles(beats) + this.toBack()) / tempo + this.actions.stretch!.getClip().duration - this.settles(4) - this.toBack(4);
        } else if (picked === 'under') this.preenUnder(brain, Math.random() < 0.5 ? 'L' : 'R', Math.random() < BOTH_SIDES);
        else if (picked === 'spread') this.spreadWing(brain);
        else if (picked === 'quack') this.play(say(CALM_CALL) ? 'quack' : 'swim', 0.3);
        else this.play(picked === 'dive' && !dive ? 'preen' : picked, 0.3);
      }
    }
    // Zajęta karmą też czeka na swoją kolej, więc po jedzeniu macha niedługo, a nie dopiero po kilkunastu sekundach.
    else if (this.rigged && this.idleIn > 1.5) this.idleIn -= dt;
    this.reachBack();
    // Szybkie odtwarzanie kołysało kadłubem na boki; tempo płynięcia widać po nogach.
    this.actions.swim.timeScale = brain.character.tempo * Math.min(1.3, 1 + Math.abs(brain.speed) * 0.25);
    brain.busy = this.current !== this.actions.swim;
    // Mikser nie zapisuje kości, której poza się nie zmieniła, więc najpierw trzeba cofnąć własny dodatek.
    for (const { bone, rest } of Object.values(this.bones)) bone.quaternion.copy(rest);
    this.giveUp(dt);
    const before = this.shifted();
    this.mixer.update(this.holdWing(dt));
    this.shift(brain, this.shifted() - before);
    this.float(brain, dt);
    for (const { bone, rest } of Object.values(this.bones)) rest.copy(bone.quaternion);
    this.kicks.length = 0;
    this.paddle(Math.abs(brain.speed), brain.spin, dt);
    this.maneuver(brain.speed, brain.spin, dt);
    this.graze(brain, dt);
    this.peck(brain, dt);
    this.shiver(brain, dt);
    this.balance(dt);
    this.calmWings();
    this.carry(brain);
    if (spray) this.wash?.update(brain, dt, this.sinking() !== null || this.current === this.actions.stretch, this.kicks, spray);
  }

  /** Uderzenie kadłuba o wodę w tej klatce, 0..1. */
  get slam(): number {
    return this.wash?.slam ?? 0;
  }

  /**
   * Strzepywanie karmy w dwóch częściach: najpierw trzęsie tułowiem z boku na bok, potrząsa głową i mocno
   * merda ogonem. Potem staje dęba z wyciągniętą szyją, rozkłada skrzydła, kilka razy bije nimi przed
   * pierś, składa je i opada, merdając ogonem. Od kadłuba rozchodzą się kręgi.
   */
  private shiver(brain: DuckBrain, dt: number): void {
    this.kick(dt);
    if (this.rigged && (brain.state !== 'shake' || brain.vigorous)) return this.splash();
    const t = brain.stateTime;
    const smooth = THREE.MathUtils.smoothstep;
    const on = brain.state === 'shake' && (brain.reaction === 'shake' || brain.reaction === 'flap');
    /** 0..1 między `from` a `to` sekundami strzepywania. */
    const ramp = (from: number, to: number) => (on ? smooth(t, from, to) : 0);
    const flap = (from: number, to: number) => (DuckView.wings ? ramp(from, to) : 0);
    const k = ramp(0.05, 0.25) * (1 - ramp(0.65, 0.95));
    const rise = flap(0.7, 1.1) * (1 - flap(FLAP_TIME - 0.45, FLAP_TIME - 0.02));
    const open = flap(0.75, 1.3) * (1 - flap(FLAP_TIME - 0.75, FLAP_TIME - 0.05));
    const beat = flap(1.2, 1.4) * (1 - flap(FLAP_TIME - 0.85, FLAP_TIME - 0.6));
    this.shaking = Math.max(k, beat);
    this.bare.value = THREE.MathUtils.smoothstep(open, 0, 0.2);
    this.pose.position.y = 0.006 * k + 0.09 * rise;
    // Skrzydła liczą pozy względem stawu, więc muszą znać wychylenie tułowia z tej klatki.
    this.wings?.pose(open, beat, t - 1.05, -0.85 * rise);
    this.liftCovers(open);
    if (!this.shaking && !rise) {
      this.drip = 0;
      return;
    }
    const wave = (rate: number, shift = 0) => Math.sin(t * Math.PI * 2 * rate + shift);
    // Strzepywanie karmy ma być wyraźne.
    this.pose.rotation.z += wave(5.5) * 0.05 * SHRUG * k;
    this.pose.rotation.y = wave(5.5, 1.3) * 0.02 * k;
    const add = (joint: Joint, axis: THREE.Vector3, angle: number) => joint.bone.quaternion.multiply(turn.setFromAxisAngle(axis, angle * SHRUG * k));
    const { neck1, head, tail } = this.bones;
    // Głową i szyją zajmuje się `balance`.
    // Staje prawie pionowo na ogonie: pierś z wody, szyja w górę i w przód, dziób dalej poziomo.
    if (rise) {
      const { neck2 } = this.bones;
      this.pose.rotation.x -= (0.85 + 0.05 * wave(4.3) * beat) * rise;
      neck1.bone.quaternion.multiply(turn.setFromAxisAngle(SIDE, 0.3 * rise));
      neck2.bone.quaternion.multiply(turn.setFromAxisAngle(SIDE, 0.15 * rise));
      head.bone.quaternion.multiply(turn.setFromAxisAngle(SIDE, 0.4 * rise));
      // Po złożeniu skrzydeł merda ogonem.
      tail.bone.quaternion.multiply(turn.setFromAxisAngle(UP, wave(7) * 0.4 * ramp(FLAP_TIME - 0.6, FLAP_TIME - 0.4) * rise));
    }
    add(tail, UP, wave(9) * 0.25);
    if (this.shaking) this.ripples(brain, dt);
  }

  /**
   * Głowa nie jest przyklejona do tułowia: gdy ten się trzęsie albo podskakuje przy uderzeniach skrzydeł, szyja
   * to przejmuje, a głowa idzie tylko za powolną częścią ruchu. Dopiero gdy tułów cichnie, krótko otrząsa się sama.
   */
  private balance(dt: number): void {
    const flapping = this.sinking() !== null;
    const free = (1 - this.jabbing) * (1 - this.grazing);
    const wanted = flapping || this.shaking > 0 || this.current === this.actions.shake ? free : 0;
    const starting = this.steady === 0;
    this.steady += (wanted - this.steady) * Math.min(1, dt * 12);
    const { neck1, neck2, head } = this.bones;
    if (wanted === 0 && this.steady < 0.01) this.steady = 0;
    else {
      const refresh = () => {
        for (const node of this.tipChain) {
          node.updateMatrix();
          node.matrixWorld.multiplyMatrices(node.parent!.matrixWorld, node.matrix);
        }
      };
      this.root.updateMatrix();
      this.root.updateWorldMatrix(true, false);
      refresh();
      // Droga głowy jest liczona względem kaczki, więc płynięcie i skręt się nie liczą.
      this.root.getWorldQuaternion(rootTurn);
      head.bone.getWorldQuaternion(headNow);
      headAim.copy(rootTurn).invert().multiply(headNow);
      this.root.worldToLocal(joint.setFromMatrixPosition(head.bone.matrixWorld));
      // Odrzut po zamachu dotyczy samego tułowia: głowa celuje tam, gdzie byłaby bez niego, a różnicę przejmuje szyja.
      headAim.premultiply(turn.setFromAxisAngle(SIDE, this.joltPitch));
      joint.sub(this.pose.position).applyQuaternion(turn);
      joint.y += this.pose.position.y - this.jolt * JOLT.up;
      joint.x += this.pose.position.x;
      const follow = starting ? 1 : 1 - Math.exp(-dt / (flapping ? CALM_HEAD.flap : CALM_HEAD.shake));
      this.headTurn.slerp(headAim, follow);
      this.headPlace.lerp(joint, follow);
      // Przy dużym, celowym ruchu głowa nie zostaje dalej, niż sięga szyja.
      this.headPlace.sub(joint).clampLength(0, HEAD_DRIFT).add(joint);
      const place = scaled.setFromMatrixPosition(head.bone.matrixWorld);
      this.root.worldToLocal(place).lerp(this.headPlace, this.steady);
      this.root.localToWorld(place);
      headAim.copy(rootTurn).multiply(this.headTurn).slerp(headNow, 1 - this.steady);
      /** Obraca staw o `turn` podany w świecie. */
      const turnWorld = (bone: THREE.Object3D) => {
        bone.parent!.getWorldQuaternion(parentQuat);
        bone.quaternion.premultiply(parentQuat).premultiply(turn).premultiply(parentQuat.invert());
        refresh();
      };
      // Połowę obrotu bierze na siebie środek szyi, żeby skręt nie zebrał się w samym karku.
      turn.copy(headAim).multiply(headNow.invert());
      turn.slerp(raised.identity(), 0.5);
      turnWorld(neck2.bone);
      for (let round = 0; round < 3; round++) {
        for (const { bone } of [neck2, neck1]) {
          origin.setFromMatrixPosition(bone.matrixWorld);
          from.setFromMatrixPosition(head.bone.matrixWorld).sub(origin).normalize();
          to.copy(place).sub(origin).normalize();
          turn.setFromUnitVectors(from, to);
          turnWorld(bone);
        }
      }
      origin.set(0, 0, 0);
      head.bone.parent!.getWorldQuaternion(parentQuat);
      head.bone.quaternion.copy(parentQuat.invert()).multiply(headAim);
    }
    if (this.headShake > HEAD_SHAKE.to) return;
    this.headShake += dt;
    const { from: begin, to: end, rate, roll, turn: aside } = HEAD_SHAKE;
    const at = THREE.MathUtils.clamp((this.headShake - begin) / (end - begin), 0, 1);
    const k = Math.sin(Math.PI * at) ** 2 * free;
    if (k <= 0) return;
    const phase = (this.headShake - begin) * Math.PI * 2 * rate;
    head.bone.quaternion.multiply(turn.setFromAxisAngle(this.beak, Math.sin(phase) * roll * k))
      .multiply(turn.setFromAxisAngle(UP, Math.sin(phase - 0.9) * aside * k));
  }

  /** Każdy zamach odrzuca tułów w tył, a ten sprężyście odbija; głowę wyrównuje `balance`. */
  private kick(dt: number): void {
    const wanted = this.sinking() === null ? 0 : recoil(this.rise!.beats, this.current.time);
    this.jolt += (wanted - this.jolt) * (1 - Math.exp(-dt * 60)); // przerwane machanie gaśnie, zamiast skoczyć
    const rear = this.trunk && this.jolt ? Math.max(0, -2 * Math.atan2(this.trunk.quaternion.x, this.trunk.quaternion.w)) : 0;
    this.joltPitch = this.jolt * THREE.MathUtils.lerp(JOLT.pitch, JOLT.upright, THREE.MathUtils.smoothstep(rear, 0.4, 1.3));
    this.pose.rotation.x -= this.joltPitch;
    this.pose.position.z = -this.jolt * JOLT.back;
  }

  /** Ruchome skrzydła pracują w samej animacji; tu jest tylko drobna różnica wysokości. Wodę porusza wing-wash.ts. */
  private splash(): void {
    const sinking = this.sinking();
    this.shaking = sinking === null ? 0
      : THREE.MathUtils.smoothstep(this.current.time, 0.15, 0.35) * (1 - THREE.MathUtils.smoothstep(sinking, -0.1, 0.3));
    this.pose.position.y = sinking === null ? 0
      : this.rise!.extra * THREE.MathUtils.smoothstep(this.current.time, LAUNCH, this.settles(this.rise!.beats)) * (1 - THREE.MathUtils.smoothstep(sinking, 0, SITS[this.rise!.beats]))
        + this.jolt * JOLT.up;
  }

  /** Kręgi rozchodzące się od kadłuba. */
  private ripples(brain: DuckBrain, dt: number): void {
    if ((this.drip -= dt) > 0) return;
    this.drip = 0.12;
    const a = Math.random() * Math.PI * 2;
    const at = new THREE.Vector3(brain.position.x + Math.cos(a) * 0.25, 0, brain.position.z + Math.sin(a) * 0.25);
    this.kicks.push({ at, strength: 0.15 * this.shaking });
  }

  /** Podaje grze to, czego potrzebują płatki na grzbiecie. */
  private carry(brain: DuckBrain): void {
    brain.back = this.back;
    brain.outline = this.outline;
    brain.tilt.pitch = this.pose.rotation.x;
    brain.tilt.roll = this.pose.rotation.z;
    // Przy strzepywaniu płatki lecą dopiero, gdy ciało już się trzęsie; machanie skrzydłami strąca mocniej niż samo otrząśnięcie.
    const flapShake = this.sinking() !== null || (!this.rigged && brain.state === 'shake' && brain.vigorous);
    brain.gesture = brain.state === 'shake' && brain.reaction === 'preen' ? 'preen'
      : brain.state === 'shake' || this.sinking() !== null ? (this.shaking > 0.5 ? (flapShake ? 'flap' : 'shake') : null)
      : !this.current.isRunning() ? null
      : this.current === this.actions.shake ? 'shake' : this.current === this.actions.preen || this.current === this.actions.stretch || this.current === this.actions.underL || this.current === this.actions.underR ? 'preen' : null;
    this.root.updateMatrixWorld(true);
    this.bones.head.bone.getWorldPosition(mouth);
    this.tip.getWorldPosition(corner);
    mouth.lerp(corner, 0.3);
    brain.head = Object.assign(this.headAt, { x: mouth.x, y: mouth.y, z: mouth.z });
  }
}
