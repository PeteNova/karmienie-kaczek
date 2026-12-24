// Blaszany kubek z płatkami owsianymi (w kodzie nadal „bucket”), trzymany nad wodą w przestrzeni sceny (dalej = mniejsze).
// Idzie za myszą albo palcem, kołysze się, a przytrzymany coraz mocniej się przechyla i sypie. Przy klawiaturze
// i pokazie pojawia się nad miejscem karmienia. Ile wypada, liczy game/cup.ts.
import * as THREE from 'three';
import { CAPACITY, Cup, CUP, depthOf, lipHeight, MAX_FLOW, REPOSE } from '../game/cup.ts';
import type { Food } from '../game/food.ts';
import { aim, CAMERA, clampToView, VIEW, type Point } from '../game/pond.ts';
import { FLAKE_COLORS } from './pellets.ts';

const HOVER = 0.95; // wysokość krawędzi nad wodą: dno kubka przechodzi nad głowami kaczek
/** Gdzie patrzy ucho (przed obrotem widoku): w prawo i trochę do patrzącego, więc kubek sypie w lewo, bokiem. */
const EAR = { x: 0.94, z: 0.34 };
const { radius: R, height: H } = CUP;
const ASIDE = 0.1; // krawędź, przez którą się sypie, tuż obok miejsca, w które leci ziarno

export interface Bucket {
  root: THREE.Group;
  readonly cup: Cup;
  readonly pressed: boolean;
  /** Kubek nad punktem ekranu; `fresh` = pojawia się tam od razu (nowe dotknięcie). */
  follow(x: number, y: number, fresh?: boolean): void;
  /** Kubek nad miejscem na wodzie (klawiatura, pokaz). */
  place(at: Point): void;
  release(): void;
  press(strength: number): void;
  lift(): void;
  /** Miejsce na wodzie, nad którym wisi kubek trzymany myszą lub palcem. */
  held(): Point | null;
  update(dt: number, food: Food): void;
}

