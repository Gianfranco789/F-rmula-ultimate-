#!/bin/bash
# Construye los monoplazas: build_cars.sh [f1|f2|todos] [rapido]. Compresión propia (normales de 12 bits: la laca refleja como un
# espejo y con los 8–10 bits del build.sh general se verían escalones) → game/assets/car_*.glb
set -e
cd "$(dirname "$0")"; B=${BLENDER:-/opt/fu/blender/blender}; GT=${GT:-/opt/fu/npm/node_modules/.bin/gltf-transform}
[ "${1:-todos}" = todos ] && L="f1 f2" || L=$1
for k in $L; do
  nice -n 5 "$B" -b --factory-startup -t 2 --python-exit-code 1 --python car_$k.py -- $2 $3 | grep '^\[\|^AO\|^exp\|rror'
  "$GT" meshopt out/car_$k.glb ../../game/assets/car_$k.glb --level medium --quantize-position 15 --quantize-normal 12 --quantize-texcoord 14 | tail -3
  ls -la ../../game/assets/car_$k.glb
done
