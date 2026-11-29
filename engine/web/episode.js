// Episode engine: renders a whole episode from a timeline.json (beats with t0/t1 + visual spec) deterministically per frame.
// URL: episode.html?tl=<path to timeline.json from server root>. window.renderFrame(f) draws frame f.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { makeShots } from './shots.js';

const W = 1920, H = 1080, canvas = document.getElementById('c');
const R = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
R.setSize(W, H, false); R.setPixelRatio(1); R.outputColorSpace = THREE.SRGBColorSpace;
R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 1.05; R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap; R.autoClear = false;
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(35, W / H, 0.05, 400);
const hud = new THREE.Scene(), hudCam = new THREE.OrthographicCamera(0, W, H, 0, -10, 10);

// ---------- palette & helpers ----------
const C = { navy: '#0b1626', ink: '#0e1a2b', green: '#2fd27a', money: '#3f9e5a', gold: '#f5b942', red: '#ff5252', white: '#f4f6fb', grey: '#8b97a8', blue: '#4ea1ff', paper: '#fbf8f0' };
const FONT = '"Helvetica Neue", Helvetica, Arial, sans-serif';
const ease = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const easeOut = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : 1 - Math.pow(1 - x, 3));
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const lerp = (a, b, k) => a + (b - a) * k;
const money = (n) => (n < 0 ? '-' : '') + '$' + Math.round(Math.abs(n)).toLocaleString('en-US');
function rng(seed) { let s = (seed * 2654435761) >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
const disposables = []; let tracking = false;
function track(o) { if (tracking) disposables.push(o); return o; }

// text -> canvas texture plane. size = world height of one line.
function textCanvas(text, o = {}) {
  const px = o.px || 120, weight = o.weight || 700, lines = String(text).split('\n'), pad = o.pad ?? (o.bg ? px * 0.45 : px * 0.12);
  const cv = document.createElement('canvas'), ctx = cv.getContext('2d'); ctx.font = `${weight} ${px}px ${FONT}`;
  const lw = Math.max(...lines.map((l) => ctx.measureText(l).width)), lh = px * 1.18;
  cv.width = Math.ceil(Math.max(o.minW || 0, lw + pad * 2)); cv.height = Math.ceil(lh * lines.length + pad * 2 - px * 0.18);
  ctx.font = `${weight} ${px}px ${FONT}`; ctx.textBaseline = 'top';
  if (o.bg) { ctx.fillStyle = o.bg; const r = o.radius ?? px * 0.35; ctx.beginPath(); ctx.roundRect(0, 0, cv.width, cv.height, r); ctx.fill(); }
  if (o.border) { ctx.strokeStyle = o.border; ctx.lineWidth = px * 0.06; ctx.beginPath(); ctx.roundRect(ctx.lineWidth / 2, ctx.lineWidth / 2, cv.width - ctx.lineWidth, cv.height - ctx.lineWidth, o.radius ?? px * 0.35); ctx.stroke(); }
  ctx.fillStyle = o.color || C.white;
  lines.forEach((l, i) => { const w = ctx.measureText(l).width; const x = o.align === 'left' ? pad : o.align === 'right' ? cv.width - pad - w : (cv.width - w) / 2; ctx.fillText(l, x, pad + i * lh); });
  return { cv, lines: lines.length, px, pad };
}
function textMesh(text, size, o = {}) {
  const t = textCanvas(text, o), tex = track(new THREE.CanvasTexture(t.cv)); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const h = size * (t.cv.height / (t.px * 1.18)), w = h * (t.cv.width / t.cv.height);
  const m = new THREE.Mesh(track(new THREE.PlaneGeometry(w, h)), track(new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false, depthWrite: false, side: THREE.DoubleSide })));
  m.userData.w = w; m.userData.h = h; m.renderOrder = o.order || 2;
  if (o.anchor === 'left') m.geometry.translate(w / 2, 0, 0); else if (o.anchor === 'right') m.geometry.translate(-w / 2, 0, 0);
  if (o.anchorY === 'bottom') m.geometry.translate(0, h / 2, 0); else if (o.anchorY === 'top') m.geometry.translate(0, -h / 2, 0);
  return m;
}
// live text (re-rendered when value changes)
function liveText(size, o = {}) {
  const cv = document.createElement('canvas'); cv.width = o.cw || 1400; cv.height = o.ch || 200; const ctx = cv.getContext('2d');
  const tex = track(new THREE.CanvasTexture(cv)); tex.colorSpace = THREE.SRGBColorSpace;
  const h = size, w = h * cv.width / cv.height;
  const m = new THREE.Mesh(track(new THREE.PlaneGeometry(w, h)), track(new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false, depthWrite: false })));
  let last = null;
  m.userData.set = (s, color) => { if (s === last) return; last = s; ctx.clearRect(0, 0, cv.width, cv.height); let fs = cv.height * 0.78; ctx.font = `${o.weight || 800} ${fs}px ${FONT}`; let tw = ctx.measureText(s).width; if (tw > cv.width * 0.96) { fs *= cv.width * 0.96 / tw; ctx.font = `${o.weight || 800} ${fs}px ${FONT}`; tw = ctx.measureText(s).width; } ctx.textBaseline = 'middle'; ctx.fillStyle = color || o.color || C.white; ctx.fillText(s, o.align === 'left' ? 0 : (cv.width - tw) / 2, cv.height / 2); tex.needsUpdate = true; };
  m.renderOrder = 3; return m;
}
const stdMat = (color, o = {}) => track(new THREE.MeshStandardMaterial({ color, roughness: o.r ?? 0.6, metalness: o.m ?? 0, emissive: o.e || '#000', emissiveIntensity: o.ei ?? 1, transparent: !!o.op, opacity: o.op ?? 1 }));
const box = (w, h, d, mat) => { const m = new THREE.Mesh(track(new THREE.BoxGeometry(w, h, d)), mat); m.castShadow = true; m.receiveShadow = true; return m; };
function gradientTex(top, bottom) { const cv = document.createElement('canvas'); cv.width = 4; cv.height = 512; const g = cv.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 512); gr.addColorStop(0, top); gr.addColorStop(1, bottom); g.fillStyle = gr; g.fillRect(0, 0, 4, 512); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t; }

