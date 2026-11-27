"""Build timeline.json (+ voice track) for an episode.
    python3 tools/build_timeline.py <episode_dir> [--estimate]
Beat i lasts its voice clip + a gap; chapter-title beats get a longer gap. Writes work/timeline.json, work/voice_full.wav, work/voice_full.srt."""
import json, os, sys, subprocess, argparse, hashlib
ap = argparse.ArgumentParser(); ap.add_argument('ep'); ap.add_argument('--estimate', action='store_true'); a = ap.parse_args()
ep = os.path.abspath(a.ep); d = json.load(open(f'{ep}/beats.json')); work = f'{ep}/work'; os.makedirs(work, exist_ok=True)
LEAD, GAP, TITLE_GAP, TAIL = 0.6, 0.55, 0.9, 2.0
vid = lambda i: hashlib.sha1(d['beats'][i]['vo'].encode()).hexdigest()[:10]
def dur(i):
    p = f'{ep}/voice/{vid(i)}.mp3'
    if not a.estimate and os.path.exists(p):
        return float(subprocess.check_output(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', p]).decode())
    if not a.estimate: sys.exit(f'missing {p}')
    return len(d['beats'][i]['vo']) / 14.0
t = 0.0; beats = []; parts = []
for i, b in enumerate(d['beats']):
    v = dur(i); lead = LEAD if i == 0 else 0
    gap = TITLE_GAP if b['v']['type'] == 'title' else GAP
    t1 = t + lead + v + gap + (TAIL if i == len(d['beats']) - 1 else 0)
    beats.append({'i': i, 'ch': b['ch'], 't0': round(t, 3), 't1': round(t1, 3), 'vo_start': round(t + lead, 3), 'vo_dur': round(v, 3), 'v': b['v'], 'src': b.get('src', '')})
    t = t1
tl = {'fps': 30, 'total': round(t, 3), 'chapters': d['chapters'], 'beats': beats}
json.dump(tl, open(f'{work}/timeline.json', 'w'), indent=1)
print(f'{len(beats)} beats, total {t/60:.2f} min, {int(t*30)} frames')
if a.estimate: sys.exit()
# voice track: each clip placed at its vo_start
inputs, filt = [], []
for k, b in enumerate(beats):
    inputs += ['-i', f'{ep}/voice/{vid(b["i"])}.mp3']; ms = int(b['vo_start'] * 1000)
    filt.append(f'[{k}:a]aresample=48000,adelay={ms}|{ms}[a{k}]')
filt.append(''.join(f'[a{k}]' for k in range(len(beats))) + f'amix=inputs={len(beats)}:normalize=0:duration=longest,apad=whole_dur={t:.3f}[out]')
subprocess.check_call(['ffmpeg', '-y', '-loglevel', 'error', *inputs, '-filter_complex', ';'.join(filt), '-map', '[out]', '-ac', '1', '-ar', '48000', f'{work}/voice_full.wav'])
# subtitles: shift each beat's SRT by its vo_start
def ts(x): h, r = divmod(x, 3600); m, s = divmod(r, 60); return f'{int(h):02d}:{int(m):02d}:{int(s):02d},{int(round((s % 1) * 1000)) % 1000:03d}'
def parse(p):
    out = []
    for blk in open(p, encoding='utf-8').read().strip().split('\n\n'):
        L = blk.strip().split('\n')
        if len(L) < 3: continue
        a_, b_ = L[1].split(' --> '); f = lambda s: (lambda h, m, s2: int(h) * 3600 + int(m) * 60 + float(s2.replace(',', '.')))(*s.strip().split(':'))
        out.append((f(a_), f(b_), ' '.join(L[2:])))
    return out
n = 1; srt = []
for b in beats:
    p = f'{ep}/voice/{vid(b["i"])}.srt'
    cues = parse(p) if os.path.exists(p) else [(0, b['vo_dur'], d['beats'][b['i']]['vo'])]
    for s0, s1, txt in cues:
        srt.append(f'{n}\n{ts(b["vo_start"] + s0)} --> {ts(b["vo_start"] + s1)}\n{txt}\n'); n += 1
open(f'{work}/voice_full.srt', 'w', encoding='utf-8').write('\n'.join(srt))
print('voice_full.wav + voice_full.srt written')
