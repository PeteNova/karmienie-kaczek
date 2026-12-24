// Modele nie mają szczęki, więc dolna połówka dzioba powstaje przy wczytaniu: trójkąty pod linią dzioba
// dostają własne wierzchołki i cel odkształcenia „otwarty” (obrót wokół kącika).
import * as THREE from 'three';

const GAPE = 0.38; // rad przy pełnym otwarciu

export function openableBill(skin: THREE.SkinnedMesh, mouth: readonly [number, number][]): void {
  const head = skin.skeleton.bones.findIndex((b) => b.name === 'head');
  const geometry = skin.geometry;
  const count = geometry.attributes.position!.count;
  const joints = geometry.attributes.skinIndex!;
  const weights = geometry.attributes.skinWeight!;
  const rest = Array.from({ length: count }, (_, i) => skin.getVertexPosition(i, new THREE.Vector3()).applyMatrix4(skin.matrixWorld));
  const ofHead = (i: number) => {
    let w = 0;
    for (let k = 0; k < 4; k++) if (joints.getComponent(i, k) === head) w += weights.getComponent(i, k);
    return w > 0.5;
  };
  const [z0, y0] = mouth[0]!;
  const lineY = (z: number) => {
    const next = mouth.findIndex(([at]) => at >= z);
    if (next <= 0) return mouth[next === 0 ? 0 : mouth.length - 1]![1];
    const [a, b] = [mouth[next - 1]!, mouth[next]!];
    return a[1] + ((z - a[0]) / (b[0] - a[0])) * (b[1] - a[1]);
  };

  const index = Array.from(geometry.index!.array);
  const copies = new Map<number, number>(); // wierzchołek -> jego kopia w żuchwie
  for (let t = 0; t < index.length; t += 3) {
    const corners = index.slice(t, t + 3);
    const z = corners.reduce((sum, i) => sum + rest[i]!.z, 0) / 3;
    const y = corners.reduce((sum, i) => sum + rest[i]!.y, 0) / 3;
    if (z <= z0 || y >= lineY(z) || !corners.every(ofHead)) continue;
    corners.forEach((i, k) => {
      if (!copies.has(i)) copies.set(i, count + copies.size);
      index[t + k] = copies.get(i)!;
    });
  }

  // Wszystkie cechy wierzchołków z dołożonymi kopiami (w tych samych typach co w pliku).
  for (const [name, source] of Object.entries(geometry.attributes)) {
    const size = source.itemSize;
    const interleaved = source instanceof THREE.InterleavedBufferAttribute;
    const data = interleaved ? source.data.array : source.array;
    const stride = interleaved ? source.data.stride : size;
    const offset = interleaved ? source.offset : 0;
    const out = new (data.constructor as new (n: number) => typeof data)((count + copies.size) * size);
    const put = (to: number, from: number) => {
      for (let k = 0; k < size; k++) out[to * size + k] = data[from * stride + offset + k]!;
    };
    for (let i = 0; i < count; i++) put(i, i);
    for (const [from, to] of copies) put(to, from);
    geometry.setAttribute(name, new THREE.BufferAttribute(out, size, source.normalized));
  }
  geometry.setIndex(index);

  // Przesunięcia liczone w pozie spoczynkowej i przeniesione z powrotem do układu siatki.
  const bone = skin.skeleton.bones[head]!;
  const toRest = new THREE.Matrix4().copy(skin.matrixWorld).multiply(skin.bindMatrixInverse)
    .multiply(bone.matrixWorld).multiply(skin.skeleton.boneInverses[head]!).multiply(skin.bindMatrix);
  const back = new THREE.Matrix3().setFromMatrix4(toRest.invert());
  const delta = new Float32Array((count + copies.size) * 3);
  const move = new THREE.Vector3();
  for (const [from, to] of copies) {
    const p = rest[from]!;
    const angle = GAPE * THREE.MathUtils.smoothstep(p.z, z0, z0 + 0.015);
    const y = p.y - y0;
    const z = p.z - z0;
    move.set(0, y * Math.cos(angle) - z * Math.sin(angle) - y, z * Math.cos(angle) + y * Math.sin(angle) - z).applyMatrix3(back);
    move.toArray(delta, to * 3);
  }
  geometry.morphAttributes.position = [new THREE.BufferAttribute(delta, 3)];
  geometry.morphTargetsRelative = true;
  skin.updateMorphTargets();
}