// money brick ($10,000 strap of $100s) texture
const billTex = (() => { const cv = document.createElement('canvas'); cv.width = 512; cv.height = 220; const g = cv.getContext('2d');
  g.fillStyle = '#cfe3c4'; g.fillRect(0, 0, 512, 220); g.strokeStyle = '#4c7a4a'; g.lineWidth = 10; g.strokeRect(14, 14, 484, 192); g.lineWidth = 3; g.strokeRect(34, 34, 444, 152);
  g.fillStyle = '#4c7a4a'; g.font = `800 64px ${FONT}`; g.fillText('100', 50, 100); g.fillText('100', 370, 190); g.beginPath(); g.ellipse(256, 110, 62, 70, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#e8c36a'; g.fillRect(226, 0, 60, 220); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t; })();
const brickGeo = new THREE.BoxGeometry(1.0, 0.12, 0.44);
const brickMats = [new THREE.MeshStandardMaterial({ color: '#7fae73', roughness: 0.8 }), new THREE.MeshStandardMaterial({ color: '#7fae73', roughness: 0.8 }), new THREE.MeshStandardMaterial({ map: billTex, roughness: 0.7 }), new THREE.MeshStandardMaterial({ color: '#6c9a61' }), new THREE.MeshStandardMaterial({ color: '#7fae73' }), new THREE.MeshStandardMaterial({ color: '#7fae73' })];
const redBrickMats = brickMats.map((m) => { const c = m.clone(); c.color = new THREE.Color('#e07a7a'); return c; });
// a column of bricks; value in dollars, unit $10k per brick
function moneyColumn(value, o = {}) {
  const n = Math.max(1, Math.ceil(value / 10000)), g = new THREE.Group(), r = rng(o.seed || 7);
  const im = new THREE.InstancedMesh(brickGeo, o.neg ? redBrickMats : brickMats, n); im.castShadow = true; im.receiveShadow = true;
  const dummy = new THREE.Object3D(), jit = Array.from({ length: n }, () => [(r() - 0.5) * 0.06, (r() - 0.5) * 0.08]);
  g.add(im); g.userData.n = n; g.userData.height = n * 0.122;
  g.userData.grow = (k) => { const shown = k * n; for (let i = 0; i < n; i++) { const a = clamp(shown - i, 0, 1); dummy.position.set(jit[i][0], i * 0.122 + 0.061 + (1 - easeOut(a)) * 2.5, 0); dummy.rotation.set(0, jit[i][1], 0); dummy.scale.setScalar(a > 0 ? 1 : 0.0001); dummy.updateMatrix(); im.setMatrixAt(i, dummy.matrix); } im.instanceMatrix.needsUpdate = true; };
  g.userData.grow(1); return g;
}

// ---------- environments (persistent, toggled) ----------
const ENV = {};
function buildStudio() {
  const g = new THREE.Group();
  const floor = new THREE.Mesh(new THREE.CircleGeometry(60, 64), new THREE.MeshStandardMaterial({ color: '#0f1d31', roughness: 0.35, metalness: 0.2 })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; g.add(floor);
  const grid = new THREE.GridHelper(80, 80, '#24406a', '#16263d'); grid.position.y = 0.002; grid.material.transparent = true; grid.material.opacity = 0.55; g.add(grid);
  const back = new THREE.Mesh(new THREE.CylinderGeometry(40, 40, 40, 64, 1, true), new THREE.MeshBasicMaterial({ map: gradientTex('#050b14', '#16304f'), side: THREE.BackSide })); back.position.y = 18; g.add(back);
  for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2, s = box(0.08, 9, 0.08, new THREE.MeshBasicMaterial({ color: i % 3 ? '#1f4f8a' : '#2fd27a', toneMapped: false })); s.castShadow = false; s.position.set(Math.cos(a) * 22, 4.5, Math.sin(a) * 22); g.add(s); }
  const hemi = new THREE.HemisphereLight('#bcd4ff', '#101820', 1.3); g.add(hemi);
  const key = new THREE.DirectionalLight('#fff3e0', 2.4); key.position.set(-6, 12, 8); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); Object.assign(key.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12 }); key.shadow.bias = -0.0005; g.add(key);
  const rim = new THREE.DirectionalLight('#4ea1ff', 1.6); rim.position.set(6, 6, -8); g.add(rim);
  g.userData.bg = '#050b14'; g.userData.fog = ['#08111f', 30, 70]; return g;
}
function buildStore() {
  const g = new THREE.Group(), r = rng(11);
  const ftc = document.createElement('canvas'); ftc.width = ftc.height = 256; const fg = ftc.getContext('2d'); fg.fillStyle = '#d9d6cf'; fg.fillRect(0, 0, 256, 256); fg.fillStyle = '#c4c0b6'; fg.fillRect(0, 0, 128, 128); fg.fillRect(128, 128, 128, 128);
  const ft = new THREE.CanvasTexture(ftc); ft.wrapS = ft.wrapT = THREE.RepeatWrapping; ft.repeat.set(16, 24); ft.colorSpace = THREE.SRGBColorSpace;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(32, 48), new THREE.MeshStandardMaterial({ map: ft, roughness: 0.45 })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; g.add(floor);
  const wallM = new THREE.MeshStandardMaterial({ color: '#e9e4da', roughness: 0.9 });
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(32, 48), new THREE.MeshStandardMaterial({ color: '#cfcac0' })); ceil.rotation.x = Math.PI / 2; ceil.position.y = 6; g.add(ceil);
  [[0, 3, -24, 32, 6, 0.2], [0, 3, 24, 32, 6, 0.2], [-16, 3, 0, 0.2, 6, 48], [16, 3, 0, 0.2, 6, 48]].forEach(([x, y, z, w, h, d]) => { const m = box(w, h, d, wallM); m.position.set(x, y, z); g.add(m); });
  for (let i = -2; i <= 2; i++) for (let j = -4; j <= 4; j++) { const p = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.5), new THREE.MeshBasicMaterial({ color: '#fffdf2', toneMapped: false })); p.rotation.x = Math.PI / 2; p.position.set(i * 6, 5.98, j * 5); g.add(p); }
  // shelves: 4 aisles (x = -9,-3,3,9), each two-sided, z from -14 to 8
  const shelfM = new THREE.MeshStandardMaterial({ color: '#f2f2f2', roughness: 0.5, metalness: 0.2 });
  const prodGeo = new THREE.BoxGeometry(0.34, 0.42, 0.3), cols = ['#e63946', '#f4a261', '#2a9d8f', '#e9c46a', '#264653', '#8ecae6', '#ffb703', '#fb8500', '#90be6d', '#c77dff', '#ffffff', '#ef476f'];
  const prodMat = new THREE.MeshStandardMaterial({ roughness: 0.55 }); const N = 4 * 2 * 22 * 4 * 3; const prods = new THREE.InstancedMesh(prodGeo, prodMat, N); prods.castShadow = true;
  const d = new THREE.Object3D(); let k = 0; const order = [];
  for (const ax of [-9, -3, 3, 9]) {
    const unit = box(1.3, 2.6, 22, shelfM); unit.position.set(ax, 1.3, -3); g.add(unit);
    for (let lvl = 0; lvl < 4; lvl++) { const sh = box(1.9, 0.05, 22, shelfM); sh.position.set(ax, 0.35 + lvl * 0.62, -3); g.add(sh); }
    for (const side of [-1, 1]) for (let zi = 0; zi < 22; zi++) for (let lvl = 0; lvl < 4; lvl++) for (let s = 0; s < 3; s++) {
      d.position.set(ax + side * 0.78, 0.6 + lvl * 0.62, -13.5 + zi + s * 0.33 - 0.33); d.rotation.set(0, (r() - 0.5) * 0.2, 0); d.scale.set(1, 0.8 + r() * 0.5, 1); d.updateMatrix();
      prods.setMatrixAt(k, d.matrix); prods.setColorAt(k, new THREE.Color(cols[Math.floor(r() * cols.length)])); order.push([k, r()]); k++; }
    const sign = textMesh(`AISLE ${[-9, -3, 3, 9].indexOf(ax) + 1}`, 0.35, { bg: '#1d3557', color: '#fff', px: 90 }); sign.position.set(ax, 5.0, -14.8); g.add(sign);
  }
  prods.instanceColor.needsUpdate = true; g.add(prods);
  order.sort((a, b) => a[1] - b[1]); g.userData.prods = prods; g.userData.prodOrder = order.map((o) => o[0]); g.userData.prodN = N;
  g.userData.prodMatrices = Array.from({ length: N }, (_, i) => { const m = new THREE.Matrix4(); prods.getMatrixAt(i, m); return m; });
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);
  g.userData.setStock = (frac) => { const show = Math.round(frac * N), ord = g.userData.prodOrder; for (let i = 0; i < N; i++) prods.setMatrixAt(ord[i], i < show ? g.userData.prodMatrices[ord[i]] : zero); prods.instanceMatrix.needsUpdate = true; };
  // red line across the floor near the door
  const red = new THREE.Mesh(new THREE.PlaneGeometry(30, 0.18), new THREE.MeshBasicMaterial({ color: '#ff2a2a', toneMapped: false })); red.rotation.x = -Math.PI / 2; red.position.set(0, 0.01, 12); g.add(red); g.userData.red = red;
  // scoreboard on back wall
  const board = box(9, 2.6, 0.3, new THREE.MeshStandardMaterial({ color: '#111' })); board.position.set(0, 4.1, -23.7); g.add(board);
  const bt = liveText(1.6, { cw: 1800, ch: 300, color: '#ffb000' }); bt.scale.set(1, 1, 1); bt.position.set(0, 4.1, -23.5); g.add(bt); g.userData.board = bt;
  // front wall door opening (glass) with daylight
  const door = new THREE.Mesh(new THREE.PlaneGeometry(4, 3.4), new THREE.MeshBasicMaterial({ color: '#cfe8ff', toneMapped: false })); door.position.set(0, 1.7, 23.85); door.rotation.y = Math.PI; g.add(door); g.userData.door = door;
  const doorFrame = box(4.4, 0.25, 0.3, new THREE.MeshStandardMaterial({ color: '#555' })); doorFrame.position.set(0, 3.5, 23.8); g.add(doorFrame);
  const hemi = new THREE.HemisphereLight('#fffaf0', '#8a8172', 1.4); g.add(hemi); g.userData.hemi = hemi;
  const key = new THREE.DirectionalLight('#fff6e6', 1.6); key.position.set(4, 10, 6); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); Object.assign(key.shadow.camera, { left: -16, right: 16, top: 24, bottom: -24 }); g.add(key); g.userData.key = key;
  const sun = new THREE.SpotLight('#fff1cc', 0, 40, 0.6, 0.6); sun.position.set(0, 3, 26); sun.target.position.set(0, 0, 8); g.add(sun, sun.target); g.userData.sun = sun;
  g.userData.bg = '#2a2a2a'; g.userData.fog = ['#c9c4ba', 18, 60]; return g;
}
function buildApartment() {
  const g = new THREE.Group();
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(10, 8), new THREE.MeshStandardMaterial({ color: '#8a6a4a', roughness: 0.6 })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; g.add(floor);
  const wallM = new THREE.MeshStandardMaterial({ color: '#d8d2c6', roughness: 0.95 });
  const bw = box(10, 3.2, 0.1, wallM); bw.position.set(0, 1.6, -4); g.add(bw); const lw = box(0.1, 3.2, 8, wallM); lw.position.set(-5, 1.6, 0); g.add(lw);
  const win = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.6), new THREE.MeshBasicMaterial({ map: gradientTex('#8fc3ff', '#f7d7a8'), toneMapped: false })); win.position.set(2, 1.8, -3.94); g.add(win);
  const wf = box(2.8, 0.08, 0.12, stdMat('#f4f4f4')); wf.position.set(2, 2.64, -3.92); g.add(wf.clone()); wf.position.y = 0.98; g.add(wf);
  const sofaM = stdMat('#3e5c76', { r: 0.9 }); const seat = box(2.6, 0.45, 0.95, sofaM); seat.position.set(-1.2, 0.32, -2.9); g.add(seat);
  const backr = box(2.6, 0.8, 0.25, sofaM); backr.position.set(-1.2, 0.85, -3.35); g.add(backr);
  [-2.4, 0].forEach((x) => { const a = box(0.25, 0.65, 0.95, sofaM); a.position.set(x, 0.5, -2.9); g.add(a); });
  const rug = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 2.2), stdMat('#b5651d', { r: 1 })); rug.rotation.x = -Math.PI / 2; rug.position.set(-1, 0.005, -1.6); g.add(rug);
  const table = box(1.2, 0.08, 0.6, stdMat('#5b3a29')); table.position.set(-1.2, 0.42, -1.7); g.add(table);
  [[-1.75, -1.95], [-0.65, -1.95], [-1.75, -1.45], [-0.65, -1.45]].forEach(([x, z]) => { const l = box(0.05, 0.4, 0.05, stdMat('#3a2418')); l.position.set(x, 0.2, z); g.add(l); });
  const lamp = box(0.05, 1.6, 0.05, stdMat('#222')); lamp.position.set(-3, 0.8, -3.4); g.add(lamp); const shade = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.4, 24, 1, true), stdMat('#f5e6c8', { e: '#f5e6c8', ei: 0.6 })); shade.position.set(-3, 1.7, -3.4); g.add(shade);
  const plant = new THREE.Mesh(new THREE.SphereGeometry(0.4, 16, 12), stdMat('#3c8d4f')); plant.position.set(3.8, 0.9, -3.3); g.add(plant); const pot = box(0.4, 0.5, 0.4, stdMat('#c06c3a')); pot.position.set(3.8, 0.25, -3.3); g.add(pot);
  const tv = box(1.6, 0.9, 0.06, stdMat('#111', { r: 0.2 })); tv.position.set(4.9, 1.5, -1); tv.rotation.y = -Math.PI / 2; g.add(tv);
  g.add(new THREE.HemisphereLight('#fff4e0', '#5a4a3a', 1.2));
  const key = new THREE.DirectionalLight('#ffe2b8', 2.2); key.position.set(3, 5, 3); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); Object.assign(key.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6 }); g.add(key);
  const pl = new THREE.PointLight('#ffcf8a', 3, 6); pl.position.set(-3, 1.6, -3.2); g.add(pl);
  g.userData.bg = '#1b1612'; g.userData.fog = ['#2a221c', 12, 30]; return g;
}
function buildExterior() {
  const g = new THREE.Group();
  const sky = new THREE.Mesh(new THREE.SphereGeometry(150, 32, 16), new THREE.MeshBasicMaterial({ map: gradientTex('#7fa7d6', '#e7eef5'), side: THREE.BackSide })); g.add(sky);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), stdMat('#5a5f66', { r: 0.95 })); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; g.add(ground);
  for (let i = -6; i <= 6; i++) { const l = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 5), new THREE.MeshBasicMaterial({ color: '#e8e8e8' })); l.rotation.x = -Math.PI / 2; l.position.set(i * 3, 0.01, 10); g.add(l); }
  const bld = box(34, 8, 16, stdMat('#d9cdb8', { r: 0.9 })); bld.position.set(0, 4, -8); g.add(bld);
  const fascia = box(34.4, 1.6, 16.4, stdMat('#2f6b3a')); fascia.position.set(0, 8.4, -8); g.add(fascia);
  const name = textMesh('FRESH MARKET', 1.1, { color: '#ffffff', px: 140, weight: 800 }); name.position.set(0, 8.4, 0.25); g.add(name);
  const glass = box(12, 4, 0.1, stdMat('#9fc6e0', { r: 0.1, m: 0.6 })); glass.position.set(0, 2, 0.02); g.add(glass);
  g.userData.banner = (txt) => { const b = textMesh(txt, 0.9, { bg: '#e63946', color: '#fff', px: 120, weight: 800 }); b.position.set(0, 5.6, 0.3); g.add(b); return b; };
  const cr = rng(3), carCols = ['#c0392b', '#2c3e50', '#bdc3c7', '#16a085', '#f39c12'];
  for (let i = 0; i < 7; i++) { const c = genericCar(carCols[i % 5]); c.position.set(-15 + i * 4.6 + (cr() - 0.5), 0, 9 + (cr() - 0.5) * 1.5); c.rotation.y = Math.PI / 2 + (cr() - 0.5) * 0.1; c.scale.setScalar(0.85); g.add(c); }
  for (let i = -2; i <= 2; i++) { const p = box(0.15, 5, 0.15, stdMat('#333')); p.position.set(i * 8, 2.5, 15); g.add(p); }
  g.add(new THREE.HemisphereLight('#dfeaff', '#606060', 1.5));
  const sun = new THREE.DirectionalLight('#fff2dc', 2.2); sun.position.set(-20, 30, 25); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30 }); g.add(sun);
  g.userData.bg = '#9db8d8'; g.userData.fog = ['#dfe6ee', 60, 180]; return g;
}
function genericCar(color) {
  const g = new THREE.Group(), body = box(4.2, 0.8, 1.8, stdMat(color, { r: 0.3, m: 0.4 })); body.position.y = 0.7; g.add(body);
  const cab = box(2.3, 0.7, 1.6, stdMat('#1d2733', { r: 0.1, m: 0.5 })); cab.position.set(-0.2, 1.4, 0); g.add(cab);
  const wg = new THREE.CylinderGeometry(0.38, 0.38, 0.3, 20); wg.rotateX(Math.PI / 2); const wm = stdMat('#111');
  [[-1.35, -0.85], [1.35, -0.85], [-1.35, 0.85], [1.35, 0.85]].forEach(([x, z]) => { const w = new THREE.Mesh(wg, wm); w.position.set(x, 0.38, z); w.castShadow = true; g.add(w); });
  return g;
}
function buildRunway() {
  const g = new THREE.Group();
  const sky = new THREE.Mesh(new THREE.SphereGeometry(200, 32, 16), new THREE.MeshBasicMaterial({ map: gradientTex('#1b2a4a', '#f29a5c'), side: THREE.BackSide })); g.add(sky);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), stdMat('#2b2f2a', { r: 1 })); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; g.add(ground);
  const strip = new THREE.Mesh(new THREE.PlaneGeometry(14, 300), stdMat('#3a3d42', { r: 0.9 })); strip.rotation.x = -Math.PI / 2; strip.position.y = 0.01; g.add(strip);
  for (let i = -30; i < 30; i++) { const d = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 3), new THREE.MeshBasicMaterial({ color: '#ddd' })); d.rotation.x = -Math.PI / 2; d.position.set(0, 0.02, i * 6); g.add(d);
    [-7.5, 7.5].forEach((x) => { const l = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), new THREE.MeshBasicMaterial({ color: '#ffd27a', toneMapped: false })); l.position.set(x, 0.12, i * 6); g.add(l); }); }
  const jet = new THREE.Group(), white = stdMat('#f2f3f5', { r: 0.25, m: 0.3 });
  const fus = new THREE.Mesh(new THREE.CapsuleGeometry(1.1, 11, 8, 24), white); fus.rotation.x = Math.PI / 2; fus.position.y = 2.2; fus.castShadow = true; jet.add(fus);
  const wing = box(13, 0.18, 2.4, white); wing.position.set(0, 1.7, 0.6); wing.rotation.y = 0; jet.add(wing);
  const fin = box(0.18, 2.6, 1.8, white); fin.position.set(0, 3.8, 5.6); jet.add(fin); const tp = box(4.6, 0.14, 1.2, white); tp.position.set(0, 5, 6); jet.add(tp);
  [-1.6, 1.6].forEach((x) => { const e = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 2.2, 16), stdMat('#c9ccd1', { m: 0.6, r: 0.3 })); e.rotation.x = Math.PI / 2; e.position.set(x, 2.7, 4); jet.add(e); });
  for (let i = 0; i < 6; i++) { const w = box(0.05, 0.35, 0.45, stdMat('#1a2533', { r: 0.1 })); [-1.08, 1.08].forEach((x) => { const c = w.clone(); c.position.set(x, 2.45, -3.5 + i * 1.1); jet.add(c); }); }
  const stripe = box(2.3, 0.18, 12, stdMat('#1f4f8a')); stripe.position.set(0, 1.85, 0); jet.add(stripe);
  jet.position.set(0, 0, -10); g.add(jet); g.userData.jet = jet;
  g.add(new THREE.HemisphereLight('#ffc89a', '#202530', 1.2));
  const sun = new THREE.DirectionalLight('#ffb070', 2.6); sun.position.set(30, 12, -40); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -20, right: 20, top: 20, bottom: -20 }); g.add(sun);
  g.userData.bg = '#1b2a4a'; g.userData.fog = ['#c98a63', 60, 220]; return g;
}

