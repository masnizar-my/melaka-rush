// Game tuning & economy. All money in Malaysian Ringgit (RM).
export const CFG = {
  // ---- shift ----
  SHIFT_SECONDS: 540,          // 9 real minutes per shift (was 6 min)
  SHIFT_START_HOUR: 11,        // 11:00 -> 17:00 lunch + tea shift
  SHIFT_HOURS: 6,
  SURGE_FROM: 12, SURGE_TO: 14, SURGE_MULT: 1.35,

  // ---- wallet ----
  START_CASH: 60,
  START_FUEL: 3.0,             // litres
  DAILY_EXPENSES_BASE: 20,     // rent share + bike loan + own makan
  DAILY_EXPENSES_STEP: 3,      // grows each day
  TOW_COST: 10,

  // ---- fuel ----
  FUEL_PRICE: 1.99,            // RON95 (BUDI95) per litre
  TANK: 4.0,                   // default litres (kapchai class)
  FUEL_PER_M: 1 / 6000,        // litres per metre at cruise (game-scaled)
  FUEL_IDLE: 0.0006,           // litres per second idling
  BOOST_FUEL_MULT: 1.8,

  // ---- orders ----
  MAX_CARRY: 2,
  MAX_OFFERS: 3,
  OFFER_EVERY: [5, 9],         // seconds between new offers
  OFFER_TTL: 28,
  BASE_FEE: 4.0,
  FEE_PER_KM: 1.6,
  CASH_ORDER_CHANCE: 0.35,
  PICKUP_RADIUS: 9,
  STOP_SPEED: 4.5,             // m/s – must slow down to hand over food
  EXPECTED_SPEED: 10.5,        // m/s used to set deadlines
  DEADLINE_SLACK: 35,          // seconds
  WAIT_AT_RESTAURANT: 1.2,     // seconds to grab the bag

  // ---- bike & wheelie ----
  MAX_SPEED: 22,               // m/s (~80 km/h)
  BOOST_SPEED: 30,
  OFFROAD_SPEED: 12,
  ACCEL: 9, BOOST_ACCEL: 15, BRAKE: 20, REVERSE_SPEED: 4,
  CRASH_SPEED: 10,
  WHEELIE_DURATION: 3.5,       // seconds of wheelie speed burst
  WHEELIE_COOLDOWN: 7.5,       // seconds after wheelie ends before next pop
  WHEELIE_SPEED_MULT: 1.18,    // top speed multiplier above boostSpeed during wheelie
  WHEELIE_ACCEL_MULT: 1.35,

  // ---- world ----
  GRID_CELL: 2,                // collision grid metres per cell
  TRAFFIC_CARS: 42,
  QUALITY: { low: { pr: 0.85, fog: 300 }, high: { pr: 1.5, fog: 440 } },
};

// Parody Malaysian delivery motorcycle lineup
export const BIKES = [
  {
    id: 'kapchai110',
    name: 'ExLima 110',
    tag: 'Classic 110cc kapchai – frugal & reliable',
    price: 0,
    color: 0xd7263d,
    accent: 0xf5f5f5,
    wheelColor: 0x1a1a1a,
    tank: 4.0,
    maxSpeed: 22.0,
    boostSpeed: 30.0,
    accel: 9.0,
    boostAccel: 15.0,
    brake: 20.0,
    handling: 1.00,
    fuelMult: 1.00,
    dmgMult: 1.00,
    pitch: 1.00,
  },
  {
    id: 'sukan150',
    name: 'Ysuku 150R',
    tag: '150cc sport moped – quick pickup & sharp turns',
    price: 120,
    color: 0x1565c0,
    accent: 0x00e5ff,
    wheelColor: 0xd4af37,
    tank: 4.8,
    maxSpeed: 25.5,
    boostSpeed: 34.0,
    accel: 11.5,
    boostAccel: 18.0,
    brake: 23.0,
    handling: 1.14,
    fuelMult: 1.06,
    dmgMult: 0.95,
    pitch: 1.12,
  },
  {
    id: 'skuter155',
    name: 'MaxiSkut 155',
    tag: 'Touring maxi-scooter – huge tank & plush ride',
    price: 190,
    color: 0xf0ece1,
    accent: 0xd4af37,
    wheelColor: 0x263238,
    tank: 7.2,
    maxSpeed: 24.5,
    boostSpeed: 32.5,
    accel: 10.5,
    boostAccel: 16.5,
    brake: 24.5,
    handling: 1.20,
    fuelMult: 0.92,
    dmgMult: 0.80,
    pitch: 0.90,
  },
  {
    id: 'super250',
    name: 'Rimau 250',
    tag: '250cc twin streetfighter – brutal speed & brakes',
    price: 320,
    color: 0x212121,
    accent: 0xff6d00,
    wheelColor: 0xff6d00,
    tank: 10.0,
    maxSpeed: 29.5,
    boostSpeed: 39.0,
    accel: 14.5,
    boostAccel: 22.5,
    brake: 27.5,
    handling: 1.28,
    fuelMult: 1.16,
    dmgMult: 0.88,
    pitch: 0.80,
  },
];

