#!/bin/bash
# Genera los modelos del juego: tools/blender/build.sh car_f1.py [args]
# Ejecuta el script en Blender sin ventana; el script exporta a tools/blender/out/<nombre>.glb y aquí se comprime a game/assets/.
set -e
cd "$(dirname "$0")"; BLENDER=${BLENDER:-/opt/fu/blender/blender}; GT=${GT:-/opt/fu/npm/node_modules/.bin/gltf-transform}
mkdir -p out ../../game/assets; stamp=$(mktemp)
nice -n 5 "$BLENDER" -b --factory-startup --threads "${THREADS:-2}" --python-exit-code 1 --python "$1" -- "${@:2}"
for f in out/*.glb; do [ "$f" -nt "$stamp" ] || continue
  n=$(basename "$f"); "$GT" optimize "$f" "../../game/assets/$n" --compress meshopt --texture-compress webp --texture-size "${TEX:-2048}" --simplify false --flatten false --join false --instance false --palette false
  ls -la "../../game/assets/$n"
done
rm -f "$stamp"
