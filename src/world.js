// Builds the 3D Melaka world from OSM-derived data: ground layers, roads,
// buildings, trees, landmarks, fuel stations + a collision grid.
import * as THREE from 'three';
import { CFG, FUEL_BRANDS } from './config.js';

const LAYER = { ground: -20, sea: -19, island: -18, park: -17, water: -16, road: -15, mark: -14, route: -13, shadow: -12 };

function flatMat(color, order, opts = {}) {
  const m = new THREE.MeshBasicMaterial({ color, depthWrite: false, ...opts });
  m.userData.order = order;
  return m;
}

function polyMesh(flat, y, mat) {
  const pts = [];
  for (let i = 0; i < flat.length; i += 2) pts.push(new THREE.Vector2(flat[i], flat[i + 1]));
  if (pts.length > 2 && pts[0].equals(pts[pts.length - 1])) pts.pop();
  if (pts.length < 3) return null;
  const tris = THREE.ShapeUtils.triangulateShape(pts, []);
  const pos = new Float32Array(pts.length * 3);
  pts.forEach((p, i) => { pos[i * 3] = p.x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = p.y; });
  const idx = [];
  for (const t of tris) idx.push(t[0], t[1], t[2]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(idx);
  const m = new THREE.Mesh(g, mat);
  m.renderOrder = mat.userData.order;
  m.frustumCulled = false;
  return m;
}

function hash01(n) { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); }

function makeWallTexture() {
  const c = document.createElement('canvas'); c.width = 128; c.height = 128;
  const g = c.getContext('2d');
  // subtle plaster gradient + cornice bands
  const plaster = g.createLinearGradient(0, 0, 0, 128);
  plaster.addColorStop(0, '#f7f5f0'); plaster.addColorStop(1, '#eae6dd');
  g.fillStyle = plaster; g.fillRect(0, 0, 128, 128);
  g.fillStyle = '#c4bfb4'; g.fillRect(0, 116, 128, 12);
  g.fillStyle = '#dcd7cc'; g.fillRect(0, 0, 128, 6);
  // recessed window frame + lintel & moulded sill
  g.fillStyle = '#d4cfc4'; g.fillRect(22, 22, 84, 72);
  g.fillStyle = '#43525e'; g.fillRect(26, 28, 76, 62);
  // sky reflection gradient on window panes
  const glass = g.createLinearGradient(0, 28, 0, 90);
  glass.addColorStop(0, '#96b4c8'); glass.addColorStop(0.55, '#5c7487'); glass.addColorStop(1, '#3b4c59');
  g.fillStyle = glass;
  g.fillRect(30, 32, 32, 54); g.fillRect(66, 32, 32, 54);
  // heritage shutter louvers on side trims + cross mullions
  g.fillStyle = 'rgba(255,255,255,0.22)';
  g.fillRect(30, 56, 32, 3); g.fillRect(66, 56, 32, 3);
  g.fillStyle = '#dedad0';
  g.fillRect(18, 18, 92, 6); // top lintel
  g.fillRect(16, 90, 96, 8); // bottom sill
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function makeTextSprite(text, { color = '#fff', bg = 'rgba(0,0,0,0.55)', size = 40, scale = 1 } = {}) {
  const c = document.createElement('canvas');
  const g = c.getContext('2d');
  g.font = `bold ${size}px sans-serif`;
  const w = Math.ceil(g.measureText(text).width) + 30;
  c.width = w; c.height = size + 22;
  g.font = `bold ${size}px sans-serif`;
  g.fillStyle = bg;
  const r = 14;
  g.beginPath(); g.roundRect(0, 0, c.width, c.height, r); g.fill();
  g.fillStyle = color; g.textBaseline = 'middle';
  g.fillText(text, 15, c.height / 2 + 2);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: true, fog: false, transparent: true }));
  const h = 2.4 * scale;
  s.scale.set(h * c.width / c.height, h, 1);
  return s;
}