export const UPGRADES = {
  fuel: {
    name: '⛽ Fuel Tank & EFI',
    costs: [25, 50, 85],
    desc: (lv) => `+${(lv * 0.8).toFixed(1)}L capacity, -${lv * 4}% fuel burn`,
  },
  speed: {
    name: '⚡ Engine & Exhaust',
    costs: [30, 60, 100],
    desc: (lv) => `+${Math.round(lv * 1.8 * 3.6)} km/h top speed & faster pickup`,
  },
  handling: {
    name: '🛞 Tyres, Shock & Brakes',
    costs: [25, 50, 85],
    desc: (lv) => `+${lv * 12}% corner grip & brakes, -${lv * 10}% crash shock`,
  },
};

export function getBikeDef(id) {
  return BIKES.find(b => b.id === id) || BIKES[0];
}

export function getBikeSpecs(save, bikeId = save?.bike) {
  const b = getBikeDef(bikeId);
  const u = (save?.upgrades && save.upgrades[b.id]) || { fuel: 0, speed: 0, handling: 0 };
  const fl = u.fuel || 0, sl = u.speed || 0, hl = u.handling || 0;
  const handling = b.handling + hl * 0.12;
  return {
    id: b.id,
    name: b.name,
    def: b,
    levels: { fuel: fl, speed: sl, handling: hl },
    tank: +(b.tank + fl * 0.8).toFixed(1),
    maxSpeed: b.maxSpeed + sl * 1.8,
    boostSpeed: b.boostSpeed + sl * 2.1,
    offroadSpeed: CFG.OFFROAD_SPEED + sl * 0.8 + hl * 0.6,
    accel: b.accel + sl * 1.4,
    boostAccel: b.boostAccel + sl * 2.0,
    brake: b.brake + hl * 3.5,
    handling,
    fuelMult: b.fuelMult * (1 - fl * 0.04),
    dmgMult: b.dmgMult * (1 - hl * 0.10),
    pitch: b.pitch,
  };
}

export const BRAND = {
  name: 'GrabLah Food',
  sub: 'Melaka Rush',
  color: '#00b14f',
};

// Parody fuel brands
export const FUEL_BRANDS = {
  Petronas: { n: 'Petronaz', c: 0x00a19a },
  Shell: { n: 'Shellz', c: 0xf7d117 },
  Petron: { n: 'Petrol-On', c: 0x0033a0 },
  BHPetrol: { n: 'BHPetroli', c: 0x00843d },
  Caltex: { n: 'Kaltex', c: 0xe2231a },
  Five: { n: 'Lima', c: 0xff6600 },
};

export const DEFAULT_PLATE = 'MCG 4821';

export const PLATES = [
  { p: 'MCG 4821', tag: 'Stock Melaka registration', price: 0 },
  { p: 'TAPAU 88', tag: 'King of Bungkus', price: 55 },
  { p: 'LAJU 99', tag: 'Pecut Special', price: 65 },
  { p: 'MKA 1511', tag: 'Heritage Melaka', price: 75 },
  { p: 'PADU 1', tag: '5-Star Rider Legend', price: 120 },
  { p: 'M 88', tag: 'Classic 2-Digit Melaka', price: 140 },
  { p: 'BOSS 1', tag: 'Towkay Jalanan', price: 190 },
  { p: 'MLK 1', tag: 'No. 1 Bandar Melaka VIP', price: 250 },
];

export function sanitizePlate(raw) {
  return String(raw || '').toUpperCase().replace(/[^A-Z0-9 ]/g, '').replace(/\s+/g, ' ').trim().slice(0, 9);
}

export function customPlatePrice(text) {
  const p = sanitizePlate(text);
  if (p.length < 2) return 0;
  const preset = PLATES.find(x => x.p === p);
  if (preset) return preset.price;
  const digits = (p.match(/\d/g) || []).length;
  if (digits <= 1) return 180; // 1-digit Golden / pure-alpha VIP
  if (digits === 2) return 95; // 2-digit Semi-VIP
  return 40;                   // standard 3-4 digit custom plate
}

export const RIDER_TITLES = [
  { id: 'Member', min: 0, color: '#b0bec5', bg: '#263238', sub: 'Pelatih Jalanan' },
  { id: 'Gold', min: 600, color: '#ffd54f', bg: '#4a3800', sub: 'Penghantar Handal' },
  { id: 'Platinum', min: 1800, color: '#4dd0e1', bg: '#003b44', sub: 'Otai Melaka' },
  { id: 'Ultimate', min: 4000, color: '#ea80fc', bg: '#3e0052', sub: 'Raja Jalanan' },
];

export function getRiderStats(save) {
  const deliveries = Math.max(0, Math.floor(save?.totalDeliveries || 0));
  const earned = Math.max(0, Number(save?.totalEarned || 0));
  const bestCash = Math.max(0, Number(save?.best || save?.cash || 0));
  const ratingAvg = save?.ratingN ? +(save.rating / save.ratingN).toFixed(2) : 5.0;
  const score = Math.round(deliveries * 50 + earned + bestCash + ratingAvg * 20);
  let idx = 0;
  for (let i = RIDER_TITLES.length - 1; i >= 0; i--) {
    if (score >= RIDER_TITLES[i].min) { idx = i; break; }
  }
  const title = RIDER_TITLES[idx];
  const nextTitle = RIDER_TITLES[idx + 1] || null;
  const pct = nextTitle
    ? Math.max(0, Math.min(100, ((score - title.min) / (nextTitle.min - title.min)) * 100))
    : 100;
  return { score, deliveries, earned, bestCash, ratingAvg, title, nextTitle, pct };
}