// ---------- character ----------
let you = null, mixer = null, clips = {}, youBones = {};
function setClip(name, t) {
  for (const a of Object.values(clips)) a.setEffectiveWeight(0);
  const a = clips[name] || clips.Idle_Loop; a.setEffectiveWeight(1); a.time = t % a.getClip().duration; mixer.update(0);
}

// ---------- beat builders ----------
// each returns {group, env, update(lt,dur), frame:{target, dist, height, yaw, fov}}
const B = {};
function stageGroup() { const g = new THREE.Group(); scene.add(g); return g; }
function reveal(items, lt, dur, start = 0.06, end = 0.75) { const n = items.length; return items.map((_, i) => clamp((lt / dur - (start + (end - start) * i / Math.max(1, n))) / 0.08, 0, 1)); }

B.title = (v) => { const g = stageGroup();
  const t = textMesh(v.text, 1.5, { px: 160, weight: 900, color: C.white }); t.position.set(0, 3.4, 0); g.add(t);
  const s = textMesh(v.sub || '', 0.45, { px: 100, weight: 500, color: C.gold }); s.position.set(0, 2.0, 0); g.add(s);
  const bar = box(0.01, 0.06, 0.06, new THREE.MeshBasicMaterial({ color: C.green, toneMapped: false })); bar.position.set(0, 2.55, 0); g.add(bar);
  const col = []; for (let i = 0; i < 6; i++) { const c = moneyColumn(30000 + i * 25000, { seed: i + 3 }); c.position.set(-10 + i * 4, 0, -6 - (i % 2) * 2); c.userData.decor = true; g.add(c); col.push(c); }
  return { group: g, env: 'studio', frame: { target: [0, 2.6, 0], dist: 11, height: 2.8, yaw: 0, fov: 35 },
    update(lt, dur) { const k = easeOut(lt / 0.7); t.material.opacity = k; t.position.y = 3.4 + (1 - k) * 0.4; s.material.opacity = easeOut((lt - 0.3) / 0.6); bar.scale.x = 1 + 700 * easeOut((lt - 0.2) / 0.8); col.forEach((c, i) => c.userData.grow(clamp((lt - 0.1 * i) / 1.2, 0, 1))); } };
};
B.stat = (v) => { const g = stageGroup();
  const big = textMesh(v.big, 1.7, { px: 170, weight: 900, color: v.big.startsWith('-') ? C.red : C.green }); big.position.set(0, 3.3, 0); g.add(big);
  const lab = textMesh(v.label || '', 0.42, { px: 90, weight: 800, color: C.white }); lab.position.set(0, 1.85, 0); g.add(lab);
  const sub = textMesh(v.sub || '', 0.32, { px: 80, weight: 500, color: C.grey }); sub.position.set(0, 1.25, 0); g.add(sub);
  const plinth = box(Math.max(8, big.userData.w + 1.5), 0.3, 2.2, stdMat('#16263d', { r: 0.4, m: 0.3 })); plinth.position.set(0, 0.15, 0); plinth.userData.decor = true; g.add(plinth);
  const r = rng(v.big.length * 13), cs = []; for (let i = 0; i < 8; i++) { const c = moneyColumn(20000 + r() * 90000, { seed: i }); const a = (i / 8) * Math.PI * 2; c.position.set(Math.cos(a) * 7.5, 0, Math.sin(a) * 4 - 3); c.rotation.y = r() * 3; c.userData.decor = true; g.add(c); cs.push(c); }
  return { group: g, env: 'studio', frame: { target: [0, 2.4, 0], dist: 10, height: 2.6, yaw: 0 },
    update(lt) { const k = easeOut(lt / 0.5); big.scale.setScalar(0.7 + 0.3 * k); big.material.opacity = k; lab.material.opacity = easeOut((lt - 0.4) / 0.5); sub.material.opacity = easeOut((lt - 0.8) / 0.5); cs.forEach((c, i) => c.userData.grow(clamp((lt - 0.15 * i) / 1.5, 0, 1))); } };
};
B.columns = (v) => { const g = stageGroup(), n = v.items.length, gap = 2.6, cols = [];
  v.items.forEach((it, i) => { const c = moneyColumn(it.value, { neg: it.neg, seed: i + 1 }); c.position.set((i - (n - 1) / 2) * gap, 0, 0); g.add(c);
    const lab = textMesh(it.label, 0.28, { px: 80, weight: 800, color: it.neg ? C.red : C.white }); lab.position.set(c.position.x, -0.0, 0.9); lab.rotation.x = -0.35; lab.position.y = 0.05; g.add(lab);
    const val = liveText(0.5, { cw: 1200, ch: 180, color: it.neg ? C.red : C.green }); val.position.set(c.position.x, c.userData.height + 0.55, 0); g.add(val); cols.push({ c, val, it }); });
  let diff = null; if (v.diff) { diff = textMesh(v.diff, 0.6, { px: 120, weight: 900, color: '#fff', bg: C.red }); const last = cols[cols.length - 1]; diff.position.set(last.c.position.x + 1.9, last.c.userData.height * 0.8, 0.3); g.add(diff); }
  const maxH = Math.max(...cols.map((o) => o.c.userData.height));
  return { group: g, env: 'studio', frame: { target: [0, maxH * 0.5 + 0.4, 0], dist: Math.max(7, n * 2.4 + maxH * 0.9), height: maxH * 0.55 + 0.8, yaw: 0 },
    update(lt, dur) { cols.forEach((o, i) => { const k = clamp((lt - 0.4 - i * 0.9) / 1.6, 0, 1); o.c.userData.grow(k); o.val.userData.set(money(o.it.value * easeOut(k)), o.it.neg ? C.red : C.green); });
      if (diff) { const k = easeOut((lt - 0.6 - n * 0.9 - 0.6) / 0.4); diff.material.opacity = k; diff.scale.setScalar(0.6 + 0.4 * k); } } };
};
B.equation = (v) => { const g = stageGroup(), ls = v.lines.map((l, i) => { const m = textMesh(l, 0.62, { px: 120, weight: i === v.lines.length - 1 ? 900 : 700, color: i === v.lines.length - 1 ? C.gold : C.white }); m.position.set(0, 4.2 - i * 1.15, 0); g.add(m); return m; });
  const foot = v.foot ? textMesh(v.foot, 0.26, { px: 70, weight: 500, color: C.grey }) : null; if (foot) { foot.position.set(0, 4.2 - v.lines.length * 1.15 - 0.1, 0); g.add(foot); }
  const board = box(Math.max(...ls.map((m) => m.userData.w)) + 2, v.lines.length * 1.15 + 1.4, 0.15, stdMat('#101e33', { r: 0.5 })); board.position.set(0, 4.2 - (v.lines.length - 1) * 0.575, -0.2); g.add(board);
  const leg = box(0.15, 3, 0.15, stdMat('#223')); leg.position.set(0, 1, -0.3); g.add(leg);
  return { group: g, env: 'studio', frame: { target: [0, 4.2 - (v.lines.length - 1) * 0.575, 0], dist: 9, height: 3.6, yaw: 0 },
    update(lt, dur) { const ks = reveal(ls, lt, dur, 0.03, 0.6); ls.forEach((m, i) => { m.material.opacity = ks[i]; m.position.x = (1 - ks[i]) * -0.6; }); if (foot) foot.material.opacity = ks[ks.length - 1]; } };
};
B.receipt = (v) => { const g = stageGroup(), lines = v.lines;
  const mw = (t, w) => (t ? textCanvas(t, { px: 90, weight: w }).cv.width / (90 * 1.18) * 0.36 : 0);
  const PW = Math.max(6.4, ...lines.map(([a, b]) => mw(a, 900) + mw(b, 800) + 1.4), mw(v.title, 900) * 1.4 + 1), HW = PW / 2 - 0.3;
  const paperH = 2.2 + lines.length * 0.95, paper = new THREE.Mesh(track(new THREE.PlaneGeometry(PW, paperH)), stdMat(C.paper, { r: 0.95 })); paper.castShadow = true; paper.position.set(0, paperH / 2 + 0.6, 0); g.add(paper);
  const title = textMesh(v.title, 0.5, { px: 120, weight: 900, color: '#1b1b1b' }); title.position.set(0, paperH + 0.6 - 0.75, 0.01); g.add(title);
  const rows = lines.map(([a, b], i) => { const y = paperH + 0.6 - 1.8 - i * 0.95, last = i === lines.length - 1;
    const l = textMesh(a, 0.36, { px: 90, weight: last ? 900 : 600, color: '#222', anchor: 'left' }); l.position.set(-HW, y, 0.01); g.add(l);
    const r = b ? textMesh(b, 0.36, { px: 90, weight: 800, color: last ? '#0a7a3d' : '#222', anchor: 'right' }) : null; if (r) { r.position.set(HW, y, 0.01); g.add(r); }
    const dash = new THREE.Mesh(track(new THREE.PlaneGeometry(PW - 0.6, 0.015)), new THREE.MeshBasicMaterial({ color: '#bbb' })); dash.position.set(0, y - 0.45, 0.005); g.add(dash);
    return [l, r, dash]; });
  const zig = new THREE.Mesh(track(new THREE.PlaneGeometry(PW, 0.1)), new THREE.MeshBasicMaterial({ color: '#ddd' })); zig.position.set(0, 0.6, 0.002); g.add(zig);
  g.position.z = 0;
  return { group: g, env: 'studio', frame: { target: [0, paperH / 2 + 0.6, 0], dist: Math.max(7.5, paperH * 1.25), height: paperH / 2 + 1.2, yaw: 0 }, follow: true,
    update(lt, dur) { const ks = reveal(rows, lt, dur, 0.05, 0.7); rows.forEach((r, i) => r.forEach((m) => m && (m.material.opacity = ks[i]))); this.focusY = rows.length ? lerp(paperH, 1.2, ks.reduce((a, b) => a + b, 0) / rows.length) : paperH / 2; } };
};
B.bars = (v) => { const g = stageGroup(), its = v.items, max = Math.max(...its.map((i) => i.value || 0)) || 1, L = 9;
  const title = textMesh(v.title, 0.45, { px: 100, weight: 900, color: C.white }); title.position.set(0, 1.3 + its.length * 1.3, 0); g.add(title);
  const rows = its.map((it, i) => { const y = 0.6 + (its.length - 1 - i) * 1.3, mat = it.unknown ? stdMat(C.gold, { op: 0.35 }) : stdMat(i === its.length - 1 && !it.unknown ? C.green : '#5f8fd1', { r: 0.4 });
    const bar = box(1, 0.7, 0.7, mat); bar.position.set(-L / 2, y, 0); g.add(bar);
    const lab = textMesh(it.label, 0.32, { px: 80, weight: 700, color: C.white, anchor: 'right' }); lab.position.set(-L / 2 - 0.3, y, 0.4); g.add(lab);
    const w = it.unknown ? (it.value ? it.value / max * L : L * 0.35) : (it.value / max) * L;
    const val = textMesh(it.unknown ? (it.value ? '?' : 'not disclosed') : (it.fmt || (it.low ? `${money(it.low)} - ${money(it.value)}` : money(it.value))), 0.36, { px: 90, weight: 900, color: it.unknown ? C.gold : C.green, anchor: 'left' }); g.add(val);
    let lowMark = null; if (it.low) { lowMark = box(0.05, 0.9, 0.9, new THREE.MeshBasicMaterial({ color: '#fff' })); lowMark.position.set(-L / 2 + (it.low / max) * L, y, 0); g.add(lowMark); }
    return { bar, val, w, y, lab, lowMark }; });
  return { group: g, env: 'studio', frame: { target: [-0.5, 0.6 + its.length * 0.65, 0], dist: 12.5, height: 1.4 + its.length * 0.7, yaw: 0 },
    update(lt, dur) { title.material.opacity = easeOut(lt / 0.5); rows.forEach((r, i) => { const k = easeOut((lt - 0.4 - i * 0.8) / 1.2); r.bar.scale.x = Math.max(0.001, r.w * k); r.bar.position.x = -L / 2 + (r.w * k) / 2; r.val.position.set(-L / 2 + r.w * k + 0.3, r.y, 0.4); r.val.material.opacity = k; r.lab.material.opacity = easeOut((lt - 0.2 - i * 0.8) / 0.5); if (r.lowMark) r.lowMark.visible = k > 0.9; }); } };
};
B.split = (v) => { const g = stageGroup(), sides = [v.left, v.right].map((s, i) => { const x = i ? 3.6 : -3.6, neg = s.big.startsWith('-');
  const panel = box(6.2, 4.4, 0.2, stdMat(neg ? '#3a1618' : '#12301f', { r: 0.5 })); panel.position.set(x, 2.6, 0); g.add(panel);
  const big = textMesh(s.big, 1.0, { px: 160, weight: 900, color: neg ? C.red : C.green }); big.position.set(x, 3.2, 0.12); g.add(big);
  const lab = textMesh(s.label, 0.28, { px: 80, weight: 800, color: C.white }); lab.position.set(x, 2.1, 0.12); g.add(lab);
  const sub = textMesh(s.sub || '', 0.24, { px: 70, weight: 500, color: C.grey }); sub.position.set(x, 1.55, 0.12); g.add(sub);
  const col = moneyColumn(neg ? 30000 : 90000, { neg, seed: i + 9 }); col.position.set(x, 0, 1.6); g.add(col);
  return { panel, big, lab, sub, col, x }; });
  const vs = textMesh('vs', 0.6, { px: 110, weight: 900, color: C.gold }); vs.position.set(0, 2.7, 0.3); g.add(vs);
  return { group: g, env: 'studio', frame: { target: [0, 2.5, 0], dist: 11, height: 2.9, yaw: 0 },
    update(lt) { sides.forEach((s, i) => { const k = easeOut((lt - 0.2 - i * 1.4) / 0.7); s.panel.scale.y = 0.01 + 0.99 * k; [s.big, s.lab, s.sub].forEach((m) => (m.material.opacity = easeOut((lt - 0.5 - i * 1.4) / 0.6))); s.col.userData.grow(k); }); vs.material.opacity = easeOut((lt - 1.4) / 0.5); } };
};
B.taxstack = (v) => { const g = stageGroup(), scale = 7 / v.gross, layers = []; let y = 0;
  const colors = ['#5c6b80', '#2f9e6a', '#3fb07a', '#e0b84a', '#f08a3c', '#e8553f'];
  v.layers.forEach((L, i) => { const h = L.amount * scale, slab = box(2.4, h, 2.4, stdMat(colors[i % colors.length], { r: 0.5 })); slab.position.set(0, y + h / 2, 0); g.add(slab);
    const lab = textMesh(`${L.label}  ${L.rate ? money(L.amount * L.rate) : 'tax-free'}`, 0.3, { px: 80, weight: 800, color: C.white, anchor: 'left' }); lab.position.set(1.6, y + h / 2, 1.25); g.add(lab);
    const tax = L.rate ? box(2.4 * L.rate * 3, h, 0.6, stdMat(C.red, { r: 0.5 })) : null; if (tax) { tax.position.set(0, y + h / 2, 1.3); g.add(tax); }
    layers.push({ slab, lab, tax, y0: y + h / 2 }); y += h; });
  const irs = box(2.2, 1.2, 2.2, stdMat('#2b2b2b')); irs.position.set(-5, 0.6, 0); g.add(irs); const irsT = textMesh('IRS', 0.5, { px: 120, weight: 900, color: '#fff' }); irsT.position.set(-5, 1.6, 1.15); g.add(irsT);
  const tot = liveText(0.6, { cw: 1400, ch: 180, color: C.red }); tot.position.set(-5, 2.6, 0.5); g.add(tot);
  return { group: g, env: 'studio', frame: { target: [-0.8, y / 2 + 0.4, 0], dist: 12.5, height: y / 2 + 1.2, yaw: 0.25 },
    update(lt, dur) { let acc = 0; layers.forEach((L, i) => { const k = easeOut((lt - 0.3 - i * (dur * 0.11)) / 0.8); L.slab.scale.y = Math.max(0.01, k); L.slab.position.y = L.y0 * k; L.lab.material.opacity = k;
      if (L.tax) { const m = easeOut((lt - 0.9 - i * (dur * 0.11)) / 1.2); L.tax.position.set(lerp(0, -5, m), lerp(L.y0, 1.3, m), lerp(1.3, 0, m)); L.tax.scale.setScalar(m > 0.98 ? 0.001 : 1); if (m > 0.98) acc += v.layers[i].amount * v.layers[i].rate; } });
      tot.userData.set(acc > 0 ? '-' + money(Math.min(acc, v.fed)) : '', C.red); } };
};
B.car = (v) => { const g = stageGroup(), car = genericCar('#c0392b'); car.position.set(-1, 0, 0); g.add(car);
  const tag = textMesh(money(v.price), 0.55, { px: 120, weight: 900, color: '#111', bg: '#ffe066' }); tag.position.set(-1, 2.6, 0); g.add(tag);
  const cash = moneyColumn(60000, { seed: 4 }); cash.position.set(3.5, 0, 0.5); g.add(cash);
  const irs = box(1.8, 1.1, 1.8, stdMat('#2b2b2b')); irs.position.set(7, 0.55, 0); g.add(irs); const it = textMesh('IRS', 0.45, { px: 120, weight: 900 }); it.position.set(7, 1.5, 0.95); g.add(it);
  const fly = []; for (let i = 0; i < 6; i++) { const b = new THREE.Mesh(brickGeo, brickMats); b.castShadow = true; g.add(b); fly.push(b); }
  const tax = textMesh(`+${money(v.tax)} tax`, 0.6, { px: 120, weight: 900, color: '#fff', bg: C.red }); tax.position.set(5.2, 3.2, 0.3); g.add(tax);
  return { group: g, env: 'studio', frame: { target: [2.6, 1.3, 0], dist: 12, height: 3, yaw: 0.2 },
    update(lt, dur) { const kin = easeOut(lt / 2); car.position.x = lerp(-12, -1, kin); car.children.slice(2).forEach((w) => (w.rotation.z = -lt * 6 * (1 - kin))); tag.material.opacity = easeOut((lt - 1.8) / 0.5);
      fly.forEach((b, i) => { const k = clamp((lt - dur * 0.45 - i * 0.35) / 1.1, 0, 1); const e = ease(k); b.position.set(lerp(3.5, 7, e), 0.8 + i * 0.13 + Math.sin(e * Math.PI) * 2.2, lerp(0.5, 0, e)); b.rotation.set(e * 4, e * 2, 0); b.visible = k > 0 && k < 1; });
      tax.material.opacity = easeOut((lt - dur * 0.45) / 0.5); } };
};
B.counter = (v) => { const g = stageGroup(), dial = new THREE.Mesh(track(new THREE.RingGeometry(1.7, 1.9, 64)), new THREE.MeshBasicMaterial({ color: C.gold, toneMapped: false, side: THREE.DoubleSide })); dial.position.set(-4, 3, 0); g.add(dial);
  const face = new THREE.Mesh(track(new THREE.CircleGeometry(1.7, 64)), stdMat('#111a29')); face.position.set(-4, 3, -0.01); g.add(face);
  const hh = box(0.1, 1.0, 0.05, new THREE.MeshBasicMaterial({ color: '#fff' })); hh.geometry.translate(0, 0.5, 0); hh.position.set(-4, 3, 0.05); g.add(hh);
  const mh = box(0.06, 1.5, 0.05, new THREE.MeshBasicMaterial({ color: C.red })); mh.geometry.translate(0, 0.75, 0); mh.position.set(-4, 3, 0.06); g.add(mh);
  const hrs = liveText(0.5, { cw: 1400, ch: 180 }); hrs.position.set(-4, 0.6, 0); g.add(hrs);
  const gL = textMesh('BEFORE TAX', 0.3, { px: 80, weight: 800, color: C.grey }); gL.position.set(2.5, 4.4, 0); g.add(gL);
  const gV = liveText(0.9, { cw: 1400, ch: 180, color: C.white }); gV.position.set(2.5, 3.6, 0); g.add(gV);
  const nL = textMesh('AFTER TAX', 0.3, { px: 80, weight: 800, color: C.grey }); nL.position.set(2.5, 2.4, 0); g.add(nL);
  const nV = liveText(0.9, { cw: 1400, ch: 180, color: C.green }); nV.position.set(2.5, 1.6, 0); g.add(nV);
  return { group: g, env: 'studio', frame: { target: [-0.6, 2.8, 0], dist: 11, height: 3, yaw: 0 },
    update(lt, dur) { const k = easeOut(lt / (dur * 0.6)); hh.rotation.z = -lt * 1.2; mh.rotation.z = -lt * 14; hrs.userData.set(`${Math.round(v.hours * k).toLocaleString('en-US')} hours`);
      gV.userData.set(`$${(v.gross_hr * easeOut((lt - 1) / 2)).toFixed(2)}/hr`); nV.userData.set(`$${(v.net_hr * easeOut((lt - dur * 0.55) / 2)).toFixed(2)}/hr`, C.green); } };
};
B.quote = (v) => { const g = stageGroup(), q = textMesh('“', 3, { px: 200, weight: 900, color: C.gold }); q.position.set(-5.5, 4.2, 0); g.add(q);
  const t = textMesh(v.text, 0.8, { px: 130, weight: 800, color: C.white }); t.position.set(0, 3, 0); g.add(t);
  const w = textMesh('— ' + v.who, 0.34, { px: 90, weight: 500, color: C.grey }); w.position.set(0, 1.9, 0); g.add(w);
  return { group: g, env: 'studio', frame: { target: [0, 3, 0], dist: 10, height: 3.2, yaw: 0 }, update(lt) { t.material.opacity = easeOut(lt / 0.8); w.material.opacity = easeOut((lt - 0.8) / 0.6); q.material.opacity = easeOut(lt / 0.4); } };
};
B.prob = (v) => { const g = stageGroup(), L = 12, track0 = box(L, 0.35, 0.6, stdMat('#26354d')); track0.position.set(0, 2, 0); g.add(track0);
  for (let p = 0; p <= 10; p++) { const tk = box(0.04, 0.5, 0.62, new THREE.MeshBasicMaterial({ color: '#7f8fa6' })); tk.position.set(-L / 2 + p * L / 10, 2, 0); g.add(tk); const lb = textMesh(`${p * 10}%`, 0.26, { px: 70, weight: 700, color: C.grey }); lb.position.set(-L / 2 + p * L / 10, 1.35, 0.3); g.add(lb); }
  const fill = box(1, 0.36, 0.62, stdMat(C.green, { e: C.green, ei: 0.3 })); g.add(fill);
  const marks = v.marks.map((m, i) => { const mk = box(0.12, 1.6, 0.7, new THREE.MeshBasicMaterial({ color: C.red, toneMapped: false })); g.add(mk); const lb = textMesh(m.label, 0.32, { px: 90, weight: 800, color: '#fff', bg: i ? '#b03a2e' : '#7a1f1f' }); g.add(lb); return { m, mk, lb }; });
  const title = textMesh('CHANCE THE TEAM FINISHES', 0.42, { px: 100, weight: 900 }); title.position.set(0, 4.6, 0); g.add(title);
  return { group: g, env: 'studio', frame: { target: [0, 2.6, 0], dist: 12, height: 3.4, yaw: 0 },
    update(lt, dur) { title.material.opacity = easeOut(lt / 0.5); let cur = 0; marks.forEach((o, i) => { const k = easeOut((lt - 0.6 - i * dur * 0.4) / 1.2); const pos = i === 0 ? o.m.at * k : lerp(marks[i - 1].m.at, o.m.at, k); if (k > 0) cur = pos; const x = -L / 2 + pos * L;
      o.mk.position.set(x, 2.3, 0); o.mk.visible = k > 0; o.lb.position.set(x, 3.2 + i * 0.75, 0.4); o.lb.material.opacity = k; if (i < marks.length - 1 && marks[i + 1]) o.mk.material.opacity = 1; });
      const w = (1 - cur) * L; fill.scale.x = Math.max(0.001, w); fill.position.set(L / 2 - w / 2, 2, 0); } };
};
B.cards = (v) => { const g = stageGroup(), n = v.options.length, cards = v.options.map((o, i) => { const x = (i - (n - 1) / 2) * 5.2;
  const p = box(4.6, 3.2, 0.2, stdMat(i ? '#173a5c' : '#3b2a12', { r: 0.4 })); p.position.set(x, 2.4, 0); g.add(p);
  const [h, ...rest] = o.split('\n'); const t = textMesh(h, 0.32, { px: 90, weight: 900, color: C.gold }); t.position.set(x, 3.3, 0.12); g.add(t);
  const s = textMesh(rest.join('\n'), 0.3, { px: 85, weight: 700, color: C.white }); s.position.set(x, 2.2, 0.12); g.add(s); return { p, t, s }; });
  const title = textMesh(v.title, v.title === 'PAUSE' ? 1.3 : 0.6, { px: 160, weight: 900, color: v.title === 'PAUSE' ? C.red : C.white }); title.position.set(0, 5.2, 0); g.add(title);
  const foot = v.foot ? textMesh(v.foot, 0.26, { px: 70, color: C.grey, weight: 500 }) : null; if (foot) { foot.position.set(0, 0.45, 0.2); g.add(foot); }
  const cd = v.countdown ? liveText(1.2, { cw: 400, ch: 300, color: C.white }) : null; if (cd) { cd.position.set(0, 2.4, 0.4); g.add(cd); }
  return { group: g, env: 'studio', frame: { target: [0, 3, 0], dist: 12, height: 3.3, yaw: 0 },
    update(lt, dur) { title.material.opacity = easeOut(lt / 0.4); title.scale.setScalar(v.title === 'PAUSE' ? 1 + 0.04 * Math.sin(lt * 5) : 1);
      cards.forEach((c, i) => { const k = easeOut((lt - 0.5 - i * 0.8) / 0.6); c.p.scale.setScalar(0.3 + 0.7 * k); [c.t, c.s].forEach((m) => (m.material.opacity = k)); c.p.position.y = 2.4 + (1 - k) * -1; });
      if (foot) foot.material.opacity = easeOut((lt - 2) / 0.5); if (cd) { const rem = Math.ceil(dur - 1 - lt); cd.userData.set(rem > 0 && rem <= 5 ? String(rem) : '', C.white); } } };
};
B.lessons = (v) => { const g = stageGroup(), its = v.items.map((it, i) => { const x = (i - 1) * 4.6;
  const ped = box(3.6, 1.2 + i * 0.4, 2, stdMat('#16263d', { r: 0.4, m: 0.3 })); ped.position.set(x, (1.2 + i * 0.4) / 2, 0); g.add(ped);
  const big = textMesh(it.big, 0.95, { px: 150, weight: 900, color: [C.gold, C.green, C.blue][i] }); big.position.set(x, 2.4 + i * 0.4, 0); g.add(big);
  const t = textMesh(it.text.replace(/\. /g, '.\n'), 0.24, { px: 70, weight: 700, color: C.white }); t.position.set(x, 0.6 + i * 0.2, 1.05); g.add(t); return { ped, big, t }; });
  return { group: g, env: 'studio', frame: { target: [0, 2, 0], dist: 12.5, height: 3, yaw: 0 }, update(lt, dur) { its.forEach((o, i) => { const k = easeOut((lt - 0.5 - i * dur * 0.28) / 0.7); o.big.material.opacity = k; o.t.material.opacity = k; o.big.position.y = 2.4 + i * 0.4 + (1 - k) * 0.6; }); } };
};
B.symbol = (v) => { const g = stageGroup(), cap = textMesh(v.caption, 0.38, { px: 100, weight: 900 }); cap.position.set(0, 5.4, 0); g.add(cap);
  const cite = textMesh(v.cite || '', 0.28, { px: 80, weight: 600, color: C.gold }); cite.position.set(0, 4.8, 0); g.add(cite);
  let upd = () => {};
  if (v.kind === 'scale') { const post = box(0.25, 3, 0.25, stdMat('#c9a227', { m: 0.7, r: 0.3 })); post.position.y = 1.5; g.add(post); const beam = new THREE.Group(); beam.position.y = 3; g.add(beam); const bb = box(6, 0.15, 0.3, stdMat('#c9a227', { m: 0.7, r: 0.3 })); beam.add(bb);
    const pans = [-1, 1].map((s) => { const p = new THREE.Group(); const pan = new THREE.Mesh(track(new THREE.CylinderGeometry(1, 0.8, 0.2, 32)), stdMat('#d4af37', { m: 0.7, r: 0.3 })); p.add(pan); const lb = textMesh(s < 0 ? 'LOSING $100' : 'WINNING $100', 0.3, { px: 80, weight: 900, color: s < 0 ? C.red : C.green }); lb.position.y = -0.6; p.add(lb); const w = moneyColumn(s < 0 ? 40000 : 20000, { neg: s < 0, seed: 5 }); w.position.y = 0.1; w.scale.setScalar(0.6); p.add(w); g.add(p); return { p, s }; });
    upd = (lt) => { const a = 0.22 * easeOut((lt - 0.8) / 1.5); beam.rotation.z = a; pans.forEach(({ p, s }) => p.position.set(s * 3 * Math.cos(a), 3 + s * 3 * Math.sin(a) - 1.2, 0)); }; }
  if (v.kind === 'tickets') { [['FULL PRICE', '#c0392b', -2.2], ['DISCOUNT', '#2980b9', 2.2]].forEach(([lab, col, x], j) => { for (let i = 0; i < 12; i++) { const t = box(1.8, 0.04, 0.8, stdMat(col)); t.position.set(x + (i % 2) * 0.05, 0.02 + i * 0.045, 0); t.rotation.y = (i * 0.37) % 0.3; g.add(t); } const l = textMesh(lab, 0.34, { px: 90, weight: 900, color: col === '#c0392b' ? '#ff8a80' : '#90caf9' }); l.position.set(x, 1.4, 0); g.add(l); const n = textMesh(j ? 'fewer plays' : 'more plays', 0.3, { px: 80, color: C.white }); n.position.set(x, 0.95, 0); g.add(n); }); }
  if (v.kind === 'stairs') { const ball = new THREE.Mesh(track(new THREE.SphereGeometry(0.35, 24, 16)), stdMat(C.gold, { m: 0.5, r: 0.3 })); g.add(ball); const steps = ['DAY 10', 'DAY 30', 'DAY 50', 'DAY 67', 'DAY 100', 'DAY 202'];
    steps.forEach((s, i) => { const st = box(1.6, 0.5 + i * 0.55, 1.6, stdMat('#244a7a')); st.position.set(-4.5 + i * 1.8, (0.5 + i * 0.55) / 2, 0); g.add(st); const l = textMesh(s, 0.26, { px: 70, weight: 800 }); l.position.set(-4.5 + i * 1.8, 0.5 + i * 0.55 + 0.3, 0.85); g.add(l); });
    upd = (lt, dur) => { const k = clamp(lt / (dur * 0.85), 0, 1) * 5, i = Math.floor(k), f = k - i; const h = (j) => 0.5 + Math.min(5, j) * 0.55 + 0.35; ball.position.set(-4.5 + k * 1.8, lerp(h(i), h(i + 1), f) + Math.sin(f * Math.PI) * 0.5, 0); }; }
  if (v.kind === 'notebook') { const tb = box(5, 0.15, 2.6, stdMat('#6b4a2f')); tb.position.y = 1.4; g.add(tb); [[-2.2, -1.1], [2.2, -1.1], [-2.2, 1.1], [2.2, 1.1]].forEach(([x, z]) => { const l = box(0.12, 1.4, 0.12, stdMat('#4a3220')); l.position.set(x, 0.7, z); g.add(l); });
    const nb = box(1.6, 0.06, 1.1, stdMat('#f7f3e8')); nb.position.set(0, 1.52, 0); g.add(nb); const nt = textMesh('A b c  d e', 0.18, { px: 70, color: '#334', weight: 500 }); nt.rotation.x = -Math.PI / 2; nt.position.set(0, 1.56, 0); g.add(nt);
    const pen = new THREE.Mesh(track(new THREE.CylinderGeometry(0.03, 0.03, 0.9, 8)), stdMat('#f1c40f')); pen.rotation.z = Math.PI / 2; pen.rotation.y = 0.5; pen.position.set(0.9, 1.6, 0.2); g.add(pen);
    ['JUAN', 'JACKSON', 'REYHAN', 'ELDIN'].forEach((n, i) => { const a = (i / 4) * Math.PI * 2 + Math.PI / 4; const c = textMesh(n, 0.3, { px: 90, weight: 900, color: '#111', bg: '#f5f5f5' }); c.position.set(Math.cos(a) * 3.6, 2.1, Math.sin(a) * 2.4); c.lookAt(c.position.x * 2, 2.1, c.position.z * 2); g.add(c); }); }
  if (v.kind === 'hourglass') { const hg = new THREE.Group(); hg.position.y = 2.4; g.add(hg); const glass = stdMat('#cfe8ff', { op: 0.25, r: 0.05 }); [1, -1].forEach((s) => { const c = new THREE.Mesh(track(new THREE.ConeGeometry(1.1, 1.6, 32, 1, true)), glass); c.rotation.x = s > 0 ? Math.PI : 0; c.position.y = s * 0.8; hg.add(c); });
    const top = new THREE.Mesh(track(new THREE.ConeGeometry(0.9, 1.2, 32)), stdMat('#e0b84a')); top.rotation.x = Math.PI; hg.add(top); const bot = new THREE.Mesh(track(new THREE.ConeGeometry(0.9, 1.2, 32)), stdMat('#e0b84a')); hg.add(bot);
    [1.7, -1.7].forEach((y) => { const cap2 = new THREE.Mesh(track(new THREE.CylinderGeometry(1.3, 1.3, 0.2, 32)), stdMat('#6b4a2f')); cap2.position.y = y; hg.add(cap2); });
    upd = (lt, dur) => { const k = clamp(lt / dur, 0, 1); top.scale.setScalar(Math.max(0.01, 1 - k)); top.position.y = 0.8 - (1 - k) * 0 + 0.1; bot.scale.setScalar(Math.max(0.01, k)); bot.position.y = -1.6 + 0.6 * k; hg.rotation.y = lt * 0.2; }; }
  if (v.kind === 'team') { const tg = new THREE.Group(); g.add(tg); const fig = []; for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2; const p = new THREE.Group(); const b = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.35, 1.2, 6, 16)), stdMat('#7f8c9d', { r: 0.7 })); b.position.y = 1; p.add(b); const h = new THREE.Mesh(track(new THREE.SphereGeometry(0.3, 16, 12)), stdMat('#7f8c9d')); h.position.y = 2.1; p.add(h); p.position.set(Math.cos(a) * 2.4, 0, Math.sin(a) * 2.4); tg.add(p); fig.push(p); }
    const pile = moneyColumn(250000, { seed: 2 }); pile.scale.setScalar(0.5); tg.add(pile);
    for (let i = 0; i < 4; i++) { const a = fig[i].position, b2 = fig[(i + 1) % 4].position; const len = a.distanceTo(b2); const rope = new THREE.Mesh(track(new THREE.CylinderGeometry(0.03, 0.03, len, 6)), stdMat(C.gold)); rope.position.set((a.x + b2.x) / 2, 1.2, (a.z + b2.z) / 2); rope.lookAt(b2.x, 1.2, b2.z); rope.rotateX(Math.PI / 2); tg.add(rope); }
    upd = (lt) => { tg.rotation.y = lt * 0.15; }; }
  return { group: g, env: 'studio', frame: { target: [0, 2.6, 0], dist: 11, height: 3.4, yaw: 0 }, update(lt, dur) { cap.material.opacity = easeOut(lt / 0.6); cite.material.opacity = easeOut((lt - 0.5) / 0.6); upd(lt, dur); } };
};
B.store = (v) => { const g = stageGroup(), env = ENV.store, stock = v.shelves === 'empty' ? 0 : 1; env.userData.setStock(stock);
  const night = v.mode === 'night'; env.userData.hemi.intensity = night ? 0.55 : 1.4; env.userData.key.intensity = night ? 0.5 : 1.6; env.userData.hemi.color.set(night ? '#6d8cff' : '#fffaf0');
  env.userData.sun.intensity = v.mode === 'door' ? 400 : 0; env.userData.door.material.color.set(v.mode === 'door' ? '#ffffff' : night ? '#2b3550' : '#cfe8ff');
  env.userData.red.visible = v.redline !== false;
  const cards = (v.cards || []).map((n, i) => { const c = textMesh(n, 0.36, { px: 100, weight: 900, color: '#111', bg: '#ffffff' }); const st = box(0.06, 1.2, 0.06, stdMat('#333')); const x = (i - 1.5) * 1.6; c.position.set(x, 1.6, 6); st.position.set(x, 0.6, 5.98); g.add(c, st); return c; });
  let chair = null; if (v.chair) { chair = new THREE.Group(); const s = box(0.6, 0.06, 0.6, stdMat('#8b5a2b')); s.position.y = 0.5; chair.add(s); const bk = box(0.6, 0.6, 0.06, stdMat('#8b5a2b')); bk.position.set(0, 0.8, -0.27); chair.add(bk); [[-0.25, -0.25], [0.25, -0.25], [-0.25, 0.25], [0.25, 0.25]].forEach(([x, z]) => { const l = box(0.05, 0.5, 0.05, stdMat('#5a3a1b')); l.position.set(x, 0.25, z); chair.add(l); }); chair.position.set(1.6, 0, 11); chair.rotation.y = 0.5; g.add(chair); }
  let calbar = null, calTxt = null; if (v.calbar) { calbar = box(6, 0.4, 0.1, stdMat(C.green, { e: C.green, ei: 0.4 })); calbar.position.set(0, 2.5, -23.5); g.add(calbar); calTxt = liveText(0.5, { cw: 1600, ch: 180, color: '#fff' }); calTxt.position.set(0, 2.0, -23.45); g.add(calTxt); }
  const doorView = v.mode === 'door';
  return { group: g, env: 'store', frame: doorView ? { target: [0, 1.6, 16], dist: 10, height: 2.0, yaw: Math.PI, fov: 42, yawScale: 0.25 } : v.cards ? { target: [0, 1.5, 6], dist: 9.5, height: 2.0, yaw: 0, fov: 40 } : { target: [0, 2.6, -14], dist: 22, height: 3.2, yaw: 0, fov: 42 },
    update(lt, dur) { const b = v.board || []; if (b.length) { const idx = Math.min(b.length - 1, Math.floor((lt / dur) * b.length * 1.05)); let s = b[idx];
        if (s.includes('>')) { const [a, z] = s.match(/\d+/g).map(Number); s = 'DAY ' + Math.round(lerp(a, z, ease(lt / dur))); } env.userData.board.userData.set(s, '#ffb000'); } else env.userData.board.userData.set('', '#ffb000');
      if (v.shelves === 'drain') env.userData.setStock(1 - ease(lt / dur) * 0.985);
      if (calbar) { const k = 1 - ease(lt / dur); calbar.scale.x = Math.max(0.002, k); calbar.position.x = -3 + 3 * k; calTxt.userData.set(`${Math.round(4300000 * k).toLocaleString('en-US')} kcal left`); }
      cards.forEach((c, i) => (c.material.opacity = easeOut((lt - 0.8 - i * 0.6) / 0.5))); } };
};
B.exterior = (v) => { const g = stageGroup(), env = ENV.exterior, ban = env.userData.banner(v.banner); g.userData.extra = ban;
  const sign = textMesh(v.sign, 0.5, { px: 110, weight: 800, color: '#fff', bg: 'rgba(10,20,35,0.75)' }); sign.position.set(0, 0.9, 14); g.add(sign);
  return { group: g, env: 'exterior', frame: { target: [0, 4, 0], dist: 30, height: 4.5, yaw: 0, fov: 38 }, cleanup() { env.remove(ban); }, update(lt) { sign.material.opacity = easeOut((lt - 1) / 0.6); ban.scale.setScalar(1 + 0.03 * Math.sin(lt * 3)); } };
};
B.map = (v) => { const g = stageGroup(), base = box(16, 0.2, 24, stdMat('#e8e2d6', { r: 0.9 })); base.position.y = 0.1; g.add(base);
  const cols = ['#4ea1ff', '#2fd27a', '#f5b942']; const zones = v.zones.map((z, i) => { const p = box(4.2, 0.25, 6, stdMat(cols[i], { op: 0.75 })); p.position.set((i - 1) * 5, 0.25, -4 + (i % 2) * 6); g.add(p); const l = textMesh(z, 0.5, { px: 100, weight: 900, color: '#111' }); l.rotation.x = -Math.PI / 2; l.position.set(p.position.x, 0.42, p.position.z); g.add(l); return p; });
  const red = new THREE.Mesh(track(new THREE.RingGeometry(0.97, 1, 4, 1)), new THREE.MeshBasicMaterial({ color: '#ff2a2a', toneMapped: false, side: THREE.DoubleSide })); red.rotation.x = -Math.PI / 2; red.rotation.z = Math.PI / 4; red.position.y = 0.4; g.add(red);
  const r = rng(5), dots = new THREE.InstancedMesh(track(new THREE.SphereGeometry(0.18, 10, 8)), stdMat('#333'), 100), pos = Array.from({ length: 100 }, () => [(r() - 0.5) * 14, (r() - 0.5) * 22]); g.add(dots);
  const dm = new THREE.Object3D();
  return { group: g, env: 'studio', frame: { target: [0, 0, 0], dist: 20, height: 22, yaw: 0, fov: 40, top: true, fixed: true },
    update(lt, dur) { const k = ease(lt / dur); const s = lerp(11.2, 4.2, k); red.scale.set(s * 1.42, s * 1.42 * 1.5, 1); const alive = Math.round(lerp(100, 4, k));
      for (let i = 0; i < 100; i++) { const [x, z] = pos[i]; const inside = Math.abs(x) < s * 0.7 && Math.abs(z) < s * 1.05; dm.position.set(x * (i < alive ? 1 : 1), 0.4, z); dm.scale.setScalar(i < alive ? 1 : 0.0001); dm.updateMatrix(); dots.setMatrixAt(i, dm.matrix); }
      dots.instanceMatrix.needsUpdate = true; zones.forEach((z, i) => (z.scale.setScalar(Math.max(0.3, 1 - k * 0.6)))); } };
};
B.you = (v) => { const g = stageGroup(), inStore = v.set === 'store';
  you.visible = true; you.position.set(inStore ? 0 : -1.2, 0, inStore ? 7 : (v.clip.startsWith('Sitting') ? -2.75 : -1.3)); you.rotation.y = inStore ? 0 : 0;
  const panel = new THREE.Group(); g.add(panel); const p = v.panel || { title: '', lines: [] };
  const pt = textMesh(p.title, 0.36, { px: 100, weight: 900, color: C.gold, bg: 'rgba(8,16,30,0.85)' }); panel.add(pt);
  const pls = p.lines.map((l, i) => { const m = textMesh(l, 0.26, { px: 80, weight: 700, color: '#fff', bg: 'rgba(8,16,30,0.8)', anchor: 'left' }); m.position.set(-1.6, -0.62 - i * 0.48, 0); panel.add(m); return m; });
  panel.position.set(inStore ? 1.5 : 1.2, inStore ? 2.3 : 2.05, inStore ? 7.2 : -1.6); panel.scale.setScalar(inStore ? 0.8 : 0.85);
  if (inStore) { ENV.store.userData.setStock(0.75); ENV.store.userData.hemi.intensity = 1.4; ENV.store.userData.key.intensity = 1.6; ENV.store.userData.sun.intensity = 0; ENV.store.userData.board.userData.set('DAY 67', '#ffb000'); ENV.store.userData.red.visible = true; ENV.store.userData.door.material.color.set('#cfe8ff');
    const pot = new THREE.InstancedMesh(track(new THREE.SphereGeometry(0.12, 8, 6)), stdMat('#b08850', { r: 0.9 }), 300), r = rng(8), d = new THREE.Object3D(); for (let i = 0; i < 300; i++) { const a = r() * 6.28, rr = Math.sqrt(r()) * 1.1; d.position.set(-1.8 + Math.cos(a) * rr, 0.1 + (1.1 - rr) * 0.7 * r(), 7 + Math.sin(a) * rr); d.scale.set(1, 0.8, 1.2); d.updateMatrix(); pot.setMatrixAt(i, d.matrix); } pot.castShadow = true; g.add(pot); }
  const seated = v.clip.startsWith('Sitting');
  return { group: g, env: inStore ? 'store' : 'apartment', you: true, frame: { target: [inStore ? 0.7 : -0.2, seated ? 1.0 : 1.4, inStore ? 7 : -1.8], dist: inStore ? 6.2 : 5.2, height: 1.5, yaw: 0.25, fov: 38 },
    cleanup() { you.visible = false; },
    update(lt, dur) { setClip(v.clip, lt); pt.material.opacity = easeOut((lt - 0.6) / 0.5); const ks = reveal(pls, lt, dur, 0.15, 0.7); pls.forEach((m, i) => (m.material.opacity = ks[i])); panel.lookAt(cam.position.x, panel.position.y, cam.position.z); } };
};
B.jet = (v) => { const g = stageGroup(), env = ENV.runway; const tag = textMesh(v.price, 0.9, { px: 140, weight: 900, color: '#111', bg: '#ffe066' }); tag.position.set(0, 7.6, -10); g.add(tag);
  const day = textMesh(v.day, 0.7, { px: 130, weight: 900, color: '#fff', bg: 'rgba(0,0,0,0.6)' }); day.position.set(0, 6.4, -10); g.add(day); const nt = textMesh('NEXT TIME', 0.6, { px: 120, weight: 900, color: C.gold }); nt.position.set(0, 9, -10); g.add(nt);
  return { group: g, env: 'runway', frame: { target: [0, 3.5, -10], dist: 26, height: 4, yaw: 0.6, fov: 38 }, update(lt) { env.userData.jet.position.z = -10 - lt * 0.3; [tag, day, nt].forEach((m, i) => { m.material.opacity = easeOut((lt - 0.5 - i * 0.4) / 0.6); m.lookAt(cam.position); }); } };
};

