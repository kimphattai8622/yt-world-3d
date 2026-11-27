// Mocap test: You (MPFB GLB) driven by retargeted Quaternius clips from assets/anims/you_anims.glb.
// URL params: ?seq=Idle_Loop:3,Walk_Loop:3   (clip:seconds, crossfaded 0.4 s). window.clipNames lists all clips.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
const W = 1920, H = 1080, canvas = document.getElementById('c');
const R = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
R.setSize(W, H, false); R.setPixelRatio(1); R.outputColorSpace = THREE.SRGBColorSpace;
R.toneMapping = THREE.ACESFilmicToneMapping; R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene(); scene.background = new THREE.Color('#9aa3ad'); scene.fog = new THREE.Fog('#9aa3ad', 8, 22);
const cam = new THREE.PerspectiveCamera(32, W / H, 0.05, 100);
scene.add(new THREE.HemisphereLight('#dfe8ff', '#6b6256', 1.1));
const key = new THREE.DirectionalLight('#fff1e0', 2.6); key.position.set(-2.5, 4, 3); key.castShadow = true; key.shadow.mapSize.set(2048, 2048);
key.shadow.camera.left = key.shadow.camera.bottom = -3; key.shadow.camera.right = key.shadow.camera.top = 3; key.shadow.bias = -0.0004; scene.add(key);
const rim = new THREE.DirectionalLight('#cfe0ff', 1.4); rim.position.set(2, 3, -3); scene.add(rim);
const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshStandardMaterial({ color: '#c9ccd1', roughness: 0.85 }));
floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
const q = new URLSearchParams(location.search);
const SEQ = (q.get('seq') || 'Idle_Loop:2.5,Idle_Talking_Loop:2.5,Yes:2.5,Idle_No_Loop:2.5,Idle_FoldArms_Loop:2.5,Consume:2.5,Idle_TalkingPhone_Loop:2.5,Walk_Loop:2.5,Dance_Loop:2.5,Sitting_Idle_Loop:2.5')
  .split(',').map((s) => { const [n, d] = s.split(':'); return { n, d: +d }; });
let mixer, acts = {}; const L = new GLTFLoader();
const load = (u) => new Promise((ok, no) => L.load(u, ok, undefined, no));
Promise.all([load('../../assets/characters/you.glb'), load('../../assets/anims/you_anims.glb')]).then(([g, a]) => {
  const root = g.scene; scene.add(root);
  root.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; const m = o.material; if (m) { const hairy = /short|brow|lash|hair/i.test(o.name + m.name); m.side = hairy ? THREE.DoubleSide : THREE.FrontSide; m.transparent = false; m.depthWrite = true; m.alphaTest = hairy ? 0.35 : 0; if (!hairy) m.alphaMap = null; m.needsUpdate = true; if (/high-poly/i.test(o.name)) o.material = new THREE.MeshStandardMaterial({ map: m.map, roughness: 0.25, metalness: 0 }); } } });
  mixer = new THREE.AnimationMixer(root);
  for (const c of a.animations) { const x = mixer.clipAction(c); x.play(); x.setEffectiveWeight(0); acts[c.name] = x; }
  window.clipNames = a.animations.map((c) => c.name);
  const miss = SEQ.filter((s) => !acts[s.n]).map((s) => s.n); if (miss.length) { window.err = 'missing clips ' + miss; return; }
  window.ready = true;
}).catch((e) => { window.err = String(e); });
window.renderFrame = (f) => {
  const t = f / 30; let t0 = 0, i = 0;
  while (i < SEQ.length - 1 && t >= t0 + SEQ[i].d) { t0 += SEQ[i].d; i++; }
  const lt = t - t0, X = 0.4;
  for (const x of Object.values(acts)) x.setEffectiveWeight(0);
  const cur = acts[SEQ[i].n]; const fade = i > 0 ? Math.min(1, lt / X) : 1;
  cur.time = lt % cur.getClip().duration; cur.setEffectiveWeight(fade);
  if (fade < 1) { const p = acts[SEQ[i - 1].n], pt = SEQ[i - 1].d + lt; p.time = pt % p.getClip().duration; p.setEffectiveWeight(1 - fade); }
  mixer.update(0);
  const a = 0.5 * Math.sin(t * 0.15);
  cam.position.set(3.6 * Math.sin(a + 0.35), 1.2, 3.6 * Math.cos(a + 0.35)); cam.lookAt(0, 0.95, 0);
  R.render(scene, cam);
};
