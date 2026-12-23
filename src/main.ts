import * as THREE from 'three';
import { Sound } from './audio/sound.ts';
import { DUCKS } from './config/models.ts';
import { Demo } from './game/demo.ts';
import { Flock } from './game/flock.ts';
import { Quality } from './game/quality.ts';
import { Food } from './game/food.ts';
import { POND, type Point } from './game/pond.ts';
import { setupControls } from './input/controls.ts';
import { DuckView } from './scene/duck.ts';
import { loadProps } from './scene/props.ts';
import { createCloudTexture, createSkyEnvironment, SUN } from './scene/sky.ts';
import { PelletView } from './scene/pellets.ts';
import { Water } from './scene/water.ts';
import { setupGuard } from './ui/guard.ts';
import { setupParentPanel } from './ui/parent-panel.ts';
import { loadSettings } from './ui/settings.ts';

async function start(): Promise<void> {
  const quality = new Quality();
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  // W wydaniu nie czekamy na raport kompilacji shaderów: skraca to start.
  renderer.debug.checkShaderErrors = import.meta.env.DEV;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  document.body.prepend(renderer.domElement);

  const [bottom, props, male, female] = await Promise.all([
    new THREE.TextureLoader().loadAsync('/assets/bottom.jpg'), loadProps(),
    DuckView.load(DUCKS.male), DuckView.load(DUCKS.female),
  ]);
  bottom.colorSpace = THREE.SRGBColorSpace;
  bottom.anisotropy = 4;
  bottom.wrapS = bottom.wrapT = THREE.MirroredRepeatWrapping;
  const clouds = createCloudTexture();
  const scene = new THREE.Scene();
  scene.environment = createSkyEnvironment(renderer, clouds);

  const sun = new THREE.DirectionalLight(0xfff1dc, 1.6);
  sun.position.copy(SUN);
  sun.layers.enableAll();
  scene.add(sun);

  const water = new Water(bottom, clouds);
  const pellets = new PelletView();
  const flock = new Flock();
  // Kolejność jak w Flock: trzy kaczory i dwie samice, każda trochę inna.
  const ducks = [
    male({ size: 1, tint: [1, 1, 1] }),
    female({ size: 0.98, tint: [1.15, 1.1, 1.05] }),
    male({ size: 0.94, tint: [1.25, 1.2, 1.15] }),
    female({ size: 0.9, tint: [1.45, 1.3, 1.1] }),
    male({ size: 1.06, tint: [0.85, 0.82, 0.8] }),
  ];
  const food = new Food();
  const marker = new THREE.Mesh(
    new THREE.RingGeometry(0.16, 0.2, 48),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, depthWrite: false }),
  );
  marker.rotation.x = -Math.PI / 2;
  marker.visible = false;
  marker.renderOrder = 3;
  scene.add(props, water.mesh, ...ducks.map((d) => d.root), pellets.mesh, marker);
  // Warstwa 1 odbija się w wodzie.
  for (const root of [props, ...ducks.map((d) => d.root)]) root.traverse((o) => o.layers.enable(1));

  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
  const focus = new THREE.Vector3(0, 0, -1.1);
  const home = new THREE.Vector3();
  const resize = () => {
    camera.aspect = innerWidth / innerHeight;
    // W węższym oknie kamera się cofa, żeby staw mieścił się w kadrze.
    const distance = 5 * Math.max(1, 1.3 / camera.aspect);
    // W pionie patrzymy bardziej z góry, żeby staw wypełniał kadr.
    const height = 0.72 + 0.4 * Math.max(0, 1 - camera.aspect);
    home.set(0, height * distance, focus.z + distance);
    camera.updateProjectionMatrix();
    // Limit pikseli: na dużych ekranach słaba karta nie nadąża z shaderem wody.
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5, Math.sqrt(quality.current.maxPixels / (innerWidth * innerHeight))));
    renderer.setSize(innerWidth, innerHeight);
    water.resize(innerWidth * renderer.getPixelRatio(), innerHeight * renderer.getPixelRatio());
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

  const splash = (p: Point) => {
    water.ripple(p, 0.55);
    sound.splash();
  };
  const updateControls = setupControls(renderer.domElement, document.getElementById('hand')!, {
    throwFood: (place, amount) => {
      demo.touch();
      food.throwFood(place, amount);
    },
    paused: () => panel.open(),
    pick,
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
  const wakes = flock.ducks.map(() => 0);
  let frames = 0;
  const previous = flock.ducks.map((d) => d.state);
  renderer.setAnimationLoop((now) => {
    timer.update(now);
    const dt = Math.min(0.05, timer.getDelta());
    if (quality.update(timer.getDelta())) {
      applySettings();
      resize();
    }
    if (panel.open()) {
      const { width, height } = renderer.domElement;
      panel.showFps(`${Math.round(quality.fps)} kl./s, obraz ${width}×${height}`);
    }
    time += dt;
    frames++;
    water.update(time);
    updateControls(dt);
    if (demo.update(dt) && settings.demo && !panel.open()) food.throwFood(demoPlace(), 2);
    food.update(dt, splash);
    flock.update(dt, food);
    flock.ducks.forEach((brain, i) => {
      if (brain.state !== previous[i]) {
        if (brain.state === 'eat') water.ripple(brain.position, 0.8);
        if (brain.state === 'happy' || (brain.state === 'notice' && Math.random() < 0.4)) sound.quack();
        previous[i] = brain.state;
      }
      // Ślad na wodzie tylko przy szybszym płynięciu; kręgów jest ograniczona liczba.
      wakes[i] -= dt;
      if (brain.speed > 0.3 && wakes[i] <= 0) {
        water.ripple(brain.position, 0.09);
        wakes[i] = 0.35;
      }
      ducks[i].update(brain, dt);
    });
    water.setDucks(flock.ducks);
    pellets.update(food, time);
    camera.position.set(home.x + Math.sin(time * 0.17) * 0.05, home.y + Math.sin(time * 0.23) * 0.025, home.z);
    camera.lookAt(focus);
    if (frames % quality.current.reflectionEvery === 0) water.renderReflection(renderer, scene, camera, focus);
    renderer.render(scene, camera);
    // Znacznik dla testu wersji produkcyjnej.
    if (frames === 10) document.documentElement.dataset.ready = '1';
  });

  if (import.meta.env.DEV) {
    // Do sprawdzania bramek i pomiaru kl./s z konsoli.
    Object.assign(window, { game: { flock, food, sound, panel, quality, renderer, scene, camera, frames: () => frames } });
  }
}

void start();