// ---------- camera ----------
const CAMSHOTS = [{ yaw: 0, d: 1, h: 0, move: 'dolly' }, { yaw: -0.5, d: 1.02, h: 0.15, move: 'orbit' }, { yaw: 0.45, d: 0.95, h: -0.2, move: 'crane' }, { yaw: -0.22, d: 0.9, h: 0.35, move: 'truck' }, { yaw: 0.3, d: 1.08, h: 0.6, move: 'orbit' }];
function camFor(beat, built, lt, dur, idx) {
  const f = built.frame, nShots = Math.max(1, Math.round(dur / 6)), shotLen = dur / nShots, si = Math.min(nShots - 1, Math.floor(lt / shotLen)), sk = (lt - si * shotLen) / shotLen;
  const S = CAMSHOTS[(idx * 2 + si) % CAMSHOTS.length], tgt = new THREE.Vector3(...f.target);
  if (built.follow && built.focusY !== undefined) tgt.y = lerp(tgt.y, built.focusY, 0.6);
  if (f.top) { const a = (idx + si) * 0.7 + sk * 0.3, d = f.dist * (1 - 0.12 * sk); cam.position.set(Math.sin(a) * d * 0.35, f.height * (1.05 - 0.15 * sk), Math.cos(a) * d * 0.35 + 6); cam.lookAt(tgt); cam.fov = f.fov || 40; return; }
  let yaw = f.yaw + S.yaw * (f.yawScale ?? (built.you ? 0.8 : 1)), dist = f.dist * S.d, h = f.height + S.h * (f.dist / 10);
  const e = ease(sk);
  if (S.move === 'dolly') dist *= 1.12 - 0.18 * e; else if (S.move === 'orbit') yaw += (si % 2 ? -1 : 1) * 0.28 * (e - 0.5); else if (S.move === 'crane') h += (f.dist / 10) * (0.9 * e - 0.4); else if (S.move === 'truck') tgt.x += (e - 0.5) * f.dist * 0.12 * (f.yawScale ?? 1);
  if (built.env === 'store' && !built.you && !f.yaw) { cam.position.set(tgt.x + Math.sin(yaw * 0.3) * 4 + (e - 0.5) * 2, h, tgt.z + dist); }
  else cam.position.set(tgt.x + Math.sin(yaw) * dist, h, tgt.z + Math.cos(yaw) * dist);
  cam.lookAt(tgt); cam.fov = f.fov || 35;
}

