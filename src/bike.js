// Delivery motorcycles: realistic 3D anatomy (torus tyres, alloy spokes, disc
// brakes, telescopic forks, swingarm, dynamic brake light, 3D Malaysian rear
// number plate, LCD dash, contoured rider), upgradeable stats & wheelie burst.
import * as THREE from 'three';
import { CFG, DEFAULT_PLATE, getBikeSpecs } from './config.js';

function stdMat(color, roughness = 0.4, metalness = 0.15, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
}

function part(geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  if (rx || ry || rz) m.rotation.set(rx, ry, rz);
  return m;
}

function boxLogoTexture() {
  const c = document.createElement('canvas'); c.width = 128; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#00a84b'; g.fillRect(0, 0, 128, 128);
  // subtle thermal bag fabric grid & lid seam
  g.strokeStyle = 'rgba(0,0,0,0.16)'; g.lineWidth = 3;
  g.strokeRect(4, 4, 120, 120);
  g.fillStyle = '#00873c'; g.fillRect(0, 20, 128, 6);
  // reflective safety strip
  g.fillStyle = '#e0e6ed'; g.fillRect(8, 106, 112, 9);
  g.fillStyle = '#ffab00'; g.fillRect(8, 106, 22, 9); g.fillRect(98, 106, 22, 9);
  g.fillStyle = '#ffffff'; g.font = '900 28px sans-serif'; g.textAlign = 'center';
  g.fillText('GrabLah', 64, 60);
  g.fillStyle = '#b9f6ca'; g.font = '900 23px sans-serif';
  g.fillText('FOOD', 64, 88);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

function dashTexture(sport = false) {
  const c = document.createElement('canvas'); c.width = 128; c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#0b1410'; g.fillRect(0, 0, 128, 64);
  g.strokeStyle = '#37474f'; g.lineWidth = 4; g.strokeRect(2, 2, 124, 60);
  g.fillStyle = sport ? '#ffab40' : '#69f0ae';
  for (let i = 0; i < 8; i++) g.fillRect(12 + i * 11, 34 - i * 2, 8, 12 + i * 2);
  g.font = 'bold 22px monospace'; g.fillText('88', 88, 46);
  g.fillStyle = '#00e676'; g.beginPath(); g.arc(20, 16, 5, 0, Math.PI * 2); g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

function drawPlateCanvas(canvas, text) {
  const g = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;
  g.fillStyle = '#0a0a0a'; g.fillRect(0, 0, W, H);
  g.strokeStyle = '#cfd8dc'; g.lineWidth = 5;
  g.strokeRect(4, 4, W - 8, H - 8);
  // split letters & numbers into stacked 2-line Malaysian moto plate when possible
  const clean = String(text || DEFAULT_PLATE).trim().toUpperCase();
  const m = clean.match(/^([A-Z]+)\s*([0-9A-Z]+)$/);
  g.fillStyle = '#f8fafc'; g.textAlign = 'center'; g.textBaseline = 'middle';
  if (m && clean.length > 4) {
    g.font = '900 42px sans-serif';
    g.fillText(m[1], W / 2, H * 0.31);
    g.font = '900 46px sans-serif';
    g.fillText(m[2], W / 2, H * 0.72);
  } else {
    g.font = `900 ${clean.length <= 5 ? 50 : 38}px sans-serif`;
    g.fillText(clean, W / 2, H * 0.53);
  }
}

export class Bike {
  constructor(scene, world, specs = getBikeSpecs(), plate = DEFAULT_PLATE) {
    this.world = world;
    this.group = new THREE.Group();     // yaw
    this.lean = new THREE.Group();      // roll & wheelie pitch
    this.group.add(this.lean);
    this.chassis = new THREE.Group();
    this.lean.add(this.chassis);

    // rear Malaysian JPJ number plate texture (live-updatable)
    this.plateCanvas = document.createElement('canvas');
    this.plateCanvas.width = 192; this.plateCanvas.height = 128;
    this.plateTex = new THREE.CanvasTexture(this.plateCanvas);
    this.plateTex.colorSpace = THREE.SRGBColorSpace;
    this.plateMat = new THREE.MeshStandardMaterial({ map: this.plateTex, roughness: 0.25, metalness: 0.05 });
    this.tailMat = new THREE.MeshStandardMaterial({ color: 0xd50000, emissive: 0xff1744, emissiveIntensity: 0.5, roughness: 0.2 });

    // delivery box & contoured rider (grouped so 1st-person camera won't clip)
    const rider = new THREE.Group();
    this.rider = rider;
    this.lean.add(rider);

    const logo = new THREE.MeshStandardMaterial({ map: boxLogoTexture(), roughness: 0.45 });
    const bagPlain = stdMat(0x009944, 0.5, 0.05);
    const dbox = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.56, 0.56), [logo, logo, bagPlain, bagPlain, logo, logo]);
    dbox.position.set(0, 1.37, -0.63); rider.add(dbox);
    // bag rack & top carry handle
    rider.add(part(new THREE.BoxGeometry(0.54, 0.05, 0.54), stdMat(0x222222, 0.5, 0.6), 0, 1.07, -0.60));
    rider.add(part(new THREE.BoxGeometry(0.22, 0.04, 0.06), stdMat(0x111111, 0.7), 0, 1.67, -0.63));
    this.foodBox = dbox;

    const jacketMat = stdMat(0x00a84b, 0.55, 0.05);
    const darkTrim = stdMat(0x1b2420, 0.65, 0.05);
    const jeansMat = stdMat(0x24344d, 0.75, 0.02);
    const shoeMat = stdMat(0x1a1a1a, 0.6, 0.1);
    const helmetMat = stdMat(0x00b14f, 0.2, 0.15);
    const visorMat = stdMat(0x111820, 0.12, 0.4);

    // contoured torso + dark shoulder/chest panels + collar
    const torso = part(new THREE.CapsuleGeometry(0.18, 0.34, 6, 12), jacketMat, 0, 1.44, -0.11, 0.16, 0, 0);
    torso.scale.set(1.18, 1, 0.85); rider.add(torso);
    rider.add(part(new THREE.BoxGeometry(0.46, 0.12, 0.26), darkTrim, 0, 1.60, -0.09, 0.16));
    // upper & lower arms reaching to grips + gloves
    for (const s of [-1, 1]) {
      rider.add(part(new THREE.CapsuleGeometry(0.062, 0.24, 5, 8), jacketMat, s * 0.24, 1.48, 0.06, 0.75, 0, -s * 0.18));
      rider.add(part(new THREE.CapsuleGeometry(0.055, 0.24, 5, 8), jacketMat, s * 0.28, 1.28, 0.34, 1.22, 0, s * 0.08));
      rider.add(part(new THREE.SphereGeometry(0.058, 8, 6), shoeMat, s * 0.30, 1.16, 0.56));
      // thighs, knees, calves & riding shoes on footpegs
      rider.add(part(new THREE.CapsuleGeometry(0.082, 0.28, 5, 8), jeansMat, s * 0.16, 1.03, -0.02, 1.15, s * 0.1, 0));
      rider.add(part(new THREE.CapsuleGeometry(0.07, 0.28, 5, 8), jeansMat, s * 0.18, 0.74, 0.06, -0.22, 0, 0));
      rider.add(part(new THREE.BoxGeometry(0.11, 0.09, 0.22), shoeMat, s * 0.19, 0.55, 0.09, 0.1));
    }
    // helmet shell, dark curved visor & chin guard
    rider.add(part(new THREE.SphereGeometry(0.225, 14, 12), helmetMat, 0, 1.94, -0.04));
    const visor = part(new THREE.CylinderGeometry(0.23, 0.23, 0.13, 14, 1, false, -0.95, 1.9), visorMat, 0, 1.93, -0.025);
    rider.add(visor);
    rider.add(part(new THREE.BoxGeometry(0.24, 0.08, 0.14), darkTrim, 0, 1.82, 0.08));

    // soft layered contact shadow
    const sh = new THREE.Mesh(new THREE.CircleGeometry(0.95, 20).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.36, depthWrite: false }));
    sh.renderOrder = -12; sh.scale.set(0.58, 1, 1.38); sh.position.y = 0.02;
    this.group.add(sh);
    this.lean.scale.setScalar(0.6);
    scene.add(this.group);

    this.x = 0; this.z = 0; this.heading = 0; this.speed = 0;
    this.steerVis = 0; this.wheelie = 0;
    this.wheelieLeft = 0; this.wheelieCd = 0;
    this.honking = false;
    this.onRoad = true;
    this.events = [];
    this.setPlate(plate);
    this.applySpecs(specs);
  }

  setPlate(text) {
    this.plate = text || DEFAULT_PLATE;
    drawPlateCanvas(this.plateCanvas, this.plate);
    this.plateTex.needsUpdate = true;
  }

  applySpecs(specs) {
    this.specs = specs;
    if (this._modelId === specs.id) return;
    this._modelId = specs.id;
    const C = this.chassis;
    while (C.children.length) {
      const ch = C.children.pop();
      ch.traverse?.((n) => n.geometry?.dispose?.());
    }
    const d = specs.def;
    const id = d.id;

    const paint = stdMat(d.color, 0.26, 0.2);
    const accent = stdMat(d.accent, 0.3, 0.22);
    const chrome = stdMat(0xdce3e8, 0.2, 0.85);
    const darkMetal = stdMat(0x22262a, 0.45, 0.55);
    const blackPlastic = stdMat(0x151719, 0.7, 0.08);
    const tyreMat = stdMat(0x141516, 0.85, 0.04);
    const rimMat = stdMat(d.wheelColor, 0.3, 0.65);
    const seatMat = stdMat(id === 'skuter155' ? 0x2e1f16 : 0x161618, 0.65, 0.04);
    const headMat = stdMat(0xfffde7, 0.15, 0.1, { emissive: 0xfff3c0, emissiveIntensity: 0.75 });

    const wheelR = id === 'skuter155' ? 0.29 : 0.33;
    const tubeR = id === 'super250' ? 0.095 : id === 'sukan150' ? 0.08 : 0.072;

    // realistic wheel: rounded torus tyre + 5-spoke alloy rim + steel brake disc + caliper
    const makeWheel = (front) => {
      const g = new THREE.Group();
      const tyre = new THREE.Mesh(new THREE.TorusGeometry(wheelR - tubeR * 0.82, tubeR, 10, 22), tyreMat);
      tyre.rotation.y = Math.PI / 2;
      g.add(tyre);
      const rimR = wheelR - tubeR * 1.45;
      const rimRing = new THREE.Mesh(new THREE.TorusGeometry(rimR, 0.022, 6, 18), rimMat);
      rimRing.rotation.y = Math.PI / 2;
      g.add(rimRing);
      g.add(part(new THREE.CylinderGeometry(0.06, 0.06, tubeR * 1.3, 10).rotateZ(Math.PI / 2), rimMat));
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2;
        const sp = part(new THREE.BoxGeometry(0.025, rimR, 0.032), rimMat, 0, Math.cos(a) * rimR * 0.5, Math.sin(a) * rimR * 0.5, a, 0, 0);
        g.add(sp);
      }
      const discSide = front ? -1 : 1;
      g.add(part(new THREE.CylinderGeometry(wheelR * 0.52, wheelR * 0.52, 0.012, 16).rotateZ(Math.PI / 2), chrome, discSide * (tubeR * 0.72), 0, 0));
      return g;
    };
    this.wf = makeWheel(true); this.wf.position.set(0, wheelR, 0.73); C.add(this.wf);
    this.wr = makeWheel(false); this.wr.position.set(0, wheelR, -0.68); C.add(this.wr);

    // telescopic front forks, axle clamps & brake caliper
    for (const s of [-1, 1]) {
      C.add(part(new THREE.CylinderGeometry(0.024, 0.024, 0.72, 8), chrome, s * 0.105, 0.73, 0.65, 0.24, 0, 0));
      C.add(part(new THREE.CylinderGeometry(0.032, 0.030, 0.34, 8), darkMetal, s * 0.105, 0.44, 0.71, 0.24, 0, 0));
    }
    C.add(part(new THREE.BoxGeometry(0.05, 0.09, 0.09), stdMat(0xd4af37, 0.35, 0.6), -0.09, wheelR + 0.11, 0.64));
    // front mudguard curving over tyre
    C.add(part(new THREE.BoxGeometry(tubeR * 2.3, 0.07, 0.34), paint, 0, wheelR * 2 + 0.01, 0.74, 0.16));

    // rear swingarm, chain cover, coil shock, footpegs, rear fender, tail-light & 3D JPJ plate
    for (const s of [-1, 1]) {
      C.add(part(new THREE.BoxGeometry(0.038, 0.065, 0.62), darkMetal, s * 0.115, wheelR + 0.03, -0.40));
      C.add(part(new THREE.CylinderGeometry(0.018, 0.018, 0.12, 6).rotateZ(Math.PI / 2), darkMetal, s * 0.22, 0.48, 0.06));
      const shockColor = id === 'super250' ? 0xff6d00 : id === 'sukan150' ? 0xffd600 : 0xb0bec5;
      if (id !== 'sukan150' || s === 1) {
        C.add(part(new THREE.CylinderGeometry(0.032, 0.032, 0.36, 8), stdMat(shockColor, 0.35, 0.5), s * 0.12, 0.62, -0.52, -0.35));
      }
    }
    // rear tail tidy / fender + glowing LED brake light + Malaysian JPJ number plate
    C.add(part(new THREE.BoxGeometry(0.24, 0.06, 0.32), blackPlastic, 0, 0.88, -0.82, -0.32));
    C.add(part(new THREE.BoxGeometry(0.22, 0.075, 0.06), this.tailMat, 0, 0.99, -0.82));
    // amber rear turn signals
    const blinkerMat = stdMat(0xff9100, 0.25, 0.1, { emissive: 0xff6d00, emissiveIntensity: 0.25 });
    C.add(part(new THREE.BoxGeometry(0.05, 0.035, 0.04), blinkerMat, -0.15, 0.92, -0.84));
    C.add(part(new THREE.BoxGeometry(0.05, 0.035, 0.04), blinkerMat, 0.15, 0.92, -0.84));
    // 3D JPJ plate facing backwards (-Z -> rotateY(Math.PI)) with authentic upward tilt
    const plateBack = part(new THREE.BoxGeometry(0.25, 0.17, 0.016), blackPlastic, 0, 0.78, -0.90, 0.24, 0, 0);
    const plateFace = part(new THREE.PlaneGeometry(0.236, 0.156), this.plateMat, 0, 0.78, -0.91, -0.24, Math.PI, 0);
    C.add(plateBack, plateFace);

    // detailed cockpit handlebars, levers, LCD dash & angled mirrors (visible in 1st-person)
    const barW = id === 'super250' ? 0.78 : 0.70;
    C.add(part(new THREE.CylinderGeometry(0.022, 0.022, barW * 0.52, 8).rotateZ(Math.PI / 2), darkMetal, -barW * 0.24, 1.15, 0.61, 0, 0.12, -0.06));
    C.add(part(new THREE.CylinderGeometry(0.022, 0.022, barW * 0.52, 8).rotateZ(Math.PI / 2), darkMetal, barW * 0.24, 1.15, 0.61, 0, -0.12, 0.06));
    for (const s of [-1, 1]) {
      const gx = s * (barW / 2 - 0.05);
      C.add(part(new THREE.CylinderGeometry(0.032, 0.032, 0.14, 10).rotateZ(Math.PI / 2), blackPlastic, gx, 1.145, 0.595));
      C.add(part(new THREE.BoxGeometry(0.11, 0.016, 0.02), chrome, gx, 1.14, 0.65, 0, -s * 0.18)); // brake/clutch lever
      C.add(part(new THREE.CylinderGeometry(0.01, 0.01, 0.18, 6), darkMetal, s * 0.26, 1.24, 0.62, 0.1, 0, -s * 0.22));
      C.add(part(new THREE.BoxGeometry(0.14, 0.085, 0.03), blackPlastic, s * 0.34, 1.33, 0.63, 0, -s * 0.15));
      C.add(part(new THREE.PlaneGeometry(0.125, 0.07), stdMat(0x9ec5db, 0.08, 0.85), s * 0.34, 1.33, 0.614, 0, Math.PI - s * 0.15));
    }
    C.add(part(new THREE.BoxGeometry(0.05, 0.045, 0.04), darkMetal, 0.22, 1.18, 0.62)); // brake fluid reservoir
    const dashMat = new THREE.MeshBasicMaterial({ map: dashTexture(id === 'super250') });
    C.add(part(new THREE.BoxGeometry(0.23, 0.09, 0.14), blackPlastic, 0, 1.20, 0.64, -0.35));
    C.add(part(new THREE.PlaneGeometry(0.20, 0.10), dashMat, 0, 1.242, 0.635, -1.15));

    // engine crankcase block
    C.add(part(new THREE.BoxGeometry(0.26, 0.26, 0.36), stdMat(0x545d63, 0.42, 0.65), 0, 0.48, 0.05));

    if (id === 'kapchai110') {
      // ExLima 110: contoured underbone spine, classic white leg-shields, chrome exhaust with heat-shield
      C.add(part(new THREE.BoxGeometry(0.26, 0.30, 1.36), blackPlastic, 0, 0.64, -0.04));
      C.add(part(new THREE.BoxGeometry(0.44, 0.34, 0.78), paint, 0, 0.84, 0.24, 0.08));
      C.add(part(new THREE.BoxGeometry(0.54, 0.48, 0.14), accent, 0, 0.72, 0.47, -0.18));
      C.add(part(new THREE.BoxGeometry(0.34, 0.22, 0.24), paint, 0, 1.08, 0.67, -0.2));
      C.add(part(new THREE.BoxGeometry(0.22, 0.13, 0.06), headMat, 0, 1.08, 0.79));
      C.add(part(new THREE.BoxGeometry(0.38, 0.16, 0.82), seatMat, 0, 0.98, -0.26));
      C.add(part(new THREE.CylinderGeometry(0.052, 0.042, 0.86, 10), chrome, 0.19, 0.43, -0.34, Math.PI / 2 - 0.08));
    } else if (id === 'sukan150') {
      // Ysuku 150R: sharp layered aero fairings, cyan winglets, belly cowl, twin slant LED eyes, canister exhaust
      C.add(part(new THREE.BoxGeometry(0.30, 0.34, 1.44), blackPlastic, 0, 0.64, -0.04));
      C.add(part(new THREE.BoxGeometry(0.48, 0.36, 0.86), paint, 0, 0.86, 0.26, 0.12));
      C.add(part(new THREE.BoxGeometry(0.60, 0.08, 0.46), accent, 0, 0.89, 0.44, 0.18));
      C.add(part(new THREE.BoxGeometry(0.38, 0.18, 0.64), paint, 0, 0.44, 0.10, 0.05));
      C.add(part(new THREE.BoxGeometry(0.36, 0.24, 0.78), paint, 0, 0.84, -0.36, -0.1));
      C.add(part(new THREE.BoxGeometry(0.38, 0.15, 0.82), seatMat, 0, 1.01, -0.26, -0.04));
      C.add(part(new THREE.BoxGeometry(0.11, 0.075, 0.07), headMat, -0.11, 0.97, 0.78, 0, 0, -0.18));
      C.add(part(new THREE.BoxGeometry(0.11, 0.075, 0.07), headMat, 0.11, 0.97, 0.78, 0, 0, 0.18));
      C.add(part(new THREE.CylinderGeometry(0.065, 0.052, 0.78, 10), darkMetal, 0.22, 0.54, -0.38, Math.PI / 2 - 0.22));
      C.add(part(new THREE.CylinderGeometry(0.055, 0.048, 0.12, 10), chrome, 0.22, 0.62, -0.76, Math.PI / 2 - 0.22));
    } else if (id === 'skuter155') {
      // MaxiSkut 155: wide sculpted touring apron, floorboard tunnel, gold trim, tall smoked windscreen, stepped seat
      C.add(part(new THREE.BoxGeometry(0.52, 0.26, 1.48), blackPlastic, 0, 0.44, -0.02));
      C.add(part(new THREE.BoxGeometry(0.60, 0.60, 0.52), paint, 0, 0.78, 0.48, -0.18));
      C.add(part(new THREE.BoxGeometry(0.56, 0.40, 0.88), paint, 0, 0.75, -0.26));
      C.add(part(new THREE.BoxGeometry(0.62, 0.07, 0.48), accent, 0, 0.77, 0.50, -0.18));
      C.add(part(new THREE.BoxGeometry(0.46, 0.19, 0.88), seatMat, 0, 0.98, -0.22));
      const screenMat = stdMat(0x1e2b33, 0.1, 0.2, { transparent: true, opacity: 0.5 });
      C.add(part(new THREE.BoxGeometry(0.44, 0.38, 0.03), screenMat, 0, 1.28, 0.72, -0.34));
      C.add(part(new THREE.BoxGeometry(0.32, 0.12, 0.07), headMat, 0, 0.93, 0.77));
      C.add(part(new THREE.CylinderGeometry(0.06, 0.055, 0.66, 10), darkMetal, 0.24, 0.46, -0.40, Math.PI / 2 - 0.1));
    } else {
      // Rimau 250: muscular sculpted fuel tank, exposed orange trellis frame, aggressive shrouds, twin exhausts
      C.add(part(new THREE.BoxGeometry(0.34, 0.38, 1.44), blackPlastic, 0, 0.64, -0.04));
      for (const s of [-1, 1]) {
        C.add(part(new THREE.CylinderGeometry(0.022, 0.022, 0.78, 6), accent, s * 0.19, 0.76, 0.12, Math.PI / 2 + 0.22));
        C.add(part(new THREE.CylinderGeometry(0.018, 0.018, 0.52, 6), accent, s * 0.19, 0.68, 0.06, Math.PI / 2 - 0.42));
      }
      const tank = part(new THREE.SphereGeometry(0.28, 12, 10), paint, 0, 1.03, 0.23);
      tank.scale.set(0.95, 0.68, 1.22); C.add(tank);
      C.add(part(new THREE.BoxGeometry(0.58, 0.20, 0.42), accent, 0, 0.98, 0.38, 0.22));
      C.add(part(new THREE.BoxGeometry(0.40, 0.16, 0.78), seatMat, 0, 1.0, -0.30, -0.06));
      C.add(part(new THREE.BoxGeometry(0.28, 0.22, 0.20), paint, 0, 1.01, 0.74, 0.2));
      C.add(part(new THREE.BoxGeometry(0.22, 0.10, 0.07), headMat, 0, 0.99, 0.85));
      for (const s of [-1, 1]) {
        C.add(part(new THREE.CylinderGeometry(0.06, 0.048, 0.68, 10), darkMetal, s * 0.23, 0.52, -0.38, Math.PI / 2 - 0.2));
        C.add(part(new THREE.CylinderGeometry(0.052, 0.045, 0.1, 10), chrome, s * 0.23, 0.59, -0.72, Math.PI / 2 - 0.2));
      }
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
    // dynamic brake light glow
    this.tailMat.emissiveIntensity = input.brake > 0.05 ? 2.0 : 0.45;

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
