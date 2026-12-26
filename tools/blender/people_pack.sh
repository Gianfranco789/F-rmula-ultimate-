#!/bin/bash
# Compresión meshopt de las personas → game/assets/people.glb · con «caras»: cada cabeza en su archivo (people_cara_N.glb) y sus texturas
set -e
cd "$(dirname "$0")"; GT=${GT:-/opt/fu/npm/node_modules/.bin/gltf-transform}; export GT; mkdir -p out/tmp
M() { "$GT" meshopt "$1" "$2" --level medium --quantize-position 14 --quantize-normal 10 --quantize-texcoord 12 >/dev/null; }; export -f M
if [ "$1" = caras ]; then
  export AS=${FU_ASSETS:-../../game/assets}; ls out/caras/*.glb | xargs -P 3 -I{} bash -c 'M {} $AS/$(basename {})'; python3 people_texturas.py; exit
fi
"$GT" resample out/people.glb out/tmp/people.r.glb --tolerance 0.0004 >/dev/null 2>&1 || cp out/people.glb out/tmp/people.r.glb
M out/tmp/people.r.glb ../../game/assets/people.glb; rm -f out/tmp/people.r.glb; ls -la ../../game/assets/people.glb
