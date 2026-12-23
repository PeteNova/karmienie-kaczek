#!/bin/sh
# Goły teren wersji 2: rzeźba i kafle podłoża. Użycie: sh scripts/build_terrain.sh [--final]
set -e
cd "$(dirname "$0")/.."
BLENDER="${BLENDER:-/c/Program Files/Blender Foundation/Blender 5.2/blender.exe}"
"$BLENDER" --background --factory-startup --python-exit-code 1 --python art/blender/build_terrain.py -- mesh mud sand gravel "$@"
npx gltf-transform meshopt public/assets/v2/terrain.glb public/assets/v2/terrain.glb
