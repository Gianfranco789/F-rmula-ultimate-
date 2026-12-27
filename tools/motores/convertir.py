#!/usr/bin/env python3
"""Convierte las grabaciones libres (ver LICENSES/MOTORES.md) en bucles de motor para el juego.
Uso: python3 -I convertir.py CARPETA_FUENTES [--depurar CARPETA]
CARPETA_FUENTES contiene s181187.mp3, s185152.mp3 y s670114.mp3 (vistas previas HQ de freesound.org).
Necesita numpy, scipy, ffmpeg y node. Escribe game/assets/motores/{f1,f2,fx}.mp3 y motores.json.

Método: en cada tramo se sigue la frecuencia de encendido (suma de armónicos + camino continuo), se remuestrea para dejarla
constante (el tramo acelerando se vuelve un régimen estable), se corta un número entero de encendidos (múltiplo de 6, un ciclo
del V6), se cierra el bucle con fundido y se alinea la fase. La capa de retención se deriva de la de gas (grabaciones libres
sin acelerador no hay) y ambas llevan mezclado un poco del sintetizador de cigüeñal para el carácter de V6."""
import sys, os, json, subprocess, tempfile
import numpy as np
from scipy import signal

SR = 44100
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', '..', 'game', 'assets', 'motores')

# tramo (inicio, fin en s), rango de búsqueda de la frecuencia de encendido (Hz), frecuencia final del bucle (Hz = rpm/20), duración
SETS = {
    'f1': ('s181187.mp3', [
        (12.20, 13.20, 380, 580, 270, .60),
        (6.75, 7.55, 380, 640, 330, .60),
        (7.75, 9.00, 440, 600, 440, .80),
        (10.95, 11.80, 440, 640, 560, .70)]),
    'f2': ('s185152.mp3', [
        (16.20, 17.60, 130, 230, 200, .75),
        (17.15, 18.10, 180, 300, 280, .60),
        (18.95, 19.85, 240, 340, 360, .65),
        (19.70, 20.55, 280, 400, 430, .60)]),
}
MIX_SINT = {'f1': (.32, .65), 'f2': (.30, .60)}      # sintetizador mezclado: (gas, retención), respecto del RMS real
CORTE_RET = {'f1': 1900, 'f2': 1300}

def leer(f, a, b):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-ss', str(a), '-t', str(b - a), '-i', f, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).astype(float)

