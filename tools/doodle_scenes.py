"""Marker-doodle code scenes (numbers, charts, real-image frames) for the Challenge Math 2D style.
   <venv>/bin/python yt-world-3d/tools/doodle_scenes.py <spec.json> <out.mp4> <seconds>
spec = {"scene": "<name>", ...args}. White paper, black marker outlines, Marker Felt, accents green/yellow/red.
Every scene is a function (t, dur, **args) -> RGBA frame; the runner adds a slow push-in so nothing is static."""
import json, math, random, subprocess, sys, os
from PIL import Image, ImageDraw, ImageFont, ImageFilter, ImageOps

W, H, FPS = 1920, 1080, 30
INK, WHITE = (27, 27, 27), (255, 255, 255)
COL = {'ink': INK, 'green': (58, 166, 85), 'red': (229, 72, 77), 'yellow': (255, 212, 59), 'blue': (66, 120, 210), 'grey': (130, 130, 130),
       'orange': (245, 150, 60), 'white': WHITE, 'lgreen': (150, 214, 150), 'lyellow': (255, 236, 160), 'lred': (245, 160, 150), 'lblue': (170, 200, 245)}
c = lambda k: COL.get(k, k) if isinstance(k, str) else tuple(k)
FONT = '/System/Library/Fonts/Supplemental/MarkerFelt.ttc'
_fc = {}
def F(s, bold=True):
    s = int(s) // 2 * 2; k = (s, bold)
    if k not in _fc: _fc[k] = ImageFont.truetype(FONT, s, index=1 if bold else 0)
    return _fc[k]
ease = lambda x: 1 - (1 - max(0., min(1., x))) ** 3
clamp = lambda x, a=0., b=1.: max(a, min(b, x))
def pop(t, t0=0., d=.35):  # 0..1 with a little overshoot
    k = clamp((t - t0) / d); return 0 if k <= 0 else 1 + math.sin(k * math.pi) * .12 * (1 - k) if k < 1 else 1.

def _plate():
    im = Image.new('RGB', (W, H), (251, 250, 246)); n = Image.effect_noise((W, H), 6).convert('RGB'); im = Image.blend(im, n, .03); d = ImageDraw.Draw(im); r = random.Random(7)
    for _ in range(30):
        x, y = r.choice([r.uniform(30, 230), r.uniform(W - 230, W - 30)]), r.uniform(30, H - 30); k = r.choice('so*'); cc = r.choice([COL['green'], COL['yellow'], COL['red'], (150, 150, 150)])
        if k == 's': d.line([(x - 12, y), (x + 12, y)], fill=cc, width=4); d.line([(x, y - 12), (x, y + 12)], fill=cc, width=4)
        elif k == 'o': d.ellipse([x - 7, y - 7, x + 7, y + 7], outline=cc, width=3)
        else: d.line([(x - 9, y - 9), (x + 9, y + 9)], fill=cc, width=3); d.line([(x - 9, y + 9), (x + 9, y - 9)], fill=cc, width=3)
    return im.convert('RGBA')
PLATE = _plate()
def bg(): return PLATE.copy()

def wobble_pts(w, h, seed, j=3, step=40):
    r = random.Random(seed); p = []
    for x in range(0, w + 1, step): p.append((x, r.uniform(-j, j)))
    for y in range(0, h + 1, step): p.append((w + r.uniform(-j, j), y))
    for x in range(w, -1, -step): p.append((x, h + r.uniform(-j, j)))
    for y in range(h, -1, -step): p.append((r.uniform(-j, j), y))
    return p
def card(w, h, seed=1, fill=WHITE, line=6):
    im = Image.new('RGBA', (int(w) + 40, int(h) + 40)); d = ImageDraw.Draw(im); P = [(x + 20, y + 20) for x, y in wobble_pts(int(w), int(h), seed)]
    d.polygon(P, fill=c(fill)); d.line(P + [P[0]], fill=INK, width=line, joint='curve'); return im
def text_card(lines, w, h, seed=1, fill=WHITE):  # lines: [text, size, color, y, bold]
    im = card(w, h, seed, fill); d = ImageDraw.Draw(im)
    for (tx, s, col, y, *b) in lines: d.text((20 + w / 2, 20 + y), tx, font=F(s, b[0] if b else True), fill=c(col), anchor='mm')
    return im
