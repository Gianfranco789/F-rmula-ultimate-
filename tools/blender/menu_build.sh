#!/bin/bash
# Escenario de los menús: modela, hornea y exporta (tools/blender/menu_build.sh [fast] [--pack])
# Igual que build.sh, pero conserva UV1 (mapa de luz) y COLOR_0 (luz por vértice), que el optimizador general descarta.
set -e
cd "$(dirname "$0")"; B=${BLENDER:-/opt/fu/blender/blender}; GT=${GT:-/opt/fu/npm/node_modules/.bin/gltf-transform}; A=../../game/assets; mkdir -p out "$A"
if [ "$1" != "--pack" ]; then
  nice -n 5 "$B" -b --factory-startup --threads "${THREADS:-2}" --python-exit-code 1 --python menu_garage.py -- "$@" > out/menu_garage.log 2>&1
fi
nice -n 5 "$B" -b --factory-startup --threads 2 --python-exit-code 1 --python menu_props.py -- > out/menu_props.log 2>&1
for n in menu_garage menu_trophy; do
  "$GT" optimize out/$n.glb out/tmp_$n.glb --compress false --texture-compress webp --simplify false --flatten false --join false --instance false --palette false --prune-attributes false
  "$GT" meshopt out/tmp_$n.glb $A/$n.glb --quantize-texcoord 15 --quantize-position 15; rm out/tmp_$n.glb
done
python3 - <<'P'
import numpy as np
from PIL import Image
# filtro bilateral: quita el grano que el reductor de ruido deja en los paneles pequeños sin emborronar los bordes
def bil(a, R=4, sr=26., it=2):
    a = a.astype(np.float32)
    for _ in range(it):
        L = a.mean(2); num = np.zeros_like(a); den = np.zeros(L.shape, np.float32)
        for dy in range(-R, R + 1):
            for dx in range(-R, R + 1):
                if dx * dx + dy * dy > R * R + 1: continue
                b = np.roll(a, (dy, dx), (0, 1)); w = np.exp(-(dx * dx + dy * dy) / (R * R) - ((b.mean(2) - L) / sr) ** 2); num += b * w[..., None]; den += w
        a = num / den[..., None]
    return np.clip(a + .5, 0, 255).astype(np.uint8)
for n in ('menu_garage_floor_lm', 'menu_garage_lm'): Image.fromarray(bil(np.load(f'out/{n}.npy'))).save(f'../../game/assets/{n}.webp', quality=92, method=6)
P
ls -la $A/menu_*
