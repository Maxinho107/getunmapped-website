// Interaktives 3D-Ortsbuch (Beispiel Quedlinburg). Alles lokal: kein Fremdserver, keine Cookies.
import * as THREE from 'three';
import {OrbitControls} from './lib/controls/OrbitControls.js';

const LEAVES = 18, NPAGES = 37, NS = 18;
const host = document.getElementById('b3-canvas');
const ladeEl = document.getElementById('b3-laden');
const seiteEl = document.getElementById('b3-seite');
const url = n => 'seiten/s' + String(n).padStart(2, '0') + '.jpg';

let renderer;
try {
  renderer = new THREE.WebGLRenderer({antialias: true});
} catch (e) {
  ladeEl.textContent = 'Dein Browser kann die 3D-Ansicht leider nicht zeigen.';
  throw e;
}
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
host.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color('#2a1f16');
const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 60);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true; controls.dampingFactor = 0.08;
controls.minDistance = 0.9; controls.maxDistance = 10;
controls.maxPolarAngle = Math.PI / 2 - 0.04;
controls.enablePan = false;

scene.add(new THREE.HemisphereLight('#ffe9cf', '#3b2a1c', 0.9));
const sun = new THREE.DirectionalLight('#fff0d8', 2.4);
sun.position.set(-3.5, 6, 3); sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
Object.assign(sun.shadow.camera, {left: -3, right: 3, top: 3, bottom: -3, near: 1, far: 20});
sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02;
scene.add(sun);
const warm = new THREE.PointLight('#ffcf9a', 6, 9); warm.position.set(2, 3, -1); scene.add(warm);

const loader = new THREE.TextureLoader();
const tex = {};      // Seite -> {front, back}
function seite(n) {
  if (tex[n]) return tex[n];
  const t = tex[n] = {front: null, back: null, onload: []};
  loader.load(url(n), img => {
    img.colorSpace = THREE.SRGBColorSpace; img.anisotropy = 8;
    const b = img.clone(); b.wrapS = THREE.RepeatWrapping; b.repeat.x = -1; b.offset.x = 1; b.needsUpdate = true;
    t.front = img; t.back = b; t.onload.forEach(f => f());
  });
  return t;
}
const holz = loader.load('holz.jpg', t => { t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2.2, 2.2); });
const table = new THREE.Mesh(new THREE.PlaneGeometry(16, 16), new THREE.MeshStandardMaterial({map: holz, roughness: 0.55, metalness: 0.05}));
table.rotation.x = -Math.PI / 2; table.position.y = -0.014; table.receiveShadow = true; scene.add(table);

// Einband
const cover = new THREE.MeshStandardMaterial({color: '#1b2a4a', roughness: 0.7});
const rechts = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.014, 1.02), cover); rechts.position.set(0.5, -0.006, 0);
const links = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.014, 1.02), cover); links.position.set(-0.5, -0.006, 0);
[rechts, links].forEach(m => { m.castShadow = m.receiveShadow = true; scene.add(m); });
const base = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshStandardMaterial({color: '#e9e0cf', roughness: 0.8}));
base.rotation.x = -Math.PI / 2; base.position.set(0.5, 0.004, 0); scene.add(base);
seite(NPAGES - 1).onload.push(() => { base.material.map = tex[NPAGES - 1].front; base.material.color.set('#fff'); base.material.needsUpdate = true; });
// Seite 38 = Rückseite (Logo); als Fläche rechts, wenn alles umgeblättert ist, kommt sie über Blatt 18 (Seiten 35/36).

