import * as THREE from 'three';
import { CFG, UPGRADES, PLATES, DEFAULT_PLATE, sanitizePlate, customPlatePrice, getBikeDef, getBikeSpecs, getRiderStats } from './config.js';
import { RoadGraph, segDist2 } from './graph.js';
import { World, makeTextSprite } from './world.js';
import { Bike } from './bike.js';
import { Traffic } from './traffic.js';
import { Sfx } from './audio.js';
import { Input } from './input.js';
import { Shift, rm } from './economy.js';
import { UI, tierBadge } from './ui.js';
import { subscribeAuth, signInGoogle, signOutGoogle, loadCloudSave, saveCloudProgress, fetchLeaderboard } from './cloud.js';

const $ = (id) => document.getElementById(id);
const SAVE_KEY = 'grablah-melaka-save-v1';
const SETTINGS_KEY = 'grablah-melaka-settings-v1';

const defaultSave = () => ({
  day: 1, cash: CFG.START_CASH, fuel: CFG.START_FUEL, rating: 0, ratingN: 0, best: 0,
  bike: 'kapchai110', ownedBikes: ['kapchai110'],
  upgrades: { kapchai110: { fuel: 0, speed: 0, handling: 0 } },
  plate: DEFAULT_PLATE, ownedPlates: [DEFAULT_PLATE],
  totalDeliveries: 0, totalKm: 0, totalEarned: 0,
});
const loadSave = () => {
  try {
    const raw = JSON.parse(localStorage.getItem(SAVE_KEY)) || {};
    const s = { ...defaultSave(), ...raw };
    if (!Array.isArray(s.ownedBikes) || !s.ownedBikes.length) s.ownedBikes = ['kapchai110'];
    if (!s.ownedBikes.includes(s.bike)) s.bike = s.ownedBikes[0];
    s.upgrades = { kapchai110: { fuel: 0, speed: 0, handling: 0 }, ...(raw.upgrades || {}) };
    if (!Array.isArray(s.ownedPlates) || !s.ownedPlates.length) s.ownedPlates = [DEFAULT_PLATE];
    if (!s.ownedPlates.includes(s.plate)) s.plate = s.ownedPlates[0];
    return s;
  } catch { return defaultSave(); }
};
const writeSave = (s, syncCloud = true) => {
  localStorage.setItem(SAVE_KEY, JSON.stringify(s));
  if (syncCloud && game.user) {
    saveCloudProgress(game.user, s).catch((e) => console.warn('Cloud sync failed:', e?.message || e));
  }
};
const settings = (() => { try { return { quality: 'high', tilt: false, sound: true, camera: 'dynamic', hornMode: 'push', ...JSON.parse(localStorage.getItem(SETTINGS_KEY)) }; } catch { return { quality: 'high', tilt: false, sound: true, camera: 'dynamic', hornMode: 'push' }; } })();
const saveSettings = () => localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
if (settings.hornMode !== 'push' && settings.hornMode !== 'toggle') settings.hornMode = 'push';
const isTouch = matchMedia('(pointer: coarse)').matches;
if (!localStorage.getItem(SETTINGS_KEY) && isTouch) settings.quality = 'low';
const CAM_MODES = [
  { id: 'dynamic', label: 'Dynamic', short: 'DYN' },
  { id: 'near', label: 'Near', short: 'NEAR' },
  { id: 'far', label: 'Far', short: 'FAR' },
  { id: 'first', label: '1st Person', short: '1ST' },
];
if (!CAM_MODES.some(m => m.id === settings.camera)) settings.camera = 'dynamic';

function show(id) { document.querySelectorAll('.screen').forEach(s => { if (s.id !== 'rotate') s.classList.add('hidden'); }); if (id) $(id).classList.remove('hidden'); }

// ---------------- renderer ----------------
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: !isTouch, powerPreference: 'high-performance' });
renderer.outputColorSpace = THREE.SRGBColorSpace;
const scene = new THREE.Scene();
const SKY = 0x9fd3f0;
scene.background = new THREE.Color(SKY);
scene.fog = new THREE.Fog(SKY, 90, 440);
const camera = new THREE.PerspectiveCamera(65, 1, 0.12, 600);
scene.add(new THREE.HemisphereLight(0xdff3ff, 0x7a6a50, 1.6));
const sun = new THREE.DirectionalLight(0xfff2d6, 1.8); sun.position.set(-0.5, 1, 0.35); scene.add(sun);

function applyQuality() {
  const q = CFG.QUALITY[settings.quality];
  renderer.setPixelRatio(Math.min(devicePixelRatio, q.pr));
  scene.fog.far = q.fog; camera.far = q.fog + 40; camera.updateProjectionMatrix();
  $('btnQuality').textContent = `Graphics: ${settings.quality === 'high' ? 'High' : 'Low (faster)'}`;
}
function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
}
addEventListener('resize', resize);

// ---------------- loading ----------------
async function fetchWithProgress(url, onP) {
  const res = await fetch(url);
  const total = +res.headers.get('content-length') || 1400000;
  if (!res.body || !res.body.getReader) return res.json();
  const reader = res.body.getReader(); const chunks = []; let got = 0;
  for (;;) { const { done, value } = await reader.read(); if (done) break; chunks.push(value); got += value.length; onP(Math.min(1, got / total)); }
  const buf = new Uint8Array(got); let o = 0; for (const c of chunks) { buf.set(c, o); o += c.length; }
  return JSON.parse(new TextDecoder().decode(buf));
}
const setLoad = (f, msg) => { $('loadBar').style.width = (f * 100) + '%'; if (msg) $('loadMsg').textContent = msg; };
const tick = () => new Promise(r => setTimeout(r, 16));

