// Road graph built from OpenStreetMap ways: nearest-node lookup, A* routing,
// and street-name lookup for the HUD.

class MinHeap {
  constructor() { this.k = []; this.v = []; }
  get size() { return this.k.length; }
  push(key, val) {
    const k = this.k, v = this.v;
    let i = k.length; k.push(key); v.push(val);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (k[p] <= key) break;
      k[i] = k[p]; v[i] = v[p]; i = p;
    }
    k[i] = key; v[i] = val;
  }
  pop() {
    const k = this.k, v = this.v;
    const top = v[0];
    const lk = k.pop(), lv = v.pop();
    if (k.length) {
      let i = 0; const n = k.length;
      while (true) {
        let c = 2 * i + 1;
        if (c >= n) break;
        if (c + 1 < n && k[c + 1] < k[c]) c++;
        if (k[c] >= lk) break;
        k[i] = k[c]; v[i] = v[c]; i = c;
      }
      k[i] = lk; v[i] = lv;
    }
    return top;
  }
}

export class RoadGraph {
  constructor(data) {
    this.x = new Float32Array(data.nodes.length / 2);
    this.z = new Float32Array(data.nodes.length / 2);
    for (let i = 0; i < this.x.length; i++) { this.x[i] = data.nodes[2 * i]; this.z[i] = data.nodes[2 * i + 1]; }
    this.n = this.x.length;
    this.main = Uint8Array.from(data.main);
    const adj = Array.from({ length: this.n }, () => []);
    const e = data.edges;
    for (let i = 0; i < e.length; i += 3) {
      const a = e[i], b = e[i + 1], major = e[i + 2];
      adj[a].push(b, major); adj[b].push(a, major);
    }
    this.adj = adj;
    // major (car) nodes for traffic
    this.majorNodes = [];
    for (let i = 0; i < this.n; i++) {
      if (!this.main[i]) continue;
      const a = adj[i]; let m = 0;
      for (let j = 1; j < a.length; j += 2) m += a[j];
      if (m > 0) this.majorNodes.push(i);
    }
    // spatial hash for main nodes
    this.cell = 40;
    this.hash = new Map();
    for (let i = 0; i < this.n; i++) {
      if (!this.main[i]) continue;
      const key = this._key(Math.floor(this.x[i] / this.cell), Math.floor(this.z[i] / this.cell));
      let l = this.hash.get(key); if (!l) this.hash.set(key, (l = [])); l.push(i);
    }
    this._buildNames(data.roads);
    this.gScore = new Float32Array(this.n);
    this.came = new Int32Array(this.n);
    this.stamp = new Uint32Array(this.n);
    this.closed = new Uint32Array(this.n);
    this.run = 1;
  }
  _key(cx, cz) { return (cx + 1000) * 4096 + (cz + 1000); }

  nearest(x, z, maxR = 6) {
    const cx = Math.floor(x / this.cell), cz = Math.floor(z / this.cell);
    let best = -1, bd = Infinity;
    for (let r = 0; r <= maxR; r++) {
      for (let gx = cx - r; gx <= cx + r; gx++) for (let gz = cz - r; gz <= cz + r; gz++) {
        if (Math.max(Math.abs(gx - cx), Math.abs(gz - cz)) !== r) continue;
        const l = this.hash.get(this._key(gx, gz)); if (!l) continue;
        for (const i of l) {
          const d = (this.x[i] - x) ** 2 + (this.z[i] - z) ** 2;
          if (d < bd) { bd = d; best = i; }
        }
      }
      if (best >= 0 && r >= 1) break;
    }
    return best;
  }

  dist(a, b) { return Math.hypot(this.x[a] - this.x[b], this.z[a] - this.z[b]); }

  // A* returning node list from s to t (inclusive) or null
  route(s, t) {
    if (s < 0 || t < 0) return null;
    if (s === t) return [s];
    const run = ++this.run;
    const { x, z, gScore, came, stamp, closed, adj } = this;
    const heap = new MinHeap();
    stamp[s] = run; gScore[s] = 0; came[s] = -1;
    const tx = x[t], tz = z[t];
    heap.push(Math.hypot(x[s] - tx, z[s] - tz) * 0.85, s);
    let iter = 0;
    while (heap.size) {
      const u = heap.pop();
      if (closed[u] === run) continue;
      closed[u] = run;
      if (u === t) break;
      if (++iter > 60000) return null;
      const a = adj[u], gu = gScore[u];
      for (let j = 0; j < a.length; j += 2) {
        const v = a[j];
        if (closed[v] === run) continue;
        const w = Math.hypot(x[u] - x[v], z[u] - z[v]) * (a[j + 1] ? 0.85 : 1.0);
        const g = gu + w;
        if (stamp[v] !== run || g < gScore[v]) {
          stamp[v] = run; gScore[v] = g; came[v] = u;
          heap.push(g + Math.hypot(x[v] - tx, z[v] - tz) * 0.85, v);
        }
      }
    }
    if (closed[t] !== run) return null;
    const path = [];
    for (let u = t; u !== -1; u = came[u]) path.push(u);
    return path.reverse();
  }

  pathLength(path) {
    let L = 0;
    for (let i = 1; i < path.length; i++) L += this.dist(path[i - 1], path[i]);
    return L;
  }

  // ---- street names (segment hash) ----
  _buildNames(roads) {
    this.segs = []; // [x1,z1,x2,z2,nameIdx,width]
    this.names = [];
    this.roadType = [];
    const nameIdx = new Map();
    this.segHash = new Map();
    const C = 30;
    for (const r of roads) {
      let ni = -1;
      if (r.n) { if (!nameIdx.has(r.n)) { nameIdx.set(r.n, this.names.length); this.names.push(r.n); } ni = nameIdx.get(r.n); }
      const p = r.p;
      for (let i = 0; i + 3 < p.length; i += 2) {
        const id = this.segs.length;
        this.segs.push([p[i], p[i + 1], p[i + 2], p[i + 3], ni, r.w]);
        const cx = Math.floor((p[i] + p[i + 2]) / 2 / C), cz = Math.floor((p[i + 1] + p[i + 3]) / 2 / C);
        const k = this._key(cx, cz);
        let l = this.segHash.get(k); if (!l) this.segHash.set(k, (l = [])); l.push(id);
      }
    }
    this.segC = C;
  }

  streetAt(x, z) {
    const C = this.segC, cx = Math.floor(x / C), cz = Math.floor(z / C);
    let best = null, bd = 30 * 30;
    for (let gx = cx - 2; gx <= cx + 2; gx++) for (let gz = cz - 2; gz <= cz + 2; gz++) {
      const l = this.segHash.get(this._key(gx, gz)); if (!l) continue;
      for (const id of l) {
        const s = this.segs[id];
        const d = segDist2(x, z, s[0], s[1], s[2], s[3]);
        if (d < bd && s[4] >= 0) { bd = d; best = s; }
      }
    }
    return best ? this.names[best[4]] : '';
  }
}

export function segDist2(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az;
  const L = dx * dx + dz * dz;
  let t = L > 0 ? ((px - ax) * dx + (pz - az) * dz) / L : 0;
  t = Math.max(0, Math.min(1, t));
  const qx = ax + dx * t - px, qz = az + dz * t - pz;
  return qx * qx + qz * qz;
}