// ---------- HUD ----------
const HUD = {};
function hudText(text, size, o) { const m = textMesh(text, size, o); hud.add(m); return m; }
function setHud(beat, chName) {
  for (const k of ['ch', 'src']) if (HUD[k]) { hud.remove(HUD[k]); }
  HUD.ch = hudText(chName.toUpperCase(), 22, { px: 70, weight: 800, color: '#fff', bg: 'rgba(8,16,30,0.72)', anchor: 'left', anchorY: 'top' }); HUD.ch.position.set(48, H - 44, 0);
  HUD.src = beat.src ? hudText('Source: ' + beat.src, 17, { px: 60, weight: 500, color: '#dfe6f0', bg: 'rgba(8,16,30,0.6)', anchor: 'right', anchorY: 'top' }) : null; if (HUD.src) HUD.src.position.set(W - 40, H - 44, 0);
}
function buildHudStatic() {
  HUD.prog = new THREE.Mesh(new THREE.PlaneGeometry(1, 6), new THREE.MeshBasicMaterial({ color: C.green, toneMapped: false })); HUD.prog.position.set(0, 3, 0); hud.add(HUD.prog);
  HUD.fade = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshBasicMaterial({ color: '#000', transparent: true, opacity: 0, toneMapped: false })); HUD.fade.position.set(W / 2, H / 2, 5); HUD.fade.renderOrder = 10; hud.add(HUD.fade);
}