// ---------------- game ----------------
const game = {
  state: 'loading', shift: null, route: null, routeT: 0, shake: 0,
  previewBike: 'kapchai110', garageMode: 'bikes', customPlateDraft: '',
  user: null, popupFallbackUrl: '', lbReturn: 'scrTitle',
  toast: (m, k) => game.ui && game.ui.toast(m, k),
  onOffer: () => { if (navigator.vibrate) navigator.vibrate(30); game.sfx._tone(1046, 0.08, 'sine', 0.12); },
  onNav: () => { game.routeDirty = true; game.markersDirty = true; },
  openMap: () => { if (game.state !== 'play') return; game.state = 'map'; show('scrMap'); game.ui.bigmap(game.bike, game.routePts); },
  onGarageClick,
  onGarageInput,
  signIn: async () => {
    try {
      game.popupFallbackUrl = '';
      await signInGoogle();
    } catch (err) {
      const code = err?.code || '';
      if (['auth/popup-blocked', 'auth/popup-closed-by-user', 'auth/cancelled-popup-request', 'auth/unauthorized-domain'].includes(code) || window.self !== window.top) {
        game.popupFallbackUrl = window.location.href;
        game.ui.authBar(game.user, loadSave(), game.popupFallbackUrl);
      }
      game.toast('Sign-in cancelled or blocked — use "Open in Browser to Sign In" if embedded', 'warn');
    }
  },
  signOut: async () => {
    await signOutGoogle();
    game.toast('Signed out of Google', 'info');
  },
};

function setHorn(on) {
  if (game.bike) game.bike.honking = !!on;
  if (game.sfx) game.sfx.setHorn(!!on);
}

async function boot() {
  resize(); applyQuality();
  setLoad(0.02, 'Downloading Melaka map (OpenStreetMap)…');
  const data = await fetchWithProgress('data/melaka.json', (f) => setLoad(0.05 + f * 0.55));
  game.data = data;
  setLoad(0.62, 'Building road network…'); await tick();
  game.graph = new RoadGraph(data);
  setLoad(0.7, 'Building shophouses & streets…'); await tick();
  game.world = new World(data, scene, game.graph);
  setLoad(0.9, 'Starting engine…'); await tick();
  const initSave = loadSave();
  game.bike = new Bike(scene, game.world, getBikeSpecs(initSave), initSave.plate);
  game.traffic = new Traffic(scene, game.graph);
  game.sfx = new Sfx(); game.sfx.setMuted(!settings.sound);
  game.input = new Input(
    (down) => {
      if (game.state !== 'play') { setHorn(false); return; }
      game.sfx.unlock();
      if (settings.hornMode === 'toggle') {
        if (down) setHorn(!game.bike.honking);
      } else {
        setHorn(down);
      }
    },
    () => {
      if (game.state !== 'play' || !game.shift) return;
      if (game.bike.triggerWheelie(game.shift.fuel > 0)) game.sfx.wheelie();
    },
  );
  game.input.enableTilt(settings.tilt);
  game.ui = new UI(game);
  subscribeAuth(async (user) => {
    game.user = user;
    if (user) {
      game.popupFallbackUrl = '';
      try {
        const cloud = await loadCloudSave(user.uid);
        const local = loadSave();
        if (cloud) {
          const cloudScore = getRiderStats(cloud).score;
          const localScore = getRiderStats(local).score;
          const useCloud = cloudScore > localScore || (cloudScore === localScore && (cloud.day || 1) >= local.day);
          if (useCloud) {
            const merged = { ...defaultSave(), ...cloud };
            writeSave(merged, false);
            game.toast(`☁️ Restored cloud save (Day ${merged.day})`, 'good');
          } else {
            await saveCloudProgress(user, local);
          }
        } else {
          await saveCloudProgress(user, local);
        }
      } catch (err) {
        console.warn('Auth cloud sync error:', err?.message || err);
      }
    }
    if (game.state === 'title') titleScreen();
    else if (game.ui) game.ui.authBar(game.user, loadSave(), game.popupFallbackUrl);
  });
  buildMarkers();
  placeAtSpawn();
  setLoad(1, 'Siap!');
  renderer.compile(scene, camera);
  titleScreen();
  requestAnimationFrame(loop);
}

function placeAtSpawn() {
  const g = game.graph, s = game.data.spawn;
  const a = g.adj[s]; const nb = a.length ? a[0] : s;
  const h = Math.atan2(g.x[nb] - g.x[s], g.z[nb] - g.z[s]);
  game.bike.place(g.x[s], g.z[s], h);
  game.traffic.reset(game.bike.x, game.bike.z);
  snapCamera();
}

