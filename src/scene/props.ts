import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

/** Rośliny i kamienie nad wodą (art/blender/build_water.py); światło w atrybucie _light. */
export async function loadProps(): Promise<THREE.Group> {
  const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync('/assets/props.glb');
  gltf.scene.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    const source = object.material as THREE.MeshStandardMaterial;
    object.geometry.setAttribute('color', object.geometry.getAttribute('_light'));
    // Liście lilii: ciemniejsze i mniej jaskrawe niż po wypaleniu.
    if (source.name.startsWith('pad')) source.color.multiply(new THREE.Color(0.42, 0.5, 0.45));
    object.material = new THREE.MeshBasicMaterial({
      map: source.map,
      color: source.color,
      vertexColors: true,
      side: THREE.DoubleSide,
      alphaTest: source.alphaTest > 0 || source.transparent ? 0.5 : 0,
    });
  });
  return gltf.scene;
}
