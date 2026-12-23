# Versiones livianas (Baja y Media) de las texturas grandes → game/assets/m/
import os
from PIL import Image
A = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../game/assets')
L = {**{f'people_cara_{i}': 1024 for i in range(4)}, 'people_mask': 1024, 'people_n': 1024, 'world_arboles': 1024, 'world_gente': 1024, **{f'world_{t}_{k}': 512 for t in ('asfalto', 'grava', 'hierba', 'arena') for k in 'cn'}}
for n, w in L.items():
    i = Image.open(f'{A}/{n}.webp'); i = i.resize((w, i.height * w // i.width), Image.LANCZOS); i.save(f'{A}/m/{n}.webp', quality=88, method=6, exact=True)
print(sum(os.path.getsize(f'{A}/m/{n}.webp') for n in L) // 1024, 'KB', len(L))
