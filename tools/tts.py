"""Voiceover via the AI84.pro TTS API (ElevenLabs voices). Stdlib only.

    python3 tools/tts.py --channel cm  --in script.txt --out voice/ep01.mp3     # also writes voice/ep01.srt
    python3 tools/tts.py --channel wyl --text "Three versions of you." --out /tmp/t.mp3
    python3 tools/tts.py --credits

The API key is read from $AI84_API_KEY or from the nearest `.env` above this file (never commit it).
Every channel uses model eleven_v4 with language_code "en".
"""
import argparse, json, os, sys, time, urllib.request, urllib.error

BASE = 'https://api.ai84.pro'
VOICES = {'wyl': 'zfc8CJQpe8Kqyl0vvCzo',   # Would You Last?
          'cm': 'wLoW00IP5kfH8oiOBAPp'}    # Challenge Math
MODEL, LANG = 'eleven_v4', 'en'

def api_key():
    if os.environ.get('AI84_API_KEY'): return os.environ['AI84_API_KEY'].strip()
    d = os.path.dirname(os.path.abspath(__file__))
    while d != os.path.dirname(d):
        p = os.path.join(d, '.env')
        if os.path.exists(p):
            for line in open(p):
                if line.startswith('AI84_API_KEY='): return line.split('=', 1)[1].strip()
        d = os.path.dirname(d)
    sys.exit('AI84_API_KEY not found (set it in ytb/.env)')

def call(method, path, body=None):
    req = urllib.request.Request(BASE + path, method=method, data=json.dumps(body).encode() if body else None,
                                 headers={'xi-api-key': api_key(), 'Content-Type': 'application/json', 'User-Agent': 'tts-client/1.0'})
    for attempt in range(6):
        try:
            with urllib.request.urlopen(req, timeout=60) as r: return json.load(r)
        except urllib.error.HTTPError as e:
            msg = e.read().decode(errors='replace')
            if e.code == 429 or e.code >= 500:
                wait = int(e.headers.get('Retry-After') or 5 * (attempt + 1)); print(f'  {e.code}, retry in {wait}s'); time.sleep(wait); continue
            sys.exit(f'{method} {path} -> {e.code}: {msg}')
        except urllib.error.URLError as e:
            print(f'  network error {e.reason}, retrying'); time.sleep(5)
    sys.exit(f'{method} {path} failed after retries')

def download(url, out):
    with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'tts-client/1.0'}), timeout=300) as r, open(out, 'wb') as f:
        f.write(r.read())

def tts(text, channel, out, speed=1.0, stability=0.5, style=0.0):
    body = {'text': text, 'voice_id': VOICES[channel], 'model_id': MODEL, 'language_code': LANG,
            'output_format': 'mp3_44100_128', 'with_transcript': True,
            'voice_settings': {'stability': stability, 'similarity_boost': 0.75, 'style': style, 'speed': speed, 'use_speaker_boost': True}}
    job = call('POST', '/v2/text-to-speech/async', body)
    jid = job['job_id']; print(f'job {jid} queued, cost {job.get("credit_cost")} credits, {len(text)} chars')
    t0 = time.time()
    while True:
        time.sleep(3)
        j = call('GET', f'/v2/text-to-speech/async/{jid}')['job']; st = j['status']
        if st == 'done': break
        if st == 'failed': sys.exit(f'job failed: {j.get("errorMessage")} (code {j.get("errorCode")})')
        if time.time() - t0 > 1800: sys.exit(f'timeout waiting for job {jid}')
        print(f'  {st} {j.get("progress", "")}', end='\r')
    os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
    download(j['audioUrl'], out); print(f'saved {out} ({time.time() - t0:.0f}s)')
    if j.get('transcriptUrl'):
        srt = os.path.splitext(out)[0] + '.srt'; download(j['transcriptUrl'], srt); print(f'saved {srt}')

if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--channel', choices=VOICES); ap.add_argument('--in', dest='inp'); ap.add_argument('--text')
    ap.add_argument('--out'); ap.add_argument('--speed', type=float, default=1.0)
    ap.add_argument('--stability', type=float, default=0.5); ap.add_argument('--style', type=float, default=0.0)
    ap.add_argument('--credits', action='store_true')
    a = ap.parse_args()
    if a.credits:
        c = call('GET', '/v1/credits'); print({k: c.get(k) for k in ('credits', 'hasPaid', 'paidCredits', 'expiringCredits', 'nextExpiryAt')}); sys.exit()
    if not (a.channel and a.out and (a.inp or a.text)): ap.error('need --channel, --out and --in or --text')
    tts(a.text or open(a.inp).read().strip(), a.channel, a.out, a.speed, a.stability, a.style)