// ---------------- markers, route, arrow ----------------
const markerGroup = new THREE.Group(); scene.add(markerGroup);
let arrow, routeMesh;
function beam(color, h = 40, r = 4) {
  const g = new THREE.Group();
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 20, 1, true).translate(0, h / 2, 0),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.32, depthWrite: false, side: THREE.DoubleSide, fog: false }));
  g.add(m);
  const ring = new THREE.Mesh(new THREE.RingGeometry(r * 0.75, r, 28).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, depthWrite: false }));
  ring.position.y = 0.1; ring.renderOrder = -11; g.add(ring);
  return g;
}
function buildMarkers() {
  const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.18, 0.9).translate(0, 0, -0.1), new THREE.MeshBasicMaterial({ color: 0x00e676 }));
  const head = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.75, 4).rotateX(Math.PI / 2).translate(0, 0, 0.7), shaft.material);
  arrow = new THREE.Group(); arrow.add(shaft, head); arrow.scale.setScalar(1.25); scene.add(arrow);
  routeMesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: 0x00e676, transparent: true, opacity: 0.65, depthWrite: false }));
  routeMesh.renderOrder = -13; routeMesh.frustumCulled = false; scene.add(routeMesh);
}
function refreshMarkers() {
  game.markersDirty = false;
  markerGroup.clear();
  const sh = game.shift; if (!sh) return;
  if (sh.fuelNav) {
    const b = beam(0xff3d3d, 50, 6.5);
    b.position.set(sh.fuelNav.x, 0, sh.fuelNav.z);
    const label = makeTextSprite(`⛽ ${sh.fuelNav.name}`, { bg: 'rgba(180,25,25,.88)', scale: 1.5 });
    label.position.y = 14; b.add(label);
    markerGroup.add(b);
  }
  for (const o of sh.active) {
    const t = sh.targetOf(o);
    const b = beam(o.state === 'toPickup' ? 0x00e676 : 0xff9100, 45, CFG.PICKUP_RADIUS * 0.75);
    b.position.set(t.x, 0, t.z);
    const label = makeTextSprite(o.state === 'toPickup' ? `🍽️ ${o.eat.n}` : `🏠 ${o.customer}`, { bg: o.state === 'toPickup' ? 'rgba(0,120,60,.85)' : 'rgba(190,90,0,.85)', scale: 1.4 });
    label.position.y = 10; b.add(label);
    b.userData.o = o;
    markerGroup.add(b);
  }
  for (const o of sh.offers) {
    const b = beam(0xffffff, 18, 2.2); b.position.set(o.eat.x, 0, o.eat.z); b.children[0].material.opacity = 0.18;
    markerGroup.add(b);
  }
}

function recomputeRoute() {
  game.routeDirty = false;
  const sh = game.shift, g = game.graph, bike = game.bike;
  const nt = sh && sh.navTarget();
  if (!nt) { game.routePts = null; routeMesh.visible = false; return; }
  routeMesh.material.color.setHex(nt.isFuel ? 0xff3d3d : 0x00e676);
  const s = g.nearest(bike.x, bike.z);
  const path = g.route(s, nt.node);
  if (!path) { game.routePts = [[bike.x, bike.z], [nt.x, nt.z]]; }
  else game.routePts = [[bike.x, bike.z], ...path.map(i => [g.x[i], g.z[i]])];
  buildRouteMesh();
}
function buildRouteMesh() {
  const pts = game.routePts; if (!pts || pts.length < 2) { routeMesh.visible = false; return; }
  const pos = [], idx = []; const hw = 1.1;
  for (let i = 0; i < pts.length; i++) {
    const [x, z] = pts[i];
    const [px, pz] = pts[Math.max(0, i - 1)], [nx, nz] = pts[Math.min(pts.length - 1, i + 1)];
    let dx = nx - px, dz = nz - pz; const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
    pos.push(x - dz * hw, 0, z + dx * hw, x + dz * hw, 0, z - dx * hw);
    if (i) { const a = 2 * (i - 1); idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  }
  routeMesh.geometry.dispose();
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx);
  routeMesh.geometry = geo; routeMesh.visible = true;
}
function maintainRoute(dt) {
  const pts = game.routePts; const bike = game.bike;
  if (game.routeDirty) { recomputeRoute(); return; }
  if (!pts) return;
  game.routeT -= dt;
  if (game.routeT > 0) return;
  game.routeT = 0.5;
  // trim passed points & detect off-route
  let best = Infinity, bi = 0;
  for (let i = 1; i < Math.min(pts.length, 25); i++) {
    const d = segDist2(bike.x, bike.z, pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]);
    if (d < best) { best = d; bi = i; }
  }
  if (best > 22 * 22) { recomputeRoute(); return; }
  if (bi > 1) pts.splice(1, bi - 1);
  pts[0] = [bike.x, bike.z];
  buildRouteMesh();
}
function lookahead(dist) {
  const pts = game.routePts; if (!pts || pts.length < 2) return null;
  let rem = dist;
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1], [bx, bz] = pts[i];
    const L = Math.hypot(bx - ax, bz - az);
    if (L >= rem) return [ax + (bx - ax) * rem / L, az + (bz - az) * rem / L];
    rem -= L;
  }
  return pts[pts.length - 1];
}

// ---------------- camera ----------------
const camPos = new THREE.Vector3(), camLook = new THREE.Vector3();
let camYaw = 0, camSide = 0;

function applyCameraUI() {
  const m = CAM_MODES.find(x => x.id === settings.camera) || CAM_MODES[0];
  $('vCam').textContent = m.short;
  $('btnCamPause').textContent = `Camera: ${m.label}`;
}

function cycleCamera(announce = true) {
  const idx = CAM_MODES.findIndex(x => x.id === settings.camera);
  const next = CAM_MODES[(idx + 1) % CAM_MODES.length];
  settings.camera = next.id;
  saveSettings();
  applyCameraUI();
  snapCamera();
  if (announce && game.ui && game.state === 'play') game.toast(`🎥 Camera: ${next.label}`, 'info');
}

function snapCamera() { camYaw = game.bike.heading; camSide = 0; camBack = 2.4; camUp = 1.32; updateCamera(1, true); }
let camBack = 2.4, camUp = 1.32;

