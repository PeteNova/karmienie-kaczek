// Skrzydła na czas strzepywania. Nasze kaczki mają je tylko namalowane na tułowiu, więc osobne skrzydła
// buduje art/blender/build_wings.py. Cały płat obraca się w barku, a w swojej płaszczyźnie składa się jak
// na filmie: część przy tułowiu ściska się wzdłuż linii bark–nadgarstek, dłoń z lotkami wychyla się w nadgarstku.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';

export type Plumage = 'drake' | 'hen';
export type WingSet = THREE.Object3D;

const SCALE = 1.5; // rozpiętość w stosunku do tułowia jak u krzyżówki
const BEATS = 4.3; // uderzeń na sekundę

/**
 * Ustawienie całego płata: dokąd od barku idzie skrzydło i w którą stronę patrzy jego wierzch (x od kaczki
 * na zewnątrz, y w górę, z do przodu).
 */
interface Pose {
  out: [number, number, number];
  back: [number, number, number];
}

/** Złożone: płat leży na boku, przód skrzydła w dół. Liczone względem tułowia. */
const FOLDED: Pose = { out: [0.25, -0.95, -0.18], back: [0.97, 0.25, 0] };
// Pozostałe liczą się względem kierunku, w którym patrzy kaczka (stoi wtedy prawie pionowo).
/** Łokcie w górze. */
const HALF: Pose = { out: [0.9, 0.42, -0.12], back: [0.1, 0.3, -0.95] };
/** Jak na zdjęciu z przodu: płat w pionie, czubki na wysokości barków. */
const SPREAD: Pose = { out: [0.99, 0.12, 0], back: [0, 0.2, -0.98] };
/** Uderzenie w przód, przed pierś. */
const AHEAD: Pose = { out: [0.76, 0.08, 0.65], back: [0.65, 0.15, -0.74] };
/** Odchylone w tył i uniesione; płat nadal stoi do przodu, żeby nie zrobił się z niego pasek. */
const BEHIND: Pose = { out: [0.79, 0.54, -0.3], back: [-0.2, 0.55, -0.81] };
/** Od tego ustawienia liczy się obrót płata zdjętego z tułowia. */
const LIFT_FROM: Pose = { out: [0.15, -0.25, -0.95], back: [1, 0.3, 0] };

/**
 * Kształt skrzydła w jego płaszczyźnie przy kolejnym rozłożeniu, zmierzony z
 * art/animation/female mallard_ right wing up.gif: [rozłożenie, odległość nadgarstka od barku (1 = pełna),
 * obrót tej linii ku przodowi, obrót dłoni ku przodowi (stopnie), szerokość wachlarza lotek].
 */
const SHAPE: [open: number, reach: number, lead: number, hand: number, fan: number][] = [
  [0, 0.25, 24, -99, 0.45],
  [0.4, 0.45, 34, -76, 0.6],
  [0.6, 0.64, 30, -58, 0.75],
  [0.8, 0.86, 10, -24, 0.92],
  [1, 1, 0, -4, 1],
];

function shapeAt(open: number): number[] {
  const next = Math.max(1, SHAPE.findIndex(([at]) => at >= open));
  const [a, b] = [SHAPE[next - 1]!, SHAPE[next]!];
  const t = THREE.MathUtils.clamp((open - a[0]) / (b[0] - a[0]), 0, 1);
  return a.map((value, i) => value + (b[i]! - value) * t);
}

let loading: Promise<WingSet> | null = null;

export function loadWings(): Promise<WingSet> {
  loading ??= new GLTFLoader().loadAsync('/assets/wings.glb').then((gltf) => gltf.scene);
  return loading;
}

const materials = new Map<Plumage, THREE.Material>();