function leafGeometry(theta, bend) {
  const pos = new Float32Array((NS + 1) * 6), uv = new Float32Array((NS + 1) * 4), idx = [];
  let x = 0, y = 0;
  for (let j = 0; j <= NS; j++) {
    const s = j / NS;
    if (j > 0) { const phi = theta - bend * Math.sin(theta) * (j - 0.5) / NS; x += Math.cos(phi) / NS; y += Math.sin(phi) / NS; }
    for (let r = 0; r < 2; r++) { const i = j * 2 + r; pos.set([x, y, r === 0 ? -0.5 : 0.5], i * 3); uv.set([s, r === 0 ? 1 : 0], i * 2); }
    if (j < NS) { const a = j * 2; idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}
const paper = '#e9e0cf';
const leaves = [];
for (let k = 0; k < LEAVES; k++) {
  const g = new THREE.Group();
  const fm = new THREE.MeshStandardMaterial({color: paper, roughness: 0.8, side: THREE.FrontSide});
  const bm = new THREE.MeshStandardMaterial({color: paper, roughness: 0.8, side: THREE.BackSide});
  const mf = new THREE.Mesh(new THREE.BufferGeometry(), fm), mb = new THREE.Mesh(new THREE.BufferGeometry(), bm);
  [mf, mb].forEach(m => { m.castShadow = m.receiveShadow = true; g.add(m); });
  scene.add(g);
  const L = {k, g, mf, mb, p: 0, target: 0, theta: -1, lf: false, lb: false};
  leaves.push(L);
}
function giveTextures(L) {
  const t1 = seite(2 * L.k + 1), t2 = seite(2 * L.k + 2);
  if (t1.front && !L.lf) { L.mf.material.map = t1.front; L.mf.material.color.set('#fff'); L.mf.material.needsUpdate = true; L.lf = true; }
  if (t2.back && !L.lb) { L.mb.material.map = t2.back; L.mb.material.color.set('#fff'); L.mb.material.needsUpdate = true; L.lb = true; }
}
const ease = t => 0.5 - 0.5 * Math.cos(Math.PI * t);
function updateLeaf(L) {
  const theta = ease(L.p) * Math.PI;
  if (Math.abs(theta - L.theta) > 1e-4) {
    L.theta = theta;
    const geo = leafGeometry(theta, 0.9);
    L.mf.geometry.dispose(); L.mb.geometry.dispose();
    L.mf.geometry = geo; L.mb.geometry = geo;
    const lift = theta < Math.PI / 2 ? (LEAVES - L.k) * 0.0022 : L.k * 0.0022 + 0.002;
    L.g.position.y = lift + 0.004;
  }
  if (!L.lf || !L.lb) giveTextures(L);
}

// Zustand: n = Anzahl umgeblätterter Blätter (0 = geschlossen, 18 = alles)
let n = 0;
function setN(v) {
  n = Math.max(0, Math.min(LEAVES, v));
  leaves.forEach(L => L.target = L.k < n ? 1 : 0);
  // Nachbarseiten vorladen
  for (let p = 2 * n - 1; p <= 2 * n + 4; p++) if (p >= 1 && p <= NPAGES) seite(p);
  beschriften();
}
function beschriften() {
  if (n === 0) seiteEl.textContent = 'Einband';
  else seiteEl.textContent = 'Seite ' + (2 * n) + '–' + (2 * n + 1) + ' von ' + NPAGES;
}
const speed = L => 1 / 0.9; // Sekunden pro Umblättern
let lastFlip = 0;
function flip(d) { setN(n + d); lastFlip = performance.now(); }
document.getElementById('b3-weiter').onclick = () => flip(1);
document.getElementById('b3-zurueck').onclick = () => flip(-1);
host.addEventListener('keydown', e => { if (e.key === 'ArrowRight') { flip(1); e.preventDefault(); } if (e.key === 'ArrowLeft') { flip(-1); e.preventDefault(); } });
window.addEventListener('keydown', e => { if (document.activeElement === document.body || host.contains(document.activeElement)) { if (e.key === 'ArrowRight') flip(1); if (e.key === 'ArrowLeft') flip(-1); } });

// Tippen auf rechte/linke Hälfte
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
let down = null;
renderer.domElement.addEventListener('pointerdown', e => { down = {x: e.clientX, y: e.clientY, t: performance.now()}; stopFlug(); });
renderer.domElement.addEventListener('pointerup', e => {
  if (!down) return;
  const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y), dt = performance.now() - down.t; down = null;
  if (moved > 6 || dt > 500) return;
  const r = renderer.domElement.getBoundingClientRect();
  ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const pt = new THREE.Vector3();
  if (!ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.02), pt)) return;
  if (Math.abs(pt.z) > 0.6 || pt.x < -1.1 || pt.x > 1.1) return;
  if (pt.x > 0 && n < LEAVES) flip(1); else if (pt.x < 0 && n > 0) flip(-1);
});