/** Blacha: szarość z przebarwieniami, rysami i rdzawymi obiciami. */
function tin(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#a4a7a8';
  g.fillRect(0, 0, 512, 256);
  const blot = (color: string, x: number, y: number, r: number) => {
    const fade = g.createRadialGradient(x, y, 0, x, y, r);
    fade.addColorStop(0, color);
    fade.addColorStop(1, 'rgba(0, 0, 0, 0)');
    g.fillStyle = fade;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  };
  for (let i = 0; i < 90; i++) blot(Math.random() < 0.5 ? 'rgba(60, 62, 66, 0.3)' : 'rgba(215, 218, 220, 0.25)', Math.random() * 512, Math.random() * 256, 8 + Math.random() * 40);
  // Obicia i rdza głównie przy dnie i pod wywiniętym brzegiem.
  for (let i = 0; i < 70; i++) blot('rgba(105, 58, 28, 0.6)', Math.random() * 512, Math.random() < 0.65 ? 256 - Math.random() * 30 : Math.random() * 20, 3 + Math.random() * 14);
  for (let i = 0; i < 160; i++) {
    g.strokeStyle = `rgba(${Math.random() < 0.5 ? '40, 40, 42' : '230, 232, 235'}, ${0.15 + Math.random() * 0.3})`;
    const x = Math.random() * 512;
    const y = Math.random() * 256;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + Math.random() * 22 - 11, y + Math.random() * 6 - 3);
    g.stroke();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Blaszany kubek z uchem jak z westernu; dno w y = 0, krawędź w y = H, ucho po stronie +x. */
function model(): THREE.Group {
  const mug = new THREE.Group();
  const map = tin();
  const metal = new THREE.MeshStandardMaterial({ map, bumpMap: map, bumpScale: 0.6, roughness: 0.42, metalness: 0.55, side: THREE.DoubleSide });
  // Profil: zaokrąglone dno i prawie proste ścianki, lekko rozchylone ku górze.
  const profile = [[0.001, 0.012], [R * 0.8, 0.012], [R * 0.9, 0], [R * 0.95, 0.025], [R * 0.93, H * 0.5], [R, H]]
    .map(([x, y]) => new THREE.Vector2(x, y));
  mug.add(new THREE.Mesh(new THREE.LatheGeometry(profile, 40), metal));

  const edge = new THREE.MeshStandardMaterial({ color: 0x45474b, roughness: 0.35, metalness: 0.6 });
  // Gruby, ciemny, wywinięty brzeg.
  const rim = new THREE.Mesh(new THREE.TorusGeometry(R, 0.012, 10, 48), edge);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = H;
  mug.add(rim);
  // Ucho: płaski pasek blachy wygięty w pętlę.
  const loop = new THREE.CatmullRomCurve3([[0.95, 0.86], [1.42, 0.88], [1.62, 0.62], [1.45, 0.3], [0.91, 0.2]]
    .map(([x, y]) => new THREE.Vector3(x! * R, y! * H, 0)));
  const ear = new THREE.Mesh(new THREE.TubeGeometry(loop, 32, 0.014, 10), metal);
  ear.scale.z = 2.2;
  mug.add(ear);

  return mug;
}

/** Ziarnista powierzchnia karmy: płatki namalowane jeden na drugim. */
function oats(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#b39560';
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 520; i++) {
    g.save();
    g.translate(Math.random() * 256, Math.random() * 256);
    g.rotate(Math.random() * Math.PI);
    g.beginPath();
    g.ellipse(0, 0, 11 + Math.random() * 6, 7 + Math.random() * 4, 0, 0, Math.PI * 2);
    g.fillStyle = `#${FLAKE_COLORS[i % FLAKE_COLORS.length]!.toString(16)}`;
    g.fill();
    g.strokeStyle = 'rgba(105, 80, 45, 0.55)';
    g.lineWidth = 1.4;
    g.stroke();
    g.restore();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

const RINGS = 6;
const SEGMENTS = 32;

/**
 * Karma w kubku jako jedna bryła: od wewnątrz widać tylko jej powierzchnię, resztę zasłania ścianka.
 * `shape` kładzie ją płasko w świecie (z tarciem płatków o siebie), tyle ile ich jest.
 */
function content(): { mesh: THREE.Mesh; shape(count: number, up: THREE.Vector3): void } {
  const points = 1 + RINGS * SEGMENTS;
  const flat = new Float32Array(points * 2); // x, z w częściach promienia
  const bump = new Float32Array(points);
  const uv = new Float32Array(points * 2);
  const index: number[] = [];
  for (let i = 0; i < points; i++) {
    const ring = i ? Math.floor((i - 1) / SEGMENTS) + 1 : 0;
    const a = (((i - 1) % SEGMENTS) / SEGMENTS) * Math.PI * 2;
    const x = i ? (Math.cos(a) * ring) / RINGS : 0;
    const z = i ? (Math.sin(a) * ring) / RINGS : 0;
    flat.set([x, z], i * 2);
    uv.set([0.5 + x / 2, 0.5 + z / 2], i * 2);
    bump[i] = ring === RINGS ? 0 : (Math.random() - 0.4) * 0.018;
  }
  for (let j = 0; j < SEGMENTS; j++) {
    const next = (j + 1) % SEGMENTS;
    index.push(0, 1 + next, 1 + j);
    for (let ring = 0; ring < RINGS - 1; ring++) {
      const a = 1 + ring * SEGMENTS, b = a + SEGMENTS;
      index.push(a + j, a + next, b + j, a + next, b + next, b + j);
    }
  }
  const geometry = new THREE.BufferGeometry();
  const position = new THREE.BufferAttribute(new Float32Array(points * 3), 3);
  geometry.setAttribute('position', position);
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geometry.setIndex(index);
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ map: oats(), roughness: 0.9, side: THREE.DoubleSide }));
  mesh.frustumCulled = false;

  return {
    mesh,
    shape(count, up) {
      mesh.visible = count > 0;
      if (!count) return;
      // `up` to pion świata w układzie kubka.
      const side = Math.hypot(up.x, up.z);
      const slope = Math.tan(Math.min(1.45, Math.max(0, Math.atan2(side, up.y) - REPOSE)));
      const dx = side > 1e-4 ? up.x / side : 1;
      const dz = side > 1e-4 ? up.z / side : 0;
      const lip = lipHeight(depthOf(count), slope);
      // Resztka to kilka płatków przy wylewie, nie cienka blaszka na całym dnie.
      const thick = Math.min(1, 0.35 + count / (CAPACITY * 0.12));
      for (let i = 0; i < points; i++) {
        const x = flat[i * 2]! * R;
        const z = flat[i * 2 + 1]! * R;
        const y = Math.min(H - 0.01, Math.max(0.016, lip - slope * (dx * x + dz * z + R) + bump[i]! * thick));
        const wall = 0.925 + 0.055 * (y / H); // ścianka rozszerza się ku górze
        position.setXYZ(i, x * wall, y, z * wall);
      }
      position.needsUpdate = true;
      geometry.computeVertexNormals();
    },
  };
}

