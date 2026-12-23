#!/bin/sh
# Kamienie, głazy, gałęzie, trawa: modele, układ i cienie na terenie. Użycie: sh scripts/build_props.sh [--final]
# Sama trawa bez liczenia kamieni od nowa: STAGES="tufts place shadow" sh scripts/build_props.sh --final
set -e
cd "$(dirname "$0")/.."
BLENDER="${BLENDER:-/c/Program Files/Blender Foundation/Blender 5.2/blender.exe}"
"$BLENDER" --background --factory-startup --python-exit-code 1 --python art/blender/build_props.py -- ${STAGES:-models place shadow} "$@"
# Kompresja tylko po świeżym eksporcie modeli: powtórzona psułaby tekstury.
case "${STAGES:-models}" in *models*)
  npx gltf-transform webp public/assets/v2/props.glb public/assets/v2/props.glb --quality 88
  npx gltf-transform meshopt public/assets/v2/props.glb public/assets/v2/props.glb
esac
