#!/bin/bash
# Compresión meshopt de las personas → game/assets/people*.glb
set -e
cd "$(dirname "$0")"; GT=${GT:-/opt/fu/npm/node_modules/.bin/gltf-transform}
for k in people people_caras; do
  "$GT" resample out/$k.glb out/tmp/$k.r.glb --tolerance 0.0004 >/dev/null 2>&1 || cp out/$k.glb out/tmp/$k.r.glb
  "$GT" meshopt out/tmp/$k.r.glb ../../game/assets/$k.glb --level medium --quantize-position 14 --quantize-normal 10 --quantize-texcoord 12 | tail -1
  rm -f out/tmp/$k.r.glb; ls -la ../../game/assets/$k.glb
done
