// Hybrid test: GLB character built in Blender (MPFB) rendered in three.js, posed procedurally per frame.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
const W = 1920, H = 1080, canvas = document.getElementById('c');
const R = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
R.setSize(W, H, false); R.setPixelRatio(1); R.outputColorSpace = THREE.SRGBColorSpace;
R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 1.0; R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene(); scene.background = new THREE.Color('#9aa3ad'); scene.fog = new THREE.Fog('#9aa3ad', 8, 22);
const cam = new THREE.PerspectiveCamera(32, W / H, 0.05, 100);
scene.add(new THREE.HemisphereLight('#dfe8ff', '#6b6256', 1.1));
const key = new THREE.DirectionalLight('#fff1e0', 2.6); key.position.set(-2.5, 4, 3); key.castShadow = true; key.shadow.mapSize.set(2048, 2048);
key.shadow.camera.left = key.shadow.camera.bottom = -3; key.shadow.camera.right = key.shadow.camera.top = 3; key.shadow.bias = -0.0004; scene.add(key);
const rim = new THREE.DirectionalLight('#cfe0ff', 1.4); rim.position.set(2, 3, -3); scene.add(rim);
const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshStandardMaterial({ color: '#c9ccd1', roughness: 0.85 }));
floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
const bones = {}; let root;
new GLTFLoader().load('../../assets/characters/you.glb', (g) => {
  root = g.scene; scene.add(root);
  root.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; if (o.material) { const m = o.material, hairy = /short|brow|lash|hair/i.test(o.name + m.name); m.side = hairy ? THREE.DoubleSide : THREE.FrontSide; m.transparent = false; m.depthWrite = true; m.alphaTest = hairy ? 0.35 : 0; if (!hairy) m.alphaMap = null; if (!hairy && m.map) m.map.format = THREE.RGBAFormat; m.needsUpdate = true; if (/high-poly/i.test(o.name)) o.material = new THREE.MeshStandardMaterial({ map: m.map, roughness: 0.25, metalness: 0 }); } } if (o.isBone) bones[o.name] = o; });
  for (const b of Object.values(bones)) b.userData.q0 = b.quaternion.clone();
  window.ready = true;
}, undefined, (e) => { window.err = String(e); });
const E_ = new THREE.Euler(), Q = new THREE.Quaternion();
const turn = (name, x, y, z) => { const b = bones[name] || bones[name.replace(/\./g, '')]; if (!b) return; b.quaternion.copy(b.userData.q0).multiply(Q.setFromEuler(E_.set(x, y, z))); };
window.renderFrame = (f) => {
  const t = f / 30;
  for (const b of Object.values(bones)) b.quaternion.copy(b.userData.q0);
  // idle: breathing, weight shift, head look-around, relaxed arms
  turn('spine03', 0.02 * Math.sin(t * 1.6), 0, 0.015 * Math.sin(t * 0.7));
  turn('head', 0.05 * Math.sin(t * 0.9), 0.35 * Math.sin(t * 0.6), 0.04 * Math.sin(t * 0.5));
  const ax = window.AX || [0.08, 0, -0.62]; turn('upperarm01.L', ax[0], ax[1], ax[2]); turn('upperarm01.R', ax[0], -ax[1], -ax[2]);
  turn('lowerarm01.L', 0, 0, -0.12); turn('lowerarm01.R', 0, 0, 0.12);
  root.position.x = 0.02 * Math.sin(t * 0.7);
  // camera: slow push-in from full body to mid shot
  const k = Math.min(1, t / 4), s = k * k * (3 - 2 * k);
  cam.position.set(0.6 - 0.3 * s, 1.25 + 0.3 * s, 4.6 - 2.6 * s); cam.lookAt(0, 1.05 + 0.45 * s, 0);
  R.render(scene, cam);
};
