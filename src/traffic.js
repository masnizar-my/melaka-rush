// Traffic AI: sculpted sedans keeping LEFT (Malaysia), yielding earlier when honked.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CFG } from './config.js';

const COLORS = [0xf5f7fa, 0xcfd4d9, 0x22262b, 0xb71c1c, 0x1565c0, 0x78909c, 0xf9a825, 0x2e7d32, 0xe65100, 0x5e35b1];

function tint(geo, hex) {
  const g = geo.toNonIndexed();
  const n = g.attributes.position.count;
  const col = new Float32Array(n * 3);
  const c = new THREE.Color(hex);
  for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

function buildCarGeometries() {
  // Painted body: lower chassis, sloped hood, roof cap & rear trunk deck
  const lower = new THREE.BoxGeometry(1.82, 0.56, 4.16).translate(0, 0.62, 0);
  const hood = new THREE.BoxGeometry(1.74, 0.16, 1.15);
  hood.rotateX(0.11); hood.translate(0, 0.92, 1.38);
  const roof = new THREE.BoxGeometry(1.44, 0.10, 1.55).translate(0, 1.58, -0.18);
  const trunk = new THREE.BoxGeometry(1.72, 0.15, 0.78);
  trunk.rotateX(-0.08); trunk.translate(0, 0.93, -1.62);
  const bodyGeo = mergeGeometries([lower, hood, roof, trunk]);

  // Trim & details (vertex-colored single instanced mesh: glass, 4 wheels + rims, bumpers, lights)
  const parts = [];
  // sloped dark glass greenhouse (tapered 4-sided cylinder)
  const glass = new THREE.CylinderGeometry(1.06, 1.32, 0.62, 4).rotateY(Math.PI / 4);
  glass.scale(0.95, 1, 1.35); glass.translate(0, 1.24, -0.16);
  parts.push(tint(glass, 0x1e2c36));
  // front & rear bumpers + front grille
  parts.push(tint(new THREE.BoxGeometry(1.86, 0.24, 0.18).translate(0, 0.44, 2.05), 0x1f2326));
  parts.push(tint(new THREE.BoxGeometry(1.86, 0.26, 0.18).translate(0, 0.45, -2.05), 0x1f2326));
  parts.push(tint(new THREE.BoxGeometry(1.05, 0.20, 0.08).translate(0, 0.66, 2.07), 0x15181a));
  // headlights & rear taillights + Malaysian number plate plaques
  for (const s of [-1, 1]) {
    parts.push(tint(new THREE.BoxGeometry(0.34, 0.15, 0.08).translate(s * 0.66, 0.74, 2.07), 0xfff8dc));
    parts.push(tint(new THREE.BoxGeometry(0.38, 0.16, 0.08).translate(s * 0.64, 0.78, -2.07), 0xe53935));
  }
  parts.push(tint(new THREE.BoxGeometry(0.46, 0.13, 0.05).translate(0, 0.48, -2.13), 0x111111));
  // 4 rounded tyres + alloy hubcaps
  for (const sx of [-0.88, 0.88]) {
    for (const sz of [-1.26, 1.28]) {
      parts.push(tint(new THREE.CylinderGeometry(0.34, 0.34, 0.22, 12).rotateZ(Math.PI / 2).translate(sx, 0.34, sz), 0x151617));
      parts.push(tint(new THREE.CylinderGeometry(0.20, 0.20, 0.235, 8).rotateZ(Math.PI / 2).translate(sx, 0.34, sz), 0xb0bec5));
    }
  }
  const trimGeo = mergeGeometries(parts);
  return { bodyGeo, trimGeo };
}

export class Traffic {
  constructor(scene, graph) {
    this.graph = graph;
    const N = CFG.TRAFFIC_CARS;
    const { bodyGeo, trimGeo } = buildCarGeometries();
    this.body = new THREE.InstancedMesh(bodyGeo,
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.32, metalness: 0.16 }), N);
    this.cabin = new THREE.InstancedMesh(trimGeo,
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.15 }), N);
    this.body.frustumCulled = this.cabin.frustumCulled = false;
    scene.add(this.body, this.cabin);
    this.cars = [];
    const c = new THREE.Color();
    for (let i = 0; i < N; i++) {
      c.setHex(COLORS[i % COLORS.length]);
      this.body.setColorAt(i, c);
      this.cars.push({ a: 0, b: 0, t: 0, len: 1, speed: 0, vmax: 8 + Math.random() * 6, x: 0, z: 0, yaw: 0, vx: 0, vz: 0, alive: false });
    }
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._p = new THREE.Vector3(); this._s = new THREE.Vector3(0.72, 0.72, 0.72);
    this._up = new THREE.Vector3(0, 1, 0);
  }

  _majorNeighbors(u) {
    const a = this.graph.adj[u], out = [];
    for (let j = 0; j < a.length; j += 2) if (a[j + 1]) out.push(a[j]);
    return out;
  }

  _spawn(car, px, pz) {
    const nodes = this.graph.majorNodes;
    for (let k = 0; k < 30; k++) {
      const u = nodes[Math.floor(Math.random() * nodes.length)];
      const d = Math.hypot(this.graph.x[u] - px, this.graph.z[u] - pz);
      if (d < 90 || d > 300) continue;
      const nb = this._majorNeighbors(u); if (!nb.length) continue;
      car.a = u; car.b = nb[Math.floor(Math.random() * nb.length)];
      car.len = Math.max(0.1, this.graph.dist(car.a, car.b)); car.t = 0;
      car.speed = car.vmax * 0.6; car.alive = true;
      return true;
    }
    return false;
  }

  reset(px, pz) { for (const c of this.cars) { c.alive = false; this._spawn(c, px, pz); } }

  update(dt, bike) {
    const g = this.graph;
    const bx = bike.x, bz = bike.z;
    const yieldDist = bike.honking ? 17 : 9;
    this.cars.forEach((car, i) => {
      if (!car.alive || Math.hypot(car.x - bx, car.z - bz) > 340) { if (!this._spawn(car, bx, bz)) return; }
      const ax = g.x[car.a], az = g.z[car.a], ex = g.x[car.b], ez = g.z[car.b];
      const dx = (ex - ax) / car.len, dz = (ez - az) / car.len;
      // yield to the bike if it's just ahead (further ahead when honking!)
      const rx = bx - car.x, rz = bz - car.z;
      const ahead = rx * dx + rz * dz, side = Math.abs(rx * dz - rz * dx);
      const target = (ahead > 0 && ahead < yieldDist && side < (bike.honking ? 3.0 : 2.4)) ? 0 : car.vmax;
      car.speed += Math.sign(target - car.speed) * Math.min(Math.abs(target - car.speed), (target < car.speed ? 16 : 4) * dt);
      car.t += car.speed * dt;
      while (car.t >= car.len) {
        car.t -= car.len;
        const nb = this._majorNeighbors(car.b).filter(n => n !== car.a);
        const next = nb.length ? nb[Math.floor(Math.random() * nb.length)] : car.a;
        car.a = car.b; car.b = next; car.len = Math.max(0.1, g.dist(car.a, car.b));
      }
      const ax2 = g.x[car.a], az2 = g.z[car.a], ex2 = g.x[car.b], ez2 = g.z[car.b];
      const ux = (ex2 - ax2) / car.len, uz = (ez2 - az2) / car.len;
      const lane = 1.7; // keep left: left of heading = (uz, -ux)
      const nx = ax2 + ux * car.t + uz * lane, nz = az2 + uz * car.t - ux * lane;
      car.vx = (nx - car.x) / Math.max(dt, 1e-3); car.vz = (nz - car.z) / Math.max(dt, 1e-3);
      if (Math.hypot(car.vx, car.vz) > 40) { car.vx = ux * car.speed; car.vz = uz * car.speed; }
      car.x = nx; car.z = nz;
      const yaw = Math.atan2(ux, uz);
      let dy = yaw - car.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      car.yaw += dy * Math.min(1, dt * 8);
      this._p.set(car.x, 0, car.z); this._q.setFromAxisAngle(this._up, car.yaw);
      this._m.compose(this._p, this._q, this._s);
      this.body.setMatrixAt(i, this._m); this.cabin.setMatrixAt(i, this._m);
    });
    this.body.instanceMatrix.needsUpdate = true; this.cabin.instanceMatrix.needsUpdate = true;
  }

  // bike vs car (oriented box) – returns impact info or null, and pushes the bike out
  collide(bike) {
    for (const car of this.cars) {
      if (!car.alive) continue;
      const dx = bike.x - car.x, dz = bike.z - car.z;
      if (dx * dx + dz * dz > 16) continue;
      const s = Math.sin(car.yaw), c = Math.cos(car.yaw);
      const lx = dx * c - dz * s, lz = dx * s + dz * c; // into car frame (x right, z fwd)
      const hx = 0.65 + 0.25, hz = 1.5 + 0.35;
      if (Math.abs(lx) < hx && Math.abs(lz) < hz) {
        const px = hx - Math.abs(lx), pz = hz - Math.abs(lz);
        let ox = 0, oz = 0;
        if (px < pz) ox = Math.sign(lx) * (px + 0.05); else oz = Math.sign(lz) * (pz + 0.05);
        // back to world
        const wx = ox * c + oz * s, wz = -ox * s + oz * c;
        const nx = bike.x + wx, nz = bike.z + wz;
        if (!bike.world.blocked(nx, nz)) { bike.x = nx; bike.z = nz; }
        const bvx = Math.sin(bike.heading) * bike.speed, bvz = Math.cos(bike.heading) * bike.speed;
        const rel = Math.hypot(bvx - car.vx, bvz - car.vz);
        bike.speed *= -0.3;
        car.speed = 0;
        return { speed: rel };
      }
    }
    return null;
  }
}
