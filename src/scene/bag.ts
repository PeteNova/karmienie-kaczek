// Woreczek z ziarnem: model 3D rysowany nad sceną, w pikselach ekranu. Chodzi za myszą, kołysze się,
// a przy rzucie przechyla i sypie. Przy dotyku i klawiaturze pojawia się na chwilę nad miejscem rzutu.
import * as THREE from 'three';

const SIZE = 66; // piksele na jednostkę modelu (worek ma ok. 1,85 wysokości)
const LIP = new THREE.Vector2(-0.66, 1.77); // dolna warga otworu: wokół niej worek się przechyla
const REST = 0.55; // lekki przechył w spoczynku
const POUR = 0.85; // dodatkowy przechył przy sypaniu
const ABOVE = new THREE.Vector2(22, -62); // otwór względem miejsca, w które leci ziarno (piksele)

/** Profil worka (promień, wysokość): pękate dno, zwężenie pod sznurkiem, wywinięty brzeg. */
const PROFILE: [number, number][] = [
  [0.02, 0], [0.55, 0.02], [0.82, 0.18], [0.9, 0.45], [0.85, 0.78], [0.68, 1.08], [0.52, 1.3],
  [0.5, 1.42], [0.6, 1.6], [0.74, 1.74], [0.78, 1.82], [0.71, 1.84], [0.6, 1.72], [0.52, 1.56],
];
const GRAINS = [0xd29a52, 0xe6c27a, 0xe6c27a, 0xead6a4, 0xf0ab2a, 0x93a24a];

export interface Bag {
  /** Mysz: woreczek idzie za wskaźnikiem. */
  follow(x: number, y: number): void;
  /** Dotyk, rysik, klawiatura: nie śledzi wskaźnika. */
  release(): void;
  /** Sypnięcie w miejsce ekranu (x, y); zwraca punkt ekranu, z którego wylatuje ziarno. */
  pour(x: number, y: number): THREE.Vector2;
  render(renderer: THREE.WebGLRenderer, dt: number): void;
}

function weave(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#8d6c43';
  g.fillRect(0, 0, 64, 64);
  for (let y = 0; y < 64; y += 8) {
    for (let x = 0; x < 64; x += 8) {
      const across = ((x + y) / 8) % 2 === 0;
      const light = 62 + Math.random() * 30;
      g.fillStyle = `rgb(${light + 108}, ${light + 76}, ${light + 34})`;
      g.fillRect(x + (across ? 0 : 1), y + (across ? 1 : 0), across ? 8 : 6, across ? 6 : 8);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(9, 5);
  return texture;
}

function sack(): THREE.BufferGeometry {
  const SEG = 72;
  const position: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  PROFILE.forEach(([r, y], i) => {
    for (let k = 0; k <= SEG; k++) {
      const a = (k / SEG) * Math.PI * 2;
      // Nierówne wypchanie i fałdy przy zawiązaniu.
      const lumps = 0.05 * Math.sin(a * 3 + y * 4) + 0.035 * Math.sin(a * 5 - y * 7 + 1);
      const pleat = 0.055 * Math.sin(a * 11 + y * 2) * Math.exp(-(((y - 1.4) / 0.25) ** 2));
      const rr = r * (1 + lumps + pleat);
      const rim = 0.07 * Math.sin(a * 5 + 1) * Math.max(0, y - 1.5) / 0.3;
      position.push(Math.cos(a) * rr, y + rim, Math.sin(a) * rr);
      uv.push(k / SEG, i / (PROFILE.length - 1));
      if (i && k < SEG) {
        const b = (i - 1) * (SEG + 1) + k;
        const c = i * (SEG + 1) + k;
        index.push(b, c, b + 1, b + 1, c, c + 1);
      }
    }
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

function cord(points: THREE.Vector3[], material: THREE.Material, closed = false): THREE.Mesh {
  return new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points, closed), 64, 0.04, 8, closed), material);
}

function model(): THREE.Group {
  const bag = new THREE.Group();
  const map = weave();
  bag.add(new THREE.Mesh(sack(), new THREE.MeshStandardMaterial({ map, bumpMap: map, bumpScale: 2, roughness: 0.95, side: THREE.DoubleSide })));

  const rope = new THREE.MeshStandardMaterial({ color: 0x5f4226, roughness: 0.9 });
  for (const y of [1.34, 1.43]) {
    const ring = Array.from({ length: 16 }, (_, i) => {
      const a = (i / 16) * Math.PI * 2;
      return new THREE.Vector3(Math.cos(a) * 0.55, y + 0.015 * Math.sin(a * 3), Math.sin(a) * 0.55);
    });
    bag.add(cord(ring, rope, true));
  }
  for (const side of [-1, 1]) {
    const tail = [0, 0.33, 0.66, 1].map((t) => new THREE.Vector3(side * (0.04 + 0.22 * t), 1.39 - 0.55 * t * t, 0.57 + 0.14 * Math.sin(t * 2.4)));
    bag.add(cord(tail, rope));
  }

  // Kopczyk ziarna w otworze.
  const count = 320;
  const heap = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ roughness: 0.55 }), count);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = 0.56 * Math.sqrt(Math.random());
    dummy.position.set(Math.cos(a) * r, 1.55 + 0.3 * (1 - (r / 0.56) ** 2) + Math.random() * 0.06, Math.sin(a) * r);
    dummy.rotation.set(Math.random() - 0.5, Math.random() * 6, Math.random() - 0.5);
    const kind = Math.floor(Math.random() * GRAINS.length);
    const round = kind >= 4;
    dummy.scale.set(round ? 0.065 : 0.1, round ? 0.055 : 0.043, round ? 0.065 : 0.043);
    dummy.updateMatrix();
    heap.setMatrixAt(i, dummy.matrix);
    heap.setColorAt(i, color.setHex(GRAINS[kind]));
  }
  bag.add(heap);
  return bag;
}