// auto-fit: frame the beat's content (end state), ignoring decor
function fitFrame(b, dur) {
  b.update(dur, dur); b.group.updateMatrixWorld(true); const bb = new THREE.Box3(), tmp = new THREE.Box3();
  const walk = (o) => { if (o.userData.decor || o.visible === false) return; if ((o.isMesh || o.isInstancedMesh) && o.geometry) { if (o.isInstancedMesh) { o.computeBoundingBox(); tmp.copy(o.boundingBox).applyMatrix4(o.matrixWorld); } else { if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); tmp.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld); } bb.union(tmp); } o.children.forEach(walk); };
  walk(b.group); if (bb.isEmpty()) return;
  const c = bb.getCenter(new THREE.Vector3()), sz = bb.getSize(new THREE.Vector3()), tv = Math.tan(THREE.MathUtils.degToRad((b.frame.fov || 35) / 2)), th = tv * W / H;
  const dist = Math.max(sz.y / 2 / tv, sz.x / 2 / th) * 1.28 + sz.z / 2; if (!b.frame.yawScale) b.frame.yawScale = sz.x > 9 ? 0.45 : 0.8;
  b.frame.target = [c.x, c.y, c.z]; b.frame.dist = Math.max(4, dist); b.frame.height = c.y + b.frame.dist * 0.1;
}