// Kamera: sanft zum Ziel (Buch mittig, geschlossen nach rechts verschoben)
const want = {tx: 0.5};
let flug = false, flugT = 0;
function stopFlug() { if (flug) { flug = false; document.getElementById('b3-flug').textContent = 'Rundflug starten'; } }
document.getElementById('b3-flug').onclick = () => {
  if (flug) { stopFlug(); return; }
  flug = true; flugT = 0; document.getElementById('b3-flug').textContent = 'Rundflug stoppen';
  if (n === 0) flip(1);
};
let oben = false;
document.getElementById('b3-ansicht').onclick = e => {
  stopFlug(); oben = !oben; e.target.textContent = oben ? 'Schräg' : 'Von oben';
  const sph = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
  const to = oben ? 0.18 : 0.78;
  const from = sph.phi, t0 = performance.now();
  (function step() {
    const u = Math.min(1, (performance.now() - t0) / 700);
    sph.phi = from + (to - from) * ease(u);
    camera.position.copy(controls.target).add(new THREE.Vector3().setFromSpherical(sph));
    if (u < 1) requestAnimationFrame(step);
  })();
};

function resize() {
  const w = host.clientWidth, h = host.clientHeight;
  renderer.setSize(w, h, false); renderer.domElement.style.width = '100%'; renderer.domElement.style.height = '100%';
  camera.aspect = w / h;
  // schmale Bildschirme: weiter weg, damit das aufgeschlagene Buch (2 Seiten breit) passt
  controls.userData = {fitD: 1.2 / (Math.tan(19 * Math.PI / 180) * Math.min(camera.aspect, 1.45))};
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(host);
camera.position.set(0.5, 1.0, 0.75); controls.target.set(0.5, 0, 0);
resize();
let zoomFaktor = 0.78; // geschlossen näher, aufgeschlagen weiter
function setzeAbstand(f) { const d = camera.position.clone().sub(controls.target); d.multiplyScalar(f / d.length()); camera.position.copy(controls.target).add(d); }
setzeAbstand(controls.userData.fitD * zoomFaktor);
setN(0);
[1, 2, 3, 4, 5].forEach(seite);
let ersteFertig = false;

let last = performance.now();
function loop(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  leaves.forEach(L => {
    if (L.p !== L.target) { L.p += Math.sign(L.target - L.p) * Math.min(Math.abs(L.target - L.p), dt * speed()); }
    updateLeaf(L);
  });
  rechts.visible = true; links.visible = leaves[0].p > 0.001;
  // Zielpunkt der Kamera folgt dem Buch
  const tx = n === 0 ? 0.5 * (1 - ease(leaves[0].p)) : 0;
  const dx = tx - controls.target.x;
  controls.target.x += dx * Math.min(1, dt * 6); camera.position.x += dx * Math.min(1, dt * 6);
  const zielF = n === 0 ? 0.78 : 1;
  if (Math.abs(zielF - zoomFaktor) > 0.002) { const neu = zoomFaktor + (zielF - zoomFaktor) * Math.min(1, dt * 3); const d = camera.position.clone().sub(controls.target); camera.position.copy(controls.target).add(d.multiplyScalar(neu / zoomFaktor)); zoomFaktor = neu; }
  if (flug) {
    flugT += dt;
    controls.autoRotate = true; controls.autoRotateSpeed = 3;
    if (performance.now() - lastFlip > 1800 && n < LEAVES) flip(1);
    if (n >= LEAVES && performance.now() - lastFlip > 2500) { setN(0); stopFlug(); }
  } else controls.autoRotate = false;
  controls.update();
  renderer.render(scene, camera);
  if (!ersteFertig && tex[1].front) { ersteFertig = true; ladeEl.classList.add('weg'); let i = 6; (function nach() { if (i <= NPAGES) { const t = seite(i++); const f = () => setTimeout(nach, 60); t.front ? f() : t.onload.push(f); } })(); }
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
