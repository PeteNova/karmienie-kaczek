// Animacje w ruchu (/scene.html?ruch=1): kaczor z v1 i z Tripo grają po kolei te same klipy.
// ?ruch=1&klip=eat&czas=0.3 zatrzymuje wybraną klatkę.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { ANIMATIONS, DUCKS } from '../config/models.ts';
import { LIVE_LAYER } from '../scene/still.ts';
import { addDuckLights } from './ducks.ts';

/** Ile sekund trwa pokaz jednego klipu (krótsze się powtarzają). */
const SHOW = 4;

export async function addDuckMotion(scene: THREE.Scene, query: URLSearchParams): Promise<(seconds: number) => void> {
  addDuckLights(scene);
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const ducks = await Promise.all([DUCKS.male.url, '/assets/duck_male_tripo.glb'].map(async (url, i) => {
    const gltf = await loader.loadAsync(url);
    const root = new THREE.Group();
    gltf.scene.scale.setScalar(DUCKS.male.scale);
    root.add(gltf.scene);
    root.position.set(i ? 0.85 : -0.85, 0, 0.3);
    root.rotation.y = 1.25;
    root.traverse((o) => {
      o.layers.set(LIVE_LAYER);
      o.frustumCulled = false;
    });
    scene.add(root);
    return { mixer: new THREE.AnimationMixer(gltf.scene), clips: gltf.animations };
  }));

  const label = document.createElement('div');
  label.style.cssText = 'position:fixed;left:50%;bottom:12%;transform:translateX(-50%);'
    + 'font:600 24px system-ui;color:#fff;background:#000a;padding:6px 14px;border-radius:6px';
  document.body.append(label);

  const frozen = query.get('klip');
  let shown = '';
  let last: number | undefined;
  const update = (seconds: number) => {
    const name = frozen ?? ANIMATIONS[Math.floor(seconds / SHOW) % ANIMATIONS.length]!;
    if (name !== shown) {
      shown = name;
      label.textContent = `v1 (lewo) i Tripo (prawo): ${name}`;
      for (const { mixer, clips } of ducks) {
        mixer.stopAllAction();
        mixer.clipAction(THREE.AnimationClip.findByName(clips, name)!).play();
      }
    }
    const step = last === undefined ? 0 : Math.min(seconds - last, 0.1);
    last = seconds;
    for (const { mixer } of ducks) {
      if (frozen) mixer.setTime(Number(query.get('czas') ?? 0));
      else mixer.update(step);
    }
  };
  update(0);
  return update;
}
