// Orders, wallet and shift logic: the "balance your budget" part of the game.
import { CFG, getBikeSpecs } from './config.js';

const MENU_RULES = [
  [/mcdonald/i, 'Big Mac Meal', 17.5], [/kfc/i, 'Snack Plate + Pepsi', 18.9, true],
  [/asam pedas/i, 'Asam Pedas Ikan Pari', 16], [/chicken rice|nasi ayam/i, 'Chicken Rice Ball', 12],
  [/satay|celup|lok lok/i, 'Satay Celup Set', 25], [/cendol|cedol/i, 'Cendol Durian', 9, true],
  [/nyonya|nonya|peranakan|baba/i, 'Nyonya Laksa', 14, true], [/banana leaf|selvam|madras|kaveri|sri |maju|india/i, 'Banana Leaf Rice', 13],
  [/kopitiam|kopi|coffee|café|cafe/i, 'Kopi Ais + Kaya Toast', 9, true], [/vegetarian/i, 'Vegetarian Bento', 11],
  [/steak|grill/i, 'Ribeye Steak', 45], [/korean|bbq|daorae/i, 'Korean BBQ Set', 38],
  [/duck/i, 'Duck Noodle', 11, true], [/dim sum|tim sum|dimsum/i, 'Dim Sum Platter', 22],
  [/hawker|food court|medan/i, 'Hawker Combo', 15], [/juice|bistro/i, 'Fresh Juice Set', 12, true],
  [/pizza/i, 'Large Pizza', 32], [/burger/i, 'Burger Set', 14], [/hakka|mee|noodle/i, 'Hakka Mee', 10, true],
];
const GENERIC = [['Nasi Lemak Ayam Goreng', 10], ['Mee Goreng Mamak', 9], ['Nasi Goreng Kampung', 10],
  ['Roti Canai + Teh Tarik', 6, true], ['Ikan Bakar Set', 24], ['Char Kuey Teow', 11]];

function pickFood(eat) {
  for (const [re, name, price, fragile] of MENU_RULES) if (re.test(eat.n)) return { name, price, fragile: !!fragile };
  if (eat.k === 'cafe') return { name: 'Iced Latte + Cake', price: 18, fragile: true };
  const g = GENERIC[Math.floor(Math.random() * GENERIC.length)];
  return { name: g[0], price: g[1], fragile: !!g[2] };
}

const r10 = (v) => Math.round(v * 10) / 10;
export const rm = (v) => (v < 0 ? '-RM' : 'RM') + Math.abs(v).toFixed(2);

let NEXT_ID = 1;

export class Shift {
  constructor(game, save) {
    this.g = game;
    this.specs = getBikeSpecs(save);
    this.tank = this.specs.tank;
    this.day = save.day;
    this.cash = save.cash;
    this.startCash = save.cash;
    this.fuel = Math.min(this.tank, save.fuel);
    this.rating = save.rating; this.ratingN = save.ratingN;
    this.hp = 100;
    this.app = 0;
    this.time = 0;
    this.timeLeft = CFG.SHIFT_SECONDS;
    this.offers = []; this.active = []; this.history = [];
    this.nextOffer = 2;
    this.nav = null;
    this.fuelNav = null;
    this.over = false;
    this.s = { fees: 0, tips: 0, food: 0, reimb: 0, fuelRM: 0, fuelL: 0, tow: 0, penalty: 0, delivered: 0, late: 0, failed: 0, km: 0, crashes: 0 };
  }

  get expenses() { return CFG.DAILY_EXPENSES_BASE + CFG.DAILY_EXPENSES_STEP * (this.day - 1); }
  get clockHour() { return CFG.SHIFT_START_HOUR + (this.time / CFG.SHIFT_SECONDS) * CFG.SHIFT_HOURS; }
  get surge() { const h = this.clockHour; return h >= CFG.SURGE_FROM && h < CFG.SURGE_TO; }
  get ratingAvg() { return this.ratingN ? this.rating / this.ratingN : 5; }

  _rate(stars) { this.rating += stars; this.ratingN += 1; }

