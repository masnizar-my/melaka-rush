// Game tuning & economy. All money in Malaysian Ringgit (RM).
export const CFG = {
  // ---- shift ----
  SHIFT_SECONDS: 360,          // real seconds per shift
  SHIFT_START_HOUR: 11,        // 11:00 -> 15:00 lunch shift
  SHIFT_HOURS: 4,
  SURGE_FROM: 12, SURGE_TO: 13.5, SURGE_MULT: 1.35,

  // ---- wallet ----
  START_CASH: 60,
  START_FUEL: 3.0,             // litres
  DAILY_EXPENSES_BASE: 20,     // rent share + bike loan + own makan
  DAILY_EXPENSES_STEP: 3,      // grows each day
  TOW_COST: 10,

  // ---- fuel ----
  FUEL_PRICE: 1.99,            // RON95 (BUDI95) per litre
  TANK: 4.0,                   // litres (kapchai class)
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

  // ---- bike ----
  MAX_SPEED: 22,               // m/s (~80 km/h)
  BOOST_SPEED: 30,
  OFFROAD_SPEED: 12,
  ACCEL: 9, BOOST_ACCEL: 15, BRAKE: 20, REVERSE_SPEED: 4,
  CRASH_SPEED: 10,

  // ---- world ----
  GRID_CELL: 2,                // collision grid metres per cell
  TRAFFIC_CARS: 42,
  QUALITY: { low: { pr: 0.85, fog: 300 }, high: { pr: 1.5, fog: 440 } },
};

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