def paste(base, im, cx, cy, ang=0., scale=1.):
    if scale <= 0.01: return
    if ang: im = im.rotate(ang, expand=True, resample=Image.BICUBIC)
    if scale != 1: im = im.resize((max(1, int(im.width * scale)), max(1, int(im.height * scale))), Image.BICUBIC)
    base.alpha_composite(im, (int(cx - im.width / 2), int(cy - im.height / 2)))
def credit(base, text):
    if not text: return
    f = F(26, False); w = int(f.getlength(text)) + 30; cc = card(w, 46, 99, WHITE, 3); ImageDraw.Draw(cc).text((35, 43), text, font=f, fill=INK, anchor='lm'); paste(base, cc, 50 + w / 2, H - 62)
def underline(d, x0, x1, y, k, col='yellow', width=14):
    if k > 0: d.line([(x0, y), (x0 + (x1 - x0) * k, y + 3)], fill=c(col), width=width)
def person(w=110, h=190, col='blue'):
    im = Image.new('RGBA', (w + 20, h + 20)); d = ImageDraw.Draw(im); hw = w * .32
    d.ellipse([10 + w / 2 - hw, 10, 10 + w / 2 + hw, 10 + 2 * hw], fill=c(col), outline=INK, width=5)
    d.rounded_rectangle([10 + w * .08, 10 + 2 * hw + 10, 10 + w * .92, 10 + h], radius=int(w * .3), fill=c(col), outline=INK, width=5); return im
def cash(w=220, h=120, seed=3):
    im = card(w, h, seed, 'lgreen', 5); d = ImageDraw.Draw(im); d.ellipse([20 + w / 2 - 28, 20 + h / 2 - 28, 20 + w / 2 + 28, 20 + h / 2 + 28], outline=INK, width=4); d.text((20 + 26, 20 + 24), '$', font=F(30), fill=INK, anchor='mm'); return im