  // ---------- offers ----------
  _makeOffer() {
    const { data, graph, bike } = this.g;
    const eats = data.eats;
    for (let tries = 0; tries < 25; tries++) {
      const e = eats[Math.floor(Math.random() * eats.length)];
      const dE = Math.hypot(e.x - bike.x, e.z - bike.z);
      if (dE > 1100 || dE < 60) continue;
      if (this.offers.some(o => o.eat === e) || this.active.some(o => o.eat === e)) continue;
      const [dn, dname] = data.drops[Math.floor(Math.random() * data.drops.length)];
      const dD = Math.hypot(graph.x[dn] - e.x, graph.z[dn] - e.z);
      if (dD < 300 || dD > 1800) continue;
      const path = graph.route(e.g, dn); if (!path) continue;
      const km = graph.pathLength(path) / 1000;
      const food = pickFood(e);
      const qty = Math.random() < 0.25 ? 2 : Math.random() < 0.08 ? 3 : 1;
      const rf = this.ratingAvg >= 4.5 ? 1.1 : this.ratingAvg < 3.8 ? 0.85 : 1;
      const fee = r10((CFG.BASE_FEE + CFG.FEE_PER_KM * km) * (this.surge ? CFG.SURGE_MULT : 1) * rf);
      const cash = Math.random() < CFG.CASH_ORDER_CHANCE;
      const bigTipper = Math.random() < 0.15;
      const unit = ['Jalan', 'Lorong', 'Taman'].some(p => dname.startsWith(p)) ? '' : 'Jalan ';
      return {
        id: NEXT_ID++, eat: e, food: food.name, qty, cost: r10(food.price * qty), fragile: food.fragile,
        cash, fee, km, dropNode: dn, dropName: `No. ${1 + Math.floor(Math.random() * 180)}, ${unit}${dname}`,
        expires: this.time + CFG.OFFER_TTL, state: 'offer', cond: 100, bigTipper,
        customer: CUSTOMERS[Math.floor(Math.random() * CUSTOMERS.length)],
      };
    }
    return null;
  }

  canAccept(o) {
    if (this.active.length >= CFG.MAX_CARRY) return 'Box full (max 2 orders)';
    if (o.cash && this.cash < o.cost) return `Need ${rm(o.cost)} cash to buy the food`;
    return '';
  }

  accept(o) {
    const why = this.canAccept(o); if (why) return why;
    const { graph, bike } = this.g;
    this.offers = this.offers.filter(x => x !== o);
    const toEat = Math.hypot(o.eat.x - bike.x, o.eat.z - bike.z) * 1.35;
    o.state = 'toPickup';
    o.deadline = this.time + (toEat + o.km * 1000) / CFG.EXPECTED_SPEED + CFG.DEADLINE_SLACK + CFG.WAIT_AT_RESTAURANT;
    o.total = o.deadline - this.time;
    this.active.push(o);
    if (!this.nav || !this.active.includes(this.nav)) this.nav = o;
    this.g.onNav();
    return '';
  }

  decline(o) { this.offers = this.offers.filter(x => x !== o); }

  targetOf(o) {
    const g = this.g.graph;
    const n = o.state === 'toPickup' ? o.eat.g : o.dropNode;
    return { node: n, x: g.x[n], z: g.z[n] };
  }

  navTarget() {
    if (this.fuelNav) return { node: this.fuelNav.g, x: this.fuelNav.x, z: this.fuelNav.z, color: 0xff3d3d, css: '#ff3d3d', isFuel: true };
    if (!this.nav) return null;
    const t = this.targetOf(this.nav);
    const pickup = this.nav.state === 'toPickup';
    return { ...t, color: pickup ? 0x00e676 : 0xff9100, css: pickup ? '#00e676' : '#ff9100', isFuel: false };
  }