function updateCamera(dt, snap = false) {
  const b = game.bike;
  const inGarage = game.state === 'garage';
  const inMenu = inGarage || game.state === 'title' || game.state === 'summary' || game.state === 'loading';
  const mode = inMenu ? 'near' : settings.camera;
  const sp = Math.abs(b.speed);

  if (mode === 'first') {
    b.setFirstPerson(true);
    const bfx = Math.sin(b.heading), bfz = Math.cos(b.heading);
    const brx = -bfz, brz = bfx; // screen-right unit vector
    const leanA = b.steerVis * 0.45;
    const eyeH = 1.00;
    const eyeX = b.x - bfx * 0.05 + brx * Math.sin(leanA) * eyeH;
    const eyeY = Math.cos(leanA) * eyeH + b.wheelie * 0.14;
    const eyeZ = b.z - bfz * 0.05 + brz * Math.sin(leanA) * eyeH;
    camPos.set(eyeX, eyeY, eyeZ);
    camYaw = b.heading;
    const lookYaw = b.heading - b.steerVis * 0.11;
    const lfx = Math.sin(lookYaw), lfz = Math.cos(lookYaw);
    camLook.set(eyeX + lfx * 8, eyeY - 0.68 + b.wheelie * 1.1, eyeZ + lfz * 8);
    camera.position.copy(camPos);
    if (game.shake > 0) {
      camera.position.x += (Math.random() - 0.5) * game.shake * 0.45;
      camera.position.y += (Math.random() - 0.5) * game.shake * 0.45;
      game.shake = Math.max(0, game.shake - dt * 3);
    }
    if (!b.onRoad && sp > 3) camera.position.y += Math.sin(performance.now() * 0.035) * 0.035;
    const roll = leanA * 0.65;
    camera.up.set(brx * Math.sin(roll), Math.cos(roll), brz * Math.sin(roll));
    camera.lookAt(camLook);
    if (camera.fov !== 70) {
      camera.fov = 70;
      camera.updateProjectionMatrix();
    }
    return;
  }

  b.setFirstPerson(false);
  if (inGarage) {
    const fx = Math.sin(camYaw), fz = Math.cos(camYaw);
    const rx = -fz, rz = fx;
    const dist = game.garageMode === 'plates' ? 1.75 : 2.15;
    camera.position.set(b.x - fx * dist + rx * 0.52, game.garageMode === 'plates' ? 0.92 : 1.15, b.z - fz * dist + rz * 0.52);
    camera.up.set(0, 1, 0);
    camera.lookAt(b.x + rx * 0.65, 0.56, b.z + rz * 0.65); // frame bike/plate on open left side
    if (camera.fov !== 52) { camera.fov = 52; camera.updateProjectionMatrix(); }
    return;
  }

  let yawRate = 4.5, targetBack = 2.4, targetUp = 1.32, lookAhead = 3.8, lookY = 0.92, fov = 58, targetSide = 0, roll = 0;
  if (mode === 'near') {
    yawRate = 6.0;
    targetBack = 2.4;
    targetUp = 1.32;
    lookAhead = 3.8;
    lookY = 0.92 + b.wheelie * 0.3;
    fov = 58;
  } else if (mode === 'far') {
    yawRate = 4.5;
    targetBack = 5.4;
    targetUp = 2.65;
    lookAhead = 5.5;
    lookY = 1.15;
    fov = 62;
  } else {
    // dynamic: tight & nimble at low speed, zooms out & banks at high speed / boost
    yawRate = 4.2 + Math.min(2.5, sp * 0.1);
    targetBack = 2.4 + sp * 0.1;
    targetUp = 1.32 + sp * 0.045;
    lookAhead = 3.8 + sp * 0.08;
    lookY = 0.92 + sp * 0.008 + b.wheelie * 0.35;
    fov = 58 + Math.min(24, sp * 0.8);
    targetSide = b.steerVis * Math.min(0.65, sp * 0.03);
    roll = b.steerVis * Math.min(0.12, sp * 0.005);
  }

  if (!inMenu || snap) {
    let dy = b.heading - camYaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    camYaw += dy * (snap ? 1 : Math.min(1, dt * (b.speed < -0.5 ? 1 : yawRate)));
  }
  const isDyn = mode === 'dynamic';
  const k = (!isDyn || snap) ? 1 : 1 - Math.exp(-dt * 6);
  camBack += (targetBack - camBack) * k;
  camUp += (targetUp - camUp) * k;
  camSide = isDyn ? camSide + (targetSide - camSide) * (snap ? 1 : Math.min(1, dt * 5)) : 0;
  const fx = Math.sin(camYaw), fz = Math.cos(camYaw);
  const rx = -fz, rz = fx;
  camPos.set(b.x - fx * camBack + rx * camSide, camUp, b.z - fz * camBack + rz * camSide);
  camLook.set(b.x + fx * lookAhead + rx * camSide * 0.6, inMenu ? 0.65 : lookY, b.z + fz * lookAhead + rz * camSide * 0.6);
  if (inMenu) camLook.set(b.x, 0.65, b.z);
  camera.position.copy(camPos);
  if (game.shake > 0) {
    camera.position.x += (Math.random() - 0.5) * game.shake; camera.position.y += (Math.random() - 0.5) * game.shake;
    game.shake = Math.max(0, game.shake - dt * 3);
  }
  if (!b.onRoad && sp > 3) camera.position.y += Math.sin(performance.now() * 0.03) * 0.05;
  if (Math.abs(roll) > 0.001) camera.up.set(rx * Math.sin(roll), Math.cos(roll), rz * Math.sin(roll));
  else camera.up.set(0, 1, 0);
  camera.lookAt(camLook);
  if (!isDyn) {
    if (camera.fov !== fov) { camera.fov = fov; camera.updateProjectionMatrix(); }
  } else if (snap || Math.abs(camera.fov - fov) > 0.1) {
    camera.fov = snap ? fov : camera.fov + (fov - camera.fov) * Math.min(1, dt * 3.5);
    camera.updateProjectionMatrix();
  }
}

