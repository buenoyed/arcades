import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';


/* Mounts the PSP scene into the intro markup and returns a cleanup function. */
export function mountPSP(ARC) {
let dead = false;
let raf = 0;
const offs = [];
const timers = [];
const on = (target, type, fn, opts) => {
  target.addEventListener(type, fn, opts);
  offs.push(() => target.removeEventListener(type, fn, opts));
};
const later = (fn, ms) => { timers.push(setTimeout(() => { if (!dead) fn(); }, ms)); };

const CLIPS = [
  'ROLL THE DICE', 'ARCADES', 'LAUNCH A COIN', 'EVERY TRADE = FEES', 'FEES FUND THE GAME',
  'CREATORS CLAIM FEES', 'ANY GAME', 'GO VIRAL',
];

/* "Sony PSP" by Ilya Ostrovsky — CC-BY-4.0 — sketchfab.com/3d-models/sony-psp-dca89d10ec304d0cab76837750df7761 */
const MODEL_URL = '/assets/models/psp.glb?v=3';
const MODEL_SIZE = 17.3;

/* measured from the model once it has been squared up */
const dims = { w: MODEL_SIZE, h: 7.7, scrW: 9, scrH: 5.1, scrY: 0.3, front: 1 };

const canvas = document.getElementById('pspCanvas');
const intro = document.getElementById('intro');
const railIdx = document.getElementById('railIdx');
const railName = document.getElementById('railName');

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
} catch (err) {
  ARC.done();
  return () => {};
}
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 400);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(renderer), 0.04).texture;

/* ---------------- helpers ---------------- */
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const easeOutExpo = (t) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

const tweens = [];
function tween({ dur, delay = 0, ease = (t) => t, update, done }) {
  tweens.push({ start: performance.now() + delay * 1000, dur: dur * 1000, ease, update, done });
}
function runTweens(now) {
  for (let i = tweens.length - 1; i >= 0; i--) {
    const tw = tweens[i];
    if (now < tw.start) continue;
    const t = clamp((now - tw.start) / tw.dur);
    tw.update(tw.ease(t), t);
    if (t >= 1) { tweens.splice(i, 1); tw.done && tw.done(); }
  }
}

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}

function loadImage(src) {
  return new Promise((res) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = () => res(null);
    img.src = src;
  });
}

/* ---------------- rig ---------------- */
const rig = new THREE.Group();     // intro + scroll transforms
const spin = new THREE.Group();    // drag spin + idle float
const psp = new THREE.Group();     // the device, squared up so the screen faces +Z
scene.add(rig); rig.add(spin); spin.add(psp);
rig.visible = false;

const clickable = [];
const buttons = {};

/* ---------------- screen ---------------- */
const SCR_CW = 960, SCR_CH = 544;
const [scrCanvas, sctx] = makeCanvas(SCR_CW, SCR_CH);
const scrTex = new THREE.CanvasTexture(scrCanvas);
scrTex.colorSpace = THREE.SRGBColorSpace;
scrTex.minFilter = THREE.LinearFilter;
scrTex.generateMipmaps = false;

