// Blaszany kubek z płatkami owsianymi (w kodzie nadal „bucket”), trzymany nad wodą w przestrzeni sceny (dalej = mniejsze).
// Idzie za myszą albo palcem, kołysze się, a przytrzymany coraz mocniej się przechyla i sypie. Przy klawiaturze
// i pokazie pojawia się nad miejscem karmienia. Ile wypada, liczy game/cup.ts.
import * as THREE from 'three';
import { CAPACITY, Cup, CUP, depthOf, lipHeight, MAX_FLOW } from '../game/cup.ts';
import type { Food } from '../game/food.ts';
import { Bed, Pile, POOL } from '../game/pile.ts';
import { CAMERA, clampToView, VIEW, type Point } from '../game/pond.ts';
import { flake, FLAKE_COLORS, FLAKE_SIZE, flakeMaterial } from './pellets.ts';

const HOVER = 0.95; // wysokość krawędzi nad wodą: dno kubka przechodzi nad głowami kaczek
/** Gdzie patrzy ucho (przed obrotem widoku): w prawo i trochę do patrzącego, więc kubek sypie w lewo, bokiem. */
const EAR = { x: 0.94, z: 0.34 };
const PEEK = 0.6; // rad: o tyle bardziej pochyla się ku patrzącemu prawie pusty kubek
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

const IDLE_MS = 4000;
const FADE_MS = 1250;

/** Podczas zanikania najpierw zapisujemy głębię całego kubka. Dzięki temu
 * tylna ścianka ani kolejne warstwy płatków nie prześwitują przez przednią. */
