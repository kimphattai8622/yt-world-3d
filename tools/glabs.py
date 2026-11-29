"""Minimal G-Labs Studio webhook client (local app). Key/port are read from the app's config file, never printed.
    python3 tools/glabs.py <endpoint: image|video|grok|meta|openai> <body.json> <out_prefix>
Body may use {"path": "/abs/file.png"} entries in reference_images. Writes <out_prefix>_<n>.<ext>; prints the files."""
import base64, json, mimetypes, os, sys, time, urllib.request
CF = os.path.expanduser('~/Library/Application Support/G-Labs Studio/webhook_config.json')
c = json.load(open(CF)); BASE = f"http://127.0.0.1:{c.get('port', 8765)}"; KEY = c['api_key']
def call(method, path, body=None):
    req = urllib.request.Request(BASE + path, method=method, data=json.dumps(body).encode() if body is not None else None,
                                 headers={'X-API-Key': KEY, 'Content-Type': 'application/json'})
    for attempt in range(30):  # the local app can stall for a while; retry connection errors, never HTTP errors
        try:
            with urllib.request.urlopen(req, timeout=120) as r: return json.loads(r.read())
        except urllib.error.HTTPError as e: return {'status': 'failed', 'http': e.code, 'error': e.read().decode()[:500]}
        except (urllib.error.URLError, TimeoutError, ConnectionError) as e:
            if method == 'POST' and attempt >= 2: raise
            time.sleep(10)
    raise TimeoutError('G-Labs not answering')
def inline(ref):  # Muse rejects {"path"} references; send base64 data URIs instead
    if isinstance(ref, dict) and 'path' in ref:
        mt = mimetypes.guess_type(ref['path'])[0] or 'image/jpeg'
        return 'data:%s;base64,%s' % (mt, base64.b64encode(open(ref['path'], 'rb').read()).decode())
    return ref
def run(endpoint, body, out, timeout=3600):
    body = dict(body); body['reference_images'] = [inline(r) for r in body.get('reference_images', [])] or body.get('reference_images')
    if body.get('reference_images') is None: body.pop('reference_images')
    r = call('POST', f'/api/{endpoint}/generate', body)
    if 'task_id' not in r: print('SUBMIT FAILED', r); return []
    tid, t0 = r['task_id'], time.time()
    while time.time() - t0 < timeout:
        time.sleep(5); s = call('GET', f'/api/status/{tid}')
        if s.get('status') == 'completed':
            files = []
            for i, u in enumerate(s.get('results', [])):
                ext = os.path.splitext(u.split('?')[0])[1] or '.bin'; p = f'{out}_{i}{ext}'
                urllib.request.urlretrieve(u, p); files.append(p)
            json.dump({k: v for k, v in s.items() if k != 'results'}, open(out + '.meta.json', 'w'))
            return files
        if s.get('status') == 'failed': print('FAILED', tid, s.get('error_code'), s.get('error')); return []
    print('TIMEOUT', tid); return []
if __name__ == '__main__':
    ep, bf, out = sys.argv[1:4]; os.makedirs(os.path.dirname(out) or '.', exist_ok=True)
    for f in run(ep, json.load(open(bf)), out): print(f)
