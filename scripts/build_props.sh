#!/bin/sh
# Kamienie, głazy, gałęzie, trawa: modele, układ i cienie na terenie. Użycie: sh scripts/build_props.sh [--final]
set -e
cd "$(dirname "$0")/.."
BLENDER="${BLENDER:-/c/Program Files/Blender Foundation/Blender 5.2/blender.exe}"
"$BLENDER" --background --factory-startup --python-exit-code 1 --python art/blender/build_props.py -- models place shadow "$@"
npx gltf-transform webp public/assets/v2/props.glb public/assets/v2/props.glb --quality 88
npx gltf-transform meshopt public/assets/v2/props.glb public/assets/v2/props.glb