// ---------------- screens & garage ----------------
function titleScreen() {
  game.state = 'title';
  setHorn(false);
  $('hud').classList.add('hidden');
  const s = loadSave();
  const sp = getBikeSpecs(s);
  const st = getRiderStats(s);
  game.bike.applySpecs(sp);
  game.bike.setPlate(s.plate);
  game.ui.authBar(game.user, s, game.popupFallbackUrl);
  const exp = CFG.DAILY_EXPENSES_BASE + CFG.DAILY_EXPENSES_STEP * (s.day - 1);
  $('titleInfo').innerHTML = `<div>Day <b>${s.day}</b> · ${tierBadge(st.title.id)} <b>${st.score}</b> pts · Savings <b>${rm(s.cash)}</b> · Bike <b>${sp.name}</b> [<b>${s.plate}</b>] · Fuel <b>${Math.min(sp.tank, s.fuel).toFixed(1)}/${sp.tank.toFixed(1)}L</b> · Rating <b>${(s.ratingN ? s.rating / s.ratingN : 5).toFixed(1)}★</b></div>
    <div>Today's bills at 5pm: <b>${rm(exp)}</b> (rent share, bike loan, makan) + bike repairs</div>
    <div style="opacity:.75">Shift 11:00 – 17:00 in Bandar Melaka (9 min) · Surge 12:00 – 14:00${s.best ? ` · Best savings ${rm(s.best)}` : ''}</div>`;
  show('scrTitle');
}

async function openLeaderboard(from = 'scrTitle') {
  game.lbReturn = from;
  game.state = 'leader';
  const s = loadSave();
  game.ui.leaderboard(null, game.user, s);
  show('scrLeader');
  try {
    const entries = await fetchLeaderboard(25);
    game.ui.leaderboard(entries, game.user, s);
  } catch (err) {
    game.ui.leaderboard([], game.user, s, 'Could not load global leaderboard right now.');
  }
}

function openGarage() {
  game.sfx.unlock();
  const s = loadSave();
  game.previewBike = s.bike;
  game.garageMode = 'bikes';
  game.customPlateDraft = '';
  game.bike.applySpecs(getBikeSpecs(s, s.bike));
  game.bike.setPlate(s.plate);
  game.state = 'garage';
  camYaw = game.bike.heading + 2.3;
  $('hud').classList.add('hidden');
  game.ui.garage(s, s.bike, game.garageMode, game.customPlateDraft);
  show('scrGarage');
}

function onGarageInput(e) {
  if (e.target.id !== 'inpCustomPlate') return;
  const clean = sanitizePlate(e.target.value);
  game.customPlateDraft = clean;
  if (e.target.value !== clean) e.target.value = clean;
  const s = loadSave();
  game.bike.setPlate(clean.length >= 2 ? clean : s.plate);
  const btn = $('btnBuyCustomPlate') || e.target.parentElement.querySelector('button');
  if (btn) {
    const owned = s.ownedPlates || [DEFAULT_PLATE];
    if (clean.length < 2) {
      btn.textContent = 'Type 2–9 chars'; btn.disabled = true; btn.removeAttribute('data-pequip'); btn.removeAttribute('data-pcustom');
    } else if (s.plate === clean) {
      btn.textContent = '✔ Active'; btn.disabled = true; btn.removeAttribute('data-pequip'); btn.removeAttribute('data-pcustom');
    } else if (owned.includes(clean)) {
      btn.textContent = `Equip ${clean}`; btn.disabled = false; btn.dataset.pequip = clean; btn.removeAttribute('data-pcustom');
    } else {
      const cost = customPlatePrice(clean);
      btn.textContent = `Buy · ${rm(cost)}`; btn.disabled = s.cash < cost; btn.dataset.pcustom = '1'; btn.removeAttribute('data-pequip');
    }
  }
  $('garagePreviewHint').textContent = `🪪 Rear 3D Plate Preview: ${clean.length >= 2 ? clean : s.plate}`;
}

