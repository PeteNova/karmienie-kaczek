// To, co kaczka ma pod wodą (nogi, zanurzony dziób i głowa, tył przy nurkowaniu): druga kopia siatki,
// tylko poniżej tafli. Rysowana do osobnego obrazu, który shader wody załamuje i przykrywa odbiciem.
import * as THREE from 'three';

export function underwater(mesh: THREE.SkinnedMesh, vivid: string): THREE.SkinnedMesh {
  const material = (mesh.material as THREE.MeshStandardMaterial).clone();
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', 'varying float vHeight;\nvoid main() {')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vHeight = (modelMatrix * vec4(transformed, 1.0)).y;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', 'varying float vHeight;\nvoid main() {')
      .replace('#include <map_fragment>', `if (vHeight > 0.0) discard;
        #include <map_fragment>
        diffuseColor.rgb = max(mix(vec3(dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722))), diffuseColor.rgb, ${vivid}), 0.0);`)
      // Im głębiej, tym bardziej w barwie wody.
      .replace('#include <opaque_fragment>', `outgoingLight = mix(outgoingLight, vec3(0.06, 0.055, 0.025), 1.0 - exp(vHeight * 1.6));
        #include <opaque_fragment>`);
  };
  material.customProgramCacheKey = () => `underwater-${vivid}`;
  const copy = new THREE.SkinnedMesh(mesh.geometry, material);
  copy.position.copy(mesh.position);
  copy.quaternion.copy(mesh.quaternion);
  copy.scale.copy(mesh.scale);
  copy.bind(mesh.skeleton, mesh.bindMatrix);
  copy.frustumCulled = false;
  return copy;
}
