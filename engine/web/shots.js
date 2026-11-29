// Shot library: each beat of type 'shots' is cut into short staged scenes with actors (faceless mannequins with
// Quaternius mocap), Kenney CC0 props and a camera path per shot. Numbers live on objects inside the scene.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export function makeShots(H) {
  const { scene, cam, textMesh, liveText, stdMat, box, moneyColumn, brickGeo, brickMats, ENV, C, ease, easeOut, clamp, lerp, money, rng, setEnv } = H;
  const L = new GLTFLoader(), load = (u) => new Promise((ok, no) => L.load(u, ok, undefined, no));
  const parse = (buf, path) => new Promise((ok, no) => L.parse(buf, path, ok, no));

  // ---------- props ----------
  const PROPS = {}, BB = {};
  const SCALE = { 'mini-shop/shopping-cart': 1.05, 'mini-shop/cash-register': 1.05, 'mini-shop/freezers-standing': 2.0, 'mini-shop/display-fruit': 0.95, 'mini-shop/display-bread': 1.0, 'mini-shop/display-cans': 1.5, 'mini-shop/hand-truck': 1.2, 'mini-shop/shopping-basket': 0.35, 'mini-shop/shelf-boxes': 1.9, 'mini-shop/bottle-return': 1.8, 'mini-shop/cash-register-self': 1.5, 'mini-shop/display-flowers': 1.0, 'mini-shop/display-small': 1.0, 'mini-shop/freezer': 1.0,
    'furniture-kit/table': 0.76, 'furniture-kit/tableRound': 0.76, 'furniture-kit/chair': 0.95, 'furniture-kit/bedSingle': 0.45, 'furniture-kit/trashcan': 0.95, 'furniture-kit/kitchenBlender': 0.4, 'furniture-kit/cardboardBoxClosed': 0.55, 'furniture-kit/cardboardBoxOpen': 0.5, 'furniture-kit/loungeSofa': 0.85, 'furniture-kit/televisionModern': 1.0, 'furniture-kit/benchCushion': 0.5, 'furniture-kit/laptop': 0.25, 'furniture-kit/pottedPlant': 1.0, 'furniture-kit/rugRectangle': 0.02, 'furniture-kit/lampRoundFloor': 1.6,
    'car-kit/sedan': 1.45, 'car-kit/delivery': 2.6, 'car-kit/van': 2.0, 'car-kit/suv': 1.75, 'car-kit/taxi': 1.5, 'car-kit/hatchback-sports': 1.35, 'car-kit/police': 1.5, 'car-kit/truck': 2.4,
    'city-kit-commercial/building-a': 14, 'city-kit-commercial/building-b': 16, 'city-kit-commercial/building-c': 12, 'city-kit-commercial/building-skyscraper-a': 40, 'city-kit-commercial/building-skyscraper-b': 45, 'city-kit-commercial/building-skyscraper-c': 38, 'city-kit-commercial/building-d': 13 };
  const FOODS = ['apple', 'banana', 'burger', 'pizza', 'watermelon', 'bread', 'carton', 'soda-can', 'cheese', 'donut', 'sandwich', 'orange', 'pear', 'cupcake', 'loaf', 'cake', 'fries', 'hot-dog', 'taco', 'corn', 'carrot', 'broccoli', 'cabbage', 'muffin', 'pumpkin', 'cherries', 'lemon', 'whole-ham', 'turkey', 'chocolate', 'candy-bar', 'soda', 'bag'];
  FOODS.forEach((f) => (SCALE['food-kit/' + f] = 0));
  const path = (n) => `../../assets/props/kenney/${n}.glb`;
  async function preload() { await Promise.all(Object.keys(SCALE).map((n) => load(path(n)).then((g) => { PROPS[n] = g.scene; g.scene.updateMatrixWorld(true); BB[n] = new THREE.Box3().setFromObject(g.scene); }).catch(() => console.warn('missing prop', n)))); }
  function prop(n, h) {
    const key = n.includes('/') ? n : 'food-kit/' + n, src = PROPS[key]; if (!src) return new THREE.Group();
    const bb = BB[key], sz = bb.getSize(new THREE.Vector3()), target = h ?? SCALE[key], s = target > 0 ? target / Math.max(1e-4, sz.y) : 1;
    const m = src.clone(true); m.traverse((c) => { if (c.isMesh) { c.castShadow = true; c.receiveShadow = true; } });
    m.scale.setScalar(s); m.position.set(-(bb.min.x + bb.max.x) / 2 * s, -bb.min.y * s, -(bb.min.z + bb.max.z) / 2 * s);
    const g = new THREE.Group(); g.add(m); g.userData.size = sz.clone().multiplyScalar(s); return g;
  }
  const food = (n, size = 0.22) => { const key = 'food-kit/' + n, sz = BB[key] ? BB[key].getSize(new THREE.Vector3()) : new THREE.Vector3(1, 1, 1); return prop(key, size * sz.y / Math.max(sz.x, sz.y, sz.z)); };

  // ---------- actors ----------
  const POOL = [], CLIPS = {};
  const TINTS = { red: '#d64545', green: '#3fa45c', blue: '#3c78d8', yellow: '#e8b730', purple: '#8e5bd6', orange: '#e8823a', teal: '#2aa198', grey: '#8d95a1', suit: '#2b2f36', white: '#e9ecef', pink: '#e07ab0', brown: '#8a5a3c' };
  async function initActors(n) {
    const [b1, b2] = await Promise.all(['mannequin_ual1', 'mannequin_ual2'].map((f) => fetch(`../../assets/characters/${f}.glb`).then((r) => r.arrayBuffer())));
    const g2 = await parse(b2.slice(0), '');
    for (let i = 0; i < n; i++) {
      const g = await parse(b1.slice(0), ''), root = g.scene; let mat = null;
      mat = new THREE.MeshStandardMaterial({ color: '#cccccc', roughness: 0.5, metalness: 0.05 }); root.traverse((o) => { if (o.isMesh) { if (/ico/i.test(o.name)) o.visible = false; else { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; o.material = mat; } } });
      const mixer = new THREE.AnimationMixer(root), acts = {};
      for (const c of [...g.animations, ...g2.animations]) { if (acts[c.name]) continue; const a = mixer.clipAction(c); a.play(); a.setEffectiveWeight(0); acts[c.name] = a; if (!CLIPS[c.name]) CLIPS[c.name] = c.duration; }
      const holder = new THREE.Group(); holder.add(root);
      POOL.push({ holder, root, mixer, acts, mat, cur: null });
    }
  }
  function actor(group, i, color = 'grey') { const a = POOL[i % POOL.length]; a.mat.color.set(TINTS[color] || color); a.holder.visible = true; group.add(a.holder); a.holder.position.set(0, 0, 0); a.holder.rotation.set(0, 0, 0); a.holder.scale.setScalar(1); return a; }
  function pose(a, clip, t, clip2, w2 = 0, t2 = t) {
    for (const k in a.acts) a.acts[k].setEffectiveWeight(0);
    const A = a.acts[clip] || a.acts.Idle_Loop; A.setEffectiveWeight(1 - w2); A.time = Math.max(0, t) % A.getClip().duration;
    if (clip2 && w2 > 0) { const B2 = a.acts[clip2]; B2.setEffectiveWeight(w2); B2.time = Math.max(0, t2) % B2.getClip().duration; }
    a.mixer.update(0);
  }
  const holdEnd = (a, clip, t) => { const d = a.acts[clip].getClip().duration; pose(a, clip, Math.min(t, d - 0.01)); };
  function place(a, x, z, rotY = 0) { a.holder.position.set(x, 0, z); a.holder.rotation.y = rotY; }
  const face = (dx, dz) => Math.atan2(dx, dz);
  // walk along a polyline at speed m/s starting at t0; returns true while walking
  function walk(a, pts, t, speed = 1.3, clip = 'Walk_Loop') {
    const segs = []; let total = 0; for (let i = 1; i < pts.length; i++) { const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); segs.push(l); total += l; }
    let d = clamp(t * speed, 0, total), i = 0; while (i < segs.length - 1 && d > segs[i]) { d -= segs[i]; i++; }
    const p = pts[i], q = pts[i + 1] || p, k = segs[i] ? d / segs[i] : 0, x = lerp(p[0], q[0], k), z = lerp(p[1], q[1], k);
    const moving = t * speed < total; place(a, x, z, face(q[0] - p[0], q[1] - p[1]));
    pose(a, moving ? clip : 'Idle_Loop', t * (clip === 'Walk_Loop' ? 1 : 1)); return moving;
  }

  // ---------- small builders ----------
  const tag = (text, size, o = {}) => textMesh(text, size, { px: 110, weight: 900, color: o.color || '#111', bg: o.bg || '#ffe066', ...o });
  const billboard = (m) => { m.userData.bill = true; return m; };
  function cashStack(value, o = {}) { const c = moneyColumn(value, o); return c; }
  function flyBrick(g) { const b = new THREE.Mesh(brickGeo, brickMats); b.castShadow = true; g.add(b); return b; }
  const arc = (a, b, k, h) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k) + Math.sin(Math.PI * k) * h, lerp(a[2], b[2], k)];
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  // camera path helper: from/to positions and look targets, eased, with light handheld drift
  function camPath(lt, dur, p0, p1, l0, l1, fov = 38, shake = 0.02) {
    const k = ease(clamp(lt / dur, 0, 1)), n = (s) => Math.sin(lt * s) * shake;
    cam.position.set(lerp(p0[0], p1[0], k) + n(1.3), lerp(p0[1], p1[1], k) + n(1.7), lerp(p0[2], p1[2], k) + n(1.1));
    const l = l1 || l0; cam.lookAt(lerp(l0[0], l[0], k), lerp(l0[1], l[1], k), lerp(l0[2], l[2], k)); cam.fov = fov;
  }
  const storeMode = (o = {}) => { setEnv('store'); const S = ENV.store.userData; S.setStock(o.stock ?? 1); S.hemi.intensity = o.night ? 0.5 : 1.4; S.key.intensity = o.night ? 0.45 : 1.6; S.hemi.color.set(o.night ? '#6d8cff' : '#fffaf0'); S.sun.intensity = o.sun || 0; S.door.material.color.set(o.night ? '#2b3550' : '#cfe8ff'); S.red.visible = o.red ?? true; S.board.userData.set(o.board || '', '#ffb000'); return S; };

  // ---------- shot library ----------
  // each: (g, p) => ({ update(lt, dur), camera(lt, dur) }); g = shot group (cleared after the shot)
  const SH = {};
  SH.aisle_night = (g, p) => { const S = storeMode({ night: true, stock: 0, board: p.board || 'DAY 202' }); S.hemi.intensity = 0.75;
    const sleeper = actor(g, 0, 'blue'); place(sleeper, -6, 2, Math.PI / 2);
    const sleeper2 = actor(g, 1, 'green'); place(sleeper2, 0.2, -6, -Math.PI / 2.4);
    const crumbs = []; ['soda-can', 'carton', 'banana', 'bag'].forEach((f, i) => { const m = food(f, 0.3); m.position.set(-5.4 + i * 0.5, 0, 3 + (i % 2) * 0.4); m.rotation.set(0, i, i % 2 ? Math.PI / 2 : 0); g.add(m); crumbs.push(m); });
    return { update(lt) { holdEnd(sleeper, 'Death01', 99); holdEnd(sleeper2, 'Death01', 99); },
      camera(lt, dur) { camPath(lt, dur, [-4.4, 1.3, 9.5], [-5.2, 1.0, 5.4], [-6, 0.3, 2], [-6, 0.4, -6], 42, 0.015); } };
  };
  SH.board_flip = (g, p) => { const S = storeMode({ night: p.night ?? true, stock: p.stock ?? 0 }); const [a, b] = p.range || [199, 202];
    return { update(lt, dur) { const v = Math.round(lerp(a, b, clamp(lt / (dur * 0.8), 0, 1))); S.board.userData.set((p.prefix ?? 'DAY ') + (p.money ? money(v) : v), '#ffb000'); },
      camera(lt, dur) { camPath(lt, dur, [-2, 2.6, -10], [0, 3.4, -17], [0, 4.0, -23.7], null, 42, 0.01); } };
  };
  SH.last_meal = (g, p) => { storeMode({ night: true, stock: 0, board: 'DAY 202' });
    const t = prop('furniture-kit/table'); t.scale.multiplyScalar(1.2); t.position.set(0, 0, 17); g.add(t);
    const seats = [[-1.3, 17, Math.PI / 2], [1.3, 17, -Math.PI / 2], [0, 15.9, 0], [0, 18.1, Math.PI]], cols = ['blue', 'green', 'red', 'yellow'];
    const ps = seats.map(([x, z, r], i) => { const a = actor(g, i, cols[i]); place(a, x, z, r); return a; });
    const apple = food('apple', 0.3); apple.position.set(0, 0.92, 17); g.add(apple);
    const lamp = new THREE.PointLight('#ffd89a', 25, 9); lamp.position.set(0, 3, 17); g.add(lamp);
    return { update(lt, dur) { ps.forEach((a, i) => pose(a, i % 2 ? 'Consume' : 'Idle_Talking_Loop', lt + i * 0.7)); apple.scale.setScalar(Math.max(0.01, 1 - ease((lt - dur * 0.6) / (dur * 0.3)))); apple.rotation.y = lt; },
      camera(lt, dur) { const a = 0.6 + lt * 0.06; camPath(lt, dur, [Math.sin(a) * 4.2, 1.6, 17 + Math.cos(a) * 4.2], [Math.sin(a + 0.5) * 3.4, 1.4, 17 + Math.cos(a + 0.5) * 3.4], [0, 0.95, 17], null, 40); } };
  };
  SH.host_briefcase = (g, p) => { storeMode({ stock: p.stock ?? 0.6, board: p.board || '' });
    const host = actor(g, 5, 'suit'); const four = ['blue', 'green', 'red', 'yellow'].map((c, i) => { const a = actor(g, i, c); place(a, -3 + i * 2, 13.5, Math.PI); return a; });
    const bag = box(0.55, 0.42, 0.14, stdMat('#3a2a1a', { r: 0.5 })); g.add(bag);
    return { update(lt, dur) { const walking = walk(host, [[0, 22.5], [0, 16.2]], lt, 1.2, 'Walk_Carry_Loop'); if (!walking) pose(host, 'Idle_Talking_Loop', lt);
        const hp = host.holder.position; bag.position.set(hp.x + 0.0, 1.0, hp.z + 0.35); four.forEach((a, i) => pose(a, i === 1 ? 'Idle_FoldArms_Loop' : 'Idle_Loop', lt + i)); },
      camera(lt, dur) { camPath(lt, dur, [3.5, 1.6, 10.5], [1.8, 1.5, 11.5], [0, 1.2, 19], [0, 1.2, 16], 40); } };
  };
  SH.offer = (g, p) => { storeMode({ stock: 0.35, board: '' });
    const host = actor(g, 5, 'suit'); place(host, 0, 15.6, Math.PI); const four = ['blue', 'green', 'red', 'yellow'].map((c, i) => { const a = actor(g, i, c); const ang = -0.9 + i * 0.6; place(a, Math.sin(ang) * 2.6, 15.6 - Math.cos(ang) * 2.6, ang); return a; });
    const card = tag('NEW DEAL\nEAT THE WHOLE STORE\nSPLIT $1,000,000', 0.24, { bg: '#ffffff', color: '#111' }); g.add(card);
    const pen = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.35, 8), stdMat('#111')); g.add(pen);
    return { update(lt, dur) { pose(host, 'Idle_Talking_Loop', lt); four.forEach((a, i) => pose(a, lt > dur * 0.6 ? 'Yes' : (i % 2 ? 'Idle_FoldArms_Loop' : 'Idle_Loop'), lt + i)); const k = easeOut(lt / 1.2); card.position.set(0, 1.6 + k * 1.05, 13.6); card.scale.setScalar(0.4 + 0.6 * k); billboard(card); pen.position.set(0.5, 1.6, 14.2); pen.rotation.z = Math.sin(lt * 4) * 0.4; },
      camera(lt, dur) { camPath(lt, dur, [0.5, 0.8, 9.8], [-0.4, 1.3, 11.2], [0, 1.9, 15], null, 46, 0.02); } };
  };
  SH.tax_stamp = (g, p) => { setEnv('studio'); const st = cashStack(248346, { seed: 6 }); st.scale.setScalar(0.6); g.add(st);
    const stamp = new THREE.Group(), base = box(1.6, 0.3, 1.0, stdMat('#8b1e1e')), handle = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 1.0, 16), stdMat('#3a2418')); handle.position.y = 0.65; stamp.add(base, handle); g.add(stamp);
    const mark = tag('TAXED', 0.7, { bg: 'rgba(0,0,0,0)', color: '#d62828', pad: 0 }); mark.rotation.x = -Math.PI / 2; mark.rotation.z = 0.2; g.add(mark); const amt = tag('-$60,175', 0.5, { bg: '#ff5252', color: '#fff' }); g.add(amt);
    return { update(lt, dur) { const k = clamp((lt - 0.6) / 0.35, 0, 1), hit = k >= 1; stamp.position.set(0, lerp(6, 1.9, ease(k)) + (hit ? ease(clamp((lt - 1.4) / 0.6, 0, 1)) * 3 : 0), 0); mark.position.set(0, 1.86, 0); mark.visible = hit; st.position.set(0, 0, 0); amt.position.set(1.8, 2.6, 0.3); amt.material.opacity = hit ? 1 : 0; billboard(amt); },
      camera(lt, dur) { camPath(lt, dur, [2.4, 4.2, 4.6], [1.6, 3.4, 3.6], [0, 1.6, 0], null, 40, 0.02); } };
  };
  SH.cash_drop = (g, p) => { storeMode({ stock: 0.6, board: '' });
    const t = prop('furniture-kit/table'); t.scale.multiplyScalar(1.6); t.position.set(0, 0, 16); g.add(t); const top = (t.userData.size?.y || 0.76) * 1.6;
    const stacks = [0, 1, 2, 3].map((i) => { const s = cashStack(250000, { seed: i + 1 }); s.scale.setScalar(0.32); s.position.set(-0.9 + i * 0.6, top, 16); g.add(s); return s; });
    const lab = liveText(0.32, { cw: 1600, ch: 200, color: '#ffffff' }); lab.position.set(0, top + 1.45, 16); g.add(lab);
    const hostA = actor(g, 5, 'suit'); place(hostA, 0, 17.4, Math.PI);
    return { update(lt, dur) { pose(hostA, 'Idle_Talking_Loop', lt); let shown = 0; stacks.forEach((s, i) => { const k = clamp((lt - 0.3 - (i ? 1.5 + i * 0.9 : 0)) / 1.2, 0, 1); s.userData.grow(k); s.visible = k > 0; if (k >= 1) shown++; });
        lab.userData.set(shown <= 1 ? '$250,000' : money(shown * 250000));  },
      camera(lt, dur) { camPath(lt, dur, [-1.2, top + 1.9, 11.2], [0.9, top + 1.3, 12.4], [0, top + 0.6, 16], null, 40); } };
  };
  SH.split_four = (g, p) => { storeMode({ stock: 0.6, board: '' });
    const cols = ['blue', 'green', 'red', 'yellow'], ppl = cols.map((c, i) => { const a = actor(g, i, c); place(a, -4.5 + i * 3, 13, 0); return a; });
    const stacks = cols.map((c, i) => { const s = cashStack(248346, { seed: i + 3 }); s.scale.setScalar(0.5); g.add(s); return s; });
    const cut = cols.map((c, i) => { const t2 = tag(i === 0 ? 'EACH: $248,346' : '', 0.32); t2.visible = i === 0; g.add(t2); return t2; });
    return { update(lt, dur) { ppl.forEach((a, i) => pose(a, lt > dur * 0.6 ? 'Yes' : 'Idle_Loop', lt + i * 0.5)); stacks.forEach((s, i) => { const k = easeOut((lt - 0.2 - i * 0.25) / 1.4); s.position.set(lerp(0, -4.5 + i * 3, k), 0, lerp(16, 14.2, k)); });
        cut.forEach((t2, i) => { t2.position.set(0, 3.1, 14.2); t2.material.opacity = easeOut((lt - 1.8) / 0.4); billboard(t2); }); },
      camera(lt, dur) { camPath(lt, dur, [0, 2.2, 21], [0, 3.0, 19.5], [0, 1.2, 14], null, 44); } };
  };
  SH.trash_waste = (g, p) => { storeMode({ stock: 0.15, board: '' });
    const can = prop('furniture-kit/trashcan'); can.scale.multiplyScalar(1.3); can.position.set(0, 0, 16); g.add(can);
    const lbl = tag(p.counter ? '6,614 kcal WASTED' : 'WASTED', 0.3, { bg: '#ff5252', color: '#fff' }); lbl.position.set(0, 1.55, 16.45); g.add(lbl);
    const items = ['banana', 'bread', 'apple', 'carton', 'cheese', 'pear'].map((f, i) => { const m = food(f, 0.35); g.add(m); return m; });
    const stack = cashStack(250000, { seed: 9 }); stack.scale.setScalar(0.6); stack.position.set(2.4, 0, 16); g.add(stack);
    const bricks = [0, 1, 2].map(() => flyBrick(g)); const ctr = liveText(0.36, { cw: 1600, ch: 200, color: '#2fd27a' }); ctr.position.set(0, 2.25, 16.3); g.add(ctr);
    return { update(lt, dur) { items.forEach((m, i) => { const k = clamp((lt - 0.3 - i * 0.45) / 0.8, 0, 1); const [x, y, z] = arc([-2.5 + (i % 3) * 0.3, 1.6 + (i % 2) * 0.4, 15 + (i % 2)], [0, 0.95, 16], k, 1.2); m.position.set(x, k >= 1 ? -5 : y, z); m.rotation.set(k * 6, k * 3, 0); });
        bricks.forEach((b, i) => { const k = clamp((lt - 1.5 - i * 0.9) / 0.9, 0, 1); const [x, y, z] = arc([2.4, 2.0, 16], [0, 0.95, 16], k, 1.0); b.position.set(x, y, z); b.rotation.set(k * 5, 0, k * 2); b.scale.setScalar(0.6); b.visible = k > 0 && k < 1; });
        ctr.userData.set('', '#ff5252'); billboard(lbl); },
      camera(lt, dur) { camPath(lt, dur, [-1.5, 2.2, 21], [0.6, 1.8, 20], [0.8, 1.0, 16], null, 40); } };
  };
  SH.checkout_compare = (g, p) => { storeMode({ stock: 0.6, board: '' });
    const reg = prop('mini-shop/cash-register'); reg.scale.multiplyScalar(1.4); reg.position.set(-1.2, 0, 16); reg.rotation.y = Math.PI; g.add(reg);
    const belt = box(4.4, 0.9, 1.0, stdMat('#30343a', { r: 0.4 })); belt.position.set(1.4, 0.45, 16); g.add(belt);
    const s1 = cashStack(250000, { seed: 2 }), s2 = cashStack(248346, { seed: 5 }); [s1, s2].forEach((s, i) => { s.scale.setScalar(0.45); g.add(s); });
    const t1 = tag('$250,000', 0.28, { bg: '#ffffff' }), t2 = tag('$248,346', 0.28); g.add(t1, t2);
    const scr = liveText(0.4, { cw: 1400, ch: 200, color: '#ff5252' }); scr.position.set(-1.2, 1.75, 15.6); scr.rotation.y = 0; g.add(scr);
    const clerk = actor(g, 6, 'teal'); place(clerk, -1.2, 17.1, Math.PI);
    return { update(lt, dur) { pose(clerk, 'Interact', lt); const k = (lt * 0.45) % 1; s1.position.set(3.2 - easeOut(clamp(lt / 2, 0, 1)) * 2.0, 0.9, 16.15); s2.position.set(3.4 - easeOut(clamp((lt - 1) / 2, 0, 1)) * 1.1 + 0.8, 0.9, 15.85);
        t1.position.set(s1.position.x, 2.55, 16.15); t2.position.set(s2.position.x, 2.55, 15.85); [t1, t2].forEach((t) => billboard(t)); scr.userData.set(lt > 2.5 ? '-$1,654' : '', '#ff5252'); billboard(scr); },
      camera(lt, dur) { camPath(lt, dur, [0.6, 2.1, 20.5], [0.2, 1.9, 18.8], [0.8, 1.4, 16], null, 38); } };
  };
  SH.irs_take = (g, p) => { storeMode({ stock: 0.4, board: '' });
    const w = actor(g, 1, 'green'), irs = actor(g, 7, 'suit'); place(w, -1.2, 16, Math.PI / 2);
    const st = cashStack(248346, { seed: 4 }); st.scale.setScalar(0.5); st.position.set(-0.4, 0, 16.6); g.add(st);
    const case_ = box(0.42, 0.3, 0.1, stdMat('#111')); g.add(case_); const it = tag('IRS', 0.26, { bg: '#111', color: '#fff' }); g.add(it);
    const fly = [0, 1, 2, 3, 4].map(() => flyBrick(g)); const ctr = liveText(0.4, { cw: 1600, ch: 200, color: '#ff5252' }); ctr.position.set(1, 3.2, 16); g.add(ctr);
    return { update(lt, dur) { pose(w, lt > dur * 0.5 ? 'Idle_No_Loop' : 'Idle_Loop', lt); const walking = walk(irs, [[5, 20], [1.4, 16.8]], lt, 1.4); if (!walking) pose(irs, 'PickUp_Table', (lt - 2.6) % 1.2);
        const ip = irs.holder.position; case_.position.set(ip.x + 0.38, 0.75, ip.z); it.position.set(ip.x + 0.38, 2.15, ip.z); billboard(it);
        let n = 0; fly.forEach((b, i) => { const k = clamp((lt - 3 - i * 0.55) / 0.7, 0, 1); const [x, y, z] = arc([-0.4, 1.2, 16.6], [ip.x + 0.35, 0.9, ip.z + 0.1], k, 0.8); b.position.set(x, y, z); b.scale.setScalar(0.5); b.visible = k > 0 && k < 1; if (k >= 1) n++; });
        st.scale.y = 0.5 * (1 - n * 0.05); ctr.userData.set(n ? '-' + money(Math.round(60175 * n / 5)) : '', '#ff5252'); billboard(ctr); },
      camera(lt, dur) { camPath(lt, dur, [4.8, 1.8, 13.6], [3.6, 1.6, 14.6], [0.2, 1.1, 16.4], null, 42); } };
  };
  SH.calendar_split = (g, p) => { setEnv('studio');
    const cal = (yr, x) => { const c = box(2.2, 2.2, 0.1, stdMat('#ffffff')); c.position.set(x, 4.6, -1.5); g.add(c); const top = box(2.2, 0.5, 0.12, stdMat('#e63946')); top.position.set(x, 5.5, -1.45); g.add(top); const t = textMesh(yr, 0.7, { px: 140, weight: 900, color: '#222' }); t.position.set(x, 4.4, -1.38); g.add(t); };
    cal('2026', -3.5); cal('2026', 2.2); cal('2027', 4.9);
    const one = cashStack(248346, { seed: 1 }); one.scale.setScalar(0.6); one.position.set(-3.5, 0, 0); g.add(one);
    const h1 = cashStack(124173, { seed: 2 }), h2 = cashStack(124173, { seed: 3 }); [h1, h2].forEach((s, i) => { s.scale.setScalar(0.6); s.position.set(i ? 4.9 : 2.2, 0, 0); g.add(s); });
    const t1 = tag('TAX $60,175', 0.36, { bg: '#ff5252', color: '#fff' }), t2 = tag('TAX $45,963', 0.36, { bg: '#2fd27a', color: '#111' }); t1.position.set(-3.5, 2.6, 0.4); t2.position.set(3.55, 2.0, 0.4); g.add(t1, t2);
    const diff = tag('SAVE $14,212', 0.6, { bg: '#ffe066' }); diff.position.set(0, 6.6, 0); g.add(diff);
    return { update(lt, dur) { one.userData.grow(clamp(lt / 1.2, 0, 1)); h1.userData.grow(clamp((lt - 1) / 1.0, 0, 1)); h2.userData.grow(clamp((lt - 1.6) / 1.0, 0, 1)); t1.material.opacity = easeOut((lt - 2) / 0.4); t2.material.opacity = easeOut((lt - 2.8) / 0.4); diff.material.opacity = easeOut((lt - dur * 0.6) / 0.5); diff.scale.setScalar(0.8 + 0.2 * easeOut((lt - dur * 0.6) / 0.5)); },
      camera(lt, dur) { camPath(lt, dur, [-1, 3.2, 13], [0.6, 3.6, 10.5], [0.6, 2.8, 0], null, 40); } };
  };
  SH.preview_exterior = (g, p) => { setEnv('exterior'); const cars = ['car-kit/sedan', 'car-kit/suv', 'car-kit/taxi'].map((n, i) => { const c = prop(n); c.rotation.y = Math.PI / 2; g.add(c); return c; });
    return { update(lt) { cars.forEach((c, i) => c.position.set(-30 + ((lt * 7 + i * 14) % 60), 0, 17 + i * 1.4)); }, camera(lt, dur) { camPath(lt, dur, [-22, 16, 40], [-8, 7, 26], [0, 3, 0], null, 40, 0.05); } };
  };
  SH.door_walkout = (g, p) => { storeMode({ stock: 0.7, sun: 400, red: true });
    const ppl = ['purple', 'orange', 'pink'].map((c, i) => actor(g, 8 + i, c)); const chair = prop('furniture-kit/chair'); chair.position.set(1.8, 0, 11); g.add(chair);
    return { update(lt) { ppl.forEach((a, i) => walk(a, [[-2 + i * 2, 8], [-0.5 + i * 0.5, 23.5]], lt - i * 0.8, 1.3)); }, camera(lt, dur) { camPath(lt, dur, [0, 1.5, 5], [0, 1.4, 8], [0, 1.3, 20], null, 42); } };
  };
  SH.you_bills = (g, p) => { setEnv('apartment'); const y = H.you; y.visible = true; y.position.set(-1.2, 0, -2.75); y.rotation.y = 0; g.userData.cleanupYou = true;
    const bills = ['RENT $1,850', 'CAR $612', 'PHONE $85'].map((s, i) => { const t = tag(s, 0.14, { bg: '#ffffff' }); g.add(t); return t; });
    return { update(lt) { H.setClip(p.clip || 'Sitting_Idle_Loop', lt); bills.forEach((t, i) => { const k = easeOut((lt - 0.4 - i * 0.5) / 0.6); t.position.set(-0.2 + i * 0.75, 1.75 + (i % 2) * 0.25 + (1 - k) * 0.5, -2.2); t.material.opacity = k; billboard(t); }); },
      camera(lt, dur) { camPath(lt, dur, [1.8, 1.4, 1.2], [1.2, 1.3, 0.4], [-0.6, 1.0, -2.4], null, 40); } };
  };
  SH.logo = (g, p) => { setEnv('studio'); const t = textMesh(p.text || 'CHALLENGE MATH', 1.4, { px: 160, weight: 900, color: '#f4f6fb' }); t.position.set(0, 3.2, 0); g.add(t);
    const s = textMesh(p.sub || 'Real math. Real sources. No hype.', 0.42, { px: 100, weight: 600, color: C.gold }); s.position.set(0, 2.0, 0); g.add(s);
    const r = rng(3), rain = Array.from({ length: 40 }, (_, i) => { const b = flyBrick(g); b.userData.p = [(r() - 0.5) * 16, 8 + r() * 6, (r() - 0.5) * 6 - 2, r() * 2, r()]; return b; });
    return { update(lt) { t.material.opacity = easeOut((lt - 0.3) / 0.5); s.material.opacity = easeOut((lt - 0.8) / 0.5); rain.forEach((b) => { const [x, y0, z, dl, sp] = b.userData.p; const y = Math.max(0.06, y0 - Math.max(0, lt - dl) * (5 + sp * 3)); b.position.set(x, y, z); b.rotation.set(y * 0.6, sp * 3, y * 0.3); }); },
      camera(lt, dur) { camPath(lt, dur, [0, 3.4, 13], [0, 3.0, 10], [0, 2.8, 0], null, 38); } };
  };
  SH.board_title = (g, p) => { const S = storeMode({ stock: 1, board: p.text || 'THE CHALLENGE' });
    return { update() {}, camera(lt, dur) { camPath(lt, dur, [0, 2.2, 6], [0, 3.6, -14], [0, 4.0, -23.7], null, 44, 0.01); } };
  };
  SH.grand_opening = (g, p) => { setEnv('exterior'); const ban = ENV.exterior.userData.banner('GRAND OPENING - 50% OFF'); g.userData.extra = [ENV.exterior, ban];
    const cars = ['car-kit/sedan', 'car-kit/suv', 'car-kit/van', 'car-kit/hatchback-sports', 'car-kit/taxi'].map((n, i) => { const c = prop(n); g.add(c); return c; });
    const crowd = Array.from({ length: 14 }, (_, i) => actor(g, i, ['red', 'blue', 'green', 'yellow', 'purple', 'orange', 'teal', 'pink', 'brown', 'white'][i % 10]));
    const r = rng(11), starts = crowd.map(() => [(r() - 0.5) * 26, 14 + r() * 8, r() * 2.5]);
    const carts = [0, 1, 2, 3].map(() => { const c = prop('mini-shop/shopping-cart'); g.add(c); return c; });
    const sign = textMesh('Greenville, North Carolina · January 2026', 0.55, { px: 110, weight: 800, color: '#fff', bg: 'rgba(10,20,35,0.75)' }); sign.position.set(0, 0.6, 20); g.add(sign);
    return { cleanup() { ENV.exterior.remove(ban); },
      update(lt, dur) { cars.forEach((c, i) => { const k = easeOut(clamp((lt - i * 0.7) / 3, 0, 1)); c.rotation.y = 0; c.position.set(-15 + i * 7.5, 0, lerp(40, 9.5 + (i % 2) * 0.6, k)); });
        crowd.forEach((a, i) => { const [sx, sz, dl] = starts[i]; walk(a, [[sx, sz], [sx * 0.3, 6], [(i % 5 - 2) * 0.8, 0.2]], lt - dl, 1.25); if (a.holder.position.z < 0.6) a.holder.visible = false; else a.holder.visible = true; });
        carts.forEach((c, i) => { const a = crowd[i]; const pp = a.holder.position; c.position.set(pp.x + Math.sin(a.holder.rotation.y) * 0.8, 0, pp.z + Math.cos(a.holder.rotation.y) * 0.8); c.rotation.y = a.holder.rotation.y; c.visible = a.holder.visible; });
        sign.material.opacity = easeOut((lt - 1) / 0.6); ban.scale.setScalar(1 + 0.03 * Math.sin(lt * 3)); },
      camera(lt, dur) { const k = lt / dur; if (k < 0.5) camPath(lt, dur * 0.5, [-14, 22, 46], [-4, 9, 30], [0, 2, 4], null, 40, 0.06); else camPath(lt - dur * 0.5, dur * 0.5, [19, 2.6, 13], [14, 2.2, 7.5], [0, 1.4, 1.5], null, 40, 0.03); } };
  };
  SH.shoppers_inside = (g, p) => { const S = storeMode({ stock: 1, board: p.board || '100 PLAYERS' });
    const crowd = Array.from({ length: 16 }, (_, i) => actor(g, i, ['red', 'blue', 'green', 'yellow', 'purple', 'orange', 'teal', 'pink'][i % 8]));
    const carts = crowd.slice(0, 6).map(() => { const c = prop('mini-shop/shopping-cart'); g.add(c); return c; });
    const r = rng(5), plans = crowd.map((_, i) => { const lane = [-6, 0, 6, -12, 12][i % 5]; return [[lane + (r() - 0.5), 10 + r() * 3], [lane + (r() - 0.5), -12 + r() * 4]]; });
    return { update(lt) { crowd.forEach((a, i) => { walk(a, plans[i], lt - (i % 4) * 0.4, 0.9 + (i % 3) * 0.15, i < 6 ? 'Walk_Carry_Loop' : 'Walk_Loop'); }); carts.forEach((c, i) => { const a = crowd[i], pp = a.holder.position; c.position.set(pp.x + Math.sin(a.holder.rotation.y) * 0.75, 0, pp.z + Math.cos(a.holder.rotation.y) * 0.75); c.rotation.y = a.holder.rotation.y; }); },
      camera(lt, dur) { camPath(lt, dur, [-3, 4.8, 15], [3, 3.8, 9], [0, 1.0, -4], null, 46, 0.03); } };
  };
  SH.forts = (g, p) => { storeMode({ stock: 0.9, board: p.board || 'DAY 12' });
    const teams = [['FORT FREEZY', 'teal', -6], ['THE DREAM TEAM', 'orange', 0], ['THE INNOVATORS', 'purple', 6]];
    let ai = 0; const ppl = [];
    teams.forEach(([name, col, x], ti) => { for (let k = 0; k < 6; k++) { const b = prop('furniture-kit/cardboardBoxClosed'); b.scale.multiplyScalar(1.4); b.position.set(x - 1.2 + (k % 3) * 0.8, (k > 2 ? 0.75 : 0), 10.6); b.rotation.y = k * 0.2; g.add(b); }
      const flag = tag(name, 0.3, { bg: TINTS[col], color: '#fff' }); flag.position.set(x, 2.3, 10.6); g.add(flag);
      for (let k = 0; k < 3; k++) { const a = actor(g, ai++, col); place(a, x - 1 + k, 12 + (k % 2) * 0.6, Math.PI); ppl.push([a, k]); } });
    return { update(lt) { ppl.forEach(([a, k], i) => pose(a, ['Idle_Talking_Loop', 'Idle_FoldArms_Loop', 'Idle_No_Loop'][k], lt + i * 0.37)); },
      camera(lt, dur) { camPath(lt, dur, [-9, 2.2, 19], [7, 2.6, 18.5], [-2, 1.2, 11], [3, 1.2, 11], 44, 0.03); } };
  };
  SH.redline_exit = (g, p) => { const S = storeMode({ stock: 0.8, board: '' });
    const ppl = Array.from({ length: 10 }, (_, i) => actor(g, i, ['red', 'blue', 'green', 'yellow', 'purple', 'orange', 'teal', 'pink', 'brown', 'white'][i]));
    const ctr = liveText(0.45, { cw: 1600, ch: 220, color: '#fff' }); ctr.position.set(0, 2.05, 12); g.add(ctr);
    return { update(lt, dur) { const n = Math.round(lerp(100, 4, ease(clamp(lt / (dur * 0.9), 0, 1)))); ctr.userData.set(`${n} PLAYERS LEFT`); billboard(ctr);
        ppl.forEach((a, i) => { const st = i < 6 ? 0.3 + i * (dur * 0.12) : 99; if (lt < st) { place(a, -7 + i * 1.6, 9.5 + (i % 2), 0); pose(a, 'Idle_Loop', lt + i); } else walk(a, [[-7 + i * 1.6, 9.5 + (i % 2)], [-1 + i * 0.25, 23.5]], lt - st, 1.4); }); },
      camera(lt, dur) { camPath(lt, dur, [6, 1.2, 15.5], [4, 1.1, 14.2], [-1, 1.0, 11.5], null, 44, 0.02); } };
  };
  SH.final_four = (g, p) => { storeMode({ stock: 0.35, board: 'DAY 67' }); const names = ['JUAN', 'JACKSON', 'REYHAN', 'ELDIN'], cols = ['blue', 'green', 'red', 'yellow'];
    const ppl = cols.map((c, i) => { const a = actor(g, i, c); place(a, -2.4 + i * 1.6, 12.5, 0); return a; }); const cards = names.map((n, i) => { const t = tag(n, 0.26, { bg: '#ffffff' }); t.position.set(-2.4 + i * 1.6, 2.25, 12.5); g.add(t); return t; });
    return { update(lt) { ppl.forEach((a, i) => pose(a, ['Idle_FoldArms_Loop', 'Idle_Loop', 'Idle_Talking_Loop', 'Idle_Loop'][i], lt + i)); cards.forEach((t, i) => { t.material.opacity = easeOut((lt - 0.3 - i * 0.35) / 0.4); billboard(t); }); },
      camera(lt, dur) { camPath(lt, dur, [0, 1.6, 18.5], [0, 1.7, 16], [0, 1.4, 12.5], null, 40); } };
  };
  SH.restock = (g, p) => { const S = storeMode({ stock: 0, board: 'RESTOCK' });
    const truck = prop('car-kit/delivery'); g.add(truck); const ht = [0, 1].map(() => { const h = prop('mini-shop/hand-truck'); g.add(h); return h; });
    const movers = [actor(g, 10, 'white'), actor(g, 11, 'white')]; const boxes = Array.from({ length: 6 }, () => { const b = prop('furniture-kit/cardboardBoxClosed'); b.scale.multiplyScalar(1.3); g.add(b); return b; });
    return { update(lt, dur) { S.setStock(clamp((lt - 1) / (dur * 0.85), 0, 1)); truck.position.set(-3, 0, 21.2); truck.rotation.y = Math.PI / 2;
        movers.forEach((a, i) => { walk(a, [[-1 + i * 1.5, 22], [-6 + i * 4, 8], [-6 + i * 4, -4]], (lt * 0.9 + i * 1.3) % 9, 1.4, 'Walk_Carry_Loop'); const pp = a.holder.position; ht[i].position.set(pp.x + Math.sin(a.holder.rotation.y) * 0.6, 0, pp.z + Math.cos(a.holder.rotation.y) * 0.6); ht[i].rotation.y = a.holder.rotation.y; });
        boxes.forEach((b, i) => { const a = movers[i % 2], pp = a.holder.position; b.position.set(pp.x + Math.sin(a.holder.rotation.y) * 0.62, 0.15 + Math.floor(i / 2) * 0.42, pp.z + Math.cos(a.holder.rotation.y) * 0.62); b.rotation.y = a.holder.rotation.y; }); },
      camera(lt, dur) { camPath(lt, dur, [7, 3.4, 20], [-2, 4.5, 6], [-3, 1.4, 16], [0, 1.4, -6], 46, 0.03); } };
  };
  SH.beds_gym = (g, p) => { storeMode({ stock: 1, board: '' });
    const beds = [0, 1, 2, 3].map((i) => { const b = prop('furniture-kit/bedSingle'); b.position.set(3.5 + i * 2.4, 0, 20.5); g.add(b); return b; });
    const bench = prop('furniture-kit/benchCushion'); bench.scale.multiplyScalar(1.3); bench.position.set(-6, 0, 19.5); g.add(bench); const plant = prop('furniture-kit/pottedPlant'); plant.position.set(1.5, 0, 21.5); g.add(plant);
    const sign = tag('BEDS \u00b7 SHOWERS \u00b7 GYM \u00b7 NUTRITIONIST', 0.3, { bg: '#111', color: '#ffe066' }); sign.position.set(4, 2.9, 18.5); g.add(sign);
    
    const trainer = actor(g, 12, 'white'), a1 = actor(g, 1, 'green'), a2 = actor(g, 0, 'blue'); place(trainer, -5.2, 18.6, -Math.PI / 2); place(a1, -6.8, 18.6, Math.PI / 2); place(a2, 6, 19.2, 0);
    return { update(lt) { beds.forEach((b, i) => (b.position.y = Math.max(0, (1 - easeOut((lt - i * 0.35) / 0.6)) * 3))); pose(trainer, 'Idle_Talking_Loop', lt); pose(a1, 'Crouch_Idle_Loop', lt); pose(a2, 'Yes', lt); [sign].forEach((x, i) => { x.material.opacity = easeOut((lt - 0.8 - i * 0.7) / 0.5); billboard(x); }); },
      camera(lt, dur) { camPath(lt, dur, [-3, 2.3, 12.5], [2, 2.1, 13.2], [3.5, 1.0, 20], [5, 1.0, 20], 46, 0.02); } };
  };
  SH.eat_montage = (g, p) => { const S = storeMode({ stock: 1, board: '' }); const t = prop('furniture-kit/table'); t.scale.multiplyScalar(1.6); t.position.set(0, 0, 16); g.add(t);
    const cols = ['blue', 'green', 'red', 'yellow'], ppl = cols.map((c, i) => { const a = actor(g, i, c); place(a, [-1.6, 1.6, 0, 0][i], [16, 16, 14.9, 17.1][i], [Math.PI / 2, -Math.PI / 2, 0, Math.PI][i]); return a; });
    const plates = ['burger', 'pizza', 'cake', 'whole-ham', 'donut', 'fries', 'hot-dog', 'watermelon'].map((f, i) => { const m = food(f, 0.4); m.position.set(-0.9 + (i % 4) * 0.6, 1.22, 15.7 + Math.floor(i / 4) * 0.6); g.add(m); return m; });
    const blender = prop('furniture-kit/kitchenBlender'); blender.position.set(1.0, 1.22, 16.6); g.add(blender);
    const kc = liveText(0.36, { cw: 1600, ch: 200, color: '#ffe066' }); kc.position.set(0, 3.0, 16); g.add(kc);
    return { update(lt, dur) { ppl.forEach((a, i) => pose(a, 'Consume', lt + i * 0.6)); const k = clamp(lt / dur, 0, 1); plates.forEach((m, i) => m.scale.setScalar(Math.max(0.01, 1 - clamp(k * 1.4 - i * 0.1, 0, 1)))); blender.rotation.y = lt * 8;
        kc.userData.set(p.counter === false ? '' : `${Math.round(lerp(p.from ?? 4300000, p.to ?? 3100000, k)).toLocaleString('en-US')} kcal left`, '#ffe066'); billboard(kc); },
      camera(lt, dur) { const a = 2.4 + lt * 0.12; camPath(lt, dur, [Math.sin(a) * 3.6, 2.3, 16 + Math.cos(a) * 3.6], [Math.sin(a + 0.4) * 3.0, 2.0, 16 + Math.cos(a + 0.4) * 3.0], [0, 1.2, 16], null, 40); } };
  };
  SH.donations = (g, p) => { const S = storeMode({ stock: 0.55, board: '' }); const van = prop('car-kit/van'); van.position.set(4, 0, 21.5); van.rotation.y = -Math.PI / 2; g.add(van);
    const lab = tag("JOY'S SOUP KITCHEN · FOOD BANK", 0.26, { bg: '#2fd27a', color: '#111' }); lab.position.set(4, 2.6, 21.5); g.add(lab);
    const carriers = [0, 1, 2].map((i) => actor(g, i, ['blue', 'red', 'yellow'][i])); const bx = carriers.map(() => { const b = prop('furniture-kit/cardboardBoxClosed'); b.scale.multiplyScalar(1.4); g.add(b); return b; });
    return { update(lt) { carriers.forEach((a, i) => { walk(a, [[-4 + i * 2, 8], [3.2, 20.4]], (lt + i * 1.4) % 8, 1.3, 'Walk_Carry_Loop'); const pp = a.holder.position; bx[i].position.set(pp.x + Math.sin(a.holder.rotation.y) * 0.45, 0.95, pp.z + Math.cos(a.holder.rotation.y) * 0.45); bx[i].rotation.y = a.holder.rotation.y; }); billboard(lab); },
      camera(lt, dur) { camPath(lt, dur, [-6, 2.0, 18], [-4, 2.4, 15], [2, 1.2, 18], null, 44, 0.03); } };
  };
  SH.run_miles = (g, p) => { const S = storeMode({ stock: 0.45, board: '' }); const r1 = actor(g, 2, 'red'), r2 = actor(g, 0, 'blue');
    const ctr = liveText(0.5, { cw: 1600, ch: 220, color: '#fff' }); ctr.position.set(0, 3.2, 16); g.add(ctr);
    const loop = (t, off) => { const a = (t * 0.55 + off); return [Math.cos(a) * 5, 16 + Math.sin(a) * 3.2, a]; };
    return { update(lt, dur) { [r1, r2].forEach((a, i) => { const [x, z, ang] = loop(lt, i * 0.9); place(a, x, z, ang + Math.PI); pose(a, 'Jog_Fwd_Loop', lt * 1.0 + i); });
        ctr.userData.set(`MILE ${Math.round(lerp(1, 100, clamp(lt / dur, 0, 1)))} / 100`); billboard(ctr); },
      camera(lt, dur) { const [x, z] = loop(lt - 0.6, 0); camPath(lt, dur, [x * 1.4, 1.5, (z - 16) * 1.4 + 16], [x * 1.4, 1.6, (z - 16) * 1.4 + 16], [0, 1.0, 16], null, 44, 0.04); } };
  };
  SH.proposal = (g, p) => { storeMode({ stock: 0.25, board: '' }); const j = actor(g, 1, 'green'), f = actor(g, 13, 'pink'); place(j, 0, 15, Math.PI); place(f, 0, 14, 0);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.012, 8, 24), stdMat('#f5d36b', { m: 1, r: 0.2, e: '#7a5a10', ei: 0.4 })); g.add(ring);
    const hearts = Array.from({ length: 8 }, (_, i) => { const h = tag('♥', 0.3, { bg: 'rgba(0,0,0,0)', color: '#ff5d8f', pad: 0 }); g.add(h); return h; });
    return { update(lt) { holdEnd(j, 'Fixing_Kneeling', Math.min(lt * 0.6 + 0.4, 1.2)); pose(f, lt > 2.5 ? 'Yes' : 'Idle_Loop', lt); ring.position.set(0, 0.95, 14.6); ring.rotation.y = lt * 2;
        hearts.forEach((h, i) => { const k = (lt * 0.4 + i / 8) % 1; h.position.set(Math.sin(i * 2.1) * 0.8, 1.5 + k * 2.2, 14.5 + Math.cos(i * 1.3) * 0.4); h.material.opacity = lt > 2.5 ? Math.sin(Math.PI * k) : 0; billboard(h); }); },
      camera(lt, dur) { camPath(lt, dur, [2.8, 1.3, 15.6], [2.1, 1.2, 15.1], [0, 1.0, 14.5], null, 38); } };
  };
  SH.drain_wide = (g, p) => { const S = storeMode({ stock: 0.3, board: '' }); const ppl = [0, 1, 2, 3].map((i) => actor(g, i, ['blue', 'green', 'red', 'yellow'][i]));
    return { update(lt, dur) { const k = clamp(lt / dur, 0, 1); S.setStock(lerp(p.s0 ?? 0.3, 0.004, ease(k))); S.board.userData.set(k > 0.92 ? (p.end || '') : '', '#ffb000'); ppl.forEach((a, i) => walk(a, [[-6 + i * 4, -10], [-6 + i * 4, 6]], (lt + i) % 12, 0.9, 'Walk_Carry_Loop')); },
      camera(lt, dur) { camPath(lt, dur, [0, 7.5, 14], [0, 5.5, 4], [0, 0.5, -10], null, 48, 0.02); } };
  };
  SH.views_city = (g, p) => { setEnv('city'); const city = ENV.city.userData; const ctr = liveText(2.2, { cw: 1800, ch: 260, color: '#2fd27a' }); ctr.position.set(0, 10.5, 6); g.add(ctr);
    const sub = textMesh('VIEWS IN 24 HOURS', 0.9, { px: 120, weight: 900, color: '#fff' }); sub.position.set(0, 8.6, 6); g.add(sub);
    return { update(lt, dur) { const v = Math.round(70000000 * easeOut(clamp(lt / (dur * 0.75), 0, 1))); ctr.userData.set(v.toLocaleString('en-US') + '+', '#2fd27a'); city.screens.forEach((s, i) => s.userData.set((Math.round(v / 1e6)) + 'M', i % 2 ? '#2fd27a' : '#ffe066')); },
      camera(lt, dur) { camPath(lt, dur, [-12, 3, 34], [5, 11, 24], [0, 8, 4], [0, 9.6, 6], 46, 0.04); } };
  };

  // ---------- action shots v3 (fewer numbers, more physical story) ----------
  const fill = (c, n, seed) => { const r = rng(seed), out = []; for (let i = 0; i < n; i++) { const m = food(FOODS[(i * 7 + seed) % FOODS.length], 0.26); m.position.set((r() - 0.5) * 0.5, 0.55 + r() * 0.35, (r() - 0.5) * 0.8); m.rotation.set(r() * 3, r() * 6, 0); c.add(m); out.push(m); } return out; };
  const followCart = (a, c, off = 0.8) => { const pp = a.holder.position, ry = a.holder.rotation.y; c.position.set(pp.x + Math.sin(ry) * off, 0, pp.z + Math.cos(ry) * off); c.rotation.y = ry; };
  // tracking shot: a player sprints a loaded cart down an aisle, camera runs backwards in front of it
  SH.cart_push = (g, p) => { const S = storeMode({ stock: p.stock ?? 0.45, night: p.night }); const a = actor(g, p.who ?? 2, p.color || 'red'), c = prop('mini-shop/shopping-cart'); g.add(c); fill(c, 9, 3);
    const lane = p.lane ?? 0, z0 = -13, z1 = 9;
    return { update(lt, dur) { const z = lerp(z0, z1, clamp(lt / dur, 0, 1)); place(a, lane, z, 0); pose(a, 'Push_Loop', lt * 1.6); followCart(a, c, 0.85); },
      camera(lt, dur) { const z = lerp(z0, z1, clamp(lt / dur, 0, 1)); const k = clamp(lt / dur, 0, 1); cam.position.set(lane + 1.5 - k * 0.9, 1.25 + k * 0.25, z + 3.6 + Math.sin(lt * 9) * 0.02); cam.lookAt(lane, 1.0, z - 0.2); cam.fov = 46; } };
  };
  // food going bad on a display table: colours sour, flies circle, a player waves it off
  SH.food_rot = (g, p) => { storeMode({ stock: 0.5 }); const t = prop('furniture-kit/table'); t.scale.multiplyScalar(1.4); t.position.set(0, 0, 16); g.add(t); const top = (t.userData.size?.y || 0.76) * 1.4;
    const items = ['banana', 'apple', 'bread', 'pear', 'cheese', 'orange', 'loaf', 'watermelon', 'carrot'].map((f, i) => { const m = food(f, 0.32); m.position.set(-0.8 + (i % 3) * 0.8, top, 15.6 + Math.floor(i / 3) * 0.4); m.rotation.y = i; g.add(m); const mats = []; m.traverse((o) => { if (o.isMesh) { o.material = o.material.clone(); mats.push([o.material, o.material.color.clone()]); } }); m.userData.mats = mats; return m; });
    const flies = Array.from({ length: 14 }, () => { const f = new THREE.Mesh(new THREE.SphereGeometry(0.018, 6, 4), stdMat('#111')); g.add(f); return f; });
    const sour = new THREE.Color('#4a3a12'); const w = actor(g, 3, 'yellow'); place(w, 1.9, 16.8, -Math.PI / 2.2);
    return { update(lt, dur) { const k = clamp(lt / (dur * 0.8), 0, 1); items.forEach((m, i) => { const kk = clamp(k * 1.3 - i * 0.04, 0, 1); m.userData.mats.forEach(([mt, c0]) => mt.color.copy(c0).lerp(sour, kk * 0.85)); m.scale.set(1, 1 - kk * 0.35, 1); });
        flies.forEach((f, i) => { const a = lt * (2 + (i % 4)) + i; f.position.set(Math.cos(a) * (0.5 + (i % 3) * 0.3), top + 0.35 + Math.sin(a * 1.7) * 0.2, 16 + Math.sin(a) * 0.5); f.visible = k > 0.2 + (i % 5) * 0.08; });
        pose(w, lt > dur * 0.45 ? 'Idle_No_Loop' : 'Idle_Loop', lt); },
      camera(lt, dur) { camPath(lt, dur, [-1.6, top + 0.55, 18.2], [-0.5, top + 0.35, 17.4], [0, top + 0.1, 16], null, 42, 0.01); } };
  };
  // time passing: a wall calendar sheds pages while light cycles day/night and the four wait
  SH.calendar_tear = (g, p) => { const S = storeMode({ stock: 0.3 }); const [d0, d1] = p.range || [67, 202];
    const back = box(2.4, 2.8, 0.12, stdMat('#ffffff')); back.position.set(0, 3.0, 11.0); g.add(back); const head = box(2.4, 0.6, 0.14, stdMat('#e63946')); head.position.set(0, 4.2, 11.02); g.add(head);
    const num = liveText(1.1, { cw: 800, ch: 300, color: '#1b1b1b' }); num.position.set(0, 2.85, 11.1); g.add(num); const lbl = textMesh('DAY', 0.36, { px: 100, weight: 900, color: '#fff' }); lbl.position.set(0, 4.2, 11.1); g.add(lbl);
    const pages = Array.from({ length: 6 }, () => { const m = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.8), new THREE.MeshBasicMaterial({ color: '#f2eee4', side: THREE.DoubleSide, toneMapped: false })); g.add(m); return m; });
    const four = ['blue', 'green', 'red', 'yellow'].map((c, i) => { const a = actor(g, i, c); place(a, [-3.4, -2.2, 2.2, 3.4][i], 12.6 + (i % 2) * 0.6, [0.5, 0.3, -0.3, -0.5][i] + Math.PI); return a; });
    return { update(lt, dur) { const k = clamp(lt / (dur * 0.85), 0, 1), d = Math.round(lerp(d0, d1, ease(k))); num.userData.set(String(d), '#1b1b1b');
        pages.forEach((m, i) => { const ph = (lt * 1.6 + i / pages.length) % 1; m.position.set(Math.sin(i * 2.3) * ph * 2.2, 2.85 - ph * 2.7 + Math.sin(ph * 9) * 0.1, 11.2 + ph * 1.2); m.rotation.set(ph * 1.6, Math.sin(i) * ph * 2, ph * (i % 2 ? 2 : -2)); m.visible = k < 1; });
        const night = 0.5 + 0.5 * Math.cos(lt * 2.2); S.hemi.intensity = lerp(0.45, 1.4, night); S.key.intensity = lerp(0.4, 1.6, night);
        four.forEach((a, i) => pose(a, ['Idle_FoldArms_Loop', 'Idle_Loop', 'Crouch_Idle_Loop', 'Idle_Rail_Loop'][i], lt + i)); },
      camera(lt, dur) { camPath(lt, dur, [2.4, 1.6, 21.5], [0.8, 2.0, 19.0], [0, 2.2, 11], null, 40, 0.02); } };
  };
  // the tax man arrives: black sedan rolls into the lot, a suit gets out and walks to the doors
  SH.irs_arrive = (g, p) => { setEnv('exterior'); const car = prop('car-kit/sedan'); car.traverse((o) => { if (o.isMesh) { o.material = o.material.clone(); o.material.map = null; o.material.color.set('#1d1f24'); o.material.metalness = 0.4; o.material.roughness = 0.35; } }); g.add(car);
    const man = actor(g, 7, 'suit'); const bag = box(0.42, 0.3, 0.1, stdMat('#111')); g.add(bag); const it = tag('IRS', 0.36, { bg: '#111', color: '#fff' }); g.add(it);
    return { update(lt, dur) { const k = easeOut(clamp(lt / 2.2, 0, 1)); car.position.set(lerp(-26, 2, k), 0, 14.2); car.rotation.y = Math.PI / 2;
        if (lt < 2.4) { man.holder.visible = false; it.visible = false; } else { man.holder.visible = true; it.visible = true; walk(man, [[1.2, 12.9], [0.6, 1.5]], lt - 2.4, 1.35, 'Walk_Formal_Loop'); }
        const mp = man.holder.position; bag.position.set(mp.x + 0.34, 0.75, mp.z); bag.visible = man.holder.visible; it.position.set(mp.x, 2.35, mp.z); billboard(it); },
      camera(lt, dur) { if (lt < 2.4) camPath(lt, 2.4, [-7, 1.2, 4], [-6, 1.3, 5], [0, 0.8, 14], null, 44, 0.02); else { const mp = man.holder.position; cam.position.set(-1.6 + Math.sin(lt * 1.1) * 0.03, 1.55, mp.z - 3.2); cam.lookAt(mp.x, 1.3, mp.z); cam.fov = 42; } } };
  };
  // bracket staircase: the same prize climbs further up the rate steps when it lands in one year
  SH.bracket_stairs = (g, p) => { setEnv('studio'); const rates = ['10%', '12%', '22%', '24%', '32%', '35%'], cols = ['#2fd27a', '#7fd36a', '#c9d35a', '#f2b843', '#f07f3c', '#e5484d'], SW = 1.6, SH_ = 0.42;
    rates.forEach((r, i) => { for (const z of [-1.2, 1.2]) { const st = box(SW, SH_ * (i + 1), 2.0, stdMat(cols[i], { r: 0.6 })); st.position.set(-4 + i * SW, SH_ * (i + 1) / 2, z); g.add(st); }
      const t = textMesh(r, 0.42, { px: 110, weight: 900, color: '#111' }); t.position.set(-4 + i * SW, SH_ * (i + 1) - 0.32, 2.25); g.add(t); });
    const one = actor(g, 1, 'green'), two = actor(g, 0, 'blue'); const lab1 = tag('ALL IN ONE YEAR', 0.24, { bg: '#ff5252', color: '#fff' }), lab2 = tag('SPLIT OVER TWO', 0.24, { bg: '#2fd27a', color: '#111' }); g.add(lab1, lab2);
    const bag1 = flyBrick(g), bag2 = flyBrick(g);
    const go = (a, z, stop, t, bag, lab) => { const x = lerp(-4.6, -4 + stop * SW, clamp(t / 5, 0, 1)), i = clamp(Math.round((x + 4) / SW), -1, 5), y = i >= 0 ? SH_ * (i + 1) : 0, moving = t < 5;
      place(a, x, z, Math.PI / 2); a.holder.position.y = y; pose(a, moving ? 'Walk_Carry_Loop' : 'Idle_Loop', t); bag.position.set(x + 0.35, y + 1.05, z); bag.scale.setScalar(0.45); lab.position.set(x, y + 2.35, z); billboard(lab); };
    return { update(lt) { go(one, 1.2, 4, lt, bag1, lab1); go(two, -1.2, 3, lt - 0.3, bag2, lab2); },
      camera(lt, dur) { camPath(lt, dur, [-2.5, 2.8, 11.5], [2.5, 3.8, 10.5], [-2, 1.4, 0], [1.6, 2.4, 0], 42, 0.02); } };
  };
  // a film crew in the store: cameras on tripods, light stands, a player talking to camera
  SH.production_crew = (g, p) => { storeMode({ stock: 0.8 }); const rig = (x, z, ry) => { const r = new THREE.Group(); for (let k = 0; k < 3; k++) { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.5, 6), stdMat('#222')); const a = k * 2.1; l.position.set(Math.sin(a) * 0.22, 0.72, Math.cos(a) * 0.22); l.rotation.set(Math.cos(a) * 0.3, 0, -Math.sin(a) * 0.3); r.add(l); }
      const body = box(0.32, 0.26, 0.5, stdMat('#1a1a1a', { r: 0.3 })); body.position.y = 1.55; r.add(body); const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.25, 16), stdMat('#0d0d0d', { m: 0.6 })); lens.rotation.x = Math.PI / 2; lens.position.set(0, 1.55, -0.35); r.add(lens); const rec = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 6), new THREE.MeshBasicMaterial({ color: '#ff2020' })); rec.position.set(0.12, 1.72, -0.2); r.add(rec); r.userData.rec = rec;
      r.position.set(x, 0, z); r.rotation.y = ry; g.add(r); return r; };
    const light = (x, z) => { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.04, 2.2, 6), stdMat('#333')); l.position.set(x, 1.1, z); const pan = box(0.7, 0.5, 0.08, new THREE.MeshStandardMaterial({ color: '#fff', emissive: '#fff7e0', emissiveIntensity: 2 })); pan.position.set(x, 2.3, z); pan.lookAt(0, 1.4, 14); g.add(l, pan); const pl = new THREE.PointLight('#fff2d6', 18, 8); pl.position.set(x, 2.3, z); g.add(pl); };
    const rigs = [rig(-1.6, 18, Math.PI + 0.35), rig(1.8, 18.2, Math.PI - 0.4)]; light(-3, 16.5); light(3.2, 16);
    const talent = actor(g, 0, 'blue'), crew = [actor(g, 10, 'grey'), actor(g, 11, 'grey'), actor(g, 12, 'grey')]; place(talent, 0, 14.6, 0); place(crew[0], -1.6, 18.6, Math.PI); place(crew[1], 2.0, 18.8, Math.PI); place(crew[2], 3.6, 15, -Math.PI / 2);
    return { update(lt) { pose(talent, 'Idle_Talking_Loop', lt); pose(crew[0], 'Interact', lt); pose(crew[1], 'Idle_Loop', lt + 1); pose(crew[2], 'Idle_TalkingPhone_Loop', lt); rigs.forEach((r) => (r.userData.rec.visible = Math.sin(lt * 6) > 0)); },
      camera(lt, dur) { camPath(lt, dur, [-5, 2.6, 21], [-2.6, 1.8, 19.8], [0, 1.3, 15.6], null, 42, 0.02); } };
  };
  // "let's open the store": lights bank on row by row while the camera glides in through the doors
  SH.lights_on = (g, p) => { const S = storeMode({ stock: 1 }); const rows = Array.from({ length: 6 }, (_, i) => { const m = new THREE.Mesh(new THREE.BoxGeometry(26, 0.08, 0.4), new THREE.MeshBasicMaterial({ color: '#333' })); m.position.set(0, 6.4, 16 - i * 7); g.add(m); return m; });
    return { update(lt, dur) { const k = clamp(lt / (dur * 0.6), 0, 1); S.hemi.intensity = lerp(0.12, 1.4, k); S.key.intensity = lerp(0.05, 1.6, k); rows.forEach((m, i) => m.material.color.set(k * 6 > i ? '#fffbe8' : '#333')); },
      camera(lt, dur) { camPath(lt, dur, [0, 1.6, 26], [0, 2.2, -2], [0, 1.6, 10], [0, 2.4, -20], 50, 0.01); } };
  };
  // baked-bean race: player vs a pro eater, empty cans stacking up beside each
  SH.bean_race = (g, p) => { storeMode({ stock: 0.35 }); const t = prop('furniture-kit/table'); t.scale.multiplyScalar(1.6); t.position.set(0, 0, 16); g.add(t); const top = (t.userData.size?.y || 0.76) * 1.6;
    const a = actor(g, 2, 'red'), pro = actor(g, 9, 'orange'); place(a, -0.8, 15.1, 0); place(pro, 0.8, 15.1, 0);
    const canM = stdMat('#c9762a', { r: 0.4, m: 0.4 }), cans = [[], []]; for (let s = 0; s < 2; s++) for (let i = 0; i < 12; i++) { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.16, 14), canM); c.castShadow = true; g.add(c); cans[s].push(c); }
    const crowd = [actor(g, 4, 'purple'), actor(g, 5, 'teal'), actor(g, 6, 'pink')]; crowd.forEach((c, i) => place(c, -2.5 + i * 2.5, 18.4, Math.PI));
    return { update(lt, dur) { pose(a, 'Consume', lt * 1.4); pose(pro, 'Consume', lt * 2.0); crowd.forEach((c, i) => pose(c, i === 1 ? 'Dance_Loop' : 'Yes', lt + i));
        cans.forEach((arr, s) => { const n = Math.floor(clamp(lt / dur, 0, 1) * (s ? 12 : 7)); arr.forEach((c, i) => { c.visible = i < n; c.position.set((s ? 1.5 : -1.5) + (i % 3) * 0.16 * (s ? 1 : -1), top + 0.08 + Math.floor(i / 3) * 0.16, 15.6); }); }); },
      camera(lt, dur) { camPath(lt, dur, [1.2, top + 1.0, 19.2], [-0.4, top + 1.1, 18.0], [0, top + 0.55, 15.3], null, 42, 0.02); } };
  };
  // empty shelves at the end: the store is bare, one last can rolls across the floor
  SH.empty_store = (g, p) => { const S = storeMode({ stock: 0.0 }); const c = food('soda-can', 0.22); g.add(c);
    const four = ['blue', 'green', 'red', 'yellow'].map((cl, i) => { const a = actor(g, i, cl); place(a, -1.8 + i * 1.2, 4, 0); return a; });
    return { update(lt, dur) { c.position.set(lerp(-3, 2, clamp(lt / dur, 0, 1)), 0.08, 6.5); c.rotation.set(0, 0, -lt * 4); four.forEach((a, i) => pose(a, lt > dur * 0.5 ? 'Yes' : 'Idle_Loop', lt + i)); S.board.userData.set(lt > dur * 0.5 ? 'EMPTY' : '', '#2fd27a'); },
      camera(lt, dur) { camPath(lt, dur, [0, 0.35, 12], [0, 2.6, 16], [0, 0.4, 5], [0, 1.6, -6], 44, 0.02); } };
  };
  // ---------- city env (built on demand once) ----------
  function buildCity() {
    const g = new THREE.Group(); const sky = new THREE.Mesh(new THREE.SphereGeometry(300, 32, 16), new THREE.MeshBasicMaterial({ color: '#0b1430', side: THREE.BackSide })); g.add(sky);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), stdMat('#1a1f29', { r: 0.9 })); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; g.add(ground);
    const names = ['building-skyscraper-a', 'building-skyscraper-b', 'building-skyscraper-c', 'building-a', 'building-b', 'building-c', 'building-d'], r = rng(21), screens = [];
    for (let i = 0; i < 26; i++) { const n = 'city-kit-commercial/' + names[i % names.length]; const b = prop(n); const ang = (i / 26) * Math.PI * 1.6 - Math.PI * 1.3, rad = 26 + r() * 22; b.position.set(Math.cos(ang) * rad, 0, Math.sin(ang) * rad - 14); b.rotation.y = r() * 6; g.add(b); }
    for (let i = 0; i < 6; i++) { const s = liveText(2.2, { cw: 900, ch: 300, color: '#2fd27a' }); const a = -2.4 + i * 0.35; s.position.set(Math.cos(a) * 24, 15 + (i % 3) * 4, Math.sin(a) * 24 - 8); s.lookAt(0, s.position.y, 20); const back = box(7.4, 2.7, 0.2, stdMat('#05080f')); back.position.copy(s.position); back.quaternion.copy(s.quaternion); back.translateZ(-0.15); g.add(back, s); screens.push(s); }
    g.add(new THREE.HemisphereLight('#7f9cff', '#1a1020', 1.1)); const key = new THREE.DirectionalLight('#ffd2a0', 1.6); key.position.set(-30, 40, 30); g.add(key);
    g.userData.screens = screens; g.userData.bg = '#0b1430'; g.userData.fog = ['#141d3a', 60, 260]; return g;
  }

  // ---------- beat builder ----------
  function beat(v) {
    const g = new THREE.Group(); scene.add(g); const shots = v.shots, wsum = shots.reduce((s, x) => s + (x.w || 1), 0);
    let cur = -1, inst = null, sg = null;
    const bounds = (dur) => { let acc = 0; return shots.map((s) => { const a = acc; acc += (s.w || 1) / wsum * dur; return [a, acc]; }); };
    function enter(i) {
      if (sg) { if (inst && inst.cleanup) inst.cleanup(); for (const a of POOL) { if (a.holder.parent === sg) { sg.remove(a.holder); a.holder.visible = false; } } if (sg.userData.cleanupYou) H.you.visible = false; g.remove(sg); }
      sg = new THREE.Group(); g.add(sg); cur = i; const s = shots[i]; inst = SH[s.kind](sg, s);
    }
    let lastB = null;
    return { group: g, env: 'store', shotsBeat: true,
      cleanup() { if (sg) { if (inst && inst.cleanup) inst.cleanup(); for (const a of POOL) if (a.holder.parent === sg) { sg.remove(a.holder); a.holder.visible = false; } if (sg.userData.cleanupYou) H.you.visible = false; } },
      update(lt, dur) { const B = bounds(dur); let i = B.findIndex(([a, z]) => lt < z); if (i < 0) i = shots.length - 1; if (i !== cur) enter(i); lastB = B[i]; inst.update(lt - B[i][0], B[i][1] - B[i][0]); },
      camera(lt, dur) { if (lastB) inst.camera(lt - lastB[0], lastB[1] - lastB[0]); },
      edges(lt, dur) { return bounds(dur).map((b) => b[0]); } };
  }
  function dressStore(st) {
    for (let i = 0; i < 9; i++) { const f = prop('mini-shop/freezers-standing'); f.position.set(-15.2, 0, -20 + i * 2.2); f.rotation.y = Math.PI / 2; st.add(f); const f2 = prop('mini-shop/freezers-standing'); f2.position.set(15.2, 0, -20 + i * 2.2); f2.rotation.y = -Math.PI / 2; st.add(f2); }
    ['display-fruit', 'display-bread', 'display-cans', 'display-fruit'].forEach((n, i) => { const d = prop('mini-shop/' + n); d.scale.multiplyScalar(1.3); d.position.set([-9, -3, 3, 9][i], 0, 9.4); st.add(d); });
    for (let i = 0; i < 3; i++) { const r = prop('mini-shop/cash-register'); r.position.set(-12 + i * 2.4, 0, 19.5); r.rotation.y = Math.PI; st.add(r); }
    const sc = prop('mini-shop/cash-register-self'); sc.position.set(12, 0, 19.5); sc.rotation.y = Math.PI; st.add(sc);
    const br = prop('mini-shop/bottle-return'); br.position.set(14.6, 0, 22.5); br.rotation.y = Math.PI; st.add(br);
    for (let i = 0; i < 5; i++) { const c = prop('mini-shop/shopping-cart'); c.position.set(-14 + i * 0.5, 0, 23); c.rotation.y = 0; st.add(c); }
  }
  return { preload, initActors, beat, buildCity, dressStore, SH };
}
