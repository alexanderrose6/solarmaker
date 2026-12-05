// Solar System Maker: sets up the 3D world, the camera, and the game loop.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import { createStarfield } from './starfield.js';
import { SunView } from './sun.js';
import { PlanetView } from './planet.js';
import { emptySystem, loadSystem, newPlanet, saveSoon, starterSystem, withDefaults } from './state.js';
import { setupUI } from './ui.js';
import { Explorer } from './explore.js';
import { TREASURES, bagValue, treasureInfo } from './treasures.js';

// ---------- Renderer, camera, effects ----------
const pixelRatio = Math.min(window.devicePixelRatio, 2);
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', logarithmicDepthBuffer: true });
renderer.setPixelRatio(pixelRatio);
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
document.getElementById('scene').appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.01, 1e7) // huge range: no size or distance limits;
camera.position.set(0, 75, 150);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.minDistance = 1.5;
controls.maxDistance = 1e6;

const target = new THREE.WebGLRenderTarget(innerWidth * pixelRatio, innerHeight * pixelRatio, {
  type: THREE.HalfFloatType,
  samples: 4,
});
const composer = new EffectComposer(renderer, target);
const renderPass = new RenderPass(scene, camera);
composer.addPass(renderPass);
// Bloom makes very bright things (the star, lava) glow like they would through a camera lens.
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.6, 0.5, 0.92);
composer.addPass(bloom);
composer.addPass(new OutputPass());

const labelRenderer = new CSS2DRenderer();
labelRenderer.setSize(innerWidth, innerHeight);
labelRenderer.domElement.className = 'labels';
document.body.insertBefore(labelRenderer.domElement, document.getElementById('title'));

const starfield = createStarfield(pixelRatio);
scene.add(starfield);

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  composer.setSize(innerWidth, innerHeight);
  labelRenderer.setSize(innerWidth, innerHeight);
  explorer.resize();
});

// ---------- The solar system ----------
const system = loadSystem();
const sunView = new SunView(scene);
const planetViews = new Map();

function minDistance(p) {
  // Keep planets from being swallowed by the star.
  return system.sun.size * 1.6 + p.size * (p.rings ? 2.5 : 1.3) + 3;
}

let listTimer;
function refreshListSoon() {
  clearTimeout(listTimer);
  listTimer = setTimeout(() => ui?.renderList(), 50);
}

function addView(p) {
  const view = new PlanetView(scene, p);
  view.setOrbitRadius(Math.max(p.distance, minDistance(p)));
  view.labelEl.addEventListener('click', () => select({ kind: 'planet', id: p.id }));
  view.onLook = refreshListSoon; // new paint job: update its picture in the list
  planetViews.set(p.id, view);
  return view;
}

function buildAll() {
  for (const v of planetViews.values()) v.dispose();
  planetViews.clear();
  sunView.apply(system.sun);
  for (const p of system.planets) addView(p);
}
sunView.labelEl.addEventListener('click', () => select({ kind: 'sun' }));
buildAll();

// ---------- Selecting and flying the camera ----------
let selected = null;
let focus = null;          // what the camera follows
let tween = null;          // an in-progress camera glide
const lastFocusPos = new THREE.Vector3();

function focusPosition(sel, out) {
  if (sel?.kind === 'planet') {
    const v = planetViews.get(sel.id);
    if (v) return out.copy(v.anchor.position);
  }
  return out.set(0, 0, 0);
}

const hasRings = (sel) => !!system.planets.find((p) => p.id === sel.id)?.rings;

function glideTo(sel, distance, minElevation = 0.2) {
  focus = sel;
  let dir;
  if (sel?.kind === 'planet') {
    // Arrive on the sunny side at a three-quarter angle, so the planet is lit, not a dark silhouette.
    const pos = focusPosition(sel, new THREE.Vector3());
    const toSun = pos.clone().negate().setY(0).normalize();
    const side = new THREE.Vector3(0, 1, 0).cross(toSun);
    dir = toSun.multiplyScalar(0.8).add(side.multiplyScalar(0.65)).add(new THREE.Vector3(0, hasRings(sel) ? 0.75 : 0.35, 0));
  } else {
    dir = camera.position.clone().sub(controls.target);
  }
  dir.normalize();
  dir.y = Math.max(dir.y, minElevation);
  dir.normalize();
  tween = {
    t: 0,
    duration: 1.6,
    fromTarget: controls.target.clone(),
    fromCam: camera.position.clone(),
    offset: dir.multiplyScalar(distance),
  };
  controls.enabled = false;
}

function focusOn(sel) {
  if (sel.kind === 'sun') return glideTo(sel, system.sun.size * 6);
  const v = planetViews.get(sel.id);
  // Frame the planet (and its rings), not every moon: with lots of moons it would shrink to a dot.
  if (v) glideTo(sel, v.data.size * (v.data.rings ? 7.5 : 4.5) + 2, 0.15);
}

