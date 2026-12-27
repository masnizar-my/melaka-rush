// Simple traffic: cars wander the major-road graph, keeping LEFT (Malaysia).
import * as THREE from 'three';
import { CFG } from './config.js';

const COLORS = [0xffffff, 0xd0d0d0, 0x222222, 0xb3121b, 0x1f4e9c, 0x9aa0a6, 0xe8c547, 0x3d6b3d, 0xf26b1d, 0x6b2f8a];

export class Traffic {
  constructor(scene, graph) {
    this.graph = graph;
    const N = CFG.TRAFFIC_CARS;
    this.body = new THREE.InstancedMesh(new THREE.BoxGeometry(1.8, 0.9, 4.2).translate(0, 0.75, 0),
      new THREE.MeshLambertMaterial({ color: 0xffffff }), N);
    this.cabin = new THREE.InstancedMesh(new THREE.BoxGeometry(1.6, 0.7, 2.2).translate(0, 1.55, -0.2),
      new THREE.MeshLambertMaterial({ color: 0x29363f }), N);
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
    this.cars.forEach((car, i) => {
      if (!car.alive || Math.hypot(car.x - bx, car.z - bz) > 340) { if (!this._spawn(car, bx, bz)) return; }
      const ax = g.x[car.a], az = g.z[car.a], ex = g.x[car.b], ez = g.z[car.b];
      const dx = (ex - ax) / car.len, dz = (ez - az) / car.len;
      // yield to the bike if it's just ahead
      const rx = bx - car.x, rz = bz - car.z;
      const ahead = rx * dx + rz * dz, side = Math.abs(rx * dz - rz * dx);
      const target = (ahead > 0 && ahead < 9 && side < 2.4) ? 0 : car.vmax;
      car.speed += Math.sign(target - car.speed) * Math.min(Math.abs(target - car.speed), (target < car.speed ? 14 : 4) * dt);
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