function feathered(source: THREE.MeshStandardMaterial, plumage: Plumage, back: THREE.Texture | null): THREE.Material {
  let material = materials.get(plumage);
  if (material) return material;
  const own = source.clone();
  own.side = THREE.FrontSide;
  own.transparent = false;
  own.depthWrite = true;
  own.alphaTest = 0.5;
  own.color.multiplyScalar(0.9); // dopasowane do przygaszonych piór naszych kaczek
  own.onBeforeCompile = (shader) => {
    if (back) {
      shader.uniforms.uBack = { value: back };
      shader.fragmentShader = `uniform sampler2D uBack;\n${shader.fragmentShader}`;
    }
    // Kaczor ma na skrzydle te same lusterka, ale szarobrązowe, mniej cętkowane pokrywy.
    if (plumage === 'drake') {
      shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
        float light = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
        float keep = max(smoothstep(0.0, 0.025, diffuseColor.b - diffuseColor.r), smoothstep(0.3, 0.45, light));
        diffuseColor.rgb = mix(mix(diffuseColor.rgb, light * vec3(1.08, 1.0, 0.92), 0.75), diffuseColor.rgb, keep);`);
    }
    // Spód u krzyżówki jest kremowy, jaśniejszy niż wyszedł na zdjęciu po oświetleniu w grze.
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      if (vMapUv.y > 0.5) diffuseColor.rgb *= vec3(1.3, 1.27, 1.2);`);
    // Nasada: pióra boku zachodzą na skrzydło postrzępionym brzegiem, więc kremowy spód nie styka się
    // ostro z brązową piersią. Tekstura idzie od czubka (u = 0) do barku (u = 1), spód leży w dolnej połowie.
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      float fringe = 0.022 * abs(sin(vMapUv.y * 210.0)) + 0.012 * sin(vMapUv.y * 83.0);
      float body = smoothstep(0.775, 0.845, vMapUv.x + fringe);
      // Wzór z jednej łaty brązowych pokryw na wierzchu, odbijanej: tam nie ma ani lusterka, ani brzegu.
      vec2 covert = vec2(0.81 + abs(mod(vMapUv.x * 1.6, 0.18) - 0.09), 0.11 + abs(mod(vMapUv.y, 0.16) - 0.08));
      vec3 side = texture2D(map, covert).rgb * vec3(1.55, 1.05, 0.7);
      ${back ? `if (vMapUv.y > 0.5) diffuseColor.rgb = mix(diffuseColor.rgb, side, body);
      else {
        // Wierzch jak na zdjęciu lotek: lotki wewnętrzne zostają, a przy barku przykrywają je nakrapiane pióra
        // barkowe (ze zdjęcia grzbietu, tego samego co na tułowiu), z brzegiem w łuski.
        float scallop = 0.035 * abs(sin(vMapUv.y * 100.0));
        float cover = smoothstep(0.838, 0.85, vMapUv.x + scallop);
        vec2 at = vec2((25.0 + clamp((vMapUv.x - 0.815) / 0.13, 0.0, 1.0) * 140.0) / 500.0, (110.0 + vMapUv.y * 1000.0) / 870.0);
        float edge = 1.0 - 0.35 * cover * (1.0 - smoothstep(0.85, 0.875, vMapUv.x + scallop));
        diffuseColor.rgb = mix(diffuseColor.rgb, texture2D(uBack, at).rgb * vec3(1.05, 0.95, 0.86), cover) * edge;
      }` : 'diffuseColor.rgb = mix(diffuseColor.rgb, side, body);'}
      // Sam róg nasady siedzi w kadłubie; bez obcięcia wystawały z niego cienkie włoski.
      if (vMapUv.x + 0.4 * fringe > 0.945) diffuseColor.a = 0.0;`);
    // Światła od dołu prawie nie ma, więc pióra dostają trochę własnej jasności, jak od odbicia w wodzie.
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      float shine = max(smoothstep(0.0, 0.025, diffuseColor.b - diffuseColor.r), smoothstep(0.3, 0.45, dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722))));
      // Dolna połowa tekstury to spód; na wierzchu jaśniej świecą lusterko i białe paski, jak na zdjęciu.
      totalEmissiveRadiance += diffuseColor.rgb * (vMapUv.y > 0.5 ? 0.42 : 0.07 + 0.6 * shine);`);
  };
  own.customProgramCacheKey = () => `wing-${plumage}`;
  materials.set(plumage, own);
  return own;
}

interface Side {
  side: number;
  across: THREE.Vector3; // od barku do czubka w spoczynku
  front: THREE.Vector3; // ku krawędzi natarcia, w płaszczyźnie płata
  normal: THREE.Vector3;
  arm: THREE.Object3D;
  hand: THREE.Object3D;
  /** Położenia kości w spoczynku, w układzie całych skrzydeł. */
  above: THREE.Matrix4;
  armRest: THREE.Matrix4;
  foreRest: THREE.Matrix4;
  handRest: THREE.Matrix4;
  shoulder: THREE.Vector3;
  wrist: THREE.Vector3;
}

const UP = new THREE.Vector3(0, 1, 0);
const FORWARD = new THREE.Vector3(0, 0, 1);
const RIGHT = new THREE.Vector3(1, 0, 0);
const DEG = Math.PI / 180;
const q = new THREE.Quaternion();
const lean = new THREE.Quaternion();
const other = new THREE.Vector3();
const third = new THREE.Vector3();
const from = new THREE.Matrix4();
const to = new THREE.Matrix4();

/** Obrót, który kość w kierunku `along` z wierzchem w górę ustawia w `target` z wierzchem ku `back`. */
function aim(out: THREE.Quaternion, along: THREE.Vector3, target: THREE.Vector3, back: THREE.Vector3): THREE.Quaternion {
  const basis = (m: THREE.Matrix4, u: THREE.Vector3, n: THREE.Vector3) => {
    other.copy(n).addScaledVector(u, -n.dot(u)).normalize();
    third.crossVectors(u, other);
    return m.makeBasis(u, other, third);
  };
  basis(from, along, UP);
  basis(to, target, back);
  return out.setFromRotationMatrix(to.multiply(from.transpose()));
}