def fit_font(txt, size, maxw):  # one measurement, proportional shrink (each font size keeps a file handle open)
    L = F(size).getlength(txt) if txt else 0
    return size if L <= maxw else max(18, int(size * maxw / L) // 4 * 4)

# ------------------------------------------------------------------ scenes
def chapter(t, dur, num='', title='', **_):
    im = bg(); d = ImageDraw.Draw(im); k = ease(t / .5)
    if num: paste(im, text_card([[num, 54, 'ink', 50]], 420, 100, 3, 'yellow'), W / 2, 330 - (1 - k) * 300, -2)
    s = fit_font(title, 130, 1600); d.text((W / 2, 540), title, font=F(s), fill=INK, anchor='mm'); tw = F(s).getlength(title)
    underline(d, W / 2 - tw / 2, W / 2 + tw / 2, 630, ease((t - .3) / .6), 'green', 16); return im
def big(t, dur, lines=(), credit_=None, step=None, card_=True, **kw):
    """lines: [[text, size, color]]; appear one after another (step s, default spread over 60% of dur)."""
    im = bg(); n = len(lines); step = step or max(.35, dur * .6 / max(1, n)); tot = sum(l[1] * 1.35 for l in lines); y = H / 2 - tot / 2 - 20
    for i, (tx, s, col, *rest) in enumerate(lines):
        s = fit_font(tx, s, 1500); k = pop(t, i * step); h = s * 1.35
        if k > 0:
            if card_ and (rest and rest[0] == 'card'):
                cc = text_card([[tx, s, col, h / 2 + 10]], F(s).getlength(tx) + 90, h + 20, 10 + i, 'lyellow'); paste(im, cc, W / 2, y + h / 2, (i % 2 - .5) * 3, k)
            else:
                lay = Image.new('RGBA', (W, int(h) + 40)); ImageDraw.Draw(lay).text((W / 2, h / 2 + 20), tx, font=F(s), fill=c(col), anchor='mm'); paste(im, lay, W / 2, y + h / 2, 0, k)
                if rest and rest[0] == 'ul': d = ImageDraw.Draw(im); tw = F(s).getlength(tx); underline(d, W / 2 - tw / 2, W / 2 + tw / 2, y + h * .95, ease((t - i * step - .3) / .5))
        y += h
    credit(im, kw.get('credit')); return im
def tag(t, dur, text='', sub='', credit=None, item='cash', **_):
    im = bg(); k = ease(t / .6); sw = math.sin(t * 3.2) * 6 * math.exp(-t * .8)
    if item == 'cash':
        for i in range(5): paste(im, cash(300, 150, 30 + i), W / 2 - 320 + i * 8, 760 - i * 46 + (1 - ease(t / .5)) * 500, -3 + i)
    s = fit_font(text, 110, 900); w = max(F(s).getlength(text), F(44).getlength(sub)) + 160
    tg = text_card([[text, s, 'ink', 110], [sub, 44, 'red', 200]] if sub else [[text, s, 'ink', 120]], w, 270 if sub else 220, 5, 'lyellow')
    ImageDraw.Draw(tg).ellipse([50, 120, 90, 160], fill=WHITE, outline=INK, width=5)
    paste(im, tg, W / 2 + (180 if item == 'cash' else 0), 380 - (1 - k) * 600, sw + 3); credit_f(im, credit); return im
credit_f = credit
def receipt(t, dur, title='', lines=(), total='', total_color='green', credit=None, **_):
    im = bg(); rw = 980; n = len(lines) + (2 if total else 0); rh = 150 + 70 * n + 60; r = Image.new('RGBA', (rw, rh)); d = ImageDraw.Draw(r)
    d.rectangle([3, 3, rw - 3, rh], fill=WHITE, outline=INK, width=6); d.text((rw / 2, 70), title, font=F(48), fill=INK, anchor='mm'); d.line([(40, 115), (rw - 40, 115)], fill=INK, width=3)
    per = dur * .65 / max(1, n); shown = int(t / per) + 1
    for i, ln in enumerate(lines[:shown]):
        a, b = (ln if isinstance(ln, (list, tuple)) else (ln, ''))
        d.text((50, 160 + i * 70), a, font=F(42, False), fill=INK, anchor='lm'); d.text((rw - 50, 160 + i * 70), b, font=F(42), fill=INK, anchor='rm')
    if total and shown > len(lines):
        k = ease((t - len(lines) * per) / .4); y = 160 + len(lines) * 70 + 50; d.line([(40, y - 30), (rw - 40, y - 30)], fill=INK, width=4)
        d.text((rw / 2, y + 30), total, font=F(int(fit_font(total, 88, rw - 80) * (.6 + .4 * k))), fill=c(total_color), anchor='mm')
    feed = ease(t / (dur * .7)); top = int(max(40, H - 140 - (200 + feed * (rh - 200))))
    im.alpha_composite(r, (W // 2 - rw // 2, top)); slot = card(rw + 160, 100, 8, (110, 110, 110)); paste(im, slot, W / 2, H - 70)
    credit_f(im, credit); return im
def formula(t, dur, steps=(), result='', result_color='green', credit=None, note='', **_):
    im = bg(); n = len(steps) + (1 if result else 0); per = dur * .55 / max(1, n); y0 = H / 2 - (n * 120) / 2
    for i, s in enumerate(steps):
        k = pop(t, i * per)
        if k: sz = fit_font(s, 84, 1600); lay = Image.new('RGBA', (W, 140)); ImageDraw.Draw(lay).text((W / 2, 70), s, font=F(sz), fill=INK, anchor='mm'); paste(im, lay, W / 2, y0 + i * 120 + 60, 0, k)
    if result:
        k = pop(t, len(steps) * per, .45)
        if k: sz = fit_font(result, 120, 1500); cc = text_card([[result, sz, result_color, 85]], F(sz).getlength(result) + 120, 170, 21, 'lyellow'); paste(im, cc, W / 2, y0 + len(steps) * 120 + 100, -1.5, k)
    if note: ImageDraw.Draw(im).text((W / 2, H - 150), note, font=F(34, False), fill=c('grey'), anchor='mm')
    credit_f(im, credit); return im
def bars(t, dur, items=(), title='', credit=None, horizontal=True, **_):
    """items: [label, value, color, display]; negative values point left/down."""
    im = bg(); d = ImageDraw.Draw(im); d.text((W / 2, 130), title, font=F(fit_font(title, 64, 1600)), fill=INK, anchor='mm')
    mx = max(abs(v) for _, v, *_ in items) or 1; n = len(items); neg = any(v < 0 for _, v, *_ in items)
    for i, (lab, v, col, disp) in enumerate(items):
        k = ease((t - .2 - i * .35) / .9)
        if horizontal:
            y = 290 + i * (min(170, 640 / max(1, n - 1) if n > 1 else 170)); x0 = 760 if not neg else 1060; L = (760 if not neg else 600) * abs(v) / mx * k
            d.text((x0 - 30 if v >= 0 else x0 + 30, y), lab, font=F(fit_font(lab, 44, 620 if not neg else 520)), fill=INK, anchor='rm' if v >= 0 else 'lm')
            if v >= 0: bx = card(max(4, L), 90, 40 + i, col); im.alpha_composite(bx, (int(x0 - 20), int(y - 65)))
            else: bx = card(max(4, L), 90, 40 + i, col); im.alpha_composite(bx, (int(x0 - L - 20), int(y - 65)))
            if k > .6: d.text((x0 + (L + 25 if v >= 0 else -L - 25), y), disp, font=F(48), fill=INK, anchor='lm' if v >= 0 else 'rm')
        else:
            bw = min(260, 1300 / n - 60); x = W / 2 - (n * (bw + 80)) / 2 + i * (bw + 80) + bw / 2; base = 880; Hh = 560 * abs(v) / mx * k
            bx = card(bw, max(4, Hh), 40 + i, col); im.alpha_composite(bx, (int(x - bw / 2 - 20), int(base - Hh - 20)))
            d.text((x, base + 50), lab, font=F(fit_font(lab, 40, bw + 70)), fill=INK, anchor='mm')
            if k > .6: d.text((x, base - Hh - 40), disp, font=F(fit_font(disp, 52, bw + 120)), fill=INK, anchor='mm')
    if neg and horizontal: d.line([(1060, 220), (1060, 290 + n * 150)], fill=INK, width=5)
    credit_f(im, credit); return im
def checklist(t, dur, title='', items=(), credit=None, numbered=False, **_):
    im = bg(); d = ImageDraw.Draw(im); n = len(items); d.text((W / 2, 140 if n > 4 else 200), title, font=F(fit_font(title, 70, 1600)), fill=INK, anchor='mm')
    per = dur * .7 / max(1, n); gap = min(130, 720 / max(1, n)); y0 = (250 if n > 4 else 330)
    for i, it in enumerate(items):
        k = pop(t, .3 + i * per)
        if not k: continue
        y = y0 + i * gap; box = card(70, 70, 60 + i, 'white', 5); paste(im, box, 430, y, 0, k)
        if numbered: d.text((430, y), str(i + 1), font=F(44), fill=INK, anchor='mm')
        else:
            kk = ease((t - .3 - i * per - .2) / .3)
            if kk > 0: d.line([(405, y), (425, y + 22), (425 + 40 * kk, y + 22 - 55 * kk)], fill=COL['green'], width=12)
        d.text((500, y), it, font=F(fit_font(it, 56, 1250)), fill=INK, anchor='lm')
    credit_f(im, credit); return im
def fork(t, dur, title='', left=None, right=None, credit=None, **_):
    im = bg(); d = ImageDraw.Draw(im); d.text((W / 2, 130), title, font=F(fit_font(title, 64, 1600)), fill=INK, anchor='mm')
    for j, side in enumerate((left, right)):
        if not side: continue
        k = pop(t, .2 + j * .5); x = W / 2 + (-430 if j == 0 else 430); lines = side.get('lines', [])
        cw = 760; ch = 170 + 75 * len(lines); cc = card(cw, ch, 70 + j, side.get('fill', 'white')); dd = ImageDraw.Draw(cc)
        dd.text((20 + cw / 2, 85), side['head'], font=F(fit_font(side['head'], 66, cw - 60)), fill=c(side.get('color', 'ink')), anchor='mm')
        for i, ln in enumerate(lines): dd.text((20 + cw / 2, 190 + i * 75), ln, font=F(fit_font(ln, 46, cw - 60), False), fill=INK, anchor='mm')
        paste(im, cc, x, 560, (j - .5) * 3, k)
    if left and right and t > .9: d.text((W / 2, 560), 'vs', font=F(70), fill=c('red'), anchor='mm')
    credit_f(im, credit); return im
def scale(t, dur, left='', right='', ratio=2., title='', credit=None, **_):
    im = bg(); d = ImageDraw.Draw(im); d.text((W / 2, 140), title, font=F(fit_font(title, 64, 1600)), fill=INK, anchor='mm')
    ang = math.atan(.18 * (ratio - 1)) * ease((t - .4) / 1.2) * (1 + .08 * math.sin(t * 5) * math.exp(-t))
    cx, cy, L = W / 2, 430, 560; d.polygon([(cx - 70, 900), (cx + 70, 900), (cx, cy)], fill=c('lyellow'), outline=INK, width=6)
    ax, ay = cx - L * math.cos(ang), cy + L * math.sin(ang); bx, by = cx + L * math.cos(ang), cy - L * math.sin(ang); d.line([(ax, ay), (bx, by)], fill=INK, width=12)
    for (x, y, txt, col, w) in ((ax, ay, left, 'lred', 420), (bx, by, right, 'lgreen', 420)):
        d.line([(x, y), (x - 120, y + 160)], fill=INK, width=4); d.line([(x, y), (x + 120, y + 160)], fill=INK, width=4)
        paste(im, text_card([[txt, fit_font(txt, 46, w - 40), 'ink', 45]], w, 90, 5, col), x, y + 200)
    credit_f(im, credit); return im
def people(t, dur, n=4, k=1, title='', sub='', cols=None, credit=None, fade_to=None, **_):
    im = bg(); d = ImageDraw.Draw(im); d.text((W / 2, 150), title, font=F(fit_font(title, 70, 1600)), fill=INK, anchor='mm')
    per_row = n if n <= 10 else int(math.ceil(math.sqrt(n * 2.2))); rows = math.ceil(n / per_row); sz = min(1.0, 7 / per_row) if n > 10 else 1.0
    alive = n if fade_to is None else int(round(n - (n - fade_to) * ease(t / (dur * .8))))
    r = random.Random(3); order = list(range(n)); r.shuffle(order); dead = set(order[:n - alive])
    for i in range(n):
        x = W / 2 + (i % per_row - (per_row - 1) / 2) * 1500 / max(per_row, 4); y = 480 + (i // per_row - (rows - 1) / 2) * 230 * sz
        col = (cols[i % len(cols)] if cols else ('green' if i < k else 'grey')); p = person(int(110 * sz), int(190 * sz), 'lgreen' if col == 'grey' and fade_to else col)
        if i in dead: p.putalpha(p.getchannel('A').point(lambda a: a * .15))
        paste(im, p, x, y, 0, pop(t, .1 + i * min(.08, .6 / n)))
    if sub: paste(im, text_card([[sub, fit_font(sub, 60, 1300), 'ink', 50]], min(1400, F(60).getlength(sub) + 120), 100, 9, 'lyellow'), W / 2, 880, -1, pop(t, dur * .45))
    if fade_to is not None: paste(im, text_card([[f'{alive} LEFT', 64, 'red', 50]], 360, 100, 12, 'white'), W - 330, 150, 3)
    credit_f(im, credit); return im
def lines(t, dur, series=(), start=1., title='', xlabel='', credit=None, xmax=12, **_):
    """series: [label, end_x, color]; each line falls from start to 0 at end_x (years)."""
    im = bg(); d = ImageDraw.Draw(im); d.text((W / 2, 120), title, font=F(fit_font(title, 60, 1600)), fill=INK, anchor='mm')
    X0, X1, Y0, Y1 = 260, 1660, 880, 240; d.line([(X0, Y0), (X1, Y0)], fill=INK, width=6); d.line([(X0, Y0), (X0, Y1)], fill=INK, width=6)
    for yr in range(0, xmax + 1, 2): x = X0 + (X1 - X0) * yr / xmax; d.text((x, Y0 + 40), str(yr), font=F(34), fill=INK, anchor='mm')
    d.text(((X0 + X1) / 2, Y0 + 95), xlabel, font=F(38, False), fill=INK, anchor='mm')
    k = ease(t / (dur * .7))
    for i, (lab, end, col) in enumerate(series):
        xe = X0 + (X1 - X0) * end / xmax; xk = X0 + (xe - X0) * k; d.line([(X0, Y1), (xk, Y1 + (Y0 - Y1) * (xk - X0) / (xe - X0))], fill=c(col), width=12)
        if k > .95: d.ellipse([xe - 14, Y0 - 14, xe + 14, Y0 + 14], fill=c(col), outline=INK, width=4); paste(im, text_card([[lab, 36, 'ink', 32]], F(36).getlength(lab) + 60, 64, 30 + i, 'white'), xe + 20, Y0 - 90 - i * 85)
    credit_f(im, credit); return im
def stamp(t, dur, text='', sub='', color='red', credit=None, **_):
    im = bg(); s = ease((t - .25) / .25); sz = fit_font(text, 120, 1400); w = F(sz).getlength(text) + 120
    st = Image.new('RGBA', (int(w) + 40, 260)); d = ImageDraw.Draw(st); d.rounded_rectangle([14, 14, w + 26, 246], 26, outline=c(color), width=16); d.text(((w + 40) / 2, 130), text, font=F(sz), fill=c(color), anchor='mm')
    if t > .25: paste(im, st, W / 2, H / 2 - 30, -6, 2.2 - 1.2 * s)
    if sub and t > .7: ImageDraw.Draw(im).text((W / 2, H / 2 + 170), sub, font=F(fit_font(sub, 50, 1500), False), fill=INK, anchor='mm')
    credit_f(im, credit); return im
def quote(t, dur, text='', who='', credit=None, **_):
    im = bg(); k = ease(t / .5); sz = fit_font(text, 84, 1400); cc = card(1560, 420, 77, 'white'); d = ImageDraw.Draw(cc)
    d.text((80, 60), '“', font=F(180), fill=c('yellow'), anchor='lt'); d.text((800, 200), text, font=F(sz), fill=INK, anchor='mm'); d.text((1500, 350), '— ' + who, font=F(44, False), fill=INK, anchor='rm')
    paste(im, cc, W / 2, H / 2 - 20, -1, .8 + .2 * k); credit_f(im, credit); return im
def tally(t, dur, n=135, label='DAYS', **_):
    im = bg(); b = card(1500, 760, 12); d = ImageDraw.Draw(b); m = int(n * ease(t / (dur * .85))); r = random.Random(4); g_per = 9; cols = max(1, math.ceil(n / 5 / g_per))
    for i in range(m):
        g, j = divmod(i, 5); gx, gy = 70 + (g % g_per) * 158, 80 + (g // g_per) * (600 / max(3, cols))
        if j < 4: x = gx + j * 26; d.line([(x, gy + r.uniform(-4, 4)), (x + r.uniform(-6, 6), gy + 130)], fill=INK, width=9)
        else: d.line([(gx - 14, gy + 110), (gx + 104, gy + 20)], fill=COL['red'], width=9)
    paste(im, b, W / 2, H / 2 + 40, -1.5); paste(im, text_card([[f'+{m} {label}', 70, 'ink', 60]], 560, 120, 13, 'yellow'), W / 2 + 560, 150, 4); return im
def stairs(t, dur, rates=('10%', '12%', '22%', '24%', '32%', '35%'), climbers=(), result='', result_sub='', credit=None, **_):
    """climbers: [label, stop_index, color]"""
    im = bg(); cols = ['lgreen', (190, 225, 140), 'lyellow', (255, 200, 90), (245, 140, 110), 'red', (200, 60, 70)]; sw, sh = 210, 95; x0, base = 330, 930
    for i, r_ in enumerate(rates):
        st = card(sw, sh * (i + 1), 40 + i, cols[i % len(cols)]); ImageDraw.Draw(st).text((20 + sw / 2, 60), r_, font=F(48), fill=INK, anchor='mm'); im.alpha_composite(st, (x0 + i * sw - 20, base - sh * (i + 1) - 20))
    for j, (lab, stop, col) in enumerate(climbers):
        k = ease((t - j * 1.0) / 2.2); pos = min(stop, k * (stop + .5)); i = int(pos); x = x0 + pos * sw + sw / 2 + j * 40; y = base - sh * (i + 1)
        if k > 0: b = cash(150, 90, 60 + j); ImageDraw.Draw(b).rectangle([20, 20, 170, 40], fill=c(col)); paste(im, b, x, y - 40)
        paste(im, text_card([[lab, 36, 'white', 40]], F(36).getlength(lab) + 70, 80, 50 + j, col), 470, 200 + j * 120, -1.5, pop(t, j * 1.0))
    if result and t > dur * .5:
        k = ease((t - dur * .5) / .5); paste(im, text_card([[result, 76, 'ink', 65], [result_sub, 34, 'ink', 125, False]], 860, 170, 70, 'yellow'), 1130, 190, 2, .6 + .4 * k)
    credit_f(im, credit); return im
def years(t, dur, mode='one', credit=None, **_):
    im = bg()
    for i, yr in enumerate(('2026', '2027')):
        bx = card(620, 420, 20 + i, 'lyellow'); ImageDraw.Draw(bx).text((330, 360), f'TAX YEAR {yr}', font=F(54), fill=INK, anchor='mm'); paste(im, bx, 560 + i * 800, 760)
    if mode == 'one':
        k = ease((t - .3) / .9); paste(im, cash(420, 260, 31), 560, -200 + k * 840, -3 + 3 * k)
        if t > 1.4: paste(im, text_card([['ALL IN ONE YEAR', 54, 'white', 55]], 560, 110, 33, 'red'), 560, 280, -3)
        paste(im, text_card([['EMPTY', 54, 'grey', 55]], 300, 110, 34), 1360, 680, 2)
    else:
        for i in range(2): k = ease((t - .3 - i * .5) / .9); paste(im, cash(300, 200, 31 + i), 560 + i * 800, -200 + k * 860, -3 + 3 * k)
        if t > 1.6: paste(im, text_card([['HALF + HALF', 54, 'white', 55]], 520, 110, 33, 'green'), W / 2, 280, -2)
    credit_f(im, credit); return im
def split(t, dur, text='$1,000,000', n=4, credit=None, **_):
    im = bg(); bw, bh = 1080, 460; bill = card(bw, bh, 150, 'lgreen'); d = ImageDraw.Draw(bill)
    d.rectangle([60, 50, bw - 20, bh - 10], outline=(70, 110, 70), width=8); d.ellipse([bw / 2 - 110, bh / 2 - 110, bw / 2 + 130, bh / 2 + 130], outline=(70, 110, 70), width=8); d.text((bw / 2 + 20, 110), text, font=F(96), fill=(30, 60, 30), anchor='mm')
    k = ease((t - .6) / 1.1); cols = ['red', 'green', 'blue', 'yellow', 'orange', 'grey']
    for i in range(n):
        pc = bill.crop((20 + i * bw // n, 0, 20 + (i + 1) * bw // n, bh + 40)); cx = W / 2 - bw / 2 + (i + .5) * bw / n + (i - (n - 1) / 2) * 150 * k
        paste(im, pc, cx, 370 + 30 * k, (i - (n - 1) / 2) * 4 * k)
        if k > .05: paste(im, person(100, 170, cols[i % 6]), cx, 790 - 30 * k + (1 - k) * 300)
    credit_f(im, credit); return im
def image(t, dur, path='', credit=None, crop=None, width=1300, push=.1, ang=-1.5, **_):
    im = bg(); p = Image.open(path).convert('RGB')
    if crop: p = p.crop(tuple(crop))
    k = 1 + push * ease(t / dur); w = int(width * k); h = int(w * p.height / p.width)
    if h > 860 * k: h = int(860 * k); w = int(h * p.width / p.height)
    p = p.resize((w, h), Image.LANCZOS); cc = card(w, h, 90, 'white', 8); cc.paste(p, (20, 20)); paste(im, cc, W / 2, H / 2 - 30, ang, .85 + .15 * ease(t / .4)); credit_f(im, credit); return im
_vid = {}
def archival(t, dur, path='', start=0., crop=None, credit=None, **_):
    key = (path, start)
    if key not in _vid:
        import tempfile, glob
        tmp = tempfile.mkdtemp(); vf = 'fps=30' + (f',crop={crop}' if crop else '')
        subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-ss', str(start), '-i', path, '-t', str(dur + .2), '-vf', vf, f'{tmp}/%04d.png'], check=True); _vid[key] = sorted(glob.glob(f'{tmp}/*.png'))
    fr = _vid[key]; f = Image.open(fr[min(len(fr) - 1, int(t * FPS))]).convert('RGB').resize((1260, 840), Image.BICUBIC); f = ImageOps.autocontrast(f, 2)
    im = bg(); cc = card(1260, 840, 120, 'white', 8); cc.paste(f, (20, 20)); paste(im, cc, W / 2, H / 2 - 20, 1.5); credit_f(im, credit); return im
def pause(t, dur, a='A', b='B', c3=None, **_):
    im = bg(); d = ImageDraw.Draw(im); k = pop(t, 0, .3); lay = Image.new('RGBA', (W, 300)); ImageDraw.Draw(lay).text((W / 2, 150), 'PAUSE.', font=F(200), fill=c('red'), anchor='mm'); paste(im, lay, W / 2, 330, 0, k)
    opts = [x for x in (a, b, c3) if x]
    for i, o in enumerate(opts):
        paste(im, text_card([[o, fit_font(o, 64, 420), 'ink', 60]], 460, 130, 80 + i, ['lgreen', 'lyellow', 'lblue'][i]), W / 2 + (i - (len(opts) - 1) / 2) * 540, 720, (i - 1) * 3, pop(t, .5 + i * .3))
    return im
def usmap(t, dur, city='', date='', **_):
    im = bg(); d = ImageDraw.Draw(im); r = random.Random(2)
    pts = [(500, 520), (700, 440), (980, 410), (1300, 380), (1460, 420), (1420, 520), (1280, 600), (980, 640), (760, 660), (560, 640)]
    d.polygon(pts, fill=c('lgreen'), outline=INK); d.line(pts + [pts[0]], fill=INK, width=7, joint='curve'); d.text((900, 560), 'NORTH CAROLINA', font=F(50), fill=INK, anchor='mm')
    k = pop(t, .4); px, py = 1250, 470
    if k: d.ellipse([px - 22 * k, py - 22 * k, px + 22 * k, py + 22 * k], fill=c('red'), outline=INK, width=5); d.line([(px, py - 20), (px, py - 90 * k)], fill=INK, width=6)
    if t > .7: paste(im, text_card([[city, 54, 'ink', 50], [date, 40, 'red', 110, False]], 520, 150, 5, 'lyellow'), px + 50, 250, 2)
    return im
SCENES = {k: v for k, v in globals().items() if callable(v) and k in ('chapter', 'big', 'tag', 'receipt', 'formula', 'bars', 'checklist', 'fork', 'scale', 'people', 'lines', 'stamp', 'quote', 'tally', 'stairs', 'years', 'split', 'image', 'archival', 'pause', 'usmap')}

def render(spec, out, dur):
    fn = SCENES[spec['scene']]; args = {k: v for k, v in spec.items() if k != 'scene'}
    ff = subprocess.Popen(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-', '-c:v', 'libx264', '-crf', '18', '-pix_fmt', 'yuv420p', out], stdin=subprocess.PIPE)
    for i in range(max(1, int(round(dur * FPS)))):
        t = i / FPS; fr = fn(t, dur, **args).convert('RGB'); z = 1 + .035 * t / max(dur, .1)  # slow push-in
        if z > 1.001: zw, zh = int(W / z), int(H / z); fr = fr.crop(((W - zw) // 2, (H - zh) // 2, (W - zw) // 2 + zw, (H - zh) // 2 + zh)).resize((W, H), Image.BILINEAR)
        ff.stdin.write(fr.tobytes())
    ff.stdin.close(); ff.wait()

if __name__ == '__main__':
    render(json.load(open(sys.argv[1])), sys.argv[2], float(sys.argv[3]))
