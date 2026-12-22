#!/bin/sh
# Wypala brzeg i kompresuje go. Użycie: sh scripts/build_bank.sh [--final]
set -e
cd "$(dirname "$0")/.."
BLENDER="${BLENDER:-/c/Program Files/Blender Foundation/Blender 5.2/blender.exe}"
"$BLENDER" --background --factory-startup --python-exit-code 1 --python art/blender/build_bank.py -- "$@"
npx gltf-transform webp public/assets/bank.glb public/assets/bank.glb --quality 85
npx gltf-transform meshopt public/assets/bank.glb public/assets/bank.glb
ls -l public/assets/bank.glb