function onGarageClick(e) {
  const btn = e.target.closest('button'); if (!btn) return;
  const s = loadSave();
  if (btn.dataset.gmode) {
    game.garageMode = btn.dataset.gmode;
    if (game.garageMode === 'plates') {
      camYaw = game.bike.heading; // rotate behind the bike to show the rear JPJ plate
    } else {
      game.bike.setPlate(s.plate);
      camYaw = game.bike.heading + 2.3;
    }
    game.ui.garage(s, game.previewBike, game.garageMode, game.customPlateDraft);
    return;
  }
  if (btn.dataset.pbuy || btn.dataset.pcustom) {
    const plate = btn.dataset.pcustom ? sanitizePlate(game.customPlateDraft) : btn.dataset.pbuy;
    if (plate.length < 2) return;
    const owned = s.ownedPlates || [DEFAULT_PLATE];
    if (owned.includes(plate)) return;
    const price = btn.dataset.pcustom ? customPlatePrice(plate) : (PLATES.find(x => x.p === plate)?.price ?? 0);
    if (s.cash < price) { game.sfx.bad(); return; }
    s.cash = +(s.cash - price).toFixed(2);
    owned.push(plate);
    s.ownedPlates = owned;
    s.plate = plate;
    writeSave(s);
    game.customPlateDraft = '';
    game.bike.setPlate(plate);
    game.sfx.coin();
    game.ui.garage(s, game.previewBike, game.garageMode, '');
    return;
  }
  if (btn.dataset.pequip) {
    const plate = btn.dataset.pequip;
    if (!(s.ownedPlates || [DEFAULT_PLATE]).includes(plate)) return;
    s.plate = plate;
    writeSave(s);
    game.bike.setPlate(plate);
    game.sfx.pickup();
    game.ui.garage(s, game.previewBike, game.garageMode, game.customPlateDraft);
    return;
  }
  if (btn.dataset.gtab) {
    game.previewBike = btn.dataset.gtab;
    game.bike.applySpecs(getBikeSpecs(s, game.previewBike));
    game.ui.garage(s, game.previewBike, game.garageMode, game.customPlateDraft);
    return;
  }
  if (btn.dataset.gbuy) {
    const id = btn.dataset.gbuy, def = getBikeDef(id);
    if (s.cash < def.price || s.ownedBikes.includes(id)) { game.sfx.bad(); return; }
    s.cash = +(s.cash - def.price).toFixed(2);
    s.ownedBikes.push(id);
    s.upgrades[id] = s.upgrades[id] || { fuel: 0, speed: 0, handling: 0 };
    s.bike = id;
    const sp = getBikeSpecs(s, id);
    s.fuel = Math.min(sp.tank, Math.max(s.fuel, +(sp.tank * 0.75).toFixed(1)));
    writeSave(s);
    game.previewBike = id;
    game.bike.applySpecs(sp);
    game.sfx.coin();
    game.ui.garage(s, id, game.garageMode, game.customPlateDraft);
    return;
  }
  if (btn.dataset.gequip) {
    const id = btn.dataset.gequip;
    if (!s.ownedBikes.includes(id)) return;
    s.bike = id;
    const sp = getBikeSpecs(s, id);
    s.fuel = Math.min(s.fuel, sp.tank);
    writeSave(s);
    game.previewBike = id;
    game.bike.applySpecs(sp);
    game.sfx.pickup();
    game.ui.garage(s, id, game.garageMode, game.customPlateDraft);
    return;
  }
  if (btn.dataset.gupg) {
    const key = btn.dataset.gupg, id = game.previewBike;
    if (!s.ownedBikes.includes(id)) return;
    const u = UPGRADES[key]; if (!u) return;
    s.upgrades[id] = s.upgrades[id] || { fuel: 0, speed: 0, handling: 0 };
    const lv = s.upgrades[id][key] || 0;
    if (lv >= u.costs.length || s.cash < u.costs[lv]) { game.sfx.bad(); return; }
    s.cash = +(s.cash - u.costs[lv]).toFixed(2);
    s.upgrades[id][key] = lv + 1;
    const sp = getBikeSpecs(s, id);
    if (key === 'fuel' && s.bike === id) s.fuel = Math.min(sp.tank, +(s.fuel + 0.8).toFixed(2));
    writeSave(s);
    game.bike.applySpecs(sp);
    game.sfx.coin();
    game.ui.garage(s, id, game.garageMode, game.customPlateDraft);
    return;
  }
  if (btn.dataset.gfuel) {
    const sp = getBikeSpecs(s);
    const need = Math.max(0, sp.tank - s.fuel);
    const litres = Math.min(need, s.cash / CFG.FUEL_PRICE);
    const cost = +(litres * CFG.FUEL_PRICE).toFixed(2);
    if (litres > 0.01) {
      s.fuel = +(s.fuel + litres).toFixed(2);
      s.cash = Math.max(0, +(s.cash - cost).toFixed(2));
      writeSave(s);
      game.sfx.fuel();
      game.ui.garage(s, game.previewBike, game.garageMode, game.customPlateDraft);
    }
  }
}

function startShift() {
  game.sfx.unlock();
  goFullscreen();
  const s = loadSave();
  game.save = s;
  const sp = getBikeSpecs(s);
  game.bike.applySpecs(sp);
  game.bike.setPlate(s.plate);
  setHorn(false);
  game.shift = new Shift(game, s);
  game.routePts = null; routeMesh.visible = false;
  placeAtSpawn();
  refreshMarkers();
  game.ui._lastPhone = '';
  $('hud').classList.remove('hidden');
  show(null);
  game.state = 'play';
  snapCamera();
  game.toast(`Day ${s.day} (${sp.name} · ${s.plate}): Selamat pagi! 📱`, 'info');
}

function endShift() {
  const sh = game.shift;
  const r = sh.summary();
  const s = game.save;
  const bankrupt = r.after < 0;
  game.state = 'summary';
  setHorn(false);
  game.sfx.engine(0, 0, false);
  game.ui.summary(r, bankrupt);
  const totalDeliveries = (s.totalDeliveries || 0) + r.delivered;
  const totalKm = +((s.totalKm || 0) + r.km).toFixed(2);
  const totalEarned = +((s.totalEarned || 0) + Math.max(0, r.fees + r.tips)).toFixed(2);
  if (bankrupt) {
    const best = Math.max(s.best || 0, r.cashOnHand + r.payout);
    writeSave({ ...defaultSave(), best, totalDeliveries, totalKm, totalEarned });
  } else {
    writeSave({
      ...s, day: s.day + 1, cash: r.after, fuel: sh.fuel, rating: sh.rating, ratingN: sh.ratingN,
      best: Math.max(s.best || 0, r.after), totalDeliveries, totalKm, totalEarned,
    });
  }
  show('scrSummary');
}