function viewWhole() {
  const far = system.planets.reduce((m, p) => Math.max(m, planetViews.get(p.id)?.radius ?? 0), system.sun.size * 4);
  glideTo(null, far * 2.1 + 20, 0.45);
}

function highlight() {
  sunView.setSelected(selected?.kind === 'sun');
  for (const [id, v] of planetViews) v.setSelected(selected?.kind === 'planet' && selected.id === id);
}

function select(sel, fly = true) {
  selected = sel;
  highlight();
  ui.showEditor(sel);
  if (fly && sel) focusOn(sel);
}

const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const tmp = new THREE.Vector3();

function updateCamera(dt) {
  focusPosition(focus, tmp);
  if (tween) {
    tween.t = Math.min(1, tween.t + dt / tween.duration);
    const e = ease(tween.t);
    controls.target.lerpVectors(tween.fromTarget, tmp, e);
    camera.position.lerpVectors(tween.fromCam, tmp.clone().add(tween.offset), e);
    if (tween.t >= 1) { tween = null; controls.enabled = true; }
    lastFocusPos.copy(tmp);
  } else if (focus) {
    // Ride along with the planet as it orbits.
    const delta = tmp.clone().sub(lastFocusPos);
    camera.position.add(delta);
    controls.target.add(delta);
    lastFocusPos.copy(tmp);
  }
}

