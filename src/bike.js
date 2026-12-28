// Delivery motorcycles: 4 distinct 3D models, upgradeable stats, and wheelie burst.
import * as THREE from 'three';
import { CFG, getBikeSpecs } from './config.js';

function box(w, h, d, color, x = 0, y = 0, z = 0, opts = {}) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color, ...opts }));
  m.position.set(x, y, z); return m;
}

function cyl(rt, rb, h, seg, color, x = 0, y = 0, z = 0, rx = 0, rz = 0) {
  const g = new THREE.CylinderGeometry(rt, rb, h, seg);
  if (rx) g.rotateX(rx);
  if (rz) g.rotateZ(rz);
  const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color }));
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
  constructor(scene, world, specs = getBikeSpecs()) {
    this.world = world;
    this.group = new THREE.Group();     // yaw
    this.lean = new THREE.Group();      // roll & wheelie pitch
    this.group.add(this.lean);
    this.chassis = new THREE.Group();
    this.lean.add(this.chassis);

    // delivery box & rider (grouped so 1st-person camera won't clip helmet/torso)
    const rider = new THREE.Group();
    this.rider = rider;
    this.lean.add(rider);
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
    this.wheelieLeft = 0; this.wheelieCd = 0;
    this.onRoad = true;
    this.events = [];
    this.applySpecs(specs);
  }

  applySpecs(specs) {
    this.specs = specs;
    if (this._modelId === specs.id) return;
    this._modelId = specs.id;
    const C = this.chassis;
    while (C.children.length) {
      const ch = C.children.pop();
      ch.geometry?.dispose?.();
    }
    const d = specs.def;
    const id = d.id;
    const tyreW = id === 'super250' ? 0.2 : id === 'sukan150' ? 0.16 : 0.14;
    const wheelR = id === 'skuter155' ? 0.29 : 0.33;

    // wheels (tyre + coloured rim hub)
    const makeWheel = () => {
      const g = new THREE.Group();
      g.add(cyl(wheelR, wheelR, tyreW, 14, 0x151515, 0, 0, 0, 0, Math.PI / 2));
      g.add(cyl(wheelR * 0.62, wheelR * 0.62, tyreW + 0.015, 10, d.wheelColor, 0, 0, 0, 0, Math.PI / 2));
      return g;
    };
    this.wf = makeWheel(); this.wf.position.set(0, wheelR, 0.72); C.add(this.wf);
    this.wr = makeWheel(); this.wr.position.set(0, wheelR, -0.68); C.add(this.wr);

    // shared cockpit handlebars + dash + mirrors (always visible in 1st-person)
    const barW = id === 'super250' ? 0.78 : 0.7;
    C.add(box(barW, 0.06, 0.06, 0x333333, 0, 1.15, 0.62));
    C.add(box(0.14, 0.08, 0.08, 0x111111, -barW / 2 + 0.04, 1.15, 0.62));
    C.add(box(0.14, 0.08, 0.08, 0x111111, barW / 2 - 0.04, 1.15, 0.62));
    C.add(box(0.22, 0.1, 0.14, 0x1a1a1a, 0, 1.21, 0.64));
    C.add(box(0.16, 0.03, 0.09, id === 'super250' ? 0xffab40 : 0x7cffb0, 0, 1.255, 0.63));
    C.add(box(0.03, 0.16, 0.03, 0x333333, -0.3, 1.25, 0.63));
    C.add(box(0.13, 0.08, 0.03, 0x99bbcc, -0.34, 1.33, 0.63));
    C.add(box(0.03, 0.16, 0.03, 0x333333, 0.3, 1.25, 0.63));
    C.add(box(0.13, 0.08, 0.03, 0x99bbcc, 0.34, 1.33, 0.63));

    if (id === 'kapchai110') {
      // Classic slim red kapchai with white leg-shields & chrome exhaust
      C.add(box(0.32, 0.42, 1.48, 0x1d1d1d, 0, 0.58, 0));
      C.add(box(0.48, 0.34, 0.85, d.color, 0, 0.84, 0.25));
      C.add(box(0.54, 0.46, 0.18, d.accent, 0, 0.72, 0.46));       // white leg shield
      C.add(box(0.4, 0.17, 0.8, 0x111111, 0, 0.98, -0.25));
      C.add(box(0.2, 0.15, 0.08, 0xffffcc, 0, 1.02, 0.78));
      C.add(cyl(0.055, 0.045, 0.85, 8, 0xcfd8dc, 0.22, 0.42, -0.32, Math.PI / 2, 0));
    } else if (id === 'sukan150') {
      // Aggressive sport moped: twin headlights, cyan winglets, belly pan, upswept exhaust
      C.add(box(0.34, 0.44, 1.54, 0x161a20, 0, 0.6, 0));
      C.add(box(0.52, 0.38, 0.92, d.color, 0, 0.86, 0.26));
      C.add(box(0.62, 0.1, 0.45, d.accent, 0, 0.88, 0.42));        // cyan aero fins
      C.add(box(0.42, 0.18, 0.65, d.color, 0, 0.44, 0.08));        // lower belly pan
      C.add(box(0.4, 0.16, 0.82, 0x111111, 0, 1.0, -0.26));
      C.add(box(0.11, 0.09, 0.08, 0xe0f7fa, -0.11, 0.98, 0.79));   // twin LED eyes
      C.add(box(0.11, 0.09, 0.08, 0xe0f7fa, 0.11, 0.98, 0.79));
      const ex = cyl(0.065, 0.05, 0.82, 8, 0x263238, 0.24, 0.52, -0.36, Math.PI / 2 - 0.18, 0);
      C.add(ex);
    } else if (id === 'skuter155') {
      // Touring maxi-scooter: wide apron, step-through floorboard, gold trim, smoked windshield
      C.add(box(0.54, 0.32, 1.58, 0x222629, 0, 0.45, -0.02));      // wide floorboard
      C.add(box(0.62, 0.62, 0.55, d.color, 0, 0.78, 0.48));        // wide front apron
      C.add(box(0.58, 0.42, 0.88, d.color, 0, 0.74, -0.24));       // rear body panels
      C.add(box(0.64, 0.08, 0.5, d.accent, 0, 0.76, 0.5));         // gold trim strip
      C.add(box(0.48, 0.2, 0.88, 0x2b1e16, 0, 0.98, -0.22));       // plush brown touring seat
      C.add(box(0.46, 0.34, 0.04, 0x263238, 0, 1.28, 0.73, { transparent: true, opacity: 0.48 })); // windshield
      C.add(box(0.32, 0.14, 0.08, 0xfff8e1, 0, 0.94, 0.78));
    } else {
      // Rimau 250 streetfighter: sculpted muscular top fuel tank, orange trellis & shrouds, twin pipes
      C.add(box(0.38, 0.48, 1.56, 0x181818, 0, 0.62, 0));
      C.add(box(0.44, 0.16, 1.0, d.accent, 0, 0.74, 0.05));        // orange trellis frame
      C.add(box(0.52, 0.34, 0.62, d.color, 0, 1.02, 0.24));        // muscular sculpted fuel tank
      C.add(box(0.6, 0.22, 0.44, d.accent, 0, 0.98, 0.38));        // aggressive orange tank shrouds
      C.add(box(0.42, 0.16, 0.78, 0x111111, 0, 1.0, -0.3));
      C.add(box(0.28, 0.22, 0.22, d.color, 0, 1.0, 0.74));         // streetfighter headlamp cowl
      C.add(box(0.22, 0.11, 0.08, 0xfff3e0, 0, 0.99, 0.86));
      C.add(cyl(0.06, 0.05, 0.7, 8, 0x37474f, 0.25, 0.5, -0.36, Math.PI / 2 - 0.15, 0));
      C.add(cyl(0.06, 0.05, 0.7, 8, 0x37474f, -0.25, 0.5, -0.36, Math.PI / 2 - 0.15, 0));
    }
  }

  setFirstPerson(on) {
    if (this.rider) this.rider.visible = !on;
  }

  place(x, z, heading) {
    [x, z] = this.world.findFree(x, z);
    this.x = x; this.z = z; this.heading = heading; this.speed = 0;
    this.wheelie = 0; this.wheelieLeft = 0; this.wheelieCd = 0;
    this._sync();
  }

  triggerWheelie(hasFuel) {
    if (!hasFuel || this.wheelieLeft > 0 || this.wheelieCd > 0) return false;
    this.wheelieLeft = CFG.WHEELIE_DURATION;
    if (this.speed < 9) this.speed = 9;
    return true;
  }

  // input: {steer:-1..1, throttle:0..1, brake:0..1, boost:bool}; returns metres travelled
  update(dt, input, hasFuel) {
    const w = this.world;
    const spc = this.specs;
    const cell = w.cellAt(this.x, this.z);
    this.onRoad = cell === 2;

    if (this.wheelieLeft > 0) {
      this.wheelieLeft = Math.max(0, this.wheelieLeft - dt);
      if (!hasFuel || input.brake > 0.35) {
        this.wheelieLeft = 0;
        this.wheelieCd = CFG.WHEELIE_COOLDOWN * 0.6;
      } else if (this.wheelieLeft === 0) {
        this.wheelieCd = CFG.WHEELIE_COOLDOWN;
      }
    } else if (this.wheelieCd > 0) {
      this.wheelieCd = Math.max(0, this.wheelieCd - dt);
    }

    const inWheelie = this.wheelieLeft > 0 && hasFuel;
    const effThrottle = inWheelie ? 1 : input.throttle;
    const boosting = (inWheelie || (input.boost && effThrottle > 0.1)) && hasFuel;
    const hpF = this.hpFactor || 1;
    let vmax = this.onRoad
      ? (inWheelie ? spc.boostSpeed * CFG.WHEELIE_SPEED_MULT : boosting ? spc.boostSpeed : spc.maxSpeed)
      : (inWheelie ? spc.offroadSpeed * 1.45 : spc.offroadSpeed);
    vmax *= hpF;
    if (!hasFuel) vmax = 3; // pushing the bike
    const acc = (inWheelie ? spc.boostAccel * CFG.WHEELIE_ACCEL_MULT : boosting ? spc.boostAccel : spc.accel) * hpF;

    if (effThrottle > 0.05) {
      if (this.speed < 0) this.speed += spc.brake * dt;
      else if (this.speed < vmax) this.speed = Math.min(vmax, this.speed + acc * effThrottle * dt * (1 - 0.45 * this.speed / vmax));
    }
    if (!inWheelie && input.brake > 0.05) {
      if (this.speed > 0.3) this.speed = Math.max(0, this.speed - spc.brake * input.brake * dt);
      else this.speed = Math.max(-CFG.REVERSE_SPEED, this.speed - 6 * dt); // reverse
    }
    // drag / overspeed bleed
    if (this.speed > vmax) this.speed = Math.max(vmax, this.speed - 14 * dt);
    if (effThrottle <= 0.05 && input.brake <= 0.05) {
      const d = (this.onRoad ? 2.2 : 5) * dt;
      this.speed = Math.abs(this.speed) < d ? 0 : this.speed - Math.sign(this.speed) * d;
    }

    // steering – sharper at low speed, upgraded handling holds tighter lines at high speed
    const sp = Math.abs(this.speed);
    const hMult = spc.handling;
    const wheelieSteer = inWheelie ? 0.78 : 1.0;
    const turn = sp < 0.3 ? 0 : (1.7 * Math.sqrt(hMult) * wheelieSteer * Math.min(1, sp / 6)) / (1 + sp * (0.06 / hMult));
    const curved = Math.sign(input.steer) * Math.pow(Math.abs(input.steer), 1.6); // gentle near centre
    this.heading -= curved * turn * dt * Math.sign(this.speed || 1);
    this.steerVis += (input.steer * Math.min(1, sp / 10) - this.steerVis) * Math.min(1, dt * 6 * hMult);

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
      if (this.wheelieLeft > 0) { this.wheelieLeft = 0; this.wheelieCd = CFG.WHEELIE_COOLDOWN; }
      if (impact > CFG.CRASH_SPEED) this.events.push({ type: 'crash', speed: impact });
      else if (impact > 2) this.events.push({ type: 'bump', speed: impact });
      this.speed = -this.speed * 0.25;
      break;
    }
    if (w.blocked(this.x, this.z)) { const [x, z] = w.findFree(this.x, this.z); this.x = x; this.z = z; }

    const targetW = inWheelie ? 0.40 : (boosting && sp > 8 ? 0.14 : 0);
    this.wheelie += (targetW - this.wheelie) * Math.min(1, dt * (inWheelie ? 7 : 5));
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
    this.lean.position.y = Math.sin(this.wheelie) * 0.41; // pivot on rear tyre patch
    if (this.wf) { this.wf.rotation.x = this._spin || 0; this.wr.rotation.x = this._spin || 0; }
  }
}