function goFullscreen() {
  const el = document.documentElement;
  if (isTouch && !document.fullscreenElement && el.requestFullscreen) {
    el.requestFullscreen({ navigationUI: 'hide' }).then(() => screen.orientation?.lock?.('landscape').catch(() => {})).catch(() => {});
  }
}

$('btnStart').onclick = startShift;
$('btnGarage').onclick = openGarage;
$('btnSumGarage').onclick = openGarage;
$('btnLeader').onclick = () => openLeaderboard('scrTitle');
$('btnSumLeader').onclick = () => openLeaderboard('scrSummary');
$('btnLbRefresh').onclick = () => openLeaderboard(game.lbReturn);
$('btnLbClose').onclick = () => {
  if (game.lbReturn === 'scrSummary') { game.state = 'summary'; show('scrSummary'); }
  else titleScreen();
};
$('btnGarDone').onclick = () => titleScreen();
$('btnHow').onclick = () => show('scrHow');
$('btnHowBack').onclick = () => titleScreen();
$('btnNew').onclick = () => { if (confirm('Start a new career? Your savings, bikes and plates will be reset.')) { const b = loadSave().best; writeSave({ ...defaultSave(), best: b }); titleScreen(); } };
$('btnNext').onclick = () => titleScreen();
$('btnPause').onclick = () => { if (game.state === 'play') { game.state = 'pause'; setHorn(false); show('scrPause'); game.sfx.engine(0, 0, false); } };
$('btnResume').onclick = () => { game.state = 'play'; show(null); snapCamera(); };
$('btnQuit').onclick = () => { show(null); endShift(); };
$('btnCam').onclick = () => cycleCamera(true);
$('btnCamPause').onclick = () => cycleCamera(false);
$('btnHornMode').onclick = () => {
  settings.hornMode = settings.hornMode === 'push' ? 'toggle' : 'push';
  saveSettings();
  setHorn(false);
  $('btnHornMode').textContent = `Horn: ${settings.hornMode === 'toggle' ? 'Toggle (On/Off)' : 'Push (Hold)'}`;
};
$('btnQuality').onclick = () => { settings.quality = settings.quality === 'high' ? 'low' : 'high'; saveSettings(); applyQuality(); };
$('btnTilt').onclick = () => { settings.tilt = !settings.tilt; saveSettings(); game.input.enableTilt(settings.tilt); $('btnTilt').textContent = `Tilt steering: ${settings.tilt ? 'On' : 'Off'}`; };
$('btnSound').onclick = () => { settings.sound = !settings.sound; saveSettings(); game.sfx.setMuted(!settings.sound); $('btnSound').textContent = `Sound: ${settings.sound ? 'On' : 'Off'}`; };
$('btnHornMode').textContent = `Horn: ${settings.hornMode === 'toggle' ? 'Toggle (On/Off)' : 'Push (Hold)'}`;
$('btnTilt').textContent = `Tilt steering: ${settings.tilt ? 'On' : 'Off'}`;
$('btnSound').textContent = `Sound: ${settings.sound ? 'On' : 'Off'}`;
applyCameraUI();
$('scrMap').addEventListener('click', () => { if (game.state === 'map') { game.state = 'play'; show(null); } });
document.addEventListener('visibilitychange', () => { if (document.hidden && game.state === 'play') $('btnPause').onclick(); });
$('sFuel').onclick = toggleFuelNav;
$('btnFuelNav').onclick = (e) => { e.stopPropagation(); toggleFuelNav(); };
addEventListener('keydown', (e) => {
  if (game.state !== 'play') return;
  if (e.code === 'KeyF') toggleFuelNav();
  if (e.code === 'KeyC') cycleCamera(true);
});
$('action').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  const sh = game.shift; if (!sh) return;
  if (b.dataset.fuel) {
    const amt = b.dataset.fuel === 'full' ? 999 : +b.dataset.fuel;
    const l = sh.buyFuel(amt);
    if (l > 0) { game.sfx.fuel(); game.toast(`⛽ +${l.toFixed(2)} L for ${rm(l * CFG.FUEL_PRICE)}`, 'info'); }
    else game.toast(sh.fuel >= sh.tank - 0.01 ? 'Tank already full' : 'No cash for fuel!', 'warn');
  }
  if (b.dataset.tow) {
    const st = nearestStation();
    sh.tow();
    game.bike.place(st.x + 3, st.z + 3, game.bike.heading);
    snapCamera(); game.routeDirty = true;
    game.toast(`🚚 Towed to ${st.name}. -${rm(CFG.TOW_COST)}`, 'warn');
  }
  game.ui._act = '';
});

function nearestStation(byRoad = false) {
  const g = game.graph, b = game.bike;
  const sNode = byRoad ? g.nearest(b.x, b.z) : -1;
  let best = null, bd = Infinity;
  for (const s of game.world.stations) {
    let d = Math.hypot(s.x - b.x, s.z - b.z);
    if (byRoad && sNode >= 0) {
      const path = g.route(sNode, s.g);
      if (path) d = g.pathLength(path);
    }
    if (d < bd) { bd = d; best = s; }
  }
  return { ...best, d: bd };
}

function toggleFuelNav() {
  const sh = game.shift; if (!sh || game.state !== 'play') return;
  if (sh.fuelNav) {
    sh.fuelNav = null;
    game.onNav();
    game.ui._lastPhone = '';
    game.toast(sh.nav ? '📍 Resumed order GPS' : '⛽ Petrol station GPS cleared', 'info');
    return;
  }
  const st = nearestStation(true);
  sh.fuelNav = st;
  game.onNav();
  game.ui._lastPhone = '';
  game.sfx.pickup();
  const distTxt = st.d >= 1000 ? (st.d / 1000).toFixed(1) + ' km' : Math.round(st.d) + ' m';
  game.toast(`⛽ Routing to ${st.name} (${distTxt} by road)`, 'info');
}