// Click a planet (or close to one; small faraway planets are hard to hit exactly).
const raycaster = new THREE.Raycaster();
let downAt = null;
renderer.domElement.addEventListener('pointerdown', (e) => { downAt = explorer.active ? null : [e.clientX, e.clientY]; });
renderer.domElement.addEventListener('pointerup', (e) => {
  // While exploring, clicks are for looking around: never pick a planet in the hidden space view.
  const start = downAt;
  downAt = null;
  if (explorer.active || tween || !start || Math.hypot(e.clientX - start[0], e.clientY - start[1]) > 5) return;
  const ndc = new THREE.Vector2((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  const pickables = [sunView.mesh];
  for (const v of planetViews.values()) v.anchor.traverse((o) => { if (o.userData.pick) pickables.push(o); });
  const hit = raycaster.intersectObjects(pickables, false)[0];
  if (hit) return select(hit.object.userData.pick);

  // Tiny faraway planets: a near miss still counts, but only a very near one (no surprise trips).
  let best = null, bestD = 12;
  for (const [id, v] of planetViews) {
    const s = v.anchor.position.clone().project(camera);
    if (s.z > 1) continue;
    const d = Math.hypot(((s.x + 1) / 2) * innerWidth - e.clientX, ((1 - s.y) / 2) * innerHeight - e.clientY);
    if (d < bestD) { bestD = d; best = id; }
  }
  if (best) select({ kind: 'planet', id: best });
});

// ---------- Time ----------
let paused = false;
let speed = 1;
addEventListener('keydown', (e) => {
  if (explorer.active) return; // in explore mode Space means jump
  if (e.code === 'Space' && !['INPUT', 'TEXTAREA', 'BUTTON'].includes(document.activeElement?.tagName)) {
    e.preventDefault();
    document.getElementById('pauseBtn').click();
  }
});

// ---------- UI hooks ----------
function save() { saveSoon(system); }

function refreshDistances() {
  for (const p of system.planets) planetViews.get(p.id)?.setOrbitRadius(Math.max(p.distance, minDistance(p)));
}

const ui = setupUI(system, {
  changed: save,
  planetThumb: (id) => planetViews.get(id)?.thumb,
  select: (sel) => select(sel),
  focus: (sel) => focusOn(sel),
  deselect: () => select(null, false),
  sunChanged: () => { sunView.apply(system.sun); refreshDistances(); save(); },
  planetChanged: (p) => {
    const v = planetViews.get(p.id);
    v.apply();
    v.setOrbitRadius(Math.max(p.distance, minDistance(p)));
    save();
  },
  addPlanet: (surprise) => {
    const p = newPlanet(system, surprise);
    system.planets.push(p);
    addView(p);
    save();
    select({ kind: 'planet', id: p.id });
  },
  deletePlanet: (id) => {
    planetViews.get(id)?.dispose();
    planetViews.delete(id);
    system.planets = system.planets.filter((p) => p.id !== id);
    save();
    select(null, false);
    viewWhole();
  },
  reset: (kind) => replaceSystem(kind === 'empty' ? emptySystem() : starterSystem()),
  load: (data) => replaceSystem(data),
  togglePause: () => (paused = !paused),
  setSpeed: (s) => { speed = s; },
  viewWhole: () => viewWhole(),
  explore: (id) => explore(id),
});

// Swap in a whole new solar system (start over, or open from a file).
function replaceSystem(data) {
  for (const key of Object.keys(system)) delete system[key];
  Object.assign(system, data);
  system.planets.forEach(withDefaults);
  buildAll();
  ui.reload();
  select(null, false);
  viewWhole();
  save();
}

// ---------- Explore mode (walk on a planet) ----------
const explorer = new Explorer(renderer, pixelRatio);
const fade = document.getElementById('fade');
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function explore(id) {
  const p = system.planets.find((x) => x.id === id);
  const v = planetViews.get(id);
  if (!p || !v || explorer.active) return;
  // A quick fade in the planet's own color (never a black screen) while the ground is built.
  fade.style.background = `radial-gradient(circle, ${p.color}, #0b0f18 140%)`;
  document.getElementById('fadeText').textContent = `Landing on ${p.name}…`;
  document.activeElement?.blur?.(); // so Space/arrow keys can't press a hidden button
  fade.classList.add('on');
  await wait(350);
  await nextFrame();
  const fact = explorer.enter(p, system.sun, v.radius, v.textures?.clouds);
  document.getElementById('exploreName').textContent = p.name;
  document.getElementById('exploreFact').textContent = fact;
  showBag();
  renderPass.scene = explorer.scene;
  renderPass.camera = explorer.camera;
  controls.enabled = false; // dragging to look must not also turn the hidden space camera
  document.body.classList.add('exploring');
  document.getElementById('exploreHud').hidden = false;
  await nextFrame();
  fade.classList.remove('on');
}

explorer.onExit = () => {
  controls.enabled = !tween;
  renderPass.scene = scene;
  renderPass.camera = camera;
  document.body.classList.remove('exploring');
  document.getElementById('exploreHud').hidden = true;
};
// ---------- Treasure you collect while exploring (kept with the solar system) ----------
function showBag() {
  const hud = document.getElementById('treasureHud');
  const bag = system.bag ?? {};
  const have = TREASURES.filter((t) => bag[t.id] > 0);
  const left = explorer.treasures?.length ?? 0;
  hud.hidden = !have.length && !left;
  hud.replaceChildren(
    Object.assign(document.createElement('div'), { className: 'bag-title', textContent: `Your treasure: ${bagValue(bag)} coins` }),
    ...have.map((t) => Object.assign(document.createElement('div'), { className: 'bag-row', innerHTML: `<i style="background:${t.color}"></i>${t.label} <b>${bag[t.id]}</b>` })),
    Object.assign(document.createElement('div'), { className: 'bag-left', textContent: left ? `${left} still hidden on this planet` : 'You found them all here!' }),
  );
}
let toastTimer;
explorer.onCollect = (kind) => {
  const t = treasureInfo(kind);
  system.bag ??= {};
  system.bag[kind] = (system.bag[kind] ?? 0) + 1;
  save();
  showBag();
  const toast = document.getElementById('toast');
  toast.innerHTML = `<b>+1 ${t.one ?? t.label}</b> (worth ${t.value} coin${t.value > 1 ? 's' : ''})<br><span>${t.fact}</span>`;
  toast.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('on'), 3800);
};
document.getElementById('backToSpace').addEventListener('click', () => explorer.exit());

// ---------- Game loop ----------
const clock = new THREE.Clock();

function paintOneSurface() {
  // Painting a planet takes a moment, so do one per frame instead of freezing the game.
  const now = performance.now();
  for (const v of planetViews.values()) {
    if (v.texDirtyAt && now - v.texDirtyAt > 120) { v.regenTextures(); return; }
  }
}

// Keep the thing you're looking at centered in the open space between the side panels.
let lastShift = null;
function updateViewOffset() {
  const side = document.getElementById('sidebar').getBoundingClientRect();
  const editor = document.getElementById('editor');
  const left = side.right;
  const right = editor.hidden ? innerWidth : editor.getBoundingClientRect().left;
  const shift = Math.round((left + right) / 2 - innerWidth / 2);
  const key = `${shift}:${innerWidth}:${innerHeight}`;
  if (key === lastShift) return;
  lastShift = key;
  camera.setViewOffset(innerWidth, innerHeight, -shift, 0, innerWidth, innerHeight);
}

function animate() {
  requestAnimationFrame(animate);
  updateViewOffset();
  const dt = Math.min(clock.getDelta(), 0.05);
  if (explorer.active) {
    explorer.update(dt);
    composer.render();
    return;
  }
  const simDt = paused ? 0 : dt * speed;

  sunView.update(dt * 0.6 + simDt * 0.4);
  for (const v of planetViews.values()) v.update(simDt);
  paintOneSurface();
  updateCamera(dt);
  controls.update();
  starfield.position.copy(camera.position);

  composer.render();
  labelRenderer.render(scene, camera);
}

// Start with a nice angled view of everything.
camera.position.set(0, 70, 150);
viewWhole();
animate();

// Handy for testing in the browser console.
window.__game = { system, planetViews, camera, controls, select, explore, explorer };
