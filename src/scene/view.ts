// Kamera wersji 2, odtworzona ze zdjęć w art/images; te same liczby ma art/blender/layout.py.
import * as THREE from 'three';
import { CAMERA } from '../game/pond.ts';

export const EYE = new THREE.Vector3(0, CAMERA.y, CAMERA.z);
const FOV = 50;
const PITCH = 29;
const ASPECT = 16 / 9;
const HALF = THREE.MathUtils.degToRad(FOV / 2);
// Po F11 okno robi się węższe niż z paskami przeglądarki. Część szerokości odzyskujemy, dodając obraz u dołu:
// kompromis, bo przy pełnej szerokości było za dużo dna.
const FULL_HALF_WIDTH = Math.tan(HALF) * 1.9; // tangens połowy kąta w poziomie
const MOST_HALF = THREE.MathUtils.degToRad(33); // dalej w pionie nie rozszerzamy
/** W oknie jeszcze węższym (tablet pionowo) widać co najmniej taką część szerokości zdjęcia. */
const MIN_HALF_WIDTH = Math.tan(HALF) * ASPECT * 0.7;
/** Górna krawędź kadru zostaje zawsze tyle poniżej horyzontu: wyżej nie ma już stawu. */
const BELOW_HORIZON = THREE.MathUtils.degToRad(PITCH - FOV / 2);

/** O tyle stopni w każdą stronę można obrócić widok wokół stawu. */
export const MAX_YAW = THREE.MathUtils.degToRad(25);
const PIVOT = new THREE.Vector3(0, 0, CAMERA.pivot);
const UP = new THREE.Vector3(0, 1, 0);

/** Ustawia kąt i pochylenie. Górna krawędź kadru zostaje w miejscu, w pionie przybywa pierwszego planu. */
export function frameCamera(camera: THREE.PerspectiveCamera, aspect: number, yaw = 0): void {
  const half = Math.max(HALF, Math.atan(MIN_HALF_WIDTH / aspect), Math.min(MOST_HALF, Math.atan(FULL_HALF_WIDTH / aspect)));
  camera.aspect = aspect;
  camera.fov = THREE.MathUtils.radToDeg(half * 2);
  camera.position.copy(EYE).sub(PIVOT).applyAxisAngle(UP, yaw).add(PIVOT);
  camera.rotation.set(-(half + BELOW_HORIZON), yaw, 0, 'YXZ');
  camera.updateProjectionMatrix();
}