const screenMat = new THREE.ShaderMaterial({
  uniforms: {
    uTex: { value: scrTex },
    uTime: { value: 0 },
    uPower: { value: 0 },
    uStatic: { value: 0 },
    uGlare: { value: 0 },
  },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }
  `,
  fragmentShader: /* glsl */`
    uniform sampler2D uTex; uniform float uTime, uPower, uStatic, uGlare;
    varying vec2 vUv;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
    void main(){
      vec2 uv = vUv;
      vec2 c = uv - 0.5;
      uv = 0.5 + c * (1.0 + dot(c,c) * 0.07);

      float tear = (hash(vec2(floor(uv.y * 48.0), floor(uTime * 24.0))) - 0.5) * uStatic * 0.12;
      uv.x += tear + sin(uv.y * 160.0 + uTime * 30.0) * 0.0006;

      float off = 0.0016 + uStatic * 0.012;
      vec3 col;
      col.r = texture2D(uTex, uv + vec2(off, 0.0)).r;
      col.g = texture2D(uTex, uv).g;
      col.b = texture2D(uTex, uv - vec2(off, 0.0)).b;

      float n = hash(floor(uv * vec2(320.0, 180.0)) + floor(uTime * 30.0));
      col = mix(col, vec3(n), clamp(uStatic, 0.0, 1.0) * 0.85);
      col += (n - 0.5) * 0.05;

      col *= 0.82 + 0.18 * sin(uv.y * 544.0 * 3.14159);
      col *= 0.92 + 0.08 * sin(uv.x * 960.0 * 3.14159);
      col *= 0.97 + 0.03 * sin(uTime * 60.0);

      float vig = smoothstep(0.85, 0.25, length(c * vec2(1.0, 1.25)));
      col *= mix(0.55, 1.0, vig);

      // CRT power-on: a dot, then a line, then the full picture
      float sx = smoothstep(0.0, 0.35, uPower);
      float sy = smoothstep(0.3, 1.0, uPower);
      float hx = max(sx * 0.5, 0.004), hy = max(sy * 0.5, 0.003);
      float inside = step(abs(vUv.x - 0.5), hx) * step(abs(vUv.y - 0.5), hy);
      float flash = (1.0 - sy) * 3.0 * step(0.001, uPower);
      col = col * inside * 1.35 + inside * flash;

      float edge = step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0);
      col *= edge;

      float band = smoothstep(0.16, 0.0, abs((vUv.x + vUv.y * 0.55) - uGlare));
      col += vec3(0.07) * band + vec3(0.012);

      gl_FragColor = vec4(col, 1.0);
    }
  `,
  toneMapped: false,
});

/* ---------------- model ---------------- */
const BUTTON_ROLES = {
  b1: ['up', 'prev'], b2: ['right', 'next'], b3: ['down', 'next'], b4: ['left', 'prev'],
  b5: ['triangle', 'invert'], b6: ['circle', 'next'], b7: ['cross', 'toggle'], b8: ['square', 'prev'],
  b9: ['home', 'home'], b10: ['vol-', 'prev'], b11: ['vol+', 'next'], b12: ['screen', 'toggle'],
  b13: ['sound', 'music'], b14: ['select', 'next'], b15: ['start', 'music'],
};

/* the biggest triangle of the thin screen box always lies on the glass */
function largestFaceNormal(mesh) {
  const pos = mesh.geometry.getAttribute('position');
  const idx = mesh.geometry.getIndex();
  const count = idx ? idx.count : pos.count;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const ab = new THREE.Vector3(), ac = new THREE.Vector3(), cr = new THREE.Vector3();
  const out = new THREE.Vector3(0, 0, 1);
  let best = -1;
  for (let i = 0; i < count; i += 3) {
    a.fromBufferAttribute(pos, idx ? idx.getX(i) : i);
    b.fromBufferAttribute(pos, idx ? idx.getX(i + 1) : i + 1);
    c.fromBufferAttribute(pos, idx ? idx.getX(i + 2) : i + 2);
    cr.crossVectors(ab.subVectors(b, a), ac.subVectors(c, a));
    const area = cr.lengthSq();
    if (area > best) { best = area; out.copy(cr).normalize(); }
  }
  return out.applyMatrix3(new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld)).normalize();
}

/* planar 0..1 UVs across the glass, long edge = U */
function buildScreenUVs(mesh, nrm) {
  const p = mesh.geometry.getAttribute('position');
  const wp = [];
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) wp.push(v.fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld).clone());

  const right = new THREE.Vector3(1, 0, 0), up = new THREE.Vector3(0, 1, 0);
  const e1 = right.clone().projectOnPlane(nrm).normalize();
  const e2 = new THREE.Vector3().crossVectors(nrm, e1).normalize();
  const a = wp.map((q) => q.dot(e1)), b = wp.map((q) => q.dot(e2));
  const ma = a.reduce((s, x) => s + x, 0) / a.length, mb = b.reduce((s, x) => s + x, 0) / b.length;
  let Saa = 0, Sbb = 0, Sab = 0;
  for (let i = 0; i < a.length; i++) {
    const da = a[i] - ma, db = b[i] - mb;
    Saa += da * da; Sbb += db * db; Sab += da * db;
  }
  const th = 0.5 * Math.atan2(2 * Sab, Saa - Sbb);
  const U = e1.clone().multiplyScalar(Math.cos(th)).addScaledVector(e2, Math.sin(th)).normalize();
  const V = e1.clone().multiplyScalar(-Math.sin(th)).addScaledVector(e2, Math.cos(th)).normalize();
  if (U.dot(right) < 0) U.negate();
  if (V.dot(up) < 0) V.negate();

  const us = wp.map((q) => q.dot(U)), vs = wp.map((q) => q.dot(V));
  const minU = Math.min(...us), maxU = Math.max(...us), minV = Math.min(...vs), maxV = Math.max(...vs);
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    uv[i * 2] = (us[i] - minU) / ((maxU - minU) || 1);
    uv[i * 2 + 1] = (vs[i] - minV) / ((maxV - minV) || 1);
  }
  mesh.geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

function loadModel() {
  return new Promise((resolve, reject) => {
    new GLTFLoader().load(
      MODEL_URL,
      (gltf) => resolve(gltf.scene),
      (e) => { if (e.total) ARC.progress('model', e.loaded / e.total); },
      reject,
    );
  });
}

function setupModel(src) {
  const model = new THREE.Group();
  model.add(src);
  psp.add(model);
  src.updateWorldMatrix(true, true);

  let screenMesh = null;
  const parts = {};
  const bin = [];
  src.traverse((o) => {
    if (!o.isMesh) return;
    o.frustumCulled = false;
    const n = o.name.toLowerCase();
    if (n.startsWith('ground')) { bin.push(o); return; }
    if (n.startsWith('screen')) screenMesh = o;
    const m = n.match(/^button(\d+)/);
    if (m) parts['b' + m[1]] = o;
    if (o.material) {
      o.material = o.material.clone();
      o.material.envMapIntensity = 1.1;
      o.material.metalness = Math.min(1, (o.material.metalness ?? 0.5) * 0.9 + 0.12);
      o.material.roughness = Math.max(0.12, (o.material.roughness ?? 0.5) * 0.85);
    }
  });
  bin.forEach((o) => o.parent && o.parent.remove(o));
  if (!screenMesh) throw new Error('psp: no screen mesh');

  /* square the device up: screen normal → +Z, the HOME…START row → down */
  const centreOf = (o) => new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3());
  const nrm = largestFaceNormal(screenMesh);
  const sCentre = centreOf(screenMesh);
  if (nrm.dot(sCentre.clone().sub(centreOf(src))) < 0) nrm.negate();

  const row = new THREE.Vector3();
  let rowN = 0;
  for (const k of ['b9', 'b10', 'b11', 'b12', 'b13', 'b14', 'b15']) {
    if (parts[k]) { row.add(centreOf(parts[k])); rowN++; }
  }
  const up = rowN
    ? row.divideScalar(rowN).sub(sCentre).projectOnPlane(nrm).normalize().negate()
    : new THREE.Vector3(0, 1, 0).projectOnPlane(nrm).normalize();
  const right = new THREE.Vector3().crossVectors(up, nrm).normalize();
  up.crossVectors(nrm, right).normalize();
  model.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, up, nrm)).invert();
  model.updateWorldMatrix(true, true);

  const size = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3());
  model.scale.setScalar(MODEL_SIZE / Math.max(size.x, size.y, size.z));
  model.updateWorldMatrix(true, true);
  model.position.sub(new THREE.Box3().setFromObject(model).getCenter(new THREE.Vector3()));
  model.updateWorldMatrix(true, true);

  const box = new THREE.Box3().setFromObject(model);
  dims.w = box.max.x - box.min.x;
  dims.h = box.max.y - box.min.y;

  const sNrm = largestFaceNormal(screenMesh);
  if (sNrm.z < 0) sNrm.negate();
  buildScreenUVs(screenMesh, sNrm);
  screenMesh.material = screenMat;
  screenMesh.renderOrder = 2;
  const sb = new THREE.Box3().setFromObject(screenMesh);
  dims.scrW = sb.max.x - sb.min.x;
  dims.scrH = sb.max.y - sb.min.y;
  dims.scrY = (sb.max.y + sb.min.y) / 2;
  dims.front = sb.max.z;
  screenMesh.userData = { role: 'screen', action: 'toggle' };
  clickable.push(screenMesh);

  /* each press travels straight into the shell along world -Z, expressed in the button's parent space */
  for (const [k, [role, action]] of Object.entries(BUTTON_ROLES)) {
    const mesh = parts[k];
    if (!mesh) continue;
    const parent = mesh.parent;
    const pq = new THREE.Quaternion(); parent.getWorldQuaternion(pq);
    const ps = new THREE.Vector3(); parent.getWorldScale(ps);
    const axis = new THREE.Vector3(0, 0, 1).applyQuaternion(pq.invert());
    axis.set(axis.x / (ps.x || 1), axis.y / (ps.y || 1), axis.z / (ps.z || 1));
    mesh.userData = { role, action, home: mesh.position.clone(), axis, centre: centreOf(mesh) };
    buttons[role] = mesh;
    clickable.push(mesh);
  }
}

/* ---------------- glints ---------------- */
const glintTex = (() => {
  const [c, x] = makeCanvas(256, 256);
  const g = x.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.12, 'rgba(255,255,255,.75)');
  g.addColorStop(0.35, 'rgba(255,255,255,.12)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 256, 256);
  x.globalCompositeOperation = 'lighter';
  const line = (w, h) => {
    const lg = x.createLinearGradient(128 - w / 2, 0, 128 + w / 2, 0);
    lg.addColorStop(0, 'rgba(255,255,255,0)'); lg.addColorStop(0.5, 'rgba(255,255,255,.9)'); lg.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = lg; x.fillRect(128 - w / 2, 128 - h / 2, w, h);
  };
  line(256, 3);
  x.translate(128, 128); x.rotate(Math.PI / 2); x.translate(-128, -128);
  line(180, 3);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
})();

const glints = [];
function placeGlints() {
  const at = (role, dx = 0, dy = 0) => {
    const b = buttons[role];
    return b ? b.userData.centre.clone().add(new THREE.Vector3(dx, dy, 0.25)) : null;
  };
  const spots = [
    [at('down', -0.2, -0.3), 1.6],
    [at('triangle', 0.1, 0.35), 1.4],
    [new THREE.Vector3(-dims.w / 2 + 1.6, dims.h / 2 - 0.2, 0.4), 2.2],
    [new THREE.Vector3(dims.w / 2 - 0.15, 0.6, 0.4), 1.8],
    [new THREE.Vector3(-dims.scrW * 0.3, dims.scrY + dims.scrH / 2 + 0.25, dims.front + 0.05), 1.2],
  ];
  for (const [pos, sc] of spots) {
    if (!pos) continue;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glintTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0, toneMapped: false,
    }));
    sp.position.copy(pos);
    sp.scale.setScalar(sc);
    sp.userData = { phase: Math.random() * Math.PI * 2, speed: 0.6 + Math.random() * 0.9, base: sc, flash: 0 };
    psp.add(sp);
    glints.push(sp);
  }
}

/* ---------------- lights ---------------- */
const hemi = new THREE.HemisphereLight(0xffffff, 0x111111, 0.5);
scene.add(hemi);
const key = new THREE.DirectionalLight(0xffffff, 1.3);
key.position.set(-8, 9, 12);
scene.add(key);
const rimL = new THREE.DirectionalLight(0xffffff, 1.1);
rimL.position.set(11, 4, -9);
scene.add(rimL);
const rimB = new THREE.DirectionalLight(0xffffff, 0.6);
rimB.position.set(-12, -5, -7);
scene.add(rimB);
const cursorLight = new THREE.PointLight(0xffffff, 50, 40, 2);
cursorLight.position.set(0, 0, 10);
scene.add(cursorLight);
const spill = new THREE.PointLight(0xffffff, 0, 22, 2);
scene.add(spill);
const pressLight = new THREE.PointLight(0xffffff, 0, 9, 2);
psp.add(pressLight);

/* ---------------- halftone backdrop ---------------- */
const bgMat = new THREE.ShaderMaterial({
  uniforms: {
    uTime: { value: 0 }, uRes: { value: new THREE.Vector2(1, 1) }, uMouse: { value: new THREE.Vector2(0.5, 0.5) },
    uReveal: { value: 0 }, uFade: { value: 1 }, uCell: { value: 14 }, uPulse: { value: 0 },
  },
  vertexShader: /* glsl */`void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }`,
  fragmentShader: /* glsl */`
    uniform float uTime, uReveal, uFade, uCell, uPulse; uniform vec2 uRes, uMouse;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float noise(vec2 p){
      vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
      return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y);
    }
    float fbm(vec2 p){ float v = 0.0, a = 0.5; for(int i=0;i<4;i++){ v += a*noise(p); p *= 2.03; a *= 0.5; } return v; }
    void main(){
      vec2 frag = gl_FragCoord.xy;
      // rotate the grid 45° so the dots read as diamonds
      mat2 r = mat2(0.7071, -0.7071, 0.7071, 0.7071);
      vec2 g = r * frag / uCell;
      vec2 id = floor(g), f = fract(g) - 0.5;
      vec2 cellPx = transpose(r) * ((id + 0.5) * uCell);
      vec2 uv = cellPx / uRes.y;

      float n = fbm(uv * 1.8 + vec2(uTime * 0.03, -uTime * 0.02));
      n += 0.3 * fbm(uv * 5.0 - uTime * 0.05) - 0.2;
      vec2 m = uMouse * uRes / uRes.y;
      float md = length(uv - m);
      n += 0.35 * exp(-md * md * 18.0);
      n += 0.06 * sin(md * 40.0 - uTime * 4.0) * exp(-md * 4.0) * uPulse;

      vec2 ctr = 0.5 * uRes / uRes.y;
      float rad = length(uv - ctr);
      vec2 q = (cellPx / uRes) - 0.5;
      n -= smoothstep(0.25, 0.7, length(q * vec2(1.0, 1.4))) * 0.3;
      float reveal = smoothstep(uReveal * 1.6, uReveal * 1.6 - 0.25, rad);

      float size = smoothstep(0.4, 0.62, n) * 0.48 * reveal;
      float d = abs(f.x) + abs(f.y);
      float dot_ = smoothstep(size + 0.06, size - 0.02, d) * step(0.02, size);
      float tw = 0.75 + 0.25 * hash(id + floor(uTime * 6.0));
      gl_FragColor = vec4(vec3(dot_ * 0.62 * tw * uFade), 1.0);
    }
  `,
  depthTest: false, depthWrite: false, toneMapped: false,
});
const bg = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), bgMat);
bg.frustumCulled = false;
bg.renderOrder = -10;
scene.add(bg);

/* ---------------- post ---------------- */
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.5, 0.55, 0.85);
composer.addPass(bloom);
composer.addPass(new OutputPass());

/* ---------------- videos / channels ---------------- */
const videos = CLIPS.map((_, i) => {
  const v = document.createElement('video');
  v.src = `/assets/clips/c${String(i + 1).padStart(2, '0')}.mp4`;
  v.muted = true;
  v.playsInline = true;
  v.preload = i === 0 ? 'auto' : 'metadata';
  v.setAttribute('playsinline', '');
  v.addEventListener('ended', () => { if (v === videos[channel]) setChannel(channel + 1, true); });
  return v;
});
{
  const first = videos[0];
  ARC.progress('clip', 0);
  const mark = () => ARC.progress('clip', 1);
  first.addEventListener('canplay', mark, { once: true });
  first.addEventListener('error', mark, { once: true });
  first.load();
}
/* the rest of the reel buffers once the first clip is in hand */
function warmReel() {
  videos.slice(1).forEach((v) => { v.preload = 'auto'; v.load(); });
}

let channel = 0;
let screenMode = 'off';  // off | boot | play
let paused = false;
let bootStart = 0;
let diceImage = null;
let staticLevel = 0;

function setChannel(i, auto = false) {
  const n = CLIPS.length;
  const next = ((i % n) + n) % n;
  videos[channel].pause();
  channel = next;
  const v = videos[channel];
  v.currentTime = 0;
  if (!paused && screenMode === 'play') v.play().catch(() => {});
  staticLevel = auto ? 0.7 : 1;
  railIdx.textContent = String(channel + 1).padStart(2, '0');
  railName.textContent = CLIPS[channel];
  if (!auto) ARC.blip('move');
}

function togglePause() {
  if (screenMode !== 'play') return;
  paused = !paused;
  const v = videos[channel];
  if (paused) v.pause(); else v.play().catch(() => {});
  ARC.blip(paused ? 'back' : 'press');
}

function drawScreen(now) {
  const x = sctx;
  x.fillStyle = '#000';
  x.fillRect(0, 0, SCR_CW, SCR_CH);
  if (screenMode === 'boot') {
    const t = (now - bootStart) / 1000;
    x.save();
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    if (diceImage) {
      const d = 190 + Math.sin(t * 6) * 6;
      x.translate(SCR_CW / 2, SCR_CH / 2 - 70);
      x.rotate(Math.sin(t * 3) * 0.15);
      x.drawImage(diceImage, -d / 2, -d / 2, d, d);
      x.setTransform(1, 0, 0, 1, 0, 0);
    }
    const word = 'ARCADES';
    const shown = Math.floor(clamp((t - 0.2) / 0.7) * word.length);
    x.fillStyle = '#fff';
    x.font = '56px Press';
    x.fillText(word.slice(0, shown), SCR_CW / 2, SCR_CH / 2 + 95);
    x.font = '18px Press';
    x.fillStyle = 'rgba(255,255,255,.7)';
    if (t > 1.0 && Math.floor(t * 3) % 2 === 0) x.fillText('THE GAME LAUNCHPAD', SCR_CW / 2, SCR_CH / 2 + 160);
    x.restore();
    return;
  }
  if (screenMode !== 'play') return;

  const v = videos[channel];
  if (v.readyState >= 2) x.drawImage(v, 0, 2, SCR_CW, 540);

  /* HUD */
  x.save();
  x.textBaseline = 'top';
  x.font = '26px Press';
  x.fillStyle = '#fff';
  x.shadowColor = 'rgba(0,0,0,.9)';
  x.shadowBlur = 6;
  x.fillText(String(channel + 1).padStart(2, '0'), 34, 30);
  x.fillStyle = 'rgba(255,255,255,.55)';
  x.font = '18px Press';
  x.fillText('/' + String(CLIPS.length).padStart(2, '0'), 92, 36);

  x.textAlign = 'right';
  x.fillStyle = '#fff';
  const blinkOn = Math.floor(now / 500) % 2 === 0;
  x.fillText(paused ? 'II PAUSE' : (blinkOn ? '▶ PLAY' : '  PLAY'), SCR_CW - 34, 36);

  x.textAlign = 'left';
  x.textBaseline = 'bottom';
  x.font = '14px Press';
  x.fillStyle = 'rgba(255,255,255,.8)';
  x.fillText(CLIPS[channel], 34, SCR_CH - 40);

  const p = v.duration ? v.currentTime / v.duration : 0;
  x.fillStyle = 'rgba(255,255,255,.25)';
  x.fillRect(34, SCR_CH - 30, SCR_CW - 68, 4);
  x.fillStyle = '#fff';
  x.fillRect(34, SCR_CH - 30, (SCR_CW - 68) * p, 4);
  x.restore();
}

/* ---------------- interaction ---------------- */
const pointer = new THREE.Vector2(0, 0);
const pointerSmooth = new THREE.Vector2(0, 0);
const ndc = new THREE.Vector2();
const ray = new THREE.Raycaster();
let hovered = null;
let dragging = false, dragMoved = 0, lastX = 0, lastY = 0;
let spinY = 0, spinX = 0, spinVY = 0, spinVX = 0;
let introDone = false;

function pick(e) {
  const r = canvas.getBoundingClientRect();
  ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const hit = ray.intersectObjects(clickable, false)[0];
  return hit ? hit.object : null;
}

function press(obj) {
  if (!obj) return;
  const d = obj.userData;
  if (d.home) {
    tween({
      dur: 0.22,
      update: (t) => { obj.position.copy(d.home).addScaledVector(d.axis, -0.12 * Math.sin(t * Math.PI)); },
      done: () => obj.position.copy(d.home),
    });
  }
  const at = d.centre || new THREE.Vector3(0, dims.scrY, dims.front);
  pressLight.position.set(at.x, at.y, at.z + 1.2);
  pressLight.intensity = 30;
  if (glints.length) {
    const nearest = glints.reduce((a, g) => (g.position.distanceTo(at) < a.position.distanceTo(at) ? g : a));
    nearest.userData.flash = 1;
  }
  bgMat.uniforms.uPulse.value = 1;
  doAction(d.action);
}

function doAction(a) {
  switch (a) {
    case 'prev': setChannel(channel - 1); break;
    case 'next': setChannel(channel + 1); break;
    case 'toggle': togglePause(); break;
    case 'invert': ARC.blip('coin'); ARC.toggleInvert(); break;
    case 'music': ARC.blip('coin'); ARC.toggleMusic(); break;
    case 'home': ARC.blip('back'); window.scrollTo({ top: 0, behavior: 'smooth' }); setChannel(0); break;
    default: break;
  }
}

canvas.addEventListener('pointerdown', (e) => {
  if (!introDone) return;
  dragging = true; dragMoved = 0; lastX = e.clientX; lastY = e.clientY;
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  const r = canvas.getBoundingClientRect();
  pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  if (dragging) {
    const dx = e.clientX - lastX, dy = e.clientY - lastY;
    lastX = e.clientX; lastY = e.clientY;
    dragMoved += Math.abs(dx) + Math.abs(dy);
    if (dragMoved > 4) canvas.classList.add('is-drag');
    spinVY += dx * 0.00042;
    spinVX += dy * 0.0003;
    return;
  }
  if (!introDone) return;
  const h = pick(e);
  if (h !== hovered) {
    hovered = h;
    canvas.style.cursor = h ? 'pointer' : '';
  }
});
function endDrag(e) {
  if (!dragging) return;
  dragging = false;
  canvas.classList.remove('is-drag');
  if (dragMoved < 5) press(pick(e));
}
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);
canvas.addEventListener('pointerleave', () => { pointer.set(0, 0); });

function flashKey(name) {
  const el = document.querySelector(`.keys kbd[data-key="${name}"]`);
  if (!el) return;
  el.classList.add('is-on');
  later(() => el.classList.remove('is-on'), 160);
}
const KEY_TARGET = { prev: 'left', next: 'right', x: 'cross' };
document.querySelectorAll('.keys kbd').forEach((el) => el.addEventListener('click', () => {
  if (!introDone) return;
  flashKey(el.dataset.key);
  press(buttons[KEY_TARGET[el.dataset.key]]);
}));

on(window, 'keydown', (e) => {
  if (!introDone || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.target instanceof Element && e.target.closest('input, textarea, select, [contenteditable]')) return;
  const r = intro.getBoundingClientRect();
  if (r.bottom < window.innerHeight * 0.5) return;
  let k = null;
  if (e.key === 'ArrowLeft') k = 'prev';
  else if (e.key === 'ArrowRight') k = 'next';
  else if (e.key === 'x' || e.key === 'X' || e.key === 'Enter') k = 'x';
  if (!k) return;
  flashKey(k);
  press(buttons[KEY_TARGET[k]]);
  e.preventDefault();
});

/* ---------------- layout ---------------- */
let baseDist = 40, fillDist = 12;
function resize() {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  renderer.setSize(w, h, false);
  composer.setSize(w, h);
  bloom.resolution.set(w, h);
  camera.aspect = w / h;
  const vfov = THREE.MathUtils.degToRad(camera.fov);
  const hfov = 2 * Math.atan(Math.tan(vfov / 2) * camera.aspect);
  const fitW = (dims.w * (camera.aspect < 1 ? 1.08 : 1.45)) / 2 / Math.tan(hfov / 2);
  const fitH = (dims.h * 2.3) / 2 / Math.tan(vfov / 2);
  baseDist = Math.max(fitW, fitH);
  const cover = Math.min((dims.scrH * 0.5) / Math.tan(vfov / 2), (dims.scrW * 0.5) / Math.tan(hfov / 2)) * 0.96;
  fillDist = dims.front + cover;
  camera.updateProjectionMatrix();
  const pr = renderer.getPixelRatio();
  bgMat.uniforms.uRes.value.set(w * pr, h * pr);
  bgMat.uniforms.uCell.value = 14 * pr;
}
on(window, 'resize', resize);

/* ---------------- intro ---------------- */
function playIntro() {
  rig.visible = true;
  const from = { y: -2.5, z: -40, rx: 0.3, ry: -0.45, rz: 0.08 };
  rig.position.set(0, from.y, from.z);
  rig.rotation.set(from.rx, from.ry, from.rz);
  tween({
    dur: 2.4,
    update: (t) => {
      const e = easeOutExpo(t);
      const r = easeInOut(t);
      rig.position.set(0, lerp(from.y, 0, e), lerp(from.z, 0, e));
      rig.rotation.set(lerp(from.rx, 0, r), lerp(from.ry, 0, r), lerp(from.rz, 0, r));
    },
  });
  tween({ dur: 1.8, delay: 0.2, ease: easeInOut, update: (t) => { bgMat.uniforms.uReveal.value = t; } });
  tween({
    dur: 0.5, delay: 1.25,
    update: (t) => { bloom.strength = 0.5 + Math.sin(t * Math.PI) * 1.4; },
    done: () => { bloom.strength = 0.5; },
  });
  later(() => {
    screenMode = 'boot';
    bootStart = performance.now();
    ARC.blip('coin');
    tween({ dur: 0.7, update: (t) => { screenMat.uniforms.uPower.value = t; } });
    glints.forEach((g, i) => later(() => { g.userData.flash = 1; }, i * 90));
  }, 1400);
  later(() => {
    screenMode = 'play';
    staticLevel = 1;
    introDone = true;
    setChannel(0, true);
  }, 3600);
}

/* ---------------- loop ---------------- */
const clock = new THREE.Clock();
let visible = true;
let scrollP = 0;
let scrollS = 0;
const smoother = (x) => x * x * x * (x * (x * 6 - 15) + 10);

function readScroll() {
  const r = intro.getBoundingClientRect();
  const span = r.height - window.innerHeight;
  scrollP = clamp(-r.top / Math.max(1, span));
  visible = r.bottom > 0;
}
on(window, 'scroll', readScroll, { passive: true });

const typeL = document.querySelector('.intro__big--l');
const typeR = document.querySelector('.intro__big--r');

function frame(now) {
  if (dead) return;
  raf = requestAnimationFrame(frame);
  if (!visible) {
    if (screenMode === 'play' && !videos[channel].paused) videos[channel].pause();
    return;
  }
  if (screenMode === 'play' && !paused && videos[channel].paused) videos[channel].play().catch(() => {});

  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.elapsedTime;
  runTweens(now);

  pointerSmooth.lerp(pointer, 1 - Math.pow(0.002, dt));

  /* scroll: dolly into the screen and settle face-on.
     Scroll is damped so wheel steps glide instead of jumping. */
  scrollS += (scrollP - scrollS) * (1 - Math.pow(0.0004, dt));
  if (Math.abs(scrollP - scrollS) < 1e-4) scrollS = scrollP;
  const zoom = smoother(clamp((scrollS - 0.04) / 0.82));
  const settle = 1 - zoom;

  /* the only rotation is the visitor's own drag, which springs back to dead-front */
  spinVY *= 0.9; spinVX *= 0.9;
  spinY += spinVY; spinX += spinVX;
  spinX = clamp(spinX, -0.55, 0.55);
  if (!dragging) {
    spinY += (0 - spinY) * Math.min(1, dt * 3.2);
    spinX += (0 - spinX) * Math.min(1, dt * 3.2);
    if (Math.abs(spinY) < 0.0008) spinY = 0;
    if (Math.abs(spinX) < 0.0008) spinX = 0;
  }
  spin.rotation.y = spinY * settle;
  spin.rotation.x = spinX * settle;

  /* interpolate 1/distance so the PSP grows at an even rate instead of rushing at the end */
  const dist = 1 / lerp(1 / baseDist, 1 / fillDist, zoom);
  camera.position.set(0, lerp(0, dims.scrY, zoom), dist);
  camera.lookAt(0, lerp(0, dims.scrY, zoom), 0);

  cursorLight.position.set(pointerSmooth.x * 14, pointerSmooth.y * 7, 9);
  pressLight.intensity *= Math.pow(0.002, dt);

  /* screen, and the light it throws onto the shell */
  staticLevel = Math.max(0, staticLevel - dt * 3);
  screenMat.uniforms.uStatic.value = staticLevel;
  screenMat.uniforms.uTime.value = t;
  screenMat.uniforms.uGlare.value = 0.75 + spin.rotation.y * 0.9 + pointerSmooth.x * 0.25 + zoom * 2.5;
  spill.position.set(0, dims.scrY, dims.front + 2.2);
  spill.intensity = screenMat.uniforms.uPower.value * (6 + staticLevel * 20);
  drawScreen(now);
  scrTex.needsUpdate = true;

  /* glints */
  for (const g of glints) {
    const u = g.userData;
    u.flash = Math.max(0, u.flash - dt * 2.2);
    const tw = Math.pow(0.5 + 0.5 * Math.sin(t * u.speed + u.phase), 6);
    g.material.opacity = clamp(tw * 0.8 + u.flash) * (introDone ? 1 : 0.6);
    g.scale.setScalar(u.base * (0.7 + tw * 0.5 + u.flash * 0.8));
    g.material.rotation = t * 0.2 + u.phase;
  }

  /* backdrop */
  bgMat.uniforms.uTime.value = t;
  bgMat.uniforms.uMouse.value.set(pointerSmooth.x * 0.5 + 0.5, pointerSmooth.y * 0.5 + 0.5);
  bgMat.uniforms.uPulse.value = Math.max(0, bgMat.uniforms.uPulse.value - dt * 0.8);
  bgMat.uniforms.uFade.value = 1 - zoom;

  /* big type drifts apart as you scroll in */
  if (document.body.classList.contains('is-live')) {
    const k = smoother(clamp(scrollS / 0.6));
    typeL.style.transform = `translate3d(${-k * 60}%, ${-k * 20}%, 0)`;
    typeR.style.transform = `translate3d(${k * 60}%, ${k * 20}%, 0)`;
  }
  canvas.style.opacity = String(1 - clamp((scrollP - 0.86) / 0.14));

  composer.render(dt);
}

/* ---------------- boot ---------------- */
(async function init() {
  ARC.progress('model', 0);
  const fonts = Promise.all([document.fonts.load('40px Press'), document.fonts.load('40px Silk')])
    .catch(() => {})
    .then(() => ARC.progress('fonts', 1));
  const [src] = await Promise.all([loadModel(), fonts, loadImage('/assets/img/dice.png').then((im) => { diceImage = im; })]);
  if (dead) return;
  setupModel(src);
  placeGlints();
  resize();
  readScroll();
  renderer.compile(scene, camera);
  ARC.progress('model', 1);
  raf = requestAnimationFrame(frame);
  warmReel();

  const go = () => playIntro();
  if (ARC.started) go();
  else on(window, 'arcades:start', go, { once: true });
})().catch((err) => {
  console.error('[psp]', err);
  ARC.done();
});

return () => {
  dead = true;
  cancelAnimationFrame(raf);
  offs.forEach((off) => off());
  timers.forEach(clearTimeout);
  videos.forEach((v) => { v.pause(); v.removeAttribute('src'); v.load(); });
  pmrem.dispose();
  renderer.dispose();
  renderer.forceContextLoss();
};
}
