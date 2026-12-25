// Ruchoma samica jest zapisana z rozłożonymi skrzydłami, a do pływania składają je kształty (morph targets)
// liczone przez kartę dla każdego wierzchołka w każdej klatce i w każdym przebiegu. Póki kaczka nimi nie
// rusza, wystarczy siatka z tymi kształtami policzonymi raz, przy wczytaniu.
import * as THREE from 'three';

export interface Calm {
  geometry: THREE.BufferGeometry;
  /** Wartości kształtów wliczone w siatkę; `jaw` jest pominięty, bo dziób otwiera się i przy pływaniu. */
  rest: number[];
  jaw: number | undefined;
}

/** Siatka z wliczonymi kształtami; pozostałe cechy wierzchołków są wspólne z oryginałem. */
export function calmed(source: THREE.BufferGeometry, influences: readonly number[]): Calm {
  const jaw = source.userData.jaw as number | undefined;
  const geometry = new THREE.BufferGeometry();
  geometry.setIndex(source.index);
  for (const [name, attribute] of Object.entries(source.attributes)) geometry.setAttribute(name, attribute);
  for (const name of ['position', 'normal'] as const) {
    const base = source.attributes[name]!;
    const out = new Float32Array(base.count * 3);
    for (let v = 0; v < base.count; v++) for (let k = 0; k < 3; k++) out[v * 3 + k] = base.getComponent(v, k);
    source.morphAttributes[name]?.forEach((shape, i) => {
      const weight = i === jaw ? 0 : influences[i]!;
      if (!weight) return;
      for (let v = 0; v < base.count; v++) for (let k = 0; k < 3; k++) out[v * 3 + k]! += weight * shape.getComponent(v, k);
    });
    geometry.setAttribute(name, new THREE.BufferAttribute(out, 3));
  }
  if (jaw !== undefined) geometry.morphAttributes.position = [source.morphAttributes.position![jaw]!];
  geometry.morphTargetsRelative = true;
  return { geometry, rest: [...influences], jaw };
}

/** Czy kształty mają teraz dokładnie te wartości, które są wliczone w siatkę. */
export function isCalm({ rest, jaw }: Calm, influences: readonly number[]): boolean {
  return rest.every((value, i) => i === jaw || Math.abs(influences[i]! - value) < 1e-3);
}

/** Zamiennik siatki na tym samym szkielecie i z tym samym materiałem. */
export function calmTwin(mesh: THREE.SkinnedMesh, { geometry }: Calm): THREE.SkinnedMesh {
  const twin = new THREE.SkinnedMesh(geometry, mesh.material);
  twin.position.copy(mesh.position);
  twin.quaternion.copy(mesh.quaternion);
  twin.scale.copy(mesh.scale);
  twin.bind(mesh.skeleton, mesh.bindMatrix);
  twin.frustumCulled = false;
  return twin;
}
