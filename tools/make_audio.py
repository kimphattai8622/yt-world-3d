"""Procedural music bed + SFX for an episode timeline (no external audio). Needs numpy.
    <venv>/bin/python tools/make_audio.py <episode_dir>
Writes work/music.wav and work/sfx.wav (48 kHz mono, same length as the timeline)."""
import json, sys, wave, numpy as np
SR = 48000
ep = sys.argv[1]; tl = json.load(open(f'{ep}/work/timeline.json')); T = tl['total']; N = int(T * SR) + SR
rng = np.random.default_rng(7)
midi = lambda m: 440.0 * 2 ** ((m - 69) / 12)
CH = {  # chapter -> (bpm, progression of (root midi, quality), energy)
    0: (96, [(57, 'm'), (53, 'M'), (48, 'M'), (55, 'M')], 0.9),
    1: (100, [(48, 'M'), (55, 'M'), (57, 'm'), (53, 'M')], 0.8),
    2: (104, [(50, 'm'), (46, 'M'), (53, 'M'), (48, 'M')], 1.0),
    3: (100, [(52, 'm'), (48, 'M'), (55, 'M'), (50, 'M')], 0.9),
    4: (84, [(57, 'm'), (52, 'm'), (53, 'M'), (48, 'M')], 0.6),
    5: (96, [(53, 'M'), (48, 'M'), (55, 'M'), (57, 'm')], 0.85),
    6: (100, [(48, 'M'), (55, 'M'), (57, 'm'), (53, 'M')], 1.0)}
Q = {'M': [0, 4, 7, 11], 'm': [0, 3, 7, 10]}

def pad(freqs, n, t0):
    t = (np.arange(n) + t0) / SR; out = np.zeros(n)
    for f in freqs:
        for k, a in ((1, 1), (2, 0.35), (3, 0.18), (4, 0.08)):
            for det in (-0.7, 0.7):
                out += a * np.sin(2 * np.pi * (f * k + det) * t + rng.uniform(0, 6.28))
    return out / (len(freqs) * 3.2)
def pluck(f, n):
    t = np.arange(n) / SR; env = np.exp(-t * 9)
    return env * (np.sin(2 * np.pi * f * t) + 0.3 * np.sin(4 * np.pi * f * t) + 0.12 * np.sin(6 * np.pi * f * t))
def kick(n):
    t = np.arange(n) / SR; f = 50 + 70 * np.exp(-t * 30)
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 7)
def hat(n):
    x = rng.standard_normal(n); x = np.diff(x, prepend=0); t = np.arange(n) / SR
    return x * np.exp(-t * 60) * 0.3

def chapter_music(ch, n):
    bpm, prog, en = CH[ch % 7]; beat = 60 / bpm; bar = int(4 * beat * SR); out = np.zeros(n + bar)
    for b in range(0, n // bar + 1):
        root, q = prog[b % len(prog)]; notes = [root + i for i in Q[q]]; s = b * bar
        seg = pad([midi(m) for m in notes[:3]], bar, s); fade = np.minimum(1, np.minimum(np.arange(bar), bar - np.arange(bar)) / (0.15 * SR))
        out[s:s + bar] += 0.55 * seg * fade
        bass = midi(root - 12)
        for k in range(4):
            i = s + int(k * beat * SR); m = int(beat * SR)
            tt = np.arange(m) / SR; out[i:i + m] += 0.35 * en * np.sin(2 * np.pi * bass * tt) * np.exp(-tt * 2.5)
            if en > 0.7: out[i:i + m] += 0.30 * en * kick(m)
            hi = i + int(beat * SR / 2)
            if en > 0.75: out[hi:hi + m // 2] += 0.08 * hat(m // 2)
        arp = [notes[j % 4] + 12 * (1 + (j // 4) % 2) for j in (0, 1, 2, 3, 2, 1, 2, 3)]
        for k, m_ in enumerate(arp):
            i = s + int(k * beat * SR / 2); m = int(0.6 * SR); out[i:i + m] += 0.14 * en * pluck(midi(m_), m)[:len(out[i:i + m])]
    return out[:n]

music = np.zeros(N)
starts = {}
for b in tl['beats']: starts.setdefault(b['ch'], b['t0'])
chs = sorted(starts); XF = 2.0
for j, ch in enumerate(chs):
    a = max(0, starts[ch] - XF / 2); z = (starts[chs[j + 1]] + XF / 2) if j + 1 < len(chs) else T
    i0, n = int(a * SR), int((z - a) * SR); seg = chapter_music(ch, n)
    env = np.ones(n); f = int(XF * SR)
    if j > 0: env[:f] = np.linspace(0, 1, f)
    if j + 1 < len(chs): env[-f:] = np.linspace(1, 0, f)
    music[i0:i0 + n] += seg * env
music[:int(1.5 * SR)] *= np.linspace(0, 1, int(1.5 * SR)); e = int(T * SR); music[e - 4 * SR:e] *= np.linspace(1, 0, 4 * SR); music[e:] = 0

# ---- SFX ----
sfx = np.zeros(N)
def lowpass(x, cutoff):
    X = np.fft.rfft(x); fr = np.fft.rfftfreq(len(x), 1 / SR); X *= 1 / (1 + (fr / cutoff) ** 4); return np.fft.irfft(X, len(x))
def whoosh(big=False):
    n = int((0.9 if big else 0.6) * SR); x = lowpass(rng.standard_normal(n), 2200 if big else 3200)
    t = np.linspace(0, 1, n); env = np.sin(np.pi * t ** 0.7) ** 2; return x * env * (0.5 if big else 0.32)
def ding():
    n = int(1.6 * SR); t = np.arange(n) / SR
    return sum(a * np.sin(2 * np.pi * f * t) * np.exp(-t * d) for f, a, d in ((1568, 1, 3), (2349, 0.5, 4), (3136, 0.3, 6), (4186, 0.15, 8))) * 0.25
def boom():
    n = int(1.8 * SR); t = np.arange(n) / SR; f = 38 + 60 * np.exp(-t * 6)
    return (np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 2.2) + 0.2 * lowpass(rng.standard_normal(n), 400) * np.exp(-t * 4)) * 0.9
def tick():
    n = int(0.03 * SR); t = np.arange(n) / SR; return np.sin(2 * np.pi * 2400 * t) * np.exp(-t * 300) * 0.25
def put(x, at):
    i = int(at * SR)
    if i < 0: x = x[-i:]; i = 0
    sfx[i:i + len(x)] += x[:len(sfx) - i]
for k, b in enumerate(tl['beats']):
    ty = b['v']['type']
    if k: put(whoosh(ty == 'title'), b['t0'] - (0.45 if ty == 'title' else 0.3))
    if ty in ('stat', 'columns', 'split', 'equation', 'lessons'): put(ding(), b['t0'] + 0.55)
    if ty == 'cards' and b['v'].get('title') == 'PAUSE': put(boom(), b['t0'] + 0.1)
    if ty == 'counter':
        for j in range(40): put(tick(), b['t0'] + 1 + j * 0.12)
    if ty == 'title' and k == 4: put(boom() * 0.6, b['t0'] + 0.2)

def save(path, x):
    x = x / max(1e-9, np.max(np.abs(x))) * 0.89; w = wave.open(path, 'wb'); w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
    w.writeframes((x * 32767).astype('<i2').tobytes()); w.close()
save(f'{ep}/work/music.wav', music[:int(T * SR)]); save(f'{ep}/work/sfx.wav', sfx[:int(T * SR)])
print('music.wav + sfx.wav', round(T, 1), 's')