  // ---------- per-frame ----------
  update(dt, travelled, input) {
    const { bike } = this.g;
    this.time += dt; this.timeLeft = Math.max(0, CFG.SHIFT_SECONDS - this.time);
    this.s.km += travelled / 1000;
    // fuel
    if (this.fuel > 0) {
      const inW = bike.wheelieLeft > 0;
      const effTh = inW ? 1 : input.throttle;
      const boostM = (inW || (input.boost && effTh > 0)) ? CFG.BOOST_FUEL_MULT : 1;
      const mult = (0.55 + 0.8 * effTh) * boostM * this.specs.fuelMult;
      this.fuel = Math.max(0, this.fuel - travelled * CFG.FUEL_PER_M * mult - CFG.FUEL_IDLE * dt);
      if (this.fuel === 0) this.g.toast('⛽ Minyak habis! Push to a station or call a tow.', 'bad');
      else if (this.fuel < 0.5 && !this._lowWarn) { this._lowWarn = true; this.g.toast('⛽ Fuel low! Tap ⛽ for nearest petrol station', 'warn'); }
    }
    if (this.fuel > 0.6) this._lowWarn = false;

    // offers
    this.offers = this.offers.filter(o => o.expires > this.time);
    const maxOffers = this.ratingAvg < 3.8 ? 2 : CFG.MAX_OFFERS;
    this.nextOffer -= dt * (this.surge ? 1.5 : 1);
    if (this.nextOffer <= 0 && this.offers.length < maxOffers && this.timeLeft > 25) {
      const o = this._makeOffer();
      if (o) { this.offers.push(o); this.g.onOffer(o); }
      const [a, b] = CFG.OFFER_EVERY; this.nextOffer = a + Math.random() * (b - a);
    }

    // active orders: arrival checks
    const slow = Math.abs(bike.speed) < CFG.STOP_SPEED;
    for (const o of [...this.active]) {
      const t = this.targetOf(o);
      const d = Math.hypot(t.x - bike.x, t.z - bike.z);
      o.dist = d;
      if (o.state === 'toPickup') {
        if (d < CFG.PICKUP_RADIUS && slow) {
          o.wait = (o.wait || 0) + dt;
          if (o.wait >= CFG.WAIT_AT_RESTAURANT) this._pickup(o);
        } else o.wait = 0;
      } else if (o.state === 'toDrop' && d < CFG.PICKUP_RADIUS && slow) {
        this._deliver(o);
      }
      if (o.state !== 'done' && this.time > o.deadline + 75) this._cancel(o, 'Customer cancelled – too late!');
    }
    if (this.timeLeft <= 0 && !this.over) this.over = true;
  }

  _pickup(o) {
    if (o.cash) {
      if (this.cash < o.cost) { this._cancel(o, `Not enough cash to pay ${o.eat.n}!`); return; }
      this.cash = r10(this.cash - o.cost); this.s.food += o.cost;
      this.g.toast(`🛍️ Picked up ${o.qty}× ${o.food}. Paid ${rm(o.cost)} cash`, 'info');
    } else this.g.toast(`🛍️ Picked up ${o.qty}× ${o.food} (cashless)`, 'info');
    o.state = 'toDrop';
    this.g.sfx.pickup();
    this.g.onNav();
  }

  _deliver(o) {
    const late = this.time - o.deadline;
    let fee = o.fee, tip = 0, stars = 5, msg;
    if (o.cond < 25) {
      stars = 1; fee = 0;
      if (o.cash) { msg = `😡 Customer refused the ruined food! Lost ${rm(o.cost)}`; }
      else { this.s.penalty += 3; this.app = r10(this.app - 3); msg = '😡 Food ruined! Refund penalty -RM3.00'; }
      this.s.failed++;
      this.g.sfx.bad();
    } else {
      if (late > 0) { fee = r10(fee * 0.7); stars = late > 30 ? 2 : 3; this.s.late++; }
      else stars = o.cond > 80 ? 5 : 4;
      if (o.cond < 50) stars = Math.min(stars, 2);
      const tipChance = o.bigTipper ? 1 : 0.6;
      if (late <= 0 && Math.random() < tipChance) {
        const maxTip = Math.min(8, 1 + o.cost * 0.08) * (o.bigTipper ? 2 : 1);
        const tf = Math.min(1, (-late) / 30 + 0.3), cf = Math.max(0, (o.cond - 50) / 50);
        tip = r10(maxTip * tf * cf);
      }
      if (o.cash) { this.cash = r10(this.cash + o.cost + fee + tip); this.s.reimb += o.cost; }
      else this.app = r10(this.app + fee + tip);
      this.s.fees += fee; this.s.tips += tip; this.s.delivered++;
      msg = `✅ Delivered! +${rm(fee)}${tip ? ` + tip ${rm(tip)}` : ''} ${'★'.repeat(stars)}${o.cash ? ' (cash)' : ''}`;
      this.g.sfx.coin();
    }
    this._rate(stars);
    o.state = 'done'; o.stars = stars;
    this.active = this.active.filter(x => x !== o);
    this.history.push(o);
    this.g.toast(msg, stars >= 4 ? 'good' : stars >= 3 ? 'warn' : 'bad');
    if (this.nav === o) this.nav = this.active[0] || null;
    this.g.onNav();
  }

