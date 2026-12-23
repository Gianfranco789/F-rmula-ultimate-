# Convierte los atlas con alfa de out/tmp (world_trees.py, world_gente.py) a WebP conservando el color bajo el alfa (exact=True).  python3 world_atlas.py
from PIL import Image; import os
h = os.path.dirname(os.path.abspath(__file__))
for a, b in (('atlas', 'arboles'), ('gente', 'gente')):
    if os.path.exists(f'{h}/out/tmp/{a}.png'): Image.open(f'{h}/out/tmp/{a}.png').save(f'{h}/../../game/assets/world_{b}.webp', quality=84, alpha_quality=90, method=6, exact=True)
