import * as THREE from 'three';
import { Sound } from './audio/sound.ts';
import { DUCKS } from './config/models.ts';
import { Demo } from './game/demo.ts';
import { Flock } from './game/flock.ts';
import { Quality } from './game/quality.ts';
import { Food } from './game/food.ts';
import { CAMERA, OBSTACLES, POND, REACH, VIEW, type Point } from './game/pond.ts';
import { setupControls } from './input/controls.ts';
import { DuckView } from './scene/duck.ts';
import { readBed } from './scene/bed.ts';
import { floatingTwigs } from './scene/bed-details.ts';
import { loadFloating } from './scene/floating.ts';
import { createBucket } from './scene/bucket.ts';
import { addDuckLights } from './scene/lights.ts';
import { createPondWater } from './scene/pond-water.ts';
import { DRIFT_SPOTS, loadScenery } from './scene/scenery.ts';
import { BANK_CIRCLES } from './scene/bank.ts';
import { loadTreeImage } from './scene/trees.ts';
import { createSpray } from './scene/spray.ts';
import { createStill, LIVE_LAYER, MIRROR_LAYER, SUNKEN_LAYER } from './scene/still.ts';
import { castSunShadows } from './scene/sunlight.ts';
import { loadTerrain } from './scene/terrain.ts';
import { frameCamera, MAX_TILT, MAX_YAW, MIN_TILT } from './scene/view.ts';
import { PelletView } from './scene/pellets.ts';
import { createIntro } from './ui/intro.ts';
import { setupGuard } from './ui/guard.ts';
import { setupParentPanel } from './ui/parent-panel.ts';
import { loadSettings } from './ui/settings.ts';

