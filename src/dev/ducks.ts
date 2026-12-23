// Porównanie do wyboru modeli (/scene.html?kaczki=1): kaczor i samica z v1 obok pary z Tripo,
// ta sama scena, światło, długość i kąt. Modele z Tripo są surowe (bez szkieletu), tylko do oglądu.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { DUCKS } from '../config/models.ts';
import { LIVE_LAYER } from '../scene/still.ts';
import { SUN_LOW } from '../scene/sunlight.ts';

/** Obrót do widoku z boku i lekko od przodu. */
const TURN = 1.05;
const Z = 0.2;

export function addDuckLights(scene: THREE.Scene): void {
  // Natężenia dobrane do daylight() ze sceny, żeby kaczki świeciły jak teren i kamienie.
  const sun = new THREE.DirectionalLight(new THREE.Color(1.02, 0.89, 0.69), Math.PI / SUN_LOW.y);
  sun.position.copy(SUN_LOW);
  const sky = new THREE.HemisphereLight(new THREE.Color(0.38, 0.39, 0.41), new THREE.Color(0.08, 0.08, 0.08), Math.PI);
  for (const light of [sun, sky]) {
    light.layers.enableAll();
    scene.add(light);
  }
}

export async function addDuckComparison(scene: THREE.Scene, camera: THREE.PerspectiveCamera): Promise<void> {
  addDuckLights(scene);

  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const load = async (url: string) => (await loader.loadAsync(url)).scene;
  const [male, female, drake, hen] = await Promise.all([
    load(DUCKS.male.url), load(DUCKS.female.url), load('/art/source/tripo/drake.glb'), load('/art/source/tripo/hen.glb'),
  ]);
  male.scale.setScalar(DUCKS.male.scale);
  female.scale.setScalar(DUCKS.female.scale);
  const length = (model: THREE.Object3D) => new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3()).z;
  // Tripo: długość 1 i spód na zerze; ta sama długość co w v1, zanurzona piąta część wysokości.
  for (const [model, like] of [[drake, male], [hen, female]] as const) {
    model.scale.setScalar(length(like));
    model.position.y = -0.2 * new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3()).y;
  }

  // Kaczor z Tripo patrzy w przeciwną stronę niż pozostałe.
  drake.rotation.y = Math.PI;

  const labels: [string, number][] = [['v1: kaczor', -1.65], ['v1: samica', -0.6], ['Tripo: kaczor', 0.5], ['Tripo: samica', 1.55]];
  [male, female, drake, hen].forEach((model, i) => {
    const root = new THREE.Group();
    root.add(model);
    const [text, x] = labels[i]!;
    root.position.set(x, 0, Z);
    root.rotation.y = TURN;
    root.traverse((o) => {
      o.layers.set(LIVE_LAYER);
      o.frustumCulled = false;
    });
    scene.add(root);

    camera.updateMatrixWorld();
    const at = new THREE.Vector3(x, 0, Z + 0.55).project(camera);
    const label = document.createElement('div');
    label.textContent = text;
    label.style.cssText = `position:fixed;left:${(at.x + 1) * 50}%;top:${(1 - at.y) * 50}%;transform:translateX(-50%);`
      + 'font:600 22px system-ui;color:#fff;background:#000a;padding:4px 10px;border-radius:6px';
    document.body.append(label);
  });
}
