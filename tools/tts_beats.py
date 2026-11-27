"""Voice every beat of an episode: python3 tools/tts_beats.py <episode_dir> [--workers 3]
Reads <episode_dir>/beats.json ({"voice": "cm"|"wyl", "beats": [{"vo": ...}]}), writes voice/bNN.mp3 + .srt, skips existing."""
import json, os, sys, argparse, hashlib, concurrent.futures as cf
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import tts
ap = argparse.ArgumentParser(); ap.add_argument('ep'); ap.add_argument('--workers', type=int, default=3); a = ap.parse_args()
d = json.load(open(os.path.join(a.ep, 'beats.json'))); out = os.path.join(a.ep, 'voice'); os.makedirs(out, exist_ok=True)
def job(i):
    p = os.path.join(out, hashlib.sha1(d['beats'][i]['vo'].encode()).hexdigest()[:10] + '.mp3')
    if os.path.exists(p) and os.path.getsize(p) > 1000: return i, 'skip'
    tts.tts(d['beats'][i]['vo'], d['voice'], p); return i, 'ok'
with cf.ThreadPoolExecutor(a.workers) as ex:
    for f in cf.as_completed([ex.submit(job, i) for i in range(len(d['beats']))]):
        try: print('beat', *f.result(), flush=True)
        except SystemExit as e: print('FAILED', e, flush=True)
        except Exception as e: print('FAILED', repr(e), flush=True)
