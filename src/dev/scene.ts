// Podgląd budowanej sceny z kamery gry (tylko serwer deweloperski): /scene.html
// ?widok=bok pokazuje rzeźbę z ukosa, ?siatka=1 siatkę modelu.
import * as THREE from 'three';
import { loadTerrain } from '../scene/terrain.ts';
import { frameCamera } from '../scene/view.ts';

const query = new URLSearchParams(location.search);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setClearColor(0x8fa3b0);
document.body.append(renderer.domElement);
const scene = new THREE.Scene();
const terrain = await loadTerrain(renderer.capabilities.getMaxAnisotropy());
scene.add(terrain);
if (query.has('siatka')) (terrain.material as THREE.ShaderMaterial).wireframe = true;

const camera = new THREE.PerspectiveCamera(50, 1, 0.05, 150);
const draw = () => {
  renderer.setSize(innerWidth, innerHeight);
  frameCamera(camera, innerWidth / innerHeight);
  if (query.get('widok') === 'bok') {
    camera.position.set(-9, 6.5, 6);
    camera.lookAt(0.5, -0.5, -4.5);
  }
  renderer.render(scene, camera);
};
addEventListener('resize', draw);
draw();
document.documentElement.dataset.ready = '1';