export function createBag(): Bag {
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(0, 1, 1, 0, -2000, 2000);
  scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x6b5636, 1.6));
  const sun = new THREE.DirectionalLight(0xfff0d6, 2.4);
  sun.position.set(-1, 1.2, 1);
  scene.add(sun);

  // pivot stoi w miejscu dolnej wargi otworu; przechył (z) obraca worek wokół niej.
  const pivot = new THREE.Group();
  const lean = new THREE.Group();
  const body = model();
  body.position.set(-LIP.x, -LIP.y, 0);
  body.rotation.y = 0.15;
  lean.add(body);
  pivot.add(lean);
  // Lekko ku widzowi, żeby było widać ziarno w środku.
  pivot.rotation.x = 0.42;
  pivot.visible = false;
  scene.add(pivot);

  const at = new THREE.Vector2(); // otwór w pikselach ekranu (y w dół)
  let following = false;
  let clock = 0;
  let poured = 10; // sekundy od ostatniego sypnięcia
  let tilt = 0; // 0 = spoczynek, 1 = sypie
  let swing = 0;
  let spin = 0;
  let lastX = 0;
  let shown = 0;

  return {
    follow(x, y) {
      if (!following) lastX = x + ABOVE.x;
      following = true;
      at.set(x + ABOVE.x, y + ABOVE.y);
    },
    release() {
      following = false;
    },
    pour(x, y) {
      if (!following) {
        at.set(x + ABOVE.x, y + ABOVE.y);
        lastX = at.x;
      }
      poured = 0;
      return at.clone();
    },
    render(renderer, dt) {
      clock += dt;
      poured += dt;
      shown = following || poured < 0.9 ? Math.min(1, shown + dt * 9) : Math.max(0, shown - dt * 5);
      pivot.visible = shown > 0;
      if (!shown) return;

      // Wahadło: szarpnięcie myszą kołysze workiem, potem gaśnie.
      const speed = THREE.MathUtils.clamp((at.x - lastX) / Math.max(dt, 0.001), -2000, 2000);
      lastX = at.x;
      spin += (-swing * 90 - spin * 7 + speed * 0.012) * dt;
      swing = THREE.MathUtils.clamp(swing + spin * dt, -0.6, 0.6);
      // Sypanie: szybki przechył z lekkim przerzutem i powrót.
      const goal = poured < 0.35 ? 1 : 0;
      tilt += (goal - tilt) * Math.min(1, dt * (goal ? 16 : 7));
      const shake = tilt * Math.sin(clock * 38) * 0.05;

      lean.rotation.z = REST + POUR * tilt + swing + shake + Math.sin(clock * 1.7) * 0.035;
      body.rotation.y = 0.15 + Math.sin(clock * 1.1) * 0.12;
      const squash = 1 + Math.sin(poured * 22) * Math.exp(-poured * 6) * 0.08;
      pivot.scale.set(SIZE * shown * (2 - squash), SIZE * shown * squash, SIZE * shown);

      const size = renderer.getSize(new THREE.Vector2());
      camera.right = size.x;
      camera.top = size.y;
      camera.updateProjectionMatrix();
      pivot.position.set(at.x, size.y - at.y + Math.sin(clock * 2.3) * 2, 0);

      renderer.autoClear = false;
      renderer.clearDepth();
      renderer.render(scene, camera);
      renderer.autoClear = true;
    },
  };
}
