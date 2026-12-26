#!/bin/bash
# Reconstruye las personas de principio a fin (ver LICENSES/PERSONAS.md para obtener MPFB2 y los recursos CC0).
# uso: people_all.sh [desde]   pasos: 1 tela · 2 cabezas · 3 montaje · 4 pintura · 5 animación y exportación · 6 cabezas
cd "$(dirname "$0")"; export FU_MH=${FU_MH:-/tmp/claude-0/s/651015956059/scratchpad/mh} BLENDER_USER_RESOURCES=${FU_MH:-/tmp/claude-0/s/651015956059/scratchpad/mh}/bl
B() { nice -n 5 ${BLENDER:-/opt/fu/blender/blender} -b -t 2 --python-exit-code 1 --python "$@" 2>&1 | grep '^\[\|rror\|line'; }
N=${1:-1}
[ $N -le 1 ] && B people_suit.py
[ $N -le 2 ] && B people_heads.py
[ $N -le 3 ] && B people_build.py
[ $N -le 4 ] && nice -n 5 python3 people_paint.py && python3 people_paint.py mec
[ $N -le 5 ] && B people_anim.py && ./people_pack.sh
[ $N -le 6 ] && B people_caras.py -- 0 1 2 3 4 5 6 7 8 9 10 11 && ./people_pack.sh caras
true
