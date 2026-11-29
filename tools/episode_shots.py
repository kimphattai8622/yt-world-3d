"""Render code shots and assemble an episode from <ep>/shots.json (run from ytb/ with the venv python).
   python yt-world-3d/tools/episode_shots.py <ep> code      # render every code shot (parallel, cached by spec+duration)
   python yt-world-3d/tools/episode_shots.py <ep> video [--from N --to M] [--style doodle]   # normalize + concat -> render/
   python yt-world-3d/tools/episode_shots.py <ep> final     # voice + sparse SFX + burned subtitles -> render/episode.mp4
Shots split each beat's [t0, t1] by weight; AI clips are slowed if shorter than their slot (never faster)."""
import hashlib, json, math, os, subprocess, sys, wave, concurrent.futures as cf
sys.path.insert(0, os.path.dirname(__file__))
EP, CMD = sys.argv[1], sys.argv[2]; A = sys.argv[3:]
opt = lambda k, d=None: A[A.index(k) + 1] if k in A else d
STY = opt('--style', 'doodle'); FPS = 30
shots = json.load(open(f'{EP}/shots.json')); TL = json.load(open(f'{EP}/work/timeline.json')); beats = TL['beats']
CODE = f'{EP}/code'; SEG = f'{EP}/render/seg'; os.makedirs(CODE, exist_ok=True); os.makedirs(SEG, exist_ok=True)

def slots():
    """[(beat, idx, shot, start, dur)] with frame-exact boundaries."""
    out = []
    for n, b in enumerate(beats):
        lst = shots[str(b['i'])]; t1 = beats[n + 1]['t0'] if n + 1 < len(beats) else TL['total']; d = t1 - b['t0']; ws = sum(s['w'] for s in lst); acc = b['t0']
        for j, s in enumerate(lst):
            a = round(acc * FPS); acc += s['w'] / ws * d; z = round(acc * FPS); out.append((b['i'], j, s, a / FPS, (z - a) / FPS))
    return out
def code_path(s, dur): return f"{CODE}/{hashlib.sha1((json.dumps(s['spec'], sort_keys=True) + f'{dur:.3f}').encode()).hexdigest()[:12]}.mp4"
def render_code(job):
    s, dur = job; out = code_path(s, dur)
    if os.path.exists(out): return out, 'cached'
    import doodle_scenes as D
    D.render(s['spec'], out + '.tmp.mp4', dur); os.replace(out + '.tmp.mp4', out); return out, 'ok'

if __name__ == '__main__' and CMD == 'code':
    jobs = [(s, d) for _, _, s, _, d in slots() if s['k'] == 'code']
    with cf.ProcessPoolExecutor(int(os.environ.get('PAR', 6))) as ex:
        for i, (o, st) in enumerate(ex.map(render_code, jobs)): print(f'{i + 1}/{len(jobs)} {st} {os.path.basename(o)}', flush=True)

elif __name__ == '__main__' and CMD == 'video':
    lo, hi = int(opt('--from', 0)), int(opt('--to', 10 ** 6)); NORM = 'scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,fps=30,format=yuv420p,setsar=1'
    lst = []
    def norm(job):
        k, (b, j, s, st, dur) = job; out = f'{SEG}/{b:02d}_{j:02d}.mp4'
        if s['k'] == 'code': src = code_path(s, dur)
        elif s['k'] == 'file': src = s['path']
        else: src = f"{EP}/ai/{STY}/{s['id']}_0.mp4"
        if not os.path.exists(src): return out, f'MISSING {src}'
        L = float(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', src], capture_output=True, text=True).stdout or 0)
        f = max(1.0, dur / max(.1, L - .05)); n = int(round(dur * FPS))
        subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', src, '-vf', f'setpts={f:.4f}*PTS,{NORM},tpad=stop_mode=clone:stop_duration=1', '-frames:v', str(n), '-an', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', out], check=True)
        return out, 'ok'
    jobs = [(i, x) for i, x in enumerate(slots()) if lo <= x[0] <= hi]
    with cf.ThreadPoolExecutor(6) as ex:
        res = list(ex.map(norm, jobs))
    bad = [r for r in res if r[1] != 'ok']
    for r in bad: print(r)
    with open(f'{SEG}/list.txt', 'w') as fh:
        for o, _ in res: fh.write(f"file '{os.path.basename(o)}'\n")
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', f'{SEG}/list.txt', '-c', 'copy', f'{EP}/render/video_only.mp4'], check=True)
    print('video_only.mp4', len(res), 'shots', len(bad), 'missing')

elif __name__ == '__main__' and CMD == 'final':
    import numpy as np
    SR = 48000; T = TL['total']; N = int(T * SR); rng = np.random.default_rng(3); sfx = np.zeros(N)
    def lowpass(x, cutoff):
        X = np.fft.rfft(x); fr = np.fft.rfftfreq(len(x), 1 / SR); X *= 1 / (1 + (fr / cutoff) ** 4); return np.fft.irfft(X, len(x))
    def put(x, at):
        i = int(at * SR); sfx[i:i + len(x)] += x[:max(0, N - i)]
    for b in beats:  # sparse: a soft whoosh into each chapter card, one low boom on the PAUSE card
        sp = [s.get('spec', {}).get('scene') for s in shots[str(b['i'])]]
        if 'chapter' in sp and b['i']: n = int(.9 * SR); t = np.linspace(0, 1, n); put(lowpass(rng.standard_normal(n), 2000) * np.sin(np.pi * t ** .7) ** 2 * .35, b['t0'] - .4)
        if 'pause' in sp and b['i'] < len(beats) - 2:
            n = int(1.6 * SR); t = np.arange(n) / SR; f = 40 + 55 * np.exp(-t * 6); put(np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 2.4) * .8, b['t0'] + sum(s['w'] for s in shots[str(b['i'])][:sp.index('pause')]) / sum(s['w'] for s in shots[str(b['i'])]) * (b['t1'] - b['t0']))
    w = wave.open(f'{EP}/work/sfx.wav', 'wb'); w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes((np.clip(sfx, -1, 1) * 32767).astype('<i2').tobytes()); w.close()
    W_ = f'{EP}/work'; R_ = f'{EP}/render'
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', f'{W_}/voice_full.wav', '-i', f'{W_}/sfx.wav', '-filter_complex', '[0:a]loudnorm=I=-16:TP=-2:LRA=11,aresample=48000[v];[1:a]volume=-14dB,aresample=48000[s];[v][s]amix=inputs=2:normalize=0:duration=first,loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000[o]', '-map', '[o]', '-ac', '2', f'{W_}/final_mix.wav'], check=True)
    ST = 'FontName=Helvetica Neue,Fontsize=12,Bold=1,PrimaryColour=&H00FFFFFF,OutlineColour=&H00000000,BorderStyle=1,Outline=1.6,Shadow=0.6,MarginV=26,MarginL=40,MarginR=40'
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', f'{R_}/video_only.mp4', '-i', f'{W_}/final_mix.wav', '-map', '0:v', '-map', '1:a', '-vf', f"subtitles={W_}/voice_full.srt:force_style='{ST}'", '-c:v', 'libx264', '-preset', 'medium', '-crf', '19', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart', f'{R_}/episode.mp4'], check=True)
    subprocess.run(['cp', f'{W_}/voice_full.srt', f'{R_}/episode.en.srt']); print('episode.mp4 done')
