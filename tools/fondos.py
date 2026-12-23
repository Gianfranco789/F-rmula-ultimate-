# PNG de scripts/fotos-fondo.mjs → game/assets/fondos/*.webp  (python3 tools/fondos.py DIR)
import sys, os, glob
from PIL import Image
src, dst = sys.argv[1], os.path.join(os.path.dirname(os.path.abspath(__file__)), '../game/assets/fondos'); os.makedirs(dst, exist_ok=True)
MENU = {'portada': 'menu-0', 'menu-1': 'menu-1', 'menu-3': 'menu-2', 'menu-4': 'menu-3', 'menu-5': 'menu-4'}   # tomas elegidas para el menú
tot = 0
for f in sorted(glob.glob(src + '/*.png')):
    n = os.path.basename(f)[:-4]
    if n.startswith('menu') or n == 'portada':
        if n not in MENU: continue
        n = MENU[n]
    o = f'{dst}/{n}.webp'; Image.open(f).convert('RGB').resize((1280, 720), Image.LANCZOS).save(o, quality=66, method=6); tot += os.path.getsize(o)
print(len(os.listdir(dst)), 'fotos', tot // 1024, 'KB')