// ---------- main ----------
let TL = null, cur = -1, built = null, SHOTS = null, curEnv = null;
function setEnv(name) { if (name === curEnv) return; curEnv = name; for (const [k, e] of Object.entries(ENV)) e.visible = k === name; const e = ENV[name]; scene.background = new THREE.Color(e.userData.bg); scene.fog = new THREE.Fog(...e.userData.fog); }
function activate(i) {
  if (built) { if (built.cleanup) built.cleanup(); scene.remove(built.group); for (const d of disposables.splice(0)) d.dispose && d.dispose(); }
  const beat = TL.beats[i]; built = beat.v.type === 'shots' ? SHOTS.beat(beat.v) : B[beat.v.type](beat.v); cur = i;
  for (const [k, e] of Object.entries(ENV)) e.visible = k === built.env;
  if (built.env === 'studio' && !built.frame.fixed) fitFrame(built, beat.t1 - beat.t0);
  const e = ENV[built.env]; scene.background = new THREE.Color(e.userData.bg); scene.fog = new THREE.Fog(...e.userData.fog);
  setHud(beat, TL.chapters[beat.ch]);
}
window.renderFrame = (f) => {
  const t = f / TL.fps; let i = TL.beats.findIndex((b) => t < b.t1); if (i < 0) i = TL.beats.length - 1;
  if (i !== cur) activate(i);
  const b = TL.beats[i], lt = t - b.t0, dur = b.t1 - b.t0;
  built.update(lt, dur); if (built.camera) built.camera(lt, dur); else camFor(b, built, lt, dur, i); cam.updateProjectionMatrix(); cam.updateMatrixWorld(); scene.traverseVisible((o) => { if (o.userData.bill) { const pp = o.parent; o.lookAt(cam.position); } });
  HUD.prog.scale.x = Math.max(1, W * t / TL.total); HUD.prog.position.x = HUD.prog.scale.x / 2;
  let edge = Math.min(lt, dur - lt); if (built.edges) for (const e of built.edges(lt, dur)) if (e > 0) edge = Math.min(edge, Math.abs(lt - e));
  HUD.fade.material.opacity = edge < 0.12 ? (1 - edge / 0.12) * 0.7 : 0;
  R.clear(); R.render(scene, cam); R.clearDepth(); R.render(hud, hudCam);
};