  _cancel(o, why) {
    if (o.state === 'toDrop' && !o.cash) { this.s.penalty += 2; this.app = r10(this.app - 2); }
    this._rate(1); this.s.failed++;
    o.state = 'done'; o.stars = 1;
    this.active = this.active.filter(x => x !== o);
    this.history.push(o);
    this.g.toast(`❌ ${why}`, 'bad'); this.g.sfx.bad();
    if (this.nav === o) this.nav = this.active[0] || null;
    this.g.onNav();
  }

  crash(power) {
    this.s.crashes++;
    const dm = this.specs.dmgMult;
    const dmg = Math.min(30, (power - 5) * 1.6 * dm);
    this.hp = Math.max(5, this.hp - dmg);
    let worst = 0;
    for (const o of this.active) if (o.state === 'toDrop') {
      const loss = Math.min(60, (power - 4) * 3.2 * dm * (o.fragile ? 1.8 : 1));
      o.cond = Math.max(0, o.cond - loss); worst = Math.max(worst, loss);
    }
    return { dmg, worst };
  }

  // ---------- fuel & tow ----------
  buyFuel(rmAmount) {
    const space = this.tank - this.fuel;
    let litres = Math.min(space, rmAmount / CFG.FUEL_PRICE);
    let cost = litres * CFG.FUEL_PRICE;
    if (cost > this.cash) { cost = Math.max(0, this.cash); litres = cost / CFG.FUEL_PRICE; }
    cost = Math.round(cost * 100) / 100;
    if (litres < 0.01) return 0;
    this.fuel += litres; this.cash = Math.round((this.cash - cost) * 100) / 100;
    this.s.fuelRM += cost; this.s.fuelL += litres;
    if (this.fuelNav) { this.fuelNav = null; this.g.onNav(); }
    return litres;
  }

  tow() {
    this.cash = r10(this.cash - CFG.TOW_COST); this.s.tow += CFG.TOW_COST;
    this.fuel = Math.max(this.fuel, 0.4);
    if (this.fuelNav) { this.fuelNav = null; this.g.onNav(); }
  }

  // ---------- end of day ----------
  summary() {
    const unfinishedCash = this.active.filter(o => o.state === 'toDrop' && o.cash).reduce((a, o) => a + o.cost, 0);
    const repair = r10((100 - this.hp) * 0.2);
    const payout = this.app;
    const before = this.cash + payout;
    const after = r10(before - this.expenses - repair);
    return {
      day: this.day, cashOnHand: this.cash, payout, expenses: this.expenses, repair, after,
      profit: r10(after - this.startCash), unfinishedCash, ...this.s, rating: this.ratingAvg,
    };
  }
}

const CUSTOMERS = ['Aisyah', 'Mei Ling', 'Kumar', 'Farid', 'Jessica', 'Ah Hock', 'Nurul', 'Rajesh', 'Siti', 'Daniel',
  'Hafiz', 'Pei Shan', 'Priya', 'Zul', 'Uncle Lim', 'Makcik Rosnah', 'Wei Jie', 'Amir', 'Kavitha', 'Ben'];
