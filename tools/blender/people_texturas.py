# Texturas de las cabezas: atlas (2048, y 1024 en m/) y primer plano (1024×1536, y mitad en m/) → game/assets/
import os, sys; from PIL import Image; from concurrent.futures import ProcessPoolExecutor
WORK = os.environ['FU_MH'] + '/work'; OUT = os.environ.get('FU_ASSETS', os.path.dirname(os.path.abspath(__file__)) + '/../../game/assets') + '/'
def uno(i):
    a = Image.open(f'{WORK}/head_{i}.png'); a.save(OUT + f'people_cara_{i}.webp', quality=80, method=6, alpha_quality=80); a.resize((1024, 1024), Image.LANCZOS).save(OUT + f'm/people_cara_{i}.webp', quality=86, method=6, exact=True)
    f = Image.open(f'{WORK}/head_{i}_f.png'); f.save(OUT + f'people_frente_{i}.webp', quality=82, method=6, alpha_quality=70, exact=True); f.resize((512, 768), Image.LANCZOS).save(OUT + f'm/people_frente_{i}.webp', quality=84, method=6, alpha_quality=70, exact=True)
if __name__ == '__main__':
    with ProcessPoolExecutor(3) as x: list(x.map(uno, [int(a) for a in sys.argv[1:]] or range(12)))