async function start(): Promise<void> {
  const quality = new Quality();
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  // W wydaniu nie czekamy na raport kompilacji shaderów: skraca to start.
  renderer.debug.checkShaderErrors = import.meta.env.DEV;
  renderer.setClearColor(0x8fa3b0);
  document.body.prepend(renderer.domElement);

  const [terrain, scenery, male, rigged, anatomy, tree] = await Promise.all([
    loadTerrain(4), loadScenery(), DuckView.load(DUCKS.male), DuckView.load(DUCKS.rigged), DuckView.load(DUCKS.anatomy), loadTreeImage(),
  ]);
  OBSTACLES.solid = [...scenery.solid, ...BANK_CIRCLES];
  OBSTACLES.twigs = scenery.twigs;
  OBSTACLES.blocked = scenery.mask.blocked;

  const scene = new THREE.Scene();
  scene.add(terrain, scenery.root);
  // Cienie i nieruchomy obraz powstają raz, zanim na wodzie pojawi się coś ruchomego.
  castSunShadows(renderer, scene);
  const bed = readBed(renderer, scene);
  const twigs = floatingTwigs(scenery.root, scenery.rocks);
  scenery.addShadows(bed);
  const still = createStill(renderer, scene);
  const water = createPondWater(renderer, scene, still, tree, scenery.rocks, scenery.waterline);
  const floating = await loadFloating(bed, (at) => water.ripple(at, 0.45));
  /** Krąg na tafli porusza też liście. */
  const ripple = (at: Point, strength: number, radius?: number) => {
    water.ripple(at, strength, radius);
    floating.ripple(at, strength);
    twigs?.ripple(at, strength);
  };
  addDuckLights(scene);

  const drops = createSpray();
  const pellets = new PelletView();
  const flock = new Flock();
  // Kolejność jak w Flock: trzy samice i dwa kaczory, każda kaczka trochę inna. Samice to model
  // z ruchomymi skrzydłami.
  const ducks = [
    anatomy({ size: 0.98, tint: [1.1, 1.06, 1.02] }),
    male({ size: 1, tint: [1.45, 1.45, 1.45], vivid: 1.7 }),
    rigged({ size: 0.95, tint: [1.0, 0.97, 0.95] }),
    male({ size: 0.97, tint: [1.5, 1.46, 1.44], vivid: 1.7 }),
    rigged({ size: 1.01, tint: [1.16, 1.1, 1.08] }),
  ];
  const food = new Food();
  food.hitSurface = scenery.mask.hit;
  const marker = new THREE.Mesh(
    new THREE.RingGeometry(0.16, 0.2, 48),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, depthWrite: false }),
  );
  marker.rotation.x = -Math.PI / 2;
  marker.visible = false;
  marker.renderOrder = 3;
  scene.add(water.mesh, floating.mesh, floating.sunken, floating.shadows, ...ducks.map((d) => d.root), pellets.mesh, drops.mesh, marker);
  for (const o of [pellets.mesh, marker]) o.layers.set(LIVE_LAYER);
  pellets.mesh.layers.enable(MIRROR_LAYER);
  for (const duck of ducks) {
    duck.root.traverse((o) => {
      o.layers.set(LIVE_LAYER);
      o.layers.enable(MIRROR_LAYER);
    });
    for (const o of duck.sunken) o.layers.set(SUNKEN_LAYER);
  }

  const camera = new THREE.PerspectiveCamera(50, 1, 0.05, 150);
  let yaw = 0;
  let tilt = 0;
  let turned = false;
  let rest = 0; // ile jeszcze sekund do powrotu pełnej ostrości po obrocie
  const SETTLE = 0.3;
  /** Po obrocie kamery nieruchomy obraz i odbicie brzegu trzeba narysować od nowa. */
  /** Karmić można tam, gdzie widać wodę, więc gra musi znać aktualny kadr. */
  const framed = () => {
    VIEW.yaw = yaw;
    VIEW.pitch = -camera.rotation.x;
    VIEW.y = camera.position.y;
    VIEW.z = CAMERA.pivot + Math.hypot(camera.position.x, camera.position.z - CAMERA.pivot);
    VIEW.tanHalf = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect;
    // Karmić można aż po dolną krawędź kadru: tu trafia w wodę promień tuż nad nią.
    const low = VIEW.pitch + Math.atan(0.97 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
    REACH.near = THREE.MathUtils.clamp(VIEW.z - VIEW.y / Math.tan(low), 1.8, 2.5);
  };
  const view = (shore = true) => {
    framed();
    still.refresh(camera);
    water.refresh(camera, shore);
  };
  const sharpness = () => {
    const full = Math.min(devicePixelRatio, 1.5);
    // W czasie obrotu nieruchoma scena jest rysowana od nowa co klatkę, więc ma mniej pikseli.
    const turning = rest > 0 ? (quality.auto ? 0.4 : 0.7) : 1;
    renderer.setPixelRatio(full * quality.ratio(innerWidth * innerHeight * full * full) * Math.sqrt(turning));
    renderer.setSize(innerWidth, innerHeight);
  };
  const resize = () => {
    // Słaba karta nie nadąża z shaderem wody w pełnej rozdzielczości, więc tu się ją dobiera.
    sharpness();
    camera.aspect = innerWidth / innerHeight;
    frameCamera(camera, camera.aspect, yaw, tilt);
    // W węższym oknie staw do pływania jest węższy, żeby kaczki nie wychodziły poza kadr.
    POND.rx = Math.min(2.8, Math.max(2.2, (2.8 * camera.aspect) / 1.6));
    view();
  };
  addEventListener('resize', resize);
  resize();

  const raycaster = new THREE.Raycaster();
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const pick = (x: number, y: number): Point => {
    raycaster.setFromCamera(new THREE.Vector2((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2), camera);
    const hit = raycaster.ray.intersectPlane(plane, new THREE.Vector3());
    if (hit) return { x: hit.x, z: hit.z };
    const d = raycaster.ray.direction;
    return { x: camera.position.x + d.x * 20, z: POND.cz - 20 };
  };

  const settings = loadSettings();
  const sound = new Sound();
  const demo = new Demo();
  const applySettings = () => {
    if (quality.setMode(settings.graphics)) resize();
    sound.settings(settings.volume, settings.ambient);
    const count = Math.min(settings.ducks, quality.current.maxDucks);
    if (count !== flock.ducks.length) flock.setCount(count);
    ducks.forEach((duck, i) => { duck.root.visible = i < count; });
    if (!settings.fullscreen && document.fullscreenElement) void document.exitFullscreen();
  };
  applySettings();
  setupGuard(settings, () => {
    sound.unlock();
    demo.touch();
  });
  const panel = setupParentPanel(settings, applySettings);

  // Wspólny krąg dla ziaren, które wpadły razem: im ich więcej, tym wyraźniejszy, ale zawsze delikatny.
  const splash = (p: Point, grains: number) => {
    ripple(p, Math.min(0.55, 0.22 + 0.03 * grains));
    sound.splash();
  };
  const bucket = createBucket(pick);
  scene.add(bucket.root);
  bucket.root.traverse((o) => {
    o.layers.set(LIVE_LAYER);
    o.layers.enable(MIRROR_LAYER);
  });
  let showing = 0; // ile sekund pokaz jeszcze trzyma kubek
  const updateControls = setupControls(renderer.domElement, bucket, {
    active: () => {
      demo.touch();
      showing = 0;
    },
    paused: () => panel.open(),
    rotate: (across, down) => {
      // Przeciągnięcie przez całe okno to cały zakres; świat idzie za ręką.
      const next = THREE.MathUtils.clamp(yaw - (across / innerWidth) * MAX_YAW * 2, -MAX_YAW, MAX_YAW);
      const lean = THREE.MathUtils.clamp(tilt + (down / innerHeight) * (MAX_TILT - MIN_TILT), MIN_TILT, MAX_TILT);
      turned ||= next !== yaw || lean !== tilt;
      yaw = next;
      tilt = lean;
    },
    nearDucks: () => {
      const duck = flock.ducks[Math.floor(Math.random() * flock.ducks.length)];
      return {
        x: duck.position.x + Math.sin(duck.heading) * 0.65 + (Math.random() - 0.5) * 0.3,
        z: duck.position.z + Math.cos(duck.heading) * 0.65 + (Math.random() - 0.5) * 0.3,
      };
    },
    showTarget: (place) => {
      marker.visible = !!place;
      if (place) marker.position.set(place.x, 0.01, place.z);
    },
  });

  const demoPlace = (): Point => ({ x: (Math.random() - 0.5) * 3, z: POND.cz + (Math.random() - 0.5) * 2 });

  const timer = new THREE.Timer();
  timer.connect(document);
  let time = 0;
  let frames = 0;
  const previous = flock.ducks.map((d) => d.state);
  // Dziób pod wodą: plusk przy przebiciu tafli i kręgi, dopóki w niej pracuje.
  const bills = ducks.map(() => ({ under: false, wait: 0 }));
  const tip = new THREE.Vector3();
  const intro = createIntro();
  // Woda stale lekko obmywa to, co stoi blisko: co chwilę drobny krąg tuż przy którymś z obiektów.
  const washed = [...scenery.solid.filter((o) => o.z > -0.4 && o.r >= 0.09), ...DRIFT_SPOTS];
  let wash = 0;
  renderer.setAnimationLoop((now) => {
    timer.update(now);
    // Pierwsza klatka potrafi mieć czas sprzed utworzenia zegara, czyli ujemny krok.
    const dt = THREE.MathUtils.clamp(timer.getDelta(), 0, 0.05);
    // Klatki z obrotu są droższe i nie mówią, co karta potrafi na co dzień.
    if (rest <= 0 && quality.update(timer.getDelta())) {
      applySettings();
      resize();
    }
    if (panel.open()) {
      const { width, height } = renderer.domElement;
      panel.showFps(`${Math.round(quality.fps)} kl./s, obraz ${width}×${height}`);
    }
    time += dt;
    frames++;
    // Obrót rysuje nieruchomą scenę od nowa w każdej klatce, więc na ten czas obraz ma mniej pikseli,
    // a odbicie brzegu odświeża się co czwartą klatkę. Po zatrzymaniu wraca pełna jakość.
    if (turned) {
      turned = false;
      if (rest <= 0) {
        rest = SETTLE;
        sharpness();
      }
      rest = SETTLE;
      frameCamera(camera, camera.aspect, yaw, tilt);
      view(frames % 4 === 0);
    } else if (rest > 0 && (rest -= dt) <= 0) {
      sharpness();
      view();
    }
    scenery.update(time);
    updateControls(dt);
    if (demo.update(dt) && settings.demo && !panel.open() && !bucket.pressed) {
      bucket.place(demoPlace());
      bucket.press(1);
      showing = 1.3;
    }
    if (showing > 0 && (showing -= dt) <= 0) bucket.lift();
    bucket.update(dt, food);
    food.update(dt, splash, flock.ducks);
    flock.update(dt, food, panel.open() ? null : bucket.held());
    flock.ducks.forEach((brain, i) => {
      if (brain.state !== previous[i]) {
        if (brain.state === 'happy' || (brain.state === 'notice' && Math.random() < 0.4)) sound.quack();
        if (brain.state === 'shake') sound.splash(0.12);
        previous[i] = brain.state;
      }
      ducks[i].update(brain, dt, drops.spray);
      for (const kick of ducks[i].kicks) ripple(kick.at, kick.strength, kick.radius);
      if (ducks[i].slam > 0) sound.splash(0.16 * ducks[i].slam);
      const bill = bills[i]!;
      const under = ducks[i].bill(tip).y < 0;
      bill.wait -= dt;
      if (brain.state === 'eat') {
        // Kęs: krąg przy wejściu dzioba w wodę, drobne zmarszczki, gdy w niej skubie, i słabszy krąg przy wyjściu.
        if (under !== bill.under) {
          ripple(tip, under ? 0.5 : 0.3);
          if (under) sound.splash(0.12);
          bill.under = under;
          bill.wait = 0.14;
        } else if (under && bill.wait <= 0) {
          ripple({ x: tip.x + (Math.random() - 0.5) * 0.06, z: tip.z + (Math.random() - 0.5) * 0.06 }, 0.24);
          bill.wait = 0.14;
        }
      } else if (brain.state === 'skim') {
        // Dziób leży na wodzie: tylko drobne kręgi, bez plusków przy każdym drgnięciu.
        bill.under = under;
        if (bill.wait <= 0) {
          ripple(tip, 0.18);
          bill.wait = 0.22;
        }
      } else if (under !== bill.under) {
        ripple(tip, 0.8);
        if (under) sound.splash();
        bill.under = under;
        bill.wait = 0.16;
      } else if (under && bill.wait <= 0) {
        ripple({ x: tip.x + (Math.random() - 0.5) * 0.08, z: tip.z + (Math.random() - 0.5) * 0.08 }, 0.35);
        bill.wait = 0.16;
      }
    });
    // Co trzecia grubsza kropla zostawia widoczny krążek; więcej zlałoby się w szum.
    drops.update(dt, (at, size) => { if (size > 0.0026 && Math.random() < 0.35) water.ripple(at, 0.05 + size * 22, 0.045); });
    water.setDucks(flock.ducks);
    if ((wash -= dt) <= 0 && washed.length) {
      wash = 0.22;
      const o = washed[Math.floor(Math.random() * washed.length)]!;
      const side = Math.random() * Math.PI * 2;
      // Tylko fala, bez poruszania liści: te mają zostać na swoich miejscach.
      water.ripple({ x: o.x + Math.cos(side) * (o.r + 0.06), z: o.z + Math.sin(side) * (o.r + 0.06) }, 0.22);
    }
    // Fale dopiero po ruchu kaczek, żeby ślad powstawał tam, gdzie kaczka jest w tej klatce.
    water.update(time);
    const { waves, wind } = water.surface();
    floating.update(time, waves, wind, flock.ducks);
    twigs?.update(dt, time, wind, flock.ducks);
    pellets.update(food, waves, flock.ducks);
    // Odbicie kaczek co klatkę: spóźnione o klatkę odkleja się od płynącej kaczki.
    water.reflectDucks();
    water.renderSunken(camera);
    still.render(camera);
    if (frames >= 10) intro(renderer.domElement);
    // Znacznik dla testu wersji produkcyjnej.
    if (frames === 10) document.documentElement.dataset.ready = '1';
  });

  if (import.meta.env.DEV) {
    // Do sprawdzania bramek i pomiaru kl./s z konsoli.
    Object.assign(window, { game: { flock, ducks, food, bucket, sound, bed, floating, twigs, panel, quality, renderer, scene, camera, frames: () => frames } });
  }
}

void start();
