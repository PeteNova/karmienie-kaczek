// Światło dla kaczek i karmy (materiały three.js), dobrane do daylight() ze sceny,
// żeby świeciły jak teren i kamienie.
import * as THREE from 'three';
import { SUN_LOW } from './sunlight.ts';

export function addDuckLights(scene: THREE.Scene): void {
  const sun = new THREE.DirectionalLight(new THREE.Color(1.02, 0.89, 0.69), Math.PI / SUN_LOW.y);
  sun.position.copy(SUN_LOW);
  const sky = new THREE.HemisphereLight(new THREE.Color(0.38, 0.39, 0.41), new THREE.Color(0.08, 0.08, 0.08), Math.PI);
  for (const light of [sun, sky]) {
    // Także w lustrzanym odbiciu kaczek.
    light.layers.enableAll();
    scene.add(light);
  }
}