/** Obrót całego płata z pozy, dla lewej (1) albo prawej (-1) strony; `tilt` pochyla razem z kaczką. */
function facing(out: THREE.Quaternion, pose: Pose, side: number, across: THREE.Vector3, tilt: THREE.Quaternion | null): THREE.Quaternion {
  const target = new THREE.Vector3().fromArray(pose.out).normalize();
  const back = new THREE.Vector3().fromArray(pose.back).normalize();
  target.x *= side;
  back.x *= side;
  if (tilt) {
    target.applyQuaternion(tilt);
    back.applyQuaternion(tilt);
  }
  return aim(out, across, target, back);
}

/**
 * Macierz, która w płaszczyźnie płata ściska i obraca linię bark–nadgarstek, a pióra zostawia
 * skierowane w tył (obracają się tylko trochę), więc nachodzą na siebie zamiast się łamać.
 */
function gathered(s: Side, reach: number, lead: number): THREE.Matrix4 {
  const line = s.wrist.clone().sub(s.shoulder);
  const eu = line.dot(s.across);
  const ef = line.dot(s.front);
  const [cos, sin] = [Math.cos(lead * DEG), Math.sin(lead * DEG)];
  const u = reach * (eu * cos - ef * sin);
  const f = reach * (eu * sin + ef * cos);
  const cu = Math.sin(0.4 * lead * DEG);
  const cf = -Math.cos(0.4 * lead * DEG);
  const basis = new THREE.Matrix4().makeBasis(s.across, s.front, s.normal);
  const flat = new THREE.Matrix4().set((u + cu * ef) / eu, -cu, 0, 0, (f + cf * ef) / eu, -cf, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1);
  return basis.clone().multiply(flat).multiply(basis.transpose());
}

export class Wings {
  readonly root: THREE.Object3D;
  /** Obrót lewego i prawego ramienia od pozycji złożonej: z nim unosi się płat zdjęty z tułowia. */
  readonly lift = [new THREE.Quaternion(), new THREE.Quaternion()];
  private readonly sides: Side[] = [];
  private readonly scale: number;
  private readonly shoulder: THREE.Vector3;
  private readonly rest: THREE.Vector3;
  private warm = 2; // tyle pierwszych klatek rysuje skrzydła w punkcie, żeby shader nie przyciął przy pierwszym machnięciu

  /**
   * `shoulder`: gdzie u tej kaczki wyrasta lewe skrzydło (x w bok, y w górę, z do przodu);
   * `back`: zdjęcie grzbietu na pióra barkowe (tylko samica).
   */
  constructor(set: WingSet, plumage: Plumage, size: number, shoulder: THREE.Vector3, back: THREE.Texture | null) {
    this.root = clone(set);
    this.root.updateMatrixWorld(true);
    this.scale = SCALE * size;
    this.root.traverse((o) => {
      o.frustumCulled = false;
      if (o instanceof THREE.Mesh) o.material = feathered(o.material as THREE.MeshStandardMaterial, plumage, back);
    });
    for (const [name, side] of [['L', 1], ['R', -1]] as const) this.sides.push(this.measure(name, side));
    this.rest = this.sides[0]!.arm.getWorldPosition(new THREE.Vector3());
    this.rest.x = 0;
    this.shoulder = new THREE.Vector3(0, shoulder.y, shoulder.z);
    // Nasada skrzydeł rozsunięta na szerokość naszej kaczki.
    for (const s of this.sides) s.arm.position.x = (s.side * shoulder.x) / this.scale;
    this.root.updateMatrixWorld(true);
    for (const s of this.sides) {
      const fore = s.hand.parent!;
      s.above.copy(s.arm.parent!.matrixWorld);
      s.armRest.copy(s.arm.matrixWorld);
      s.foreRest.copy(fore.matrixWorld);
      s.handRest.copy(s.hand.matrixWorld);
      s.shoulder.setFromMatrixPosition(s.armRest);
      s.wrist.setFromMatrixPosition(s.handRest);
      // Te dwie kości dostają gotowe macierze (ze ściśnięciem), nie same obroty.
      s.arm.matrixAutoUpdate = s.hand.matrixAutoUpdate = false;
    }
  }

