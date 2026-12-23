#!/usr/bin/env python3
"""Mezcla los choques a partir de grabaciones reales CC0 (Freesound). Uso: mezcla.py <carpeta con los .mp3> <salida>"""
import subprocess, sys, numpy as np
from scipy.signal import butter, sosfilt, resample
SR = 44100; src, out = sys.argv[1], sys.argv[2]
def load(i):
    b = subprocess.run(['ffmpeg', '-v', 'error', '-i', f'{src}/{i}.mp3', '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    x = np.frombuffer(b, np.float32).astype(float); return x / (np.abs(x).max() + 1e-9)
def onset(x, a=0, b=None):  # mayor subida de energía en la ventana
    a = int(a * SR); b = int(b * SR) if b else len(x); h = 256; e = np.array([np.sqrt((x[k:k + h] ** 2).mean()) for k in range(a, b - h, h)])
    d = e[2:] - np.maximum(e[:-2], e[1:-1] * .3); return a + max(0, int(d.argmax()) * h - 64)
def filt(x, lo=None, hi=None):
    if lo: x = sosfilt(butter(2, lo, 'hp', fs=SR, output='sos'), x)
    if hi: x = sosfilt(butter(2, hi, 'lp', fs=SR, output='sos'), x)
    return x
def cut(x, at, dur, pitch=1., fade=.35):
    y = x[at:at + int(dur * pitch * SR)].copy(); y = resample(y, max(16, int(len(y) / pitch))) if pitch != 1 else y
    n = len(y); f = int(min(n, fade * SR)); y[-f:] *= np.linspace(1, 0, f) ** 2; y[:32] *= np.linspace(0, 1, 32); return y
def mix(dur, layers, drive=1.4):
    z = np.zeros(int(dur * SR))
    for y, g, at in layers:
        p = np.sqrt((y[:int(.12 * SR)] ** 2).mean()) + 1e-6; k = int(at * SR); m = min(len(y), len(z) - k); z[k:k + m] += y[:m] * g * .25 / p
    z = np.tanh(z * drive); f = int(.12 * SR); z[-f:] *= np.linspace(1, 0, f); return z / np.abs(z).max() * .94
S = {i: load(i) for i in (675258, 675259, 438335, 675849, 675916, 340539, 329516, 675461, 703247, 703248, 868278, 340608, 726486)}
O = {i: onset(x) for i, x in S.items()}; print({i: round(o / SR, 2) for i, o in O.items()})
heavy, short = S[675258], S[675259]; o1, o2 = O[675258], O[675259]
hood, door = cut(filt(S[329516], 45), O[329516], .5, 1), cut(filt(S[340539], 50), O[340539], .33, 1, .15)
# pegada: el golpe manda y el arrastre de chapa queda muy por debajo
punch = lambda y, tau, floor=.1: y * (np.exp(-np.arange(len(y)) / SR / tau) + floor)
crunch = lambda p, d=.9: cut(filt(S[868278], 300), O[868278], d, p)
deb = lambda i, p, d: cut(filt(S[i], 250), O[i], d, p, .7)
C = {
 'fuerte1': mix(2.5, [(punch(cut(filt(heavy, 40), o1, 2.4, 1.0, 1.5), .2), 1, 0), (hood, .9, 0), (crunch(1.3), .3, .02), (deb(703247, 1.1, 1.8), .26, .18)]),
 'fuerte2': mix(2.3, [(punch(cut(filt(short, 40), o2, 1.6, .93, .9), .22), 1, 0), (cut(filt(hood, 40), 0, .4, .8), .9, 0), (crunch(1.1), .32, .03), (deb(703248, 1, 1.7), .28, .22)]),
 'fuerte3': mix(2.4, [(punch(cut(filt(heavy, 40), o1 + int(.9 * SR), 1.7, .9, 1.2), .17), .7, .012), (door, 1, 0), (punch(cut(filt(short, 60), o2, 1.2, 1.12, .7), .2), .8, 0), (deb(675461, 1.2, 1.2), .2, .3)]),
 'medio1': mix(1.3, [(punch(cut(filt(short, 60), o2, .8, 1.15, .6), .16), .9, 0), (door, .9, 0), (crunch(1.5, .6), .4, .015), (deb(703248, 1.3, .9), .16, .2)]),
 'medio2': mix(1.2, [(punch(cut(filt(heavy, 60), o1, .7, 1.22, .55), .13), .8, 0), (hood, 1, 0), (crunch(1.25, .7), .42, .01)]),
 'medio3': mix(1.2, [(punch(cut(filt(short, 70), o2 + int(.35 * SR), .8, 1.05, .6), .14), .7, .006), (cut(filt(S[340539], 50), O[340539], .33, .85, .15), 1, 0), (crunch(1.7, .6), .45, .02)]),
 'toque1': mix(.55, [(cut(door, 0, .3, 1.15, .15), .8, 0), (crunch(1.6, .4), .7, 0)], 1.1),
 'toque2': mix(.5, [(cut(hood, 0, .3, 1.3, .2), .7, 0), (crunch(2.0, .4), .8, .008)], 1.1),
 'toque3': mix(.6, [(cut(door, 0, .3, .95, .15), .7, 0), (crunch(1.35, .45), .8, .004)], 1.1),
 'restos1': mix(1.7, [(deb(703247, 1.25, 1.5), .8, 0), (crunch(1.9, .9), .5, .1)], 1),
 'restos2': mix(1.6, [(deb(703248, 1.15, 1.4), .8, 0), (deb(675461, 1.5, .8), .35, .25)], 1),
 'roce1': mix(1.6, [(cut(filt(S[340608], 160, 7000), int(1.0 * SR), 1.5, 1.05, .7), 1, 0)], 1),
}
for k, z in C.items():
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-b:a', '96k', f'{out}/{k}.mp3'], input=z.astype(np.float32).tobytes(), check=True)
    X = np.abs(np.fft.rfft(z)); f = np.fft.rfftfreq(len(z), 1 / SR); print(k, len(z) / SR, 'rms %.2f' % np.sqrt((z ** 2).mean()), 'centroide %d Hz' % ((X * f).sum() / X.sum()), 'pico@%d ms' % (np.abs(z).argmax() / SR * 1000))
