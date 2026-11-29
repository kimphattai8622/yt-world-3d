"""Make the locked character reference sheets for a style from the approved 3D renders (run from ytb/).
   python3 yt-world-3d/tools/style_refs.py clay|collage  -> yt-world-3d/assets/style_refs/<style>/<char>_0.jpg"""
import json, os, sys, concurrent.futures as cf
sys.path.insert(0, 'yt-world-3d/tools'); import glabs
K = sys.argv[1]; S = json.load(open(f'yt-world-3d/styles/{K}.json')); R = 'yt-world-3d/renders'; D = f'yt-world-3d/assets/style_refs/{K}'
BASE = 'young white man about 25, fair light skin, short black hair, clean-shaven, tall and slim'
def sheet(c, outfit):
    src = 'you' if c == 'you' else f'you_{c}'; out = f'{D}/{c}'
    if os.path.exists(out + '_0.jpg'): return out + '_0.jpg'
    refs = [{'path': os.path.abspath(f'{R}/{src}/{src}_face.png')}, {'path': os.path.abspath(f'{R}/{src}/{src}_full.png')}, {'path': os.path.abspath(S['style_example'])}]
    p = (f'Character reference sheet of the man in the first two reference images ({BASE}), keep his face shape, skin tone and hair, '
         f'but redraw him completely in the art style of the last reference image (not a 3D render, not a photo), '
         f'wearing {outfit}. Full body front view, three-quarter view and a close-up of the face side by side on a plain light background. Style: {S["look"]}.')
    f = glabs.run('image', {'prompt': p, 'model': 'meta_muse', 'mode': 'image_to_image', 'aspect_ratio': '16:9', 'count': 1, 'reference_images': refs}, out); return f[0] if f else None
with cf.ThreadPoolExecutor(4) as ex:
    r = {c: ex.submit(sheet, c, o) for c, o in S['chars'].items()}; print({c: f.result() for c, f in r.items()})
if K == 'clay':
    out = f'{D}/lineup'
    if not os.path.exists(out + '_0.jpg'):
        refs = [{'path': os.path.abspath(f'{D}/{c}_0.jpg')} for c in ('spender', 'saver', 'hustler')]
        print(glabs.run('image', {'prompt': f'The three characters from the references standing side by side facing the viewer: left the one in the red polo, middle the one in the green polo, right the one in the blue polo. They are the same man, identical face. Plain light background. Style: {S["look"]}.', 'model': 'meta_muse', 'mode': 'image_to_image', 'aspect_ratio': '16:9', 'count': 1, 'reference_images': refs}, out))
