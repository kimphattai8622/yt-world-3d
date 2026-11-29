"""Generate every AI shot of an episode's shots.json with G-Labs Meta Muse (keyframe image -> clip). Idempotent.
   python3 yt-world-3d/tools/ai_shots.py <episode_dir> <style>      (run from ytb/)
refs: 'you' = assets/style_refs/<style>/you_0.jpg, 'four'/'host' = <ep>/ai/refs/<name>_0.jpg, 'ex' = the style's example image.
Clip length follows the shot's slot in the timeline (4-10 s). Prompts forbid text: on-screen words are added in code."""
import json, math, os, sys, time, concurrent.futures as cf
sys.path.insert(0, os.path.dirname(__file__)); import glabs
EP, STY = sys.argv[1], sys.argv[2]; ONLY = set(sys.argv[3].split(',')) if len(sys.argv) > 3 else None
S = json.load(open(f'yt-world-3d/styles/{STY}.json')); LOOK = S['look']
OUT = os.path.abspath(f'{EP}/ai/{STY}'); os.makedirs(OUT, exist_ok=True)
REF = {'you': f'yt-world-3d/assets/style_refs/{STY}/you_0.jpg', 'ex': S['style_example'], 'four': f'{EP}/ai/refs/four_0.jpg', 'host': f'{EP}/ai/refs/host_0.jpg'}
NOTEXT = ' No text, no letters, no numbers, no logos anywhere in the image.'

shots = json.load(open(f'{EP}/shots.json')); tl = {b['i']: b for b in json.load(open(f'{EP}/work/timeline.json'))['beats']}
jobs = []
for k, lst in shots.items():
    b = tl[int(k)]; dur = b['t1'] - b['t0']; ws = sum(s['w'] for s in lst)
    for s in lst:
        if s['k'] == 'ai' and (not ONLY or s['id'] in ONLY): jobs.append((s, s['w'] / ws * dur))
print(len(jobs), 'ai shots', flush=True)

def key(s):
    out = f'{OUT}/{s["id"]}'
    if os.path.exists(out + '_0.jpg'): return out + '_0.jpg'
    refs = [{'path': os.path.abspath(REF[r])} for r in s['refs']]
    f = glabs.run('image', {'prompt': s['p'] + f' Style: {LOOK}.' + NOTEXT, 'model': 'meta_muse', 'mode': 'image_to_image', 'aspect_ratio': '16:9', 'count': 1, 'reference_images': refs}, out)
    return f[0] if f else None
def clip(s, dur, img):
    out = f'{OUT}/{s["id"]}'
    if os.path.exists(out + '_0.mp4'): return out + '_0.mp4'
    L = int(min(10, max(4, math.ceil(dur + .5))))
    f = glabs.run('video', {'prompt': s['m'] + ' Keep the exact same art style, characters and setting as the image, simple 2D animation, lively motion.' + NOTEXT, 'model': 'meta_muse', 'mode': 'image_to_video', 'aspect_ratio': '16:9', 'video_length': L, 'count': 1, 'reference_images': [{'path': img}]}, out)
    return f[0] if f else None
def one(job):
    s, dur = job
    for attempt in range(2):
        try:
            img = key(s)
            if not img: continue
            v = clip(s, dur, img)
            if v: return s['id'], 'ok'
        except Exception as e: print('ERR', s['id'], e, flush=True); time.sleep(20)
    return s['id'], 'FAILED'
t0 = time.time(); done = 0
with cf.ThreadPoolExecutor(int(os.environ.get('PAR', 6))) as ex:
    for sid, st in ex.map(one, jobs):
        done += 1; print(f'{done}/{len(jobs)} {sid} {st} {time.time() - t0:.0f}s', flush=True)
print('ALLDONE', flush=True)