export class World {
  constructor(data, scene, graph) {
    this.data = data; this.scene = scene; this.graph = graph;
    const [x0, z0, x1, z1] = data.bounds;
    this.x0 = x0; this.z0 = z0; this.x1 = x1; this.z1 = z1;
    this.heritage = { x: graph.x[data.spawn], z: graph.z[data.spawn] };
    this.root = new THREE.Group();
    scene.add(this.root);
    this._ground();
    this._roads();
    this._buildings();
    this._grid();
    this._trees();
    this._fuel();
    this._landmarks();
    this.minimap = this._minimapCanvas();
  }

  _ground() {
    const d = this.data;
    const g = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000).rotateX(-Math.PI / 2), flatMat(0xb9c08e, LAYER.ground));
    g.renderOrder = LAYER.ground; this.root.add(g);
    const seaMat = flatMat(0x2f7fc1, LAYER.sea);
    for (const s of d.sea) { const m = polyMesh(s, 0, seaMat); if (m) this.root.add(m); }
    // open sea beyond the southern coast + strait
    const far = new THREE.Mesh(new THREE.PlaneGeometry(9000, 3000).rotateX(-Math.PI / 2), seaMat);
    far.position.set(0, 0, this.z1 + 2600); far.renderOrder = LAYER.sea; this.root.add(far);
    const islMat = flatMat(0xc9c79a, LAYER.island);
    for (const s of d.islands) { const m = polyMesh(s, 0, islMat); if (m) this.root.add(m); }
    const parkMat = flatMat(0x7fb35a, LAYER.park);
    for (const s of d.parks) { const m = polyMesh(s, 0, parkMat); if (m) this.root.add(m); }
    const waterMat = flatMat(0x3a86b8, LAYER.water);
    for (const s of d.water) { const m = polyMesh(s, 0, waterMat); if (m) this.root.add(m); }
  }

  _roads() {
    const pos = [], col = [], idx = [];
    const mpos = [], midx = [];
    const C = {
      trunk: [0.23, 0.24, 0.26], primary: [0.25, 0.26, 0.28], secondary: [0.27, 0.28, 0.30],
      tertiary: [0.29, 0.30, 0.32], service: [0.36, 0.36, 0.37], pedestrian: [0.62, 0.36, 0.30],
      living_street: [0.55, 0.42, 0.36],
    };
    const def = [0.31, 0.32, 0.34];
    const quad = (P, I, a, b, c, d) => { const o = P.length / 3; P.push(...a, ...b, ...c, ...d); I.push(o, o + 1, o + 2, o, o + 2, o + 3); };
    // sort so that big roads are drawn last (on top)
    const order = (t) => ({ service: 0, pedestrian: 1, living_street: 1, residential: 2, unclassified: 2 }[t] ?? 3);
    const roads = [...this.data.roads].sort((a, b) => order(a.t) - order(b.t));
    for (const r of roads) {
      const p = r.p, n = p.length / 2;
      if (n < 2) continue;
      const hw = r.w / 2;
      const c = C[r.t] || def;
      const base = pos.length / 3;
      for (let i = 0; i < n; i++) {
        const x = p[2 * i], z = p[2 * i + 1];
        let dx = 0, dz = 0;
        if (i > 0) { const ax = x - p[2 * i - 2], az = z - p[2 * i - 1], L = Math.hypot(ax, az) || 1; dx += ax / L; dz += az / L; }
        if (i < n - 1) { const ax = p[2 * i + 2] - x, az = p[2 * i + 3] - z, L = Math.hypot(ax, az) || 1; dx += ax / L; dz += az / L; }
        const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
        // miter scale
        let s = 1;
        if (i > 0 && i < n - 1) {
          const ax = x - p[2 * i - 2], az = z - p[2 * i - 1], La = Math.hypot(ax, az) || 1;
          const cos = (ax / La) * dx + (az / La) * dz;
          s = Math.min(2.0, 1 / Math.max(0.35, cos));
        }
        const nx = -dz * hw * s, nz = dx * hw * s;
        pos.push(x + nx, 0, z + nz, x - nx, 0, z - nz);
        col.push(...c, ...c);
      }
      for (let i = 0; i < n - 1; i++) { const a = base + 2 * i; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
      // round caps at ends so junctions don't show gaps
      for (const e of [0, n - 1]) {
        const cx = p[2 * e], cz = p[2 * e + 1], o = pos.length / 3;
        pos.push(cx, 0, cz); col.push(...c);
        for (let k = 0; k <= 10; k++) { const a = (k / 10) * Math.PI * 2; pos.push(cx + Math.cos(a) * hw, 0, cz + Math.sin(a) * hw); col.push(...c); }
        for (let k = 0; k < 10; k++) idx.push(o, o + 1 + k, o + 2 + k);
      }
      // dashed centre line on bigger roads
      if (r.w >= 9) {
        let carry = 0;
        for (let i = 0; i < n - 1; i++) {
          const ax = p[2 * i], az = p[2 * i + 1], bx = p[2 * i + 2], bz = p[2 * i + 3];
          const L = Math.hypot(bx - ax, bz - az); if (L < 0.01) continue;
          const ux = (bx - ax) / L, uz = (bz - az) / L, wx = -uz * 0.14, wz = ux * 0.14;
          let t = carry;
          for (; t + 3 < L; t += 9) {
            const sx = ax + ux * t, sz = az + uz * t, ex = sx + ux * 3, ez = sz + uz * 3;
            quad(mpos, midx, [sx + wx, 0, sz + wz], [ex + wx, 0, ez + wz], [ex - wx, 0, ez - wz], [sx - wx, 0, sz - wz]);
          }
          carry = Math.max(0, t - L);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    const m = new THREE.Mesh(g, flatMat(0xffffff, LAYER.road, { vertexColors: true }));
    m.renderOrder = LAYER.road; m.frustumCulled = false; this.root.add(m);
    const mg = new THREE.BufferGeometry();
    mg.setAttribute('position', new THREE.Float32BufferAttribute(mpos, 3));
    mg.setIndex(midx);
    const mm = new THREE.Mesh(mg, flatMat(0xf2f2e6, LAYER.mark));
    mm.renderOrder = LAYER.mark; mm.frustumCulled = false; this.root.add(mm);
  }

  _buildings() {
    const pos = [], nor = [], uv = [], col = [], idx = [];
    const hx = this.heritage.x, hz = this.heritage.z;
    const heritagePal = [0xb5452f, 0xa8402c, 0xe7c66b, 0x9fcfb5, 0xe9a6a0, 0x8fb8d8, 0xf1e3c6, 0xd98c5f];
    const cityPal = [0xe8e4da, 0xd6d2c8, 0xc8ccd0, 0xf0e6cf, 0xdcc9a6, 0xb9c4cc, 0xe5d3c0, 0xcfd8c4];
    const tmp = new THREE.Color();
    this.data.buildings.forEach((b, bi) => {
      const p = b.p, n = p.length / 2, h = b.h;
      let cx = 0, cz = 0; for (let i = 0; i < n; i++) { cx += p[2 * i]; cz += p[2 * i + 1]; } cx /= n; cz /= n;
      const dH = Math.hypot(cx - hx, cz - hz);
      const pal = dH < 420 ? heritagePal : cityPal;
      tmp.setHex(pal[Math.floor(hash01(bi) * pal.length)]);
      const wr = tmp.r, wg = tmp.g, wb = tmp.b;
      // walls
      let u = 0;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const ax = p[2 * i], az = p[2 * i + 1], bx = p[2 * j], bz = p[2 * j + 1];
        const L = Math.hypot(bx - ax, bz - az); if (L < 0.05) continue;
        // outward normal: polygon CCW in (x,z) with z down => normal (dz,-dx) points outward
        let nx = (bz - az) / L, nz = -(bx - ax) / L;
        const o = pos.length / 3;
        pos.push(ax, 0, az, bx, 0, bz, bx, h, bz, ax, h, az);
        for (let k = 0; k < 4; k++) { nor.push(nx, 0, nz); col.push(wr, wg, wb); }
        const u2 = u + L / 4.2, v = h / 3.4;
        uv.push(u, 0, u2, 0, u2, v, u, v);
        u = u2;
        idx.push(o, o + 2, o + 1, o, o + 3, o + 2, o, o + 1, o + 2, o, o + 2, o + 3); // double sided cheaply
      }
      // roof
      const pts = []; for (let i = 0; i < n; i++) pts.push(new THREE.Vector2(p[2 * i], p[2 * i + 1]));
      const tris = THREE.ShapeUtils.triangulateShape(pts, []);
      const o = pos.length / 3;
      const rf = dH < 420 && hash01(bi + 7) > 0.35 ? [0.62, 0.30, 0.22] : [wr * 0.78, wg * 0.78, wb * 0.78];
      for (let i = 0; i < n; i++) { pos.push(p[2 * i], h, p[2 * i + 1]); nor.push(0, 1, 0); uv.push(0.02, 0.02); col.push(...rf); }
      for (const t of tris) idx.push(o + t[0], o + t[2], o + t[1], o + t[0], o + t[1], o + t[2]);
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, map: makeWallTexture() });
    const m = new THREE.Mesh(g, mat);
    m.frustumCulled = false;
    this.root.add(m);
  }

  // ---- collision grid: 0 ground, 1 blocked, 2 road ----
  _grid() {
    const C = CFG.GRID_CELL;
    const W = Math.ceil((this.x1 - this.x0) / C), H = Math.ceil((this.z1 - this.z0) / C);
    this.gw = W; this.gh = H;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const g = cv.getContext('2d', { willReadFrequently: true });
    const x0 = this.x0, z0 = this.z0;
    const path = (flat) => {
      g.beginPath();
      for (let i = 0; i < flat.length; i += 2) {
        const X = (flat[i] - x0) / C, Y = (flat[i + 1] - z0) / C;
        i ? g.lineTo(X, Y) : g.moveTo(X, Y);
      }
    };
    const d = this.data;
    const roadsPass = (color, shrink) => {
      g.strokeStyle = color; g.lineCap = 'round'; g.lineJoin = 'round';
      for (const r of d.roads) { g.lineWidth = Math.max(1, (r.w - shrink + 3.5) / C); path(r.p); g.stroke(); }
    };
    // pass 1: blocked mask
    g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#fff';
    for (const s of d.sea) { path(s); g.fill(); }
    g.fillStyle = '#000';
    for (const s of d.islands) { path(s); g.fill(); }
    g.fillStyle = '#fff';
    for (const s of d.water) { path(s); g.fill(); }
    roadsPass('#000', 0);
    g.fillStyle = '#fff';
    for (const b of d.buildings) { path(b.p); g.closePath(); g.fill(); }
    // keep fuel stations open
    g.fillStyle = '#000';
    for (const f of d.fuels) { g.beginPath(); g.arc((f.x - x0) / C, (f.z - z0) / C, 9 / C, 0, Math.PI * 2); g.fill(); }
    const blocked = g.getImageData(0, 0, W, H).data;
    // pass 2: road mask
    g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
    roadsPass('#fff', -1.5);
    for (const f of d.fuels) { g.fillStyle = '#fff'; g.beginPath(); g.arc((f.x - x0) / C, (f.z - z0) / C, 9 / C, 0, Math.PI * 2); g.fill(); }
    const road = g.getImageData(0, 0, W, H).data;
    const grid = new Uint8Array(W * H);
    for (let i = 0; i < W * H; i++) {
      const b = blocked[i * 4] > 127, r = road[i * 4] > 127;
      grid[i] = b ? 1 : r ? 2 : 0;
    }
    this.grid = grid;
    cv.width = cv.height = 1;
  }

  cellAt(x, z) {
    const C = CFG.GRID_CELL;
    const gx = Math.floor((x - this.x0) / C), gz = Math.floor((z - this.z0) / C);
    if (gx < 0 || gz < 0 || gx >= this.gw || gz >= this.gh) return 1;
    return this.grid[gz * this.gw + gx];
  }
  blocked(x, z) { return this.cellAt(x, z) === 1; }

  findFree(x, z) {
    if (!this.blocked(x, z)) return [x, z];
    for (let r = 1; r < 60; r++) {
      for (let k = 0; k < 16; k++) {
        const a = (k / 16) * Math.PI * 2, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
        if (this.cellAt(px, pz) === 2) return [px, pz];
      }
    }
    return [x, z];
  }

  _trees() {
    const N = 900;
    const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.18, 0.25, 3, 5).translate(0, 1.5, 0),
      new THREE.MeshLambertMaterial({ color: 0x6b4f33 }), N);
    const crown = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1.9, 0).translate(0, 4.0, 0),
      new THREE.MeshLambertMaterial({ color: 0xffffff }), N);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
    const c = new THREE.Color();
    let k = 0, tries = 0;
    const roads = this.data.roads.filter(r => r.w >= 7);
    const C = CFG.GRID_CELL;
    while (k < N && tries < N * 12) {
      tries++;
      const r = roads[Math.floor(hash01(tries * 3.1) * roads.length)];
      const i = Math.floor(hash01(tries * 1.7) * (r.p.length / 2 - 1));
      const ax = r.p[2 * i], az = r.p[2 * i + 1], bx = r.p[2 * i + 2], bz = r.p[2 * i + 3];
      const L = Math.hypot(bx - ax, bz - az); if (L < 4) continue;
      const t = hash01(tries * 5.3), side = hash01(tries * 9.1) > 0.5 ? 1 : -1;
      const off = r.w / 2 + 2.2;
      const x = ax + (bx - ax) * t + (-(bz - az) / L) * off * side;
      const z = az + (bz - az) * t + ((bx - ax) / L) * off * side;
      if (this.cellAt(x, z) !== 0) continue;
      if (this.cellAt(x + 2, z) === 1 || this.cellAt(x - 2, z) === 1 || this.cellAt(x, z + 2) === 1 || this.cellAt(x, z - 2) === 1) continue;
      const sc = 0.8 + hash01(tries) * 0.6;
      p.set(x, 0, z); s.set(sc, sc, sc); q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), hash01(tries * 2.2) * 6.28);
      m.compose(p, q, s);
      trunk.setMatrixAt(k, m); crown.setMatrixAt(k, m);
      c.setHSL(0.25 + hash01(tries * 4.4) * 0.08, 0.45, 0.28 + hash01(tries * 6.6) * 0.1);
      crown.setColorAt(k, c);
      // trunk blocks the bike
      const gx = Math.floor((x - this.x0) / C), gz = Math.floor((z - this.z0) / C);
      this.grid[gz * this.gw + gx] = 1;
      k++;
    }
    trunk.count = crown.count = k;
    trunk.frustumCulled = crown.frustumCulled = false;
    this.root.add(trunk, crown);
  }

  _fuel() {
    this.stations = [];
    for (const f of this.data.fuels) {
      const b = FUEL_BRANDS[f.n] || { n: 'Stesen Minyak', c: 0x888888 };
      const grp = new THREE.Group();
      const canopy = new THREE.Mesh(new THREE.BoxGeometry(14, 0.9, 10), new THREE.MeshLambertMaterial({ color: 0xf4f4f4 }));
      canopy.position.y = 5.2; grp.add(canopy);
      const band = new THREE.Mesh(new THREE.BoxGeometry(14.2, 0.45, 10.2), new THREE.MeshLambertMaterial({ color: b.c }));
      band.position.y = 5.2; grp.add(band);
      for (const [px, pz] of [[-5, -3.5], [5, -3.5], [-5, 3.5], [5, 3.5]]) {
        const pil = new THREE.Mesh(new THREE.BoxGeometry(0.4, 5, 0.4), new THREE.MeshLambertMaterial({ color: 0xdddddd }));
        pil.position.set(px, 2.5, pz); grp.add(pil);
      }
      for (const px of [-2.2, 2.2]) {
        const pump = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.6, 0.6), new THREE.MeshLambertMaterial({ color: b.c }));
        pump.position.set(px, 0.8, 0); grp.add(pump);
      }
      const label = makeTextSprite('⛽ ' + b.n, { bg: 'rgba(0,0,0,0.6)', scale: 1.3 });
      label.position.y = 8.2; grp.add(label);
      grp.position.set(f.x, 0, f.z);
      this.root.add(grp);
      this.stations.push({ x: f.x, z: f.z, name: b.n, g: f.g });
    }
  }

  _landmarks() {
    const key = {
      'Stadthuys': 'Stadthuys', 'Menara Taming Sari': 'Menara Taming Sari', 'Santiago Bastion Ruins': 'A Famosa',
      'Jambatan Tan Kim Seng': 'Jambatan Tan Kim Seng', 'Replika Flor de la Mar': 'Flor de la Mar',
      'Malacca Water Wheel': 'Kincir Air', 'Muzium Istana Kesultanan Melayu Melaka': 'Istana Kesultanan',
      'Proclamation of Independence Memorial': 'Memorial Pengisytiharan', 'Little India, Malacca': 'Little India',
      'Cheng Ho Cultural Museum': 'Cheng Ho Museum', 'Jalan Hang Jebat': 'Jonker Walk', 'Pahlawan Walk': 'Dataran Pahlawan',
      'Muzium Tentera Laut Diraja Malaysia': 'Muzium TLDM',
    };
    this.sights = [];
    for (const s of this.data.sights) {
      const label = key[s.n]; if (!label) continue;
      const sp = makeTextSprite('📍 ' + label, { bg: 'rgba(120,20,20,0.7)', scale: 1.6 });
      sp.position.set(s.x, 24, s.z); this.root.add(sp);
      this.sights.push({ ...s, label });
      if (s.n === 'Menara Taming Sari') {
        const t = new THREE.Group();
        const shaft = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.8, 80, 10), new THREE.MeshLambertMaterial({ color: 0xd8dde2 }));
        shaft.position.y = 40; t.add(shaft);
        const cab = new THREE.Mesh(new THREE.CylinderGeometry(5.5, 5.5, 4, 14), new THREE.MeshLambertMaterial({ color: 0x3d7bbf }));
        cab.position.y = 52; t.add(cab);
        t.position.set(s.x, 0, s.z); this.root.add(t);
        sp.position.y = 86;
      }
      if (s.n === 'Replika Flor de la Mar') {
        const ship = new THREE.Group();
        const hull = new THREE.Mesh(new THREE.BoxGeometry(8, 6, 28), new THREE.MeshLambertMaterial({ color: 0x5a3a22 }));
        hull.position.y = 3; ship.add(hull);
        for (const z of [-7, 2, 9]) {
          const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 20), new THREE.MeshLambertMaterial({ color: 0x3a2a1a }));
          mast.position.set(0, 14, z); ship.add(mast);
          const sail = new THREE.Mesh(new THREE.BoxGeometry(9, 7, 0.2), new THREE.MeshLambertMaterial({ color: 0xf0ead6 }));
          sail.position.set(0, 15, z); ship.add(sail);
        }
        ship.position.set(s.x, 0, s.z); this.root.add(ship);
      }
    }
  }

  _minimapCanvas() {
    const S = 0.3; // px per metre
    const W = Math.ceil((this.x1 - this.x0) * S), H = Math.ceil((this.z1 - this.z0) * S);
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d');
    const path = (flat) => { g.beginPath(); for (let i = 0; i < flat.length; i += 2) { const X = (flat[i] - this.x0) * S, Y = (flat[i + 1] - this.z0) * S; i ? g.lineTo(X, Y) : g.moveTo(X, Y); } };
    g.fillStyle = '#c9cfa4'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#4b90c8';
    for (const s of this.data.sea) { path(s); g.fill(); }
    g.fillStyle = '#c9cfa4';
    for (const s of this.data.islands) { path(s); g.fill(); }
    g.fillStyle = '#4b90c8';
    for (const s of this.data.water) { path(s); g.fill(); }
    g.fillStyle = '#d9b9a6';
    for (const b of this.data.buildings) { path(b.p); g.fill(); }
    g.strokeStyle = '#ffffff'; g.lineCap = 'round'; g.lineJoin = 'round';
    for (const r of this.data.roads) { g.lineWidth = Math.max(1, r.w * S * 1.4); path(r.p); g.stroke(); }
    return { canvas: c, scale: S, x0: this.x0, z0: this.z0 };
  }
}

export { LAYER };