def seguir(x, lo, hi, win=4096, hop=256):
    """frecuencia fundamental por cuadro: suma de armónicos y programación dinámica para que no salte"""
    nfft = 16384; w = np.hanning(win); xp = np.pad(x, (win // 2, win // 2), 'reflect')
    cand = np.arange(lo, hi + .5, 1.0); frames = range(0, len(x), hop); S = []
    hz = np.arange(nfft // 2 + 1) * SR / nfft
    for i in frames:
        m = np.abs(np.fft.rfft(xp[i:i + win] * w, nfft)) ** .5
        m = np.maximum(m - signal.medfilt(m, 61), 0)
        S.append(sum(np.interp(cand * k, hz, m) * (1 / k ** .35) for k in range(1, 8)))
    S = np.array(S); S /= S.max(axis=1, keepdims=True) + 1e-9
    n, c = S.shape; acc = S[0].copy(); back = np.zeros((n, c), int); jump = 14
    for t in range(1, n):
        best = np.full(c, -1e9); arg = np.zeros(c, int)
        for d in range(-jump, jump + 1):
            v = np.roll(acc, d) - .012 * abs(d)
            if d > 0: v[:d] = -1e9
            elif d < 0: v[d:] = -1e9
            up = v > best; best[up] = v[up]; arg[up] = np.arange(c)[up] - d
        acc = best + S[t]; back[t] = arg
    path = [int(np.argmax(acc))]
    for t in range(n - 1, 0, -1): path.append(back[t][path[-1]])
    f = cand[path[::-1]]
    f = signal.savgol_filter(f, min(len(f) // 2 * 2 - 1, 15), 2)
    return np.interp(np.arange(len(x)), np.arange(n) * hop, f)

def aplanar(x, f0, ft):
    ph = np.cumsum(f0) / SR                                   # encendidos transcurridos en la entrada
    n = int((ph[-1] - ph[0]) * SR / ft)
    pos = np.interp(ph[0] + np.arange(n) * ft / SR, ph, np.arange(len(x)))
    from scipy.ndimage import map_coordinates
    return map_coordinates(x, [pos], order=3, mode='reflect')

def residual(y, ft):
    """segunda pasada: corrige el temblor que queda midiendo la fase de la línea de encendido"""
    sos = signal.butter(4, [ft * .88, ft * 1.12], 'bandpass', fs=SR, output='sos')
    h = signal.hilbert(signal.sosfiltfilt(sos, y))
    inst = np.diff(np.unwrap(np.angle(h)), prepend=0) * SR / (2 * np.pi)
    inst[:2] = ft
    inst = np.clip(signal.sosfiltfilt(signal.butter(2, 14, fs=SR, output='sos'), np.clip(inst, ft * .9, ft * 1.1)), ft * .93, ft * 1.07)
    return inst

def fase(y, ft):
    t = np.arange(len(y)) / SR
    return np.angle(np.sum(y * np.exp(-2j * np.pi * ft * t)))

def circ_filtro(y, sos):
    n = len(y); return signal.sosfilt(sos, np.tile(y, 3))[n:2 * n]

def rms(y): return float(np.sqrt(np.mean(y ** 2)) + 1e-12)

def normal(y, objetivo=.18, techo=.89):
    y = y - y.mean(); y = y * (objetivo / rms(y))
    return np.tanh(y / techo) * techo

def bucle(src, seg, f_dir, debug=None):
    a, b, lo, hi, ft, dur = seg
    x = leer(src, a, b)
    x = signal.sosfiltfilt(signal.butter(4, 70, 'highpass', fs=SR, output='sos'), x)
    y = aplanar(x, seguir(x, lo, hi), ft)
    y = aplanar(y, residual(y, ft), ft)
    periods = max(6, int(round(dur * ft / 6)) * 6)
    X = int(.09 * SR)
    disp = len(y) - X
    periods = min(periods, max(6, int(disp * ft / SR / 6) * 6))
    N = int(round(periods * SR / ft)); fx = periods * SR / N
    # nivel parejo dentro del tramo (la grabación se acerca y se aleja)
    env = np.sqrt(signal.fftconvolve(y ** 2, np.hanning(int(.06 * SR)) / np.hanning(int(.06 * SR)).sum(), 'same').clip(1e-9))
    y = y / env ** .85
    if len(y) < N + X: y = np.pad(y, (0, N + X - len(y)), 'wrap')
    ini = max(0, (len(y) - N - X) // 2)
    s = y[ini:ini + N + X]
    out = s[:N].copy()
    k = np.linspace(0, 1, X, endpoint=False)
    g1, g2 = np.sin(k * np.pi / 2), np.cos(k * np.pi / 2)
    norm = ((g1 + g2) + 1) / 2                               # entre potencia constante (ruido) y lineal (armónicos en fase)
    out[:X] = (s[:X] * g1 + s[N:N + X] * g2) / norm
    out = circ_filtro(out, signal.butter(2, [70, 11000], 'bandpass', fs=SR, output='sos'))
    # fase del encendido = 0 al empezar (los regímenes vecinos se funden sin cancelarse)
    shift = int(round((-fase(out, fx) / (2 * np.pi) % 1) * SR / fx))
    out = np.roll(out, -shift)
    return out, fx, periods

def sintetico(tipo, rpm, load, N, periods, seed, tmp):
    p = os.path.join(tmp, 'l.f32')
    subprocess.run(['node', os.path.join(HERE, 'synth_ref.mjs'), tipo.upper(), str(rpm), str(load), str(periods * 20 / rpm), str(seed), p], check=True)
    d = np.fromfile(p, np.float32).astype(float)
    cyc = periods // 6
    have = int(round(len(d) / (SR * 120 / rpm)))            # el sintetizador hace al menos 8 ciclos
    d = np.tile(d, int(np.ceil(cyc / have)))[: int(round(len(d) * cyc / have))] if have != cyc else d
    return signal.resample(d, N)

def alinear(ref, s, f):
    c = np.fft.irfft(np.fft.rfft(ref) * np.conj(np.fft.rfft(s)), len(ref))
    lim = int(6 * SR / f)
    return np.roll(s, int(np.argmax(c[:lim])))

def retencion(on, f, periods, corte, rng):
    N = len(on)
    y = circ_filtro(on, signal.butter(2, corte, 'lowpass', fs=SR, output='sos'))
    g = 1 + rng.uniform(-.45, .45, periods)                  # combustión irregular, encendido a encendido
    idx = np.arange(N) * periods / N
    y = y * np.interp(idx, np.arange(periods + 1), np.append(g, g[0]))
    for _ in range(max(2, int(N / SR * 9))):                 # crepitar del escape
        i = rng.integers(0, N); L = int(.006 * SR)
        burst = rng.standard_normal(L) * np.exp(-np.arange(L) / (L / 5)) * rms(y) * rng.uniform(1.2, 2.6)
        y[(i + np.arange(L)) % N] += burst
    return circ_filtro(y, signal.butter(1, 90, 'highpass', fs=SR, output='sos'))

def mp3(y, path, kbps):
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-c:a', 'libmp3lame', '-b:a', f'{kbps}k', path], input=y.astype(np.float32).tobytes(), check=True)

class Cinta:
    """un solo archivo por juego: clic de referencia (para medir el retardo del decodificador) y piezas separadas"""
    def __init__(self):
        c = np.zeros(int(.12 * SR)); c[int(.02 * SR)] = .95; self.p = [c]; self.n = len(c)
    def bucle(self, y, pad=int(.07 * SR)):
        z = np.concatenate([y[-pad:], y, np.tile(y, 2)[:pad]]); ini = self.n + pad
        self.p.append(z); self.n += len(z); return ini / SR, len(y) / SR
    def toma(self, y):
        ini = self.n; self.p.append(np.concatenate([y, np.zeros(int(.05 * SR))])); self.n += len(y) + int(.05 * SR); return ini / SR, len(y) / SR
    def data(self): return np.concatenate(self.p)

def main():
    src = sys.argv[1]; debug = sys.argv[sys.argv.index('--depurar') + 1] if '--depurar' in sys.argv else None
    os.makedirs(OUT, exist_ok=True); man = {'marca': .02}
    rng = np.random.default_rng(7)
    with tempfile.TemporaryDirectory() as tmp:
        for name, (file, segs) in SETS.items():
            cinta = Cinta(); man[name] = {'on': [], 'off': []}
            for i, seg in enumerate(segs):
                real, f, periods = bucle(os.path.join(src, file), seg, src)
                rpm = f * 20
                real = normal(real, .18)
                gon, goff = MIX_SINT[name]
                s_on = alinear(real, normal(sintetico(name, rpm, 1, len(real), periods, 11 + i, tmp), .18), f)
                s_off = alinear(real, normal(sintetico(name, rpm, 0, len(real), periods, 71 + i, tmp), .18), f)
                on = normal(real + s_on * gon, .19)
                off = normal(retencion(real, f, periods, CORTE_RET[name], rng) * (.18 / max(rms(circ_filtro(real, signal.butter(2, CORTE_RET[name], fs=SR, output='sos'))), 1e-6)) + s_off * goff, .15)
                for k, y in (('on', on), ('off', off)):
                    t, d = cinta.bucle(y); man[name][k].append({'rpm': round(rpm, 2), 't': round(t, 6), 'd': round(d, 6)})
                print(name, seg[:2], '-> %.1f Hz = %.0f rpm, %d encendidos, %.2f s' % (f, rpm, periods, len(real) / SR))
                if debug: mp3(on, os.path.join(debug, f'{name}_{i}_on.mp3'), 160); mp3(off, os.path.join(debug, f'{name}_{i}_off.mp3'), 160)
            mp3(cinta.data(), os.path.join(OUT, name + '.mp3'), 112)
        # efectos: pasada exterior (IndyCar V6 biturbo, con su Doppler real) y el golpe de un cambio ascendente real
        cinta = Cinta(); man['fx'] = {}
        def toma(file, a, b, hp, fin, fout, nivel):
            x = leer(os.path.join(src, file), a, b)
            x = signal.sosfiltfilt(signal.butter(2, hp, 'highpass', fs=SR, output='sos'), x)
            x = x / np.max(np.abs(x)) * nivel
            i, o = int(fin * SR), int(fout * SR)
            x[:i] *= np.linspace(0, 1, i) ** 2; x[-o:] *= np.linspace(1, 0, o) ** 2
            return x
        for n, args in {'pasada': ('s670114.mp3', 36.1, 39.9, 70, .7, 1.4, .85), 'cambio': ('s181187.mp3', 10.36, 10.60, 250, .02, .12, .8)}.items():
            t, d = cinta.toma(toma(*args)); man['fx'][n] = {'t': round(t, 6), 'd': round(d, 6)}
        mp3(cinta.data(), os.path.join(OUT, 'fx.mp3'), 96)
    with open(os.path.join(OUT, 'motores.json'), 'w') as fh: json.dump(man, fh, separators=(',', ':'))
    tot = sum(os.path.getsize(os.path.join(OUT, f)) for f in os.listdir(OUT))
    print('total', tot, 'bytes')

main()