  private measure(name: 'L' | 'R', side: number): Side {
    const find = (bone: string) => {
      const found = this.root.getObjectByName(`${bone}_${name}`);
      if (!found) throw new Error(`brak kości ${bone}_${name} w skrzydłach`);
      return found;
    };
    const arm = find('Wing_Arm');
    const hand = find('Wing_Hand');
    const tip = new THREE.Vector3().fromArray(hand.userData.tip as number[]);
    const across = tip.sub(arm.getWorldPosition(new THREE.Vector3())).normalize();
    const front = FORWARD.clone().addScaledVector(across, -across.z).normalize();
    return {
      side, across, front, arm, hand,
      normal: new THREE.Vector3().crossVectors(across, front).normalize(),
      above: new THREE.Matrix4(), armRest: new THREE.Matrix4(), foreRest: new THREE.Matrix4(), handRest: new THREE.Matrix4(),
      shoulder: new THREE.Vector3(), wrist: new THREE.Vector3(),
    };
  }

  /**
   * `open` 0..1: od złożonych do rozłożonych; `beat` 0..1: na ile biją; `time`: sekundy od pierwszego
   * uderzenia; `pitch`: o ile tułów stoi dęba (rad, ujemne w tył).
   */
  pose(open: number, beat: number, time: number, pitch: number): void {
    const smooth = THREE.MathUtils.smoothstep;
    // Skrzydło z lotkami wyrasta spod płata, który dotąd leżał na boku.
    const grown = open <= 0.05 ? 0 : 0.55 + 0.45 * smooth(open, 0.05, 0.35);
    const scale = this.scale * grown;
    this.root.scale.setScalar(scale);
    this.root.position.copy(this.shoulder).addScaledVector(this.rest, -scale);
    this.root.visible = grown > 0 || this.warm > 0;
    if (this.warm > 0) this.warm--;
    if (open <= 0.001) {
      for (const lift of this.lift) lift.identity();
      return;
    }
    const w = time * Math.PI * 2 * BEATS;
    lean.setFromAxisAngle(RIGHT, -pitch);
    const rising = smooth(open, 0, 0.55);
    const spreading = smooth(open, 0.45, 1);
    const [, reach, lead, bend, fan] = shapeAt(open) as [number, number, number, number, number];
    for (const s of this.sides) {
      const { side, across } = s;
      /** Obrót płata: z pozy do pozy, a w czasie bicia dłoń spóźnia się za ramieniem. */
      const turned = (lag: number) => {
        const out = facing(new THREE.Quaternion(), FOLDED, side, across, null);
        if (rising > 0) out.slerp(facing(q, HALF, side, across, lean), rising);
        if (spreading > 0) out.slerp(facing(q, SPREAD, side, across, lean), spreading);
        if (beat > 0) {
          const swing = Math.cos(w - lag);
          const stroke = facing(new THREE.Quaternion(), SPREAD, side, across, lean)
            .slerp(facing(q, swing > 0 ? BEHIND : AHEAD, side, across, lean), Math.abs(swing));
          out.slerp(stroke, beat);
        }
        return out;
      };
      const inner = turned(0);
      const outer = turned(0.35);
      // W drodze powrotnej skrzydło lekko się przykurcza, a dłoń podwija.
      const tuck = beat * Math.max(0, -Math.sin(w - 0.3));
      const about = (p: THREE.Vector3) => new THREE.Matrix4().makeTranslation(p.x, p.y, p.z);
      const back = (p: THREE.Vector3) => new THREE.Matrix4().makeTranslation(-p.x, -p.y, -p.z);
      const span = new THREE.Matrix4().makeRotationFromQuaternion(inner).multiply(gathered(s, reach * (1 - 0.12 * tuck), lead));
      const arm = about(s.shoulder).multiply(span).multiply(back(s.shoulder));
      s.arm.matrix.copy(s.above).invert().multiply(arm).multiply(s.armRest);
      // Nadgarstek jedzie z ramieniem; dłoń obraca się wokół niego, zwęża wachlarz i chowa pod resztę płata.
      const wrist = s.wrist.clone().applyMatrix4(arm);
      const narrow = new THREE.Matrix4().makeBasis(across, s.front, s.normal);
      narrow.multiply(new THREE.Matrix4().makeScale(1, fan, 1)).multiply(new THREE.Matrix4().makeBasis(across, s.front, s.normal).transpose());
      const swung = new THREE.Matrix4().makeRotationFromQuaternion(outer)
        .multiply(new THREE.Matrix4().makeRotationAxis(s.normal, (bend - 24 * tuck) * DEG))
        .multiply(narrow);
      wrist.addScaledVector(UP.clone().applyQuaternion(outer), -0.008 * (1 - reach));
      const hand = about(wrist).multiply(swung).multiply(back(s.wrist));
      s.hand.matrix.copy(arm.multiply(s.foreRest)).invert().multiply(hand.multiply(s.handRest));
      s.arm.matrixWorldNeedsUpdate = true;
      s.hand.matrixWorldNeedsUpdate = true;
      this.lift[side > 0 ? 0 : 1]!.copy(facing(q, LIFT_FROM, side, across, null).invert().premultiply(inner));
    }
  }
}