(async () => {
  try {
    const q = new URLSearchParams(location.search); TL = await (await fetch(q.get('tl'))).json(); TL.fps = TL.fps || 30;
    Object.assign(ENV, { studio: buildStudio(), store: buildStore(), apartment: buildApartment(), exterior: buildExterior(), runway: buildRunway() });
    const SHH = { scene, cam, textMesh, liveText, stdMat, box, moneyColumn, brickGeo, brickMats, ENV, C, ease, easeOut, clamp, lerp, money, rng, setEnv, setClip: (n, t) => setClip(n, t), you: null };
    SHOTS = makeShots(SHH); await SHOTS.preload(); ENV.city = SHOTS.buildCity(); SHOTS.dressStore(ENV.store);
    if (TL.beats.some((b) => b.v.type === 'shots')) await SHOTS.initActors(16);
    for (const e of Object.values(ENV)) { e.visible = false; scene.add(e); }
    const L = new GLTFLoader(), load = (u) => new Promise((ok, no) => L.load(u, ok, undefined, no));
    const [g, a] = await Promise.all([load('../../assets/characters/you.glb'), load('../../assets/anims/you_anims.glb')]);
    you = g.scene; you.visible = false; scene.add(you); SHH.you = you;
    you.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; const m = o.material; if (m) { const hairy = /short|brow|lash|hair/i.test(o.name + m.name); m.side = hairy ? THREE.DoubleSide : THREE.FrontSide; m.transparent = false; m.depthWrite = true; m.alphaTest = hairy ? 0.35 : 0; if (!hairy) m.alphaMap = null; m.needsUpdate = true; if (/high-poly/i.test(o.name)) o.material = new THREE.MeshStandardMaterial({ map: m.map, roughness: 0.25 }); } } if (o.isBone) youBones[o.name] = o; });
    mixer = new THREE.AnimationMixer(you); for (const c of a.animations) { const x = mixer.clipAction(c); x.play(); x.setEffectiveWeight(0); clips[c.name] = x; }
    buildHudStatic(); await document.fonts.ready;
    const bad = TL.beats.filter((b) => b.v.type !== 'shots' && !B[b.v.type]).map((b) => b.v.type); if (bad.length) throw new Error('unknown types ' + bad);
    tracking = true; window.ready = true;
  } catch (e) { window.err = String(e && e.stack || e); }
})();
