// Kapchai-style delivery motorcycle: low-poly model + arcade physics.
import * as THREE from 'three';
import { CFG } from './config.js';

function box(w, h, d, color, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color }));
  m.position.set(x, y, z); return m;
}

function boxLogoTexture() {
  const c = document.createElement('canvas'); c.width = 128; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#00b14f'; g.fillRect(0, 0, 128, 128);
  g.fillStyle = '#fff'; g.font = 'bold 30px sans-serif'; g.textAlign = 'center';
  g.fillText('GrabLah', 64, 58); g.font = 'bold 26px sans-serif'; g.fillText('FOOD', 64, 92);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export class Bike {
  constructor(scene, world) {
    this.world = world;
    this.group = new THREE.Group();     // yaw
    this.lean = new THREE.Group();      // roll
    this.group.add(this.lean);
    const L = this.lean;
    // frame
    L.add(box(0.34, 0.45, 1.5, 0x1d1d1d, 0, 0.6, 0));
    L.add(box(0.5, 0.35, 0.9, 0xd7263d, 0, 0.85, 0.25));          // front fairing (red kapchai)
    L.add(box(0.42, 0.18, 0.8, 0x111111, 0, 0.98, -0.25));         // seat
    L.add(box(0.7, 0.06, 0.06, 0x333333, 0, 1.15, 0.62));          // handlebar
    L.add(box(0.14, 0.08, 0.08, 0x111111, -0.31, 1.15, 0.62));     // left grip
    L.add(box(0.14, 0.08, 0.08, 0x111111, 0.31, 1.15, 0.62));      // right grip
    L.add(box(0.22, 0.1, 0.14, 0x1a1a1a, 0, 1.21, 0.64));          // meter pod
    L.add(box(0.16, 0.03, 0.09, 0x7cffb0, 0, 1.255, 0.63));        // digital dash glow
    L.add(box(0.03, 0.16, 0.03, 0x333333, -0.3, 1.25, 0.63));      // left mirror stalk
    L.add(box(0.13, 0.08, 0.03, 0x99bbcc, -0.34, 1.33, 0.63));     // left mirror
    L.add(box(0.03, 0.16, 0.03, 0x333333, 0.3, 1.25, 0.63));       // right mirror stalk
    L.add(box(0.13, 0.08, 0.03, 0x99bbcc, 0.34, 1.33, 0.63));      // right mirror
    L.add(box(0.2, 0.15, 0.08, 0xffffcc, 0, 1.0, 0.78));           // headlight
    const wheelGeo = new THREE.CylinderGeometry(0.33, 0.33, 0.14, 14).rotateZ(Math.PI / 2);
    const wm = new THREE.MeshLambertMaterial({ color: 0x151515 });
    this.wf = new THREE.Mesh(wheelGeo, wm); this.wf.position.set(0, 0.33, 0.72); L.add(this.wf);
    this.wr = new THREE.Mesh(wheelGeo, wm); this.wr.position.set(0, 0.33, -0.68); L.add(this.wr);
    // delivery box & rider (grouped so 1st-person camera won't clip helmet/torso)
    const rider = new THREE.Group();
    this.rider = rider;
    L.add(rider);
    const logo = new THREE.MeshLambertMaterial({ map: boxLogoTexture() });
    const plain = new THREE.MeshLambertMaterial({ color: 0x00a046 });
    const dbox = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.55, 0.55), [logo, logo, plain, plain, logo, logo]);
    dbox.position.set(0, 1.35, -0.62); rider.add(dbox);
    this.foodBox = dbox;
    const jacket = 0x00b14f;
    rider.add(box(0.46, 0.6, 0.32, jacket, 0, 1.45, -0.12));       // torso
    rider.add(box(0.14, 0.46, 0.14, jacket, -0.28, 1.36, 0.24));   // arms
    rider.add(box(0.14, 0.46, 0.14, jacket, 0.28, 1.36, 0.24));
    rider.add(box(0.18, 0.5, 0.5, 0x2b3a55, -0.16, 0.95, 0.05));   // legs
    rider.add(box(0.18, 0.5, 0.5, 0x2b3a55, 0.16, 0.95, 0.05));
    const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), new THREE.MeshLambertMaterial({ color: 0x00b14f }));
    helmet.position.set(0, 1.95, -0.06); rider.add(helmet);
    rider.add(box(0.3, 0.1, 0.06, 0x222222, 0, 1.95, 0.14));       // visor
    // blob shadow
    const sh = new THREE.Mesh(new THREE.CircleGeometry(0.9, 16).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false }));
    sh.renderOrder = -12; sh.scale.set(0.6, 1, 1.3); sh.position.y = 0.02;
    this.group.add(sh);
    this.lean.scale.setScalar(0.6);
    scene.add(this.group);

    this.x = 0; this.z = 0; this.heading = 0; this.speed = 0;
    this.steerVis = 0; this.wheelie = 0;
    this.onRoad = true;
    this.events = [];
  }

  setFirstPerson(on) {
    if (this.rider) this.rider.visible = !on;
  }

  place(x, z, heading) {
    [x, z] = this.world.findFree(x, z);
    this.x = x; this.z = z; this.heading = heading; this.speed = 0;
    this._sync();
  }

  // input: {steer:-1..1, throttle:0..1, brake:0..1, boost:bool}; returns metres travelled
  update(dt, input, hasFuel) {
    const w = this.world;
    const cell = w.cellAt(this.x, this.z);
    this.onRoad = cell === 2;
    const boosting = input.boost && hasFuel && input.throttle > 0.1;
    let vmax = this.onRoad ? (boosting ? CFG.BOOST_SPEED : CFG.MAX_SPEED) : CFG.OFFROAD_SPEED;
    if (!hasFuel) vmax = 3; // pushing the bike
    const acc = boosting ? CFG.BOOST_ACCEL : CFG.ACCEL;

    if (input.throttle > 0.05) {
      if (this.speed < 0) this.speed += CFG.BRAKE * dt;
      else if (this.speed < vmax) this.speed = Math.min(vmax, this.speed + acc * input.throttle * dt * (1 - 0.5 * this.speed / vmax));
    }
    if (input.brake > 0.05) {
      if (this.speed > 0.3) this.speed = Math.max(0, this.speed - CFG.BRAKE * input.brake * dt);
      else this.speed = Math.max(-CFG.REVERSE_SPEED, this.speed - 6 * dt); // reverse
    }
    // drag / overspeed bleed
    if (this.speed > vmax) this.speed = Math.max(vmax, this.speed - 14 * dt);
    if (input.throttle <= 0.05 && input.brake <= 0.05) {
      const d = (this.onRoad ? 2.2 : 5) * dt;
      this.speed = Math.abs(this.speed) < d ? 0 : this.speed - Math.sign(this.speed) * d;
    }

    // steering – sharper at low speed, stable at high speed
    const sp = Math.abs(this.speed);
    const turn = sp < 0.3 ? 0 : (1.7 * Math.min(1, sp / 6)) / (1 + sp * 0.06);
    const curved = Math.sign(input.steer) * Math.pow(Math.abs(input.steer), 1.6); // gentle near centre
    this.heading -= curved * turn * dt * Math.sign(this.speed || 1);
    this.steerVis += (input.steer * Math.min(1, sp / 10) - this.steerVis) * Math.min(1, dt * 6);

    // integrate with substeps + grid collision
    const dist = this.speed * dt;
    const steps = Math.max(1, Math.ceil(Math.abs(dist) / 0.6));
    const fx = Math.sin(this.heading), fz = Math.cos(this.heading);
    let travelled = 0;
    for (let s = 0; s < steps; s++) {
      const d = dist / steps;
      const nx = this.x + fx * d, nz = this.z + fz * d;
      const probeX = nx + fx * Math.sign(d) * 0.35, probeZ = nz + fz * Math.sign(d) * 0.35;
      if (!w.blocked(probeX, probeZ) && !w.blocked(nx, nz)) { this.x = nx; this.z = nz; travelled += Math.abs(d); continue; }
      // try sliding along an axis
      const canX = !w.blocked(nx + Math.sign(fx * d) * 0.35, this.z) && !w.blocked(nx, this.z);
      const canZ = !w.blocked(this.x, nz + Math.sign(fz * d) * 0.35) && !w.blocked(this.x, nz);
      if (canX && Math.abs(fx) > 0.25) { this.x = nx; travelled += Math.abs(d * fx); this.speed *= 0.97; this._scrape(); continue; }
      if (canZ && Math.abs(fz) > 0.25) { this.z = nz; travelled += Math.abs(d * fz); this.speed *= 0.97; this._scrape(); continue; }
      // head-on impact
      const impact = Math.abs(this.speed);
      if (impact > CFG.CRASH_SPEED) this.events.push({ type: 'crash', speed: impact });
      else if (impact > 2) this.events.push({ type: 'bump', speed: impact });
      this.speed = -this.speed * 0.25;
      break;
    }
    if (w.blocked(this.x, this.z)) { const [x, z] = w.findFree(this.x, this.z); this.x = x; this.z = z; }

    this.wheelie += ((boosting && sp > 8 ? 0.18 : 0) - this.wheelie) * Math.min(1, dt * 4);
    this._spin = (this._spin || 0) + this.speed * dt / 0.33;
    this._sync();
    return travelled;
  }

  _scrape() { this.scrapeT = 0.15; }

  _sync() {
    this.group.position.set(this.x, 0, this.z);
    this.group.rotation.y = this.heading;
    this.lean.rotation.z = this.steerVis * 0.45;
    this.lean.rotation.x = -this.wheelie;
    if (this.wf) { this.wf.rotation.x = this._spin || 0; this.wr.rotation.x = this._spin || 0; }
  }
}
