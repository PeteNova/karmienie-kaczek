#!/bin/sh
# Renderuje dno i wypala elementy nad wodą. Użycie: sh scripts/build_water.sh [--final]
set -e
cd "$(dirname "$0")/.."
BLENDER="${BLENDER:-/c/Program Files/Blender Foundation/Blender 5.2/blender.exe}"
"$BLENDER" --background --factory-startup --python-exit-code 1 --python art/blender/build_water.py -- "$@"
npx gltf-transform webp public/assets/props.glb public/assets/props.glb --quality 85
npx gltf-transform meshopt public/assets/props.glb public/assets/props.glb
ls -l public/assets/props.glb public/assets/bottom.jpg