function cupOpacity(root: THREE.Group) {
  const surfaces: THREE.Mesh[] = [];
  root.traverse(o => { if (o instanceof THREE.Mesh) surfaces.push(o); });
  const depth = new THREE.MeshBasicMaterial({ colorWrite: false, transparent: true, side: THREE.DoubleSide });
  depth.forceSinglePass = true;
  const materials = new Set<THREE.Material>();
  const masks = surfaces.map(surface => {
    const mask = surface instanceof THREE.InstancedMesh
      ? new THREE.InstancedMesh(surface.geometry, depth, surface.count)
      : new THREE.Mesh(surface.geometry, depth);
    if (mask instanceof THREE.InstancedMesh) mask.instanceMatrix = (surface as THREE.InstancedMesh).instanceMatrix;
    mask.frustumCulled = false;
    mask.renderOrder = -1;
    mask.visible = false;
    surface.add(mask);
    if (Array.isArray(surface.material)) surface.material.forEach(material => materials.add(material));
    else materials.add(surface.material);
    return mask;
  });
  for (const material of materials) {
    material.transparent = true;
    material.forceSinglePass = true;
  }
  return (opacity: number) => {
    for (const mask of masks) mask.visible = opacity > 0 && opacity < 1;
    for (const material of materials) material.opacity = opacity;
  };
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
  const rim = new THREE.Mesh(new THREE.TorusGeometry(R, EDGE, 10, 48), edge);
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

/** Spód pod prawdziwymi płatkami, widoczny tylko w szparach między nimi: te same płatki, namalowane i w cieniu. */
function oats(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#3d2c17';
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 260; i++) {
    g.save();
    g.translate(Math.random() * 256, Math.random() * 256);
    g.rotate(Math.random() * Math.PI);
    g.beginPath();
    g.ellipse(0, 0, 11 + Math.random() * 6, 7 + Math.random() * 4, 0, 0, Math.PI * 2);
    g.fillStyle = ['#7a5d34', '#6a4f2b', '#8a6c40'][i % 3]!;
    g.fill();
    g.strokeStyle = 'rgba(35, 24, 11, 0.8)';
    g.lineWidth = 1.4;
    g.stroke();
    g.restore();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

const up0 = new THREE.Vector3(0, 1, 0);
const RINGS = 6;
const SEGMENTS = 32;
const WALL = 0.95; // tak daleko od osi (w częściach promienia) mogą sięgać brzegi płatków, żeby nie przebijały blachy
const EDGE = 0.012; // m: grubość wywiniętego brzegu
const DEEP = 0.02; // m: między wierzchem najwyższych a najniższych widocznych płatków

/** Promień wnętrza kubka na wysokości `y`: ten sam profil co w model(), z zapasem na graniastość ścianki. */
function inside(y: number): number {
  const wall = y < 0.025 ? 0.9 + 2 * y : y < H / 2 ? 0.95 - (0.02 * (y - 0.025)) / (H / 2 - 0.025) : 0.93 + (0.07 * (y - H / 2)) / (H / 2);
  return wall * 0.98;
}

/** Sypki kopczyk (m): szczyt trochę z boku, zbocza jak w usypanej karmie, a na nich dołki i garby. */
const heap = (x: number, z: number) => 0.042 * Math.max(0, 1 - Math.sqrt((x + 0.15) ** 2 + (z + 0.1) ** 2) / 1.05) ** 0.9 - 0.004
  + 0.006 * Math.sin(x * 5 + 1) * Math.cos(z * 4.3) + 0.004 * Math.sin(x * 9 - z * 7);

/**
 * Karma w kubku: widać tylko jej powierzchnię, więc płatki leżą na niej, a pod nimi jest jedna gładka bryła.
 * `shape` układa ją według stoku (game/pile.ts), tyle ile jej jest; `loose` 0..1 to potrząsanie. `pour` bierze z wierzchu
 * płatki leżące przy wylewie i przeprowadza przez krawędź; `drop` dostaje każdy tam, gdzie zaczyna spadać.
 */
interface Content {
  mesh: THREE.Object3D;
  shape(dt: number, count: number, up: THREE.Vector3, pouring: boolean, loose: number): void;
  pour(dt: number, out: number, count: number, up: THREE.Vector3, hurry: number, drop: Drop): void;
}
/** Miejsce i obrót w układzie kubka, rozmiar, numer barwy i ile sekund temu płatek minął krawędź. */
type Drop = (at: THREE.Vector3, turn: THREE.Quaternion, size: number, hue: number, late: number) => void;

function content(): Content {
  const points = 1 + RINGS * SEGMENTS;
  const flat = new Float32Array(points * 2); // x, z w częściach promienia
  const uv = new Float32Array(points * 2);
  const index: number[] = [];
  for (let i = 0; i < points; i++) {
    const ring = i ? Math.floor((i - 1) / SEGMENTS) + 1 : 0;
    const a = (((i - 1) % SEGMENTS) / SEGMENTS) * Math.PI * 2;
    const x = i ? (Math.cos(a) * ring) / RINGS : 0;
    const z = i ? (Math.sin(a) * ring) / RINGS : 0;
    flat.set([x, z], i * 2);
    uv.set([0.5 + x / 2, 0.5 + z / 2], i * 2);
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
  const under = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ map: oats(), color: 0x8c8c8c, roughness: 0.9, side: THREE.DoubleSide }));
  under.frustumCulled = false;

  // Na wierzchu leżą prawdziwe płatki, takie same jak te, które wypadają; im wyżej, tym jaśniejsze.
  const flakes = new THREE.InstancedMesh(flake(), flakeMaterial(), POOL);
  flakes.frustumCulled = false;
  // `at` i `turn`: gdzie i jak płatek leży teraz, żeby wypadał dokładnie stamtąd.
  const looks = Array.from({ length: POOL }, (_, i) => {
    // Co czwarty jest drobny i leży przy samej ściance, żeby nie prześwitywał tam spód.
    const edge = i % 4 === 3;
    const stuck = i > 40 && i % 70 === 0;
    const layer = Math.random();
    // Płatki sterczą pod różnymi kątami, a przy ściance opierają się o nią.
    const tip = 0.15 + 0.75 * Math.random() ** 1.3;
    const way = Math.random() * Math.PI * 2;
    return {
      edge, stuck, lean: Math.sin(tip), size: FLAKE_SIZE * (edge ? 0.55 + 0.25 * Math.random() : 0.75 + 0.6 * Math.random()),
      above: stuck ? 0.012 + 0.045 * Math.random() ** 2 : 0.001 + DEEP * (layer - 0.45),
      // Głębiej jest ciemniej.
      light: stuck ? 0.8 : (0.3 + 0.7 * layer ** 0.8) * (edge ? 0.75 : 1),
      // Przylepiony leży całą płaszczyzną na blasze, brzegiem w dowolną stronę.
      own: stuck ? new THREE.Quaternion().setFromAxisAngle(up0, way)
        : new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.cos(way) * tip, Math.random() * Math.PI * 2, Math.sin(way) * tip, 'YXZ')),
      at: new THREE.Vector3(), turn: new THREE.Quaternion(),
      // Płatek leży nieruchomo, póki stok pod nim nie ucieknie o `grip` (m); wtedy zsuwa się i przy tym obraca.
      set: false, moving: false, tumble: Math.random() * 1.6 - 0.8, grip: 0.003 + 0.007 * Math.random(),
    };
  });
  const pile = new Pile(looks.map(({ size, edge, stuck }) => (stuck ? WALL : WALL - (size * (edge ? 0.9 : 1.2)) / R)), (i) => looks[i]!.edge, (i) => looks[i]!.stuck);
  const color = new THREE.Color();
  const paint = (i: number, light: number) => flakes.setColorAt(i, color.setHex(FLAKE_COLORS[i % FLAKE_COLORS.length]!).multiplyScalar(light));
  looks.forEach(({ light }, i) => paint(i, light));

  // Płatki w drodze przez krawędź: z miejsca, w którym leżały, łukiem ponad wywiniętym brzegiem.
  const crossing: { i: number; age: number; time: number; from: THREE.Vector3; over: THREE.Vector3; to: THREE.Vector3 }[] = [];
  const lipAt = { x: -1, z: 0 };
  const bed = new Bed();
  const wanted = new THREE.Quaternion();
  const level = new THREE.Quaternion();
  const roll = new THREE.Quaternion();
  let had = 0;
  const last = new THREE.Vector3();
  let resting = false;
  let clump = 0;
  let rate = 0; // wygładzone tempo sypania (płatków na sekundę)
  const nothing = new THREE.Matrix4().makeScale(0, 0, 0);
  const mesh = new THREE.Group();
  mesh.add(under, flakes);
  const matrix = new THREE.Matrix4();
  const at = new THREE.Vector3();
  const scale = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const radial = new THREE.Vector3();
  const slant = new THREE.Quaternion();
  const facing = new THREE.Quaternion();

  return {
    mesh,
    shape(dt, count, up, pouring, loose) {
      mesh.visible = count > 0 || crossing.length > 0;
      if (!mesh.visible) return;
      // Nic się nie rusza: wszystko leży tak jak w poprzedniej klatce.
      const same = count === had && rate === 0 && loose <= 0.1 && !crossing.length && last.distanceToSquared(up) < 1e-8;
      if (same && resting) return;
      last.copy(up);
      resting = same;
      if (!crossing.length) pile.settle(count, null);
      if (!had) bed.reset();
      had = count;
      bed.update(dt, up, pouring, loose);
      if (bed.sliding || rate > 0 || loose > 0.3) pile.spread();
      const side = Math.hypot(bed.normal.x, bed.normal.z);
      const slope = Math.tan(Math.min(1.45, Math.atan2(side, bed.normal.y)));
      const dx = side > 1e-4 ? bed.normal.x / side : 1;
      const dz = side > 1e-4 ? bed.normal.z / side : 0;
      const lip = lipHeight(depthOf(count), slope);
      const thick = Math.min(1, count / (CAPACITY * 0.25));
      // Przechylona karma kończy się tam, gdzie jej powierzchnia schodzi do dna; dalej widać gołą blachę.
      const end = slope > 1e-3 ? lip / slope - R : Infinity;
      /** Miejsce z pełnego koła przeniesione na tę część, na której leży karma; zapisuje je w `at`. */
      const place = (x: number, z: number, part: number, above: number, rim: number) => {
        const along = dx * x + dz * z;
        const across = dx * z - dz * x;
        const half = Math.sqrt(Math.max(1e-6, rim * rim - across * across));
        const reach = Math.min(half, Math.max(-half, end / R)) + half;
        const s = -half + ((along + half) / 2 / half) * reach * part;
        const px = dx * s - dz * across, pz = dz * s + dx * across;
        // Na przechylonym zboczu kopczyk się osypuje; przy brzegu nie wystaje ponad krawędź.
        const mound = heap(px, pz) * thick * Math.max(0.25, 1 - slope);
        const y = Math.max(0.016, Math.min(H - 0.012, lip - slope * R * (s + 1)) + mound) + above;
        const wall = inside(y) * R;
        at.set(px * wall, y, pz * wall);
      };
      const covered = Math.min(1, count / 260);
      under.visible = count > 40;
      for (let i = 0; i < points; i++) {
        place(flat[i * 2]!, flat[i * 2 + 1]!, covered, -0.4 * DEEP * thick - 0.002, 1);
        position.setXYZ(i, at.x, at.y, at.z);
      }
      position.needsUpdate = true;
      slant.setFromUnitVectors(up0, normal.set(slope * dx, 1, slope * dz).normalize());
      pile.flakes.forEach((f, i) => {
        const look = looks[i]!;
        if (f.leaving) return void flakes.setMatrixAt(i, matrix.compose(look.at, look.turn, scale.setScalar(look.size)));
        if (!f.on) return void flakes.setMatrixAt(i, nothing);
        // Przylepiony zostaje na blasze tam, gdzie przylgnął, choć karma opada.
        if (f.stuck && f.bare === 1 && look.set) return void flakes.setMatrixAt(i, matrix.compose(look.at, look.turn, scale.setScalar(look.size)));
        look.set = f.stuck;
        wanted.copy(slant);
        if (f.stuck) {
          // Przylgnął do blachy trochę powyżej karmy.
          const r = Math.hypot(f.x, f.z) || 1;
          place((f.x / r) * WALL, (f.z / r) * WALL, 1, 0, WALL);
          wanted.setFromUnitVectors(up0, radial.set(-at.x, 0, -at.z).normalize());
          at.y = Math.min(H - 0.02, at.y + look.above * thick);
        } else {
          place(f.x, f.z, 1, 0, f.rim);
          at.addScaledVector(normal, look.above * (0.3 + 0.7 * thick));
          // Świeżo odsłonięty wychodzi spod innych, a dosypany spada na nie z góry.
          if (f.bare < 1) at.addScaledVector(normal, f.dropped ? 0.12 * (1 - f.bare ** 2) : (f.bare - 1) * DEEP);
        }
        // Na dnie leżą płasko.
        if (!f.stuck) wanted.slerp(level, 1 - THREE.MathUtils.smoothstep(at.y, 0.02, 0.05));
        if (!f.stuck && at.y < 0.05) at.y = Math.max(at.y, 0.014 + look.size * look.lean);
        wanted.multiply(look.own);
        const away = look.at.distanceTo(at);
        if (f.bare < 1) {
          look.at.copy(at);
          look.turn.copy(wanted);
          look.moving = false;
        } else {
          // Potrząsany podskakuje i opada.
          if (loose > 0.1 && !f.stuck && Math.random() < loose * dt * 9) {
            look.at.addScaledVector(normal, 0.014 * loose * Math.random());
            look.moving = true;
          }
          if (away > look.grip) look.moving = true;
          if (look.moving) {
            const step = Math.min(away, (0.25 + 14 * away) * dt);
            look.at.lerp(at, away > 0 ? step / away : 1);
            // Turla się po sąsiadach, a u celu kładzie się na stoku.
            look.turn.premultiply(roll.setFromAxisAngle(radial.set(-dz, 0, dx), (step / look.size) * look.tumble));
            look.turn.slerp(wanted, Math.min(1, dt * 12));
            if (away - step < 5e-4) {
              look.moving = false;
              look.grip = 0.003 + 0.007 * Math.random();
            }
          }
        }
        // Żaden nie przechodzi przez blachę.
        const reach = Math.sqrt(look.at.x ** 2 + look.at.z ** 2) / (inside(Math.max(0.016, look.at.y)) * R * f.rim);
        if (reach > 1) {
          look.at.x /= reach;
          look.at.z /= reach;
        }
        flakes.setMatrixAt(i, matrix.compose(look.at, look.turn, scale.setScalar(look.size * (f.dropped ? 1 : 0.4 + 0.6 * f.bare))));
      });
      if (bed.sliding || pile.flakes.some((f, i) => f.on && (f.bare < 1 || looks[i]!.moving))) resting = false;
      flakes.instanceMatrix.needsUpdate = true;
      geometry.computeVertexNormals();
    },
    pour(dt, out, count, up, hurry, drop) {
      const side = Math.hypot(up.x, up.z);
      if (side > 1e-4) {
        lipAt.x = -up.x / side;
        lipAt.z = -up.z / side;
      }
      rate += (out / dt - rate) * Math.min(1, dt * 12);
      if (rate < 1) rate = 0;
      for (const i of pile.take(out, lipAt)) {
        const { at: from, size } = looks[i]!;
        const lying = pile.flakes[i]!;
        // Każdy mija krawędź tam, gdzie do niej dojechał.
        radial.set(0.6 * lipAt.x + lying.x, 0, 0.6 * lipAt.z + lying.z).normalize();
        const to = radial.clone().multiplyScalar(R + EDGE + size * 0.5).setY(H + EDGE);
        const over = radial.clone().multiplyScalar(R * 0.97).setY(H + 2 * EDGE);
        const time = THREE.MathUtils.clamp(from.distanceTo(to) / (0.45 + 0.6 * hurry), 0.05, 0.3);
        // Kilka naraz (kliknięcie) schodzi jeden po drugim, a gęsty strumień grudkami.
        clump += dt * 0.7;
        const wait = hurry > 0 ? dt * Math.random() + 0.05 * Math.max(0, Math.sin(clump * 9 + 4 * lying.z)) : 0.18 * Math.random();
        crossing.push({ i, age: -wait, time, from: from.clone(), over, to });
      }
      pile.slide(dt, rate, lipAt);
      pile.settle(count, rate > 0 ? lipAt : null);
      for (let n = crossing.length - 1; n >= 0; n--) {
        const c = crossing[n]!;
        const look = looks[c.i]!;
        c.age += dt;
        const t = THREE.MathUtils.clamp(c.age / c.time, 0, 1);
        look.at.copy(c.from).multiplyScalar((1 - t) ** 2).addScaledVector(c.over, 2 * t * (1 - t)).addScaledVector(c.to, t * t);
        paint(c.i, look.light + (1 - look.light) * t); // wychodzi z cienia
        if (t === 1) {
          drop(look.at, look.turn, look.size, c.i, c.age - c.time);
          pile.gone(c.i);
          paint(c.i, look.light);
          crossing.splice(n, 1);
        }
        flakes.instanceColor!.needsUpdate = true;
      }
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
  const setOpacity = cupOpacity(root);

  const cup = new Cup();
  const goal = { x: 0, z: 0 };
  const hand = { x: 0, z: 0 };
  const last = { x: 0, z: 0 };
  const calmed = { x: 0, z: 0 };
  let following = false;
  let press = 0;
  let clicked = false; // naciśnięcie krótsze niż klatka też ma się liczyć
  let clock = 0;
  let activeAt = -Infinity;
  let swing = 0;
  let spin = 0;
  let peek = 0; // 0..1: na ile odwraca się otworem do patrzącego
  let shown = 0;
  let warm = 3; // tyle pierwszych klatek rysuje kubek w kropce, żeby shadery powstały przed zabawą

  // Wylatywanie płatków: kierunek, w który patrzy otwór, i ruch ręki.
  const mouth = new THREE.Vector3();
  const up = new THREE.Vector3();
  const rotation = new THREE.Quaternion();
  const tilted = new THREE.Quaternion();
  const from = new THREE.Vector3();
  const speed = { x: 0, y: 0, z: 0 };

  const emit = (out: number, dt: number, food: Food) => {
    mouth.set(0, 1, 0).transformDirection(body.matrixWorld);
    // Z ruchu kubka i z wysypywania: im gęstszy strumień, tym dalej wyskakuje.
    const away = 0.12 + 0.45 * (cup.flow / MAX_FLOW);
    const carry = 0.6 * Math.min(1, 2.5 / Math.max(0.001, Math.hypot(hand.x, hand.z)));
    speed.x = hand.x * carry + mouth.x * away;
    speed.y = -0.25;
    speed.z = hand.z * carry + mouth.z * away;
    filling.pour(dt, out, cup.count, up, cup.flow / MAX_FLOW, (at, turn, size, hue, late) => {
      from.copy(at).applyMatrix4(body.matrixWorld);
      // Ten krok dolicza jeszcze Food.update, stąd odjęte `dt`.
      const { look } = food.spawn(from, speed, 0.4, late - dt);
      Object.assign(look, { size, hue });
      const { x, y, z, w } = tilted.multiplyQuaternions(rotation, turn);
      Object.assign(look.turn, { x, y, z, w });
    });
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
  };

  /** Ustawia cel; skok bez udawania, że to ruch ręki. */
  const aimAt = (p: Point, fresh: boolean) => {
    activeAt = performance.now();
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
      aimAt(clampToView(pick(x, y)), fresh);
      following = true;
    },
    place(at) {
      const p = clampToView(at);
      aimAt(p, Math.hypot(p.x - goal.x, p.z - goal.z) > 0.6);
    },
    release() {
      following = false;
    },
    press(strength) {
      activeAt = performance.now();
      press = strength;
      clicked = true;
    },
    lift() {
      press = 0;
    },
    held() {
      return following && shown > 0 ? goal : null;
    },
    update(dt, food) {
      if (dt <= 0) return;
      clock += dt;
      const now = performance.now();
      if (press > 0 || clicked || cup.tilt > cup.rest + 0.02 || cup.flow > 0) activeAt = now;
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

      shown = 1 - THREE.MathUtils.smoothstep(now - activeAt, IDLE_MS, IDLE_MS + FADE_MS);
      setOpacity(shown);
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
      // Im mniej karmy, tym mocniej puszczony kubek pokazuje wnętrze; przy sypaniu wraca do zwykłego ustawienia.
      const show = press > 0 || cup.flow > 0 || cup.count === 0 ? 0 : 1 - cup.count / CAPACITY;
      peek += (show - peek) * Math.min(1, dt * 5);
      nod.rotation.set(0.3 + PEEK * peek, VIEW.yaw, 0);
      turn.rotation.y = facing() - VIEW.yaw;
      body.rotation.y = Math.sin(clock * 1.1) * 0.1;
      root.position.y = HOVER + Math.sin(clock * 2.3) * 0.008;
      root.scale.setScalar(1);
      root.updateMatrixWorld(true);

      // Pion świata w układzie kubka.
      body.getWorldQuaternion(rotation);
      up.copy(up0).applyQuaternion(tilted.copy(rotation).invert());
      emit(out, dt, food);
      filling.shape(dt, cup.count, up, out > 0 || cup.flow > 0, cup.shake);
    },
  };
}
