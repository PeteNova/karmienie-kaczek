// Modele nie mają szczęki, więc dolna połówka dzioba powstaje przy wczytaniu: trójkąty pod linią dzioba
// dostają własne wierzchołki i cel odkształcenia „otwarty” (obrót wokół kącika). Żeby przez otwarty dziób
// nie było widać na wylot, sam dziób dostaje też ścianki od środka (cecha `inside`). Reszta kaczki zostaje
// jednostronna: inaczej w odbiciu, uciętym pod taflą, widać środek kadłuba jako pasek na linii wody.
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
  // Dokładane wierzchołki: z którego oryginału, czy rusza się z żuchwą i czy to ścianka od środka.
  const added: { from: number; lower: boolean; inside: boolean }[] = [];
  const copy = (made: Map<number, number>, v: number, lower: boolean, inside: boolean) => {
    let to = made.get(v);
    if (to === undefined) {
      made.set(v, to = count + added.length);
      added.push({ from: v < count ? v : added[v - count]!.from, lower, inside });
    }
    return to;
  };
  const jaw = new Map<number, number>();
  const lining = new Map<number, number>();
  const triangles = index.length;
  for (let t = 0; t < triangles; t += 3) {
    const corners = index.slice(t, t + 3);
    const z = corners.reduce((sum, i) => sum + rest[i]!.z, 0) / 3;
    const y = corners.reduce((sum, i) => sum + rest[i]!.y, 0) / 3;
    if (z <= z0 || !corners.every(ofHead)) continue;
    const lower = y < lineY(z);
    if (lower) corners.forEach((v, k) => { index[t + k] = copy(jaw, v, true, false); });
    // Ta sama ścianka widziana od środka: odwrotna kolejność wierzchołków.
    for (const k of [0, 2, 1]) index.push(copy(lining, index[t + k]!, lower, true));
  }
  const total = count + added.length;

  // Wszystkie cechy wierzchołków z dołożonymi kopiami (w tych samych typach co w pliku).
  for (const [name, source] of Object.entries(geometry.attributes)) {
    const size = source.itemSize;
    const interleaved = source instanceof THREE.InterleavedBufferAttribute;
    const data = interleaved ? source.data.array : source.array;
    const stride = interleaved ? source.data.stride : size;
    const offset = interleaved ? source.offset : 0;
    const out = new (data.constructor as new (n: number) => typeof data)(total * size);
    const put = (to: number, from: number) => {
      for (let k = 0; k < size; k++) out[to * size + k] = data[from * stride + offset + k]!;
    };
    for (let i = 0; i < count; i++) put(i, i);
    added.forEach(({ from }, i) => put(count + i, from));
    geometry.setAttribute(name, new THREE.BufferAttribute(out, size, source.normalized));
  }
  geometry.setIndex(index);
  geometry.setAttribute('inside', new THREE.BufferAttribute(Float32Array.from({ length: total }, (_, v) => (v >= count && added[v - count]!.inside ? 1 : 0)), 1));

  // Model z ruchomymi skrzydłami ma już swoje kształty; ostatni z nich czeka pusty na otwarty dziób.
  const { morphAttributes } = geometry;
  const shapes = morphAttributes.position?.length ?? 0;
  for (const list of Object.values(morphAttributes)) {
    list.forEach((source, at) => {
      const out = new Float32Array(total * 3);
      for (let v = 0; v < total; v++) {
        const from = v < count ? v : added[v - count]!.from;
        for (let k = 0; k < 3; k++) out[v * 3 + k] = source.getComponent(from, k);
      }
      list[at] = new THREE.BufferAttribute(out, 3);
    });
  }

  // Przesunięcia liczone w pozie spoczynkowej i przeniesione z powrotem do układu siatki.
  const bone = skin.skeleton.bones[head]!;
  const toRest = new THREE.Matrix4().copy(skin.matrixWorld).multiply(skin.bindMatrixInverse)
    .multiply(bone.matrixWorld).multiply(skin.skeleton.boneInverses[head]!).multiply(skin.bindMatrix);
  const back = new THREE.Matrix3().setFromMatrix4(toRest.invert());
  const delta = new Float32Array(total * 3);
  const move = new THREE.Vector3();
  added.forEach(({ from, lower }, i) => {
    if (!lower) return;
    const p = rest[from]!;
    const angle = GAPE * THREE.MathUtils.smoothstep(p.z, z0, z0 + 0.015);
    const y = p.y - y0;
    const z = p.z - z0;
    move.set(0, y * Math.cos(angle) - z * Math.sin(angle) - y, z * Math.cos(angle) + y * Math.sin(angle) - z).applyMatrix3(back);
    move.toArray(delta, (count + i) * 3);
  });
  const jawAt = Math.max(0, shapes - 1);
  (morphAttributes.position ??= [])[jawAt] = new THREE.BufferAttribute(delta, 3);
  geometry.morphTargetsRelative = true;
  geometry.userData.jaw = jawAt;
  const influences = skin.morphTargetInfluences?.slice();
  skin.updateMorphTargets();
  influences?.forEach((value, i) => { skin.morphTargetInfluences![i] = value; });
}