// ---------------- main loop ----------------
let last = performance.now(), streetT = 0, miniT = 0;
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (game.state === 'play') step(dt);
  else if (game.state === 'title' || game.state === 'summary' || game.state === 'garage') {
    // idle orbit around the 3D bike on menus & garage showcase
    camYaw += dt * (game.state === 'garage' ? 0.55 : 0.25);
    updateCamera(dt);
  }
  renderer.render(scene, camera);
}

function step(dt) {
  const { bike, shift: sh, input, traffic, ui, sfx } = game;
  input.poll();
  bike.hpFactor = 0.65 + 0.35 * sh.hp / 100;
  const travelled = bike.update(dt, input, sh.fuel > 0);
  traffic.update(dt, bike);
  const hit = traffic.collide(bike);
  if (hit && hit.speed > 6) {
    if (bike.wheelieLeft > 0) { bike.wheelieLeft = 0; bike.wheelieCd = CFG.WHEELIE_COOLDOWN; }
    bike.events.push({ type: hit.speed > CFG.CRASH_SPEED ? 'crash' : 'bump', speed: hit.speed, car: true });
  }
  for (const ev of bike.events) {
    if (ev.type === 'crash') {
      const r = sh.crash(ev.speed);
      sfx.crash(ev.speed / 8); game.shake = Math.min(1.2, ev.speed / 15);
      if (navigator.vibrate) navigator.vibrate(120);
      game.toast(`💥 Alamak! ${ev.car ? 'Hit a car' : 'Crashed'} – bike -${Math.round(r.dmg)}%${r.worst ? `, food -${Math.round(r.worst)}%` : ''}`, 'bad');
    } else if (ev.type === 'bump') { sfx.crash(0.3); game.shake = 0.25; }
  }
  bike.events.length = 0;

  sh.update(dt, travelled, input);
  if (game.markersDirty) refreshMarkers();
  maintainRoute(dt);

  // arrow
  const la = lookahead(16);
  const nt = sh.navTarget();
  if (la && nt) {
    arrow.visible = true;
    const fp = settings.camera === 'first';
    const fx = Math.sin(bike.heading), fz = Math.cos(bike.heading);
    const fwd = fp ? 4.8 : 3.2, ay = fp ? 1.85 : 2.9;
    arrow.scale.setScalar(fp ? 0.85 : 1.25);
    arrow.position.set(bike.x + fx * fwd, ay + Math.sin(performance.now() * 0.005) * 0.08, bike.z + fz * fwd);
    arrow.rotation.y = Math.atan2(la[0] - arrow.position.x, la[1] - arrow.position.z);
    const late = !nt.isFuel && sh.nav && sh.time > sh.nav.deadline;
    arrow.children[0].material.color.setHex(late ? 0xff5252 : nt.color);
  } else arrow.visible = false;
  // spin marker rings / bob labels
  for (const m of markerGroup.children) m.rotation.y += dt * 0.8;

  // pickup progress bar
  const waiting = sh.active.find(o => o.state === 'toPickup' && o.wait > 0);
  ui.pickupBar(waiting ? waiting.wait / CFG.WAIT_AT_RESTAURANT : 0);
  if (!waiting) {
    const near = sh.active.find(o => o.dist < CFG.PICKUP_RADIUS * 1.6 && Math.abs(bike.speed) >= CFG.STOP_SPEED);
    if (near && !game._slowHint) { game._slowHint = true; game.toast('🛑 Slow down to hand over the food!', 'warn'); setTimeout(() => game._slowHint = false, 3000); }
  }

  // contextual actions: refuel / tow
  const st = nearestStation();
  if (st.d < 16 && Math.abs(bike.speed) < 2.5) {
    const full = Math.max(0, (sh.tank - sh.fuel) * CFG.FUEL_PRICE);
    ui.action(`<span>⛽ ${st.name} · RON95 ${rm(CFG.FUEL_PRICE)}/L</span>
      <button class="fuelbtn" data-fuel="5">RM5</button><button class="fuelbtn" data-fuel="10">RM10</button>
      <button class="fuelbtn" data-fuel="full">Full ${rm(full)}</button>`);
  } else if (sh.fuel <= 0) {
    ui.action(`<span>⛽ Out of fuel! Nearest station ${Math.round(st.d)}m</span><button data-tow="1">🚚 Tow ${rm(CFG.TOW_COST)}</button>`);
  } else ui.action('');

  sfx.engine(bike.speed, bike.wheelieLeft > 0 ? 1 : input.throttle, sh.fuel > 0, bike.specs.pitch, bike.wheelieLeft > 0);
  updateCamera(dt);
  ui.hud(sh, bike, dt);
  miniT -= dt; if (miniT <= 0) { miniT = 1 / 20; ui.minimap(bike, game.routePts); }
  streetT -= dt; if (streetT <= 0) { streetT = 0.5; ui.street(game.graph.streetAt(bike.x, bike.z)); }

  if (sh.over) endShift();
}

boot().catch((e) => { console.error(e); setLoad(1, 'Failed to load: ' + e.message); });
if ('serviceWorker' in navigator && location.protocol === 'https:' && !window.Capacitor) navigator.serviceWorker.register('sw.js').catch(() => {});
