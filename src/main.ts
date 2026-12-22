import * as THREE from 'three';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import { DUCKS } from './config/models.ts';
import { DuckBrain } from './game/duck-brain.ts';
import { Food } from './game/food.ts';
import { POND, type Point } from './game/pond.ts';
import { setupControls } from './input/controls.ts';
import { DuckView } from './scene/duck.ts';
import { loadBank } from './scene/bank.ts';
import { PelletView } from './scene/pellets.ts';
import { Water } from './scene/water.ts';

const ENV_ROTATION = 0;

async function start(): Promise<void> {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  document.body.prepend(renderer.domElement);

  const [env, bank, duck] = await Promise.all([
    new HDRLoader().loadAsync('/assets/env_2k.hdr'), loadBank(), DuckView.load(DUCKS.male),
  ]);
  env.mapping = THREE.EquirectangularReflectionMapping;
  const scene = new THREE.Scene();
  scene.background = env;
  scene.environment = env;
  scene.backgroundRotation.y = ENV_ROTATION;
  scene.environmentRotation.y = ENV_ROTATION;

  const sun = new THREE.DirectionalLight(0xfff1dc, 1.2);
  sun.position.set(2, 4, 2);
  scene.add(sun);

  const water = new Water(env, ENV_ROTATION);
  const pellets = new PelletView();
  const brain = new DuckBrain();
  const food = new Food();
  const marker = new THREE.Mesh(
    new THREE.RingGeometry(0.16, 0.2, 48),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, depthWrite: false }),
  );
  marker.rotation.x = -Math.PI / 2;
  marker.visible = false;
  marker.renderOrder = 3;
  scene.add(bank, water.mesh, duck.root, pellets.mesh, marker);

  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
  const focus = new THREE.Vector3(0, 0, -0.7);
  const home = new THREE.Vector3();
  const resize = () => {
    camera.aspect = innerWidth / innerHeight;
    // W węższym oknie kamera się cofa, żeby staw mieścił się w kadrze.
    const distance = 4.25 * Math.max(1, 1.3 / camera.aspect);
    // W pionie patrzymy bardziej z góry, żeby staw wypełniał kadr.
    const height = 0.45 + 0.5 * Math.max(0, 1 - camera.aspect);
    home.set(0, height * distance, focus.z + distance);
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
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

  const splash = (p: Point) => water.ripple(p, 0.55);
  const updateControls = setupControls(renderer.domElement, document.getElementById('hand')!, {
    throwFood: (place, amount) => food.throwFood(place, amount),
    pick,
    nearDucks: () => ({
      x: brain.position.x + Math.sin(brain.heading) * 0.55 + (Math.random() - 0.5) * 0.3,
      z: brain.position.z + Math.cos(brain.heading) * 0.55 + (Math.random() - 0.5) * 0.3,
    }),
    showTarget: (place) => {
      marker.visible = !!place;
      if (place) marker.position.set(place.x, 0.01, place.z);
    },
  });

  const timer = new THREE.Timer();
  timer.connect(document);
  let time = 0;
  let wake = 0;
  let frames = 0;
  let previous = brain.state;
  renderer.setAnimationLoop((now) => {
    timer.update(now);
    const dt = Math.min(0.05, timer.getDelta());
    time += dt;
    frames++;
    water.update(time);
    updateControls(dt);
    food.update(dt, splash);
    brain.update(dt, food);
    if (brain.state !== previous) {
      if (brain.state === 'eat') water.ripple(brain.position, 0.8);
      previous = brain.state;
    }
    wake -= dt * brain.speed;
    if (wake <= 0) {
      water.ripple(brain.position, 0.1);
      wake = 0.2;
    }
    duck.update(brain, dt);
    water.setDuck(brain);
    pellets.update(food, time);
    camera.position.set(home.x + Math.sin(time * 0.17) * 0.05, home.y + Math.sin(time * 0.23) * 0.025, home.z);
    camera.lookAt(focus);
    renderer.render(scene, camera);
  });

  if (import.meta.env.DEV) {
    // Do sprawdzania bramek i pomiaru kl./s z konsoli.
    Object.assign(window, { game: { brain, food, renderer, scene, camera, frames: () => frames } });
  }
}

void start();
