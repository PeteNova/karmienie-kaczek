// Podgląd budowanej sceny z kamery gry (tylko serwer deweloperski): /scene.html
// ?goly=1 sam teren; ?widok=bok pokazuje rzeźbę z ukosa, ?siatka=1 siatkę modelu, ?pomiar=1 mierzy kl./s, ?wprost=1 bez zapamiętanego obrazu,
// ?sucho=1 bez wody, ?kaczki=1 porównanie modeli kaczek,
// ?ruch=1 animacje kaczora z v1 i z Tripo. Kliknięcie w wodę robi krąg.
import * as THREE from 'three';
import { addDuckComparison } from './ducks.ts';
import { addDuckMotion } from './motion.ts';
import { loadFloating } from '../scene/floating.ts';
import { createPondWater } from '../scene/pond-water.ts';
import { loadScenery } from '../scene/scenery.ts';
import { createStill } from '../scene/still.ts';
import { castSunShadows } from '../scene/sunlight.ts';
import { loadTerrain } from '../scene/terrain.ts';
import { frameCamera } from '../scene/view.ts';
import { waterUniforms } from '../scene/wet.ts';

const query = new URLSearchParams(location.search);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setClearColor(0x8fa3b0);
document.body.append(renderer.domElement);
const scene = new THREE.Scene();
const terrain = await loadTerrain(4);
scene.add(terrain);
const scenery = query.has('goly') ? undefined : await loadScenery();
if (scenery) scene.add(scenery.root);
castSunShadows(renderer, scene);
if (query.has('sucho') || query.has('goly')) waterUniforms.uWater.value = -100;
const still = createStill(renderer, scene);
const water = query.has('sucho') || query.has('goly') ? undefined : createPondWater(renderer, scene, still);
if (water) scene.add(water.mesh);
const floating = water ? await loadFloating((at) => water.ripple(at, 0.45)) : undefined;
if (floating) scene.add(floating.mesh);
if (query.has('siatka')) (terrain.material as THREE.ShaderMaterial).wireframe = true;

const camera = new THREE.PerspectiveCamera(50, 1, 0.05, 150);
const resize = () => {
  renderer.setSize(innerWidth, innerHeight);
  frameCamera(camera, innerWidth / innerHeight);
  if (query.get('widok') === 'bok') {
    camera.position.set(-9, 6.5, 6);
    camera.lookAt(0.5, -0.5, -4.5);
  }
  still.refresh(camera);
  water?.refresh(camera);
  console.info('nieruchome: trójkąty', renderer.info.render.triangles, 'wywołania', renderer.info.render.calls);
  if (query.has('wprost')) {
    // Do porównania: wszystko rysowane wprost na ekran, bez zapamiętanego obrazu.
    camera.layers.enableAll();
    scene.traverse((o) => { if (o.renderOrder === -1) o.visible = false; });
    renderer.render(scene, camera);
  } else still.render(camera);
};
const draw = (seconds: number) => {
  scenery?.update(seconds);
  water?.update(seconds);
  floating?.update(seconds);
  motion?.(seconds);
  still.render(camera);
};
addEventListener('resize', resize);
addEventListener('pointerdown', (e) => {
  const ray = new THREE.Raycaster();
  camera.layers.enableAll();
  ray.setFromCamera(new THREE.Vector2((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2), camera);
  const at = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3());
  if (at) water?.ripple(at, 0.8);
});
resize();
if (query.has('kaczki')) await addDuckComparison(scene, camera);
const motion = query.has('ruch') ? await addDuckMotion(scene, query) : undefined;
console.info('co klatkę: trójkąty', renderer.info.render.triangles, 'wywołania', renderer.info.render.calls);
if (query.has('pomiar')) {
  // Średnia liczba klatek na sekundę z 5 s, po sekundzie rozgrzewki.
  let frames = 0;
  let start = 0;
  renderer.setAnimationLoop((now) => {
    draw(now / 1000);
    if (!start) start = now;
    if (now - start > 1000) frames++;
    if (now - start < 6000) return;
    console.info('kl./s', ((frames - 1) / 5).toFixed(1), innerWidth, innerHeight);
    renderer.setAnimationLoop(null);
    document.documentElement.dataset.ready = '1';
  });
} else {
  document.documentElement.dataset.ready = '1';
  renderer.setAnimationLoop((now) => draw(now / 1000));
}