export function createBucket(pick: (x: number, y: number) => Point): Bucket {
  // root: nad miejscem rzutu; nod pochyla ku kamerze, żeby było widać ziarno; turn obraca kubek
  // tak, by stał uchem do patrzącego i sypał od niego; lean przechyla go przez krawędź.
  const root = new THREE.Group();
  const nod = new THREE.Group();
  const turn = new THREE.Group();
  const lean = new THREE.Group();
  const body = model();
  const filling = content();
  body.add(filling.mesh);
  body.position.set(R, -H, 0);
  nod.rotation.order = 'YXZ';
  lean.add(body);
  turn.add(lean);
  nod.add(turn);
  root.add(nod);
  root.visible = false;

  const cup = new Cup();
  const goal = { x: 0, z: 0 };
  const hand = { x: 0, z: 0 };
  const last = { x: 0, z: 0 };
  const calmed = { x: 0, z: 0 };
  let following = false;
  let press = 0;
  let clicked = false; // naciśnięcie krótsze niż klatka też ma się liczyć
  let clock = 0;
  let idle = 10; // sekundy od ostatniego trzymania
  let swing = 0;
  let spin = 0;
  let shown = 0;
  let warm = 3; // tyle pierwszych klatek rysuje kubek w kropce, żeby shadery powstały przed zabawą

  // Wylatywanie ziaren: najniższy punkt krawędzi i kierunek, w który patrzy otwór.
  const lip = new THREE.Vector3();
  const was = new THREE.Vector3();
  const mouth = new THREE.Vector3();
  const down = new THREE.Vector3();
  const up = new THREE.Vector3();
  const rotation = new THREE.Quaternion();
  const from = { x: 0, y: 0, z: 0 };
  const speed = { x: 0, y: 0, z: 0 };
  let pouring = false;

  const emit = (count: number, dt: number, food: Food) => {
    mouth.set(0, 1, 0).transformDirection(body.matrixWorld);
    down.set(0, -1, 0).addScaledVector(mouth, mouth.y);
    if (down.lengthSq() < 0.04) down.set(-1, 0, 0).transformDirection(body.matrixWorld);
    down.normalize().multiplyScalar(R);
    lip.set(0, H, 0).applyMatrix4(body.matrixWorld).add(down);
    if (!pouring) was.copy(lip);
    // Z ruchu kubka i z wysypywania: im gęstszy strumień, tym dalej wyskakuje.
    const out = 0.12 + 0.45 * (cup.flow / MAX_FLOW);
    const carry = 0.6 * Math.min(1, 2.5 / Math.max(0.001, Math.hypot(hand.x, hand.z)));
    speed.x = hand.x * carry + mouth.x * out;
    speed.y = -0.25;
    speed.z = hand.z * carry + mouth.z * out;
    for (let i = 0; i < count; i++) {
      const k = (i + Math.random()) / count;
      from.x = was.x + (lip.x - was.x) * k + (Math.random() - 0.5) * 0.05;
      from.y = was.y + (lip.y - was.y) * k + Math.random() * 0.02;
      from.z = was.z + (lip.z - was.z) * k + (Math.random() - 0.5) * 0.05;
      food.spawn(from, speed, 0.4, dt * (1 - k));
    }
    was.copy(lip);
  };

  /** Kierunek od krawędzi, przez którą się sypie, do ucha (obrót wokół pionu); obraca się razem z widokiem. */
  const facing = () => Math.atan2(EAR.x * Math.sin(VIEW.yaw) - EAR.z * Math.cos(VIEW.yaw), EAR.x * Math.cos(VIEW.yaw) + EAR.z * Math.sin(VIEW.yaw));

  /** Gdzie zawisnąć, sypiąc w `p`: obok, ale tak daleko od boków kadru, żeby było widać kubek. */
  const beside = (p: Point) => clampToView({ x: p.x + Math.cos(facing()) * ASIDE, z: p.z - Math.sin(facing()) * ASIDE }, 0.85);

  const jump = (p: Point) => {
    goal.x = last.x = p.x;
    goal.z = last.z = p.z;
    hand.x = hand.z = 0;
    const at = beside(p);
    root.position.set(at.x, HOVER, at.z);
    pouring = false;
  };

  /** Ustawia cel; skok bez udawania, że to ruch ręki. */
  const aimAt = (p: Point, fresh: boolean) => {
    if (fresh || shown === 0) jump(p);
    goal.x = p.x;
    goal.z = p.z;
  };

  return {
    root,
    cup,
    get pressed() {
      return press > 0;
    },
    follow(x, y, fresh = false) {
      aimAt(aim(pick(x, y)), fresh);
      following = true;
    },
    place(at) {
      const p = aim(at);
      aimAt(p, Math.hypot(p.x - goal.x, p.z - goal.z) > 0.6);
    },
    release() {
      following = false;
    },
    press(strength) {
      press = strength;
      clicked = true;
    },
    lift() {
      press = 0;
    },
    held() {
      return following ? goal : null;
    },
    update(dt, food) {
      if (dt <= 0) return;
      clock += dt;
      idle = press > 0 || cup.tilt > cup.rest + 0.02 ? 0 : idle + dt;
      // Prędkość ręki po wodzie, lekko wygładzona (zdarzenia myszy nie trafiają w klatki).
      const k = Math.min(1, dt * 18);
      hand.x += ((goal.x - last.x) / dt - hand.x) * k;
      hand.z += ((goal.z - last.z) / dt - hand.z) * k;
      last.x = goal.x;
      last.z = goal.z;
      // Daleko ten sam ruch myszy to więcej metrów, a potrząsanie ma znaczyć to samo.
      const far = Math.max(1, Math.hypot(goal.x, goal.z - CAMERA.z) / 3.5);
      calmed.x = hand.x / far;
      calmed.z = hand.z / far;
      const out = cup.update(dt, press || (clicked ? 1e-9 : 0), calmed);
      clicked = false;

      shown = following || idle < 0.9 ? Math.min(1, shown + dt * 9) : Math.max(0, shown - dt * 5);
      root.visible = shown > 0;
      if (!root.visible) {
        if (warm > 0) {
          warm--;
          root.visible = true;
          root.position.set(0, HOVER, CAMERA.pivot);
          root.scale.setScalar(0.001);
        }
        return;
      }

      const follow = Math.min(1, dt * 22);
      const at = beside(goal);
      root.position.x += (at.x - root.position.x) * follow;
      root.position.z += (at.z - root.position.z) * follow;
      // Wahadło: ruch w bok kołysze kubkiem, potem gaśnie.
      spin += (-swing * 80 - spin * 6 + hand.x * 2.2) * dt;
      swing = THREE.MathUtils.clamp(swing + spin * dt, -0.3, 0.3);

      const rattle = cup.flow > 0 ? Math.sin(clock * 36) * 0.025 * Math.min(1, cup.flow / 120) : 0;
      lean.rotation.z = cup.tilt + swing + Math.sin(clock * 1.7) * 0.03 + rattle;
      nod.rotation.set(0.3, VIEW.yaw, 0);
      turn.rotation.y = facing() - VIEW.yaw;
      body.rotation.y = Math.sin(clock * 1.1) * 0.1;
      root.position.y = HOVER + Math.sin(clock * 2.3) * 0.008;
      root.scale.setScalar(Math.max(0.001, shown));
      root.updateMatrixWorld(true);

      if (out > 0) emit(out, dt, food);
      pouring = out > 0 || (pouring && cup.flow > 0);

      // Pion świata (z falowaniem karmy) w układzie kubka.
      body.getWorldQuaternion(rotation).invert();
      up.set(cup.slosh.x, 1, cup.slosh.z).normalize().applyQuaternion(rotation);
      filling.shape(cup.count, up);
    },
  };
}
