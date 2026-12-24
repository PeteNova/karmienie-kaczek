// Kamera wersji 2, odtworzona ze zdjęć w art/images; te same liczby ma art/blender/layout.py.
import * as THREE from 'three';
import { CAMERA } from '../game/pond.ts';

export const EYE = new THREE.Vector3(0, CAMERA.y, CAMERA.z);
const FOV = 50;
const PITCH = 29;
const ASPECT = 16 / 9;
const HALF = THREE.MathUtils.degToRad(FOV / 2);
/** W węższym oknie widać co najmniej taką część szerokości zdjęcia (tangens połowy kąta). */
const MIN_HALF_WIDTH = Math.tan(HALF) * ASPECT * 0.7;

/** O tyle stopni w każdą stronę można obrócić widok wokół stawu. */
export const MAX_YAW = THREE.MathUtils.degToRad(25);
const PIVOT = new THREE.Vector3(0, 0, CAMERA.pivot);
const UP = new THREE.Vector3(0, 1, 0);

/** Ustawia kąt i pochylenie. Górna krawędź kadru zostaje w miejscu, w pionie przybywa pierwszego planu. */
export function frameCamera(camera: THREE.PerspectiveCamera, aspect: number, yaw = 0): void {
  const half = Math.max(HALF, Math.atan(MIN_HALF_WIDTH / aspect));
  camera.aspect = aspect;
  camera.fov = THREE.MathUtils.radToDeg(half * 2);
  camera.position.copy(EYE).sub(PIVOT).applyAxisAngle(UP, yaw).add(PIVOT);
  camera.rotation.set(-(THREE.MathUtils.degToRad(PITCH) - HALF + half), yaw, 0, 'YXZ');
  camera.updateProjectionMatrix();
}
