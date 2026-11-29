import type { CarId, EngineKind, Hardware, MapDef, MapId, NitrousCfg, Tune } from './types';
import {
  type DieselPhys,
  type PetrolPhys,
  chargeTemp,
  knockLimit,
  mbt,
  petrolTrueVE,
  dieselSoiStock,
  ATM,
} from './physics';
import { clamp, round } from './util';

export interface Safety {
  egtWarn: number;
  egtDanger: number;
  egtFail: number;
  pcylWarn: number;
  pcylDanger: number;
  pcylFail: number;
  clutchStock: number;
  clutchUprated: number;
}

export interface Car {
  id: CarId;
  name: string;
  badge: string;
  engine: string;
  blurb: string;
  origin: string;
  kind: EngineKind;
  body: 'sedan' | 'coupe' | 'fastback' | 'muscle';
  paint: string;
  paintDark: string;
  redline: number;
  idle: number;
  pullStart: number;
  pullEnd: number;
  gear: string;
  kmhPer1000: number;
  inertia: number;
  safety: Safety;
  diesel?: DieselPhys;
  petrol?: PetrolPhys;
  maps: MapDef[];
  stockTune: () => Tune;
  stockHardware: () => Hardware;
}

const noNitrous = (): NitrousCfg => ({
  kit: 'none',
  armed: false,
  shot: 100,
  onRpm: 3000,
  offRpm: 6000,
  retard: 0,
  fuelPct: 100,
  heater: true,
  bottlePsi: 950,
});

const grid = (rows: number[] | null, cols: number[] | null, f: (r: number, c: number) => number) =>
  (rows ?? [0]).map((r) => (cols ?? [0]).map((c) => f(r, c)));

// ===================================================================
// Diesel
// ===================================================================
const D_RPM = [1000, 1500, 2000, 2500, 3000, 3500, 4000, 4500];
const D_PEDAL = [10, 20, 30, 40, 50, 60, 80, 100];
const D_AIR = [300, 450, 600, 750, 900, 1050, 1200, 1350];
const D_FUEL = [0, 10, 20, 30, 40, 50, 60, 70];

function dieselMaps(redline: number): MapDef[] {
  return [
    {
      id: 'driversWish',
      name: "Driver's wish",
      unit: 'mg of fuel per stroke',
      desc: 'How much fuel your right foot is asking for. More pedal, bigger request.',
      more: 'diesel-chain',
      rowLabel: 'PEDAL',
      rowAxis: D_PEDAL,
      rowFmt: (v) => `${v}%`,
      colLabel: 'rpm',
      colAxis: D_RPM,
      step: 1,
      decimals: 0,
      min: 0,
      max: 95,
      safe: { kind: 'above', value: () => 85, label: 'asking for more than the injectors can deliver' },
      rule: [
        'Only the 100% row matters on a full-throttle pull.',
        'Lift it about 5 mg above your torque limiter, so the limiters decide and not the pedal.',
        'Leave the part-pedal rows alone unless you want a twitchy throttle.',
      ],
      route: 'Select the 100% row and tap +% once or twice, so the pedal stops being the lowest in the fuel chain.',
      change: { kind: 'pct', green: [8, 20], max: 40, unit: '%' },
    },
    {
      id: 'torqueLimiter',
      name: 'Torque limiter',
      unit: 'mg of fuel per stroke',
      desc: "The ECU's ceiling on fuel at each rpm, no matter what the driver asks for.",
      more: 'diesel-chain',
      rowLabel: 'ALL',
      rowAxis: null,
      rowFmt: () => 'MAX',
      colLabel: 'rpm',
      colAxis: D_RPM,
      step: 1,
      decimals: 0,
      min: 0,
      max: 90,
      safe: { kind: 'above', value: () => 66, label: 'about 430 Nm: the stock clutch slips past here' },
      rule: [
        '+10 to 15% is a typical Stage 1 on stock parts.',
        'Past about 430 Nm the stock clutch slips. Watch the CLUTCH light.',
        'Most of the safe gain is from 3,000 rpm up, where torque is lower.',
      ],
      route: 'This is the map that makes the power. Raise it 5% at a time, then check smoke, EGT and the clutch after every pull.',
      change: { kind: 'pct', green: [15, 25], max: 45, unit: '%' },
    },
    {
      id: 'smokeLimiter',
      name: 'Smoke limiter',
      unit: 'mg of fuel per stroke',
      desc: 'Fuel needs air to burn. Each row is an amount of air in the cylinder; the number in a cell is the most fuel that much air is allowed to burn.',
      more: 'diesel-smoke',
      rowLabel: 'AIR mg',
      rowAxis: D_AIR,
      colLabel: 'rpm',
      colAxis: D_RPM,
      step: 1,
      decimals: 0,
      min: 0,
      max: 90,
      safe: { kind: 'above', value: (row) => row / 17, label: 'richer than AFR 17: black smoke' },
      rule: [
        'Air (the row) divided by fuel (the cell) is the AFR. Keep it at 17 or more for no visible smoke.',
        'Under about 16 you get black smoke, hot EGT and wasted fuel.',
        'Want more fuel? Add boost first, so the rows with more air get used.',
      ],
      route: 'Leave the low-air rows alone. After adding boost, lift only the high-air rows a few mg, keeping every cell at AFR 17 or more.',
      change: { kind: 'pct', green: [5, 17], max: 35, unit: '%' },
    },
    {
      id: 'boostTarget',
      name: 'Boost target',
      unit: 'mbar absolute',
      desc: 'How much boost the ECU asks the turbo for. More boost means more air, which leaves room for more fuel.',
      more: 'turbo-basics',
      rowLabel: 'FUEL mg',
      rowAxis: D_FUEL,
      colLabel: 'rpm',
      colAxis: D_RPM,
      step: 10,
      decimals: 0,
      min: 1000,
      max: 3200,
      safe: { kind: 'above', value: () => 2700, label: "past the turbo's safe range (2700 mbar)" },
      rule: [
        '+100 to +200 mbar is a typical Stage 1.',
        '1013 mbar absolute is no boost at all. 2350 absolute is 1.34 bar on a boost gauge.',
        "Past 2700 mbar this turbo is outside its safe range and spins too fast.",
      ],
      route: 'Add boost where the smoke limiter holds fuel back, usually the high-fuel rows from 2,500 rpm up. Then raise the boost limiter so overshoot does not trip limp mode.',
      change: { kind: 'abs', green: [100, 200], max: 450, unit: 'mbar' },
    },
    {
      id: 'boostLimiter',
      name: 'Boost limiter',
      unit: 'mbar absolute',
      desc: "The ECU's panic line. If real boost climbs above this number, the ECU assumes something is broken and drops into limp mode.",
      more: 'turbo-control',
      rowLabel: '',
      rowAxis: null,
      colLabel: '',
      colAxis: null,
      step: 25,
      decimals: 0,
      min: 1800,
      max: 3200,
      single: {
        lo: 2000,
        hi: 3000,
        dangerFrom: 2700,
        dangerLabel: "Past the turbo's safe range (2700+)",
        note: (v, s) => `= ${((v - 1013) / 1000).toFixed(2)} bar on a boost gauge · stock is ${s} mbar`,
      },
      safe: { kind: 'above', value: () => 2700, label: "past the turbo's safe range" },
      rule: [
        'Keep it about 150 mbar above your highest boost target: boost overshoots a little while the turbo spools.',
        'It is a safety net, never a way to make power.',
      ],
      route: 'Raise it in 25 to 50 mbar steps after you raise the boost target. If LIMP lights up, real boost went over this line.',
      change: { kind: 'abs', green: [50, 150], max: 400, unit: 'mbar' },
    },
    {
      id: 'injectionTiming',
      name: 'Injection timing',
      unit: 'degrees before top dead centre',
      desc: 'When the fuel gets sprayed in. Fuel takes a moment to light, so the injector fires just before the piston reaches the top. Bigger number = earlier.',
      more: 'diesel-timing',
      rowLabel: 'FUEL mg',
      rowAxis: D_FUEL,
      colLabel: 'rpm',
      colAxis: D_RPM,
      step: 0.5,
      decimals: 1,
      min: -4,
      max: 30,
      safe: { kind: 'above', value: (r, c, s) => s + 3, label: 'more than 3° over stock: cylinder pressure climbs fast' },
      rule: [
        '+1 to +2° over stock is plenty: a little more power and cooler EGT.',
        'Every extra degree adds about 4 to 5 bar of cylinder pressure.',
        'Too early and the fuel burns while the piston is still rising: knocking, then bent rods.',
      ],
      route: 'Small changes across the whole map. Select all, then tap + or − half a degree at a time.',
      change: { kind: 'abs', green: [0.5, 2], max: 5, unit: '°' },
    },
    revLimiterDef(redline),
  ];
}

function revLimiterDef(redline: number): MapDef {
  return {
    id: 'revLimiter',
    name: 'Rev limiter',
    unit: 'rpm',
    desc: 'The highest rpm the ECU allows. A soft cut eases the fuel off; a hard cut chops it all at once and bangs off the limit.',
    more: 'rev-limiter',
    rowLabel: '',
    rowAxis: null,
    colLabel: '',
    colAxis: null,
    step: 50,
    decimals: 0,
    min: redline - 1500,
    max: redline + 1500,
    single: {
      lo: redline - 800,
      hi: redline + 1000,
      dangerFrom: redline + 300,
      dangerLabel: 'Valve float zone',
      note: (v, s) => `stock is ${s} rpm · the engine is designed for ${redline} rpm`,
    },
    safe: { kind: 'above', value: () => redline + 300, label: 'past the valvetrain safe line' },
    rule: [
      'Leave it within 200 rpm of stock unless the engine has been built for more.',
      'Hard cut sounds great and is harder on the drivetrain.',
    ],
    route: 'Pick soft or hard cut below the map, and keep the limit near stock.',
    change: { kind: 'abs', green: [0, 200], max: 1000, unit: 'rpm' },
  };
}

function dieselStockTune(): Tune {
  const maps: Partial<Record<MapId, number[][]>> = {};
  maps.driversWish = grid(D_PEDAL, D_RPM, (p, rpm) => {
    const x = p / 100;
    const droop = 1 - 0.03 * (1 - x) * ((rpm - 1000) / 3500);
    return Math.round(60 * Math.pow(x, 0.93) * droop);
  });
  maps.torqueLimiter = [[34, 46, 52, 52, 52, 48, 44, 38]];
  maps.smokeLimiter = grid(D_AIR, D_RPM, (air, rpm) => {
    const hi = rpm >= 4000 ? (rpm >= 4500 ? 0.88 : 0.94) : rpm >= 3500 ? 0.97 : 1;
    return Math.round(Math.min(54, air / 18.7) * hi);
  });
  const shape = (rpm: number) =>
    ({ 1000: 0.11, 1500: 0.55, 2000: 0.95, 2500: 1, 3000: 1, 3500: 0.96, 4000: 0.89, 4500: 0.82 } as Record<number, number>)[rpm];
  maps.boostTarget = grid(D_FUEL, D_RPM, (fuel, rpm) => {
    const g = 1340 * Math.pow(Math.min(1, fuel / 50), 0.8);
    return Math.round((1010 + g * shape(rpm)) / 10) * 10;
  });
  maps.boostLimiter = [[2500]];
  maps.injectionTiming = grid(D_FUEL, D_RPM, (fuel, rpm) => Math.round(dieselSoiStock(rpm, fuel) * 2) / 2);
  maps.revLimiter = [[4800]];
  return { maps, revMode: 'soft', knockControl: true, octane: 98, nitrous: noNitrous() };
}

const stockHw = (injectorCc: number): Hardware => ({
  intercooler: 'stock',
  clutch: 'stock',
  turbo: 'stock',
  injectorCc,
  pump: 'stock',
  faults: {},
});

// ===================================================================
// Petrol
// ===================================================================
function petrolMaps(rows: number[], cols: number[], phys: PetrolPhys, redline: number, turbocharged: boolean, turboSafe: number): MapDef[] {
  const defs: MapDef[] = [
    {
      id: 'fuelVE',
      name: 'Fuel VE',
      unit: '% volumetric efficiency',
      desc: "The ECU's guess at how much air fills each cylinder. It works out the fuel from this guess, so a wrong guess means a wrong AFR.",
      more: 'petrol-ve',
      rowLabel: 'kPa',
      rowAxis: rows,
      colLabel: 'rpm',
      colAxis: cols,
      step: 0.5,
      decimals: 1,
      min: 20,
      max: 150,
      rule: [
        'Lean AFR means the engine gets more air than the ECU thinks: raise VE there.',
        'New VE = old VE × measured AFR ÷ target AFR. Apply correction does exactly that.',
        'If a cell stays lean after a correction, it is not a VE problem. Look at the fuel system.',
      ],
      route: 'Make a pull, press Apply correction, pull again. Repeat until the AFR sits within 0.3 of the target.',
      change: { kind: 'pct', green: [0, 8], max: 25, unit: '%' },
    },
    {
      id: 'afrTarget',
      name: 'AFR target',
      unit: 'air-fuel ratio (petrol)',
      desc: 'The mixture you want. 14.7 burns everything cleanly; at full load you run richer so the extra fuel cools the chamber.',
      more: 'petrol-afr',
      rowLabel: 'kPa',
      rowAxis: rows,
      colLabel: 'rpm',
      colAxis: cols,
      step: 0.1,
      decimals: 1,
      min: 9.5,
      max: 16,
      safe: { kind: 'above', value: (r) => (r >= 130 ? 12.6 : r >= 95 ? 13.4 : 16), label: 'too lean for this load' },
      rule: [
        'Cruise 14.7, full throttle without boost 12.5 to 13.0, on boost 11.5 to 12.0.',
        'Leaner makes a touch more power and a lot more heat and knock.',
        'Richer than 11 just washes power away.',
      ],
      route: 'Usually you leave it alone. If EGT runs hot on boost, bring the boost rows down to 11.5.',
      change: { kind: 'abs', green: [0, 0.5], max: 2, unit: 'AFR' },
    },
    {
      id: 'ignition',
      name: 'Ignition timing',
      unit: 'degrees before top dead centre',
      desc: 'When the spark fires. More advance makes more torque up to the best point (MBT). Past that it only makes heat and knock.',
      more: 'petrol-spark',
      rowLabel: 'kPa',
      rowAxis: rows,
      colLabel: 'rpm',
      colAxis: cols,
      step: 0.5,
      decimals: 1,
      min: -5,
      max: 45,
      safe: {
        kind: 'above',
        value: (r, c) => knockLimit(phys, c, r, refIat(r), refAfr(r, phys), 98) - 0.5,
        label: 'past the knock line on 98 fuel',
      },
      rule: [
        'Change it 1° at a time, then pull again.',
        'If a degree adds no torque, you are at MBT: take it back out.',
        'Knock shows up first as KR (knock retard) in the log. Stay 2° below where it starts.',
      ],
      route: 'Add timing in the cells the pull used, one degree at a time. Stop at the first knock, or when torque stops rising.',
      change: { kind: 'abs', green: [0, 3], max: 8, unit: '°' },
    },
  ];
  if (turbocharged) {
    defs.push(
      {
        id: 'boostTarget',
        name: 'Boost target',
        unit: 'bar (gauge)',
        desc: 'How much boost the wastegate controller aims for at each rpm.',
        more: 'turbo-control',
        rowLabel: 'ALL',
        rowAxis: null,
        rowFmt: () => 'BAR',
        colLabel: 'rpm',
        colAxis: cols,
        step: 0.05,
        decimals: 2,
        min: 0,
        max: 2.6,
        safe: { kind: 'above', value: () => turboSafe, label: "past the turbo's efficient range" },
        rule: [
          'Go up 0.1 to 0.2 bar at a time.',
          'More boost needs more fuel (watch injector duty) and less timing.',
          "Past the turbo's safe line it mostly just heats the air.",
        ],
        route: 'Raise it from where the turbo is fully spooled up to the redline, then check AFR, knock and duty.',
        change: { kind: 'abs', green: [0.1, 0.3], max: 1.0, unit: 'bar' },
      },
      {
        id: 'boostLimiter',
        name: 'Overboost cut',
        unit: 'bar (gauge)',
        desc: 'If real boost passes this line the ECU cuts fuel to save the engine. Keep it above your target, but not miles above.',
        more: 'turbo-control',
        rowLabel: '',
        rowAxis: null,
        colLabel: '',
        colAxis: null,
        step: 0.05,
        decimals: 2,
        min: 0.3,
        max: 3,
        single: {
          lo: 0.5,
          hi: 2.6,
          dangerFrom: turboSafe + 0.25,
          dangerLabel: 'Too far above the turbo to protect anything',
          note: (v, s) => `${(v * 14.5).toFixed(1)} psi · stock is ${s.toFixed(2)} bar`,
        },
        rule: [
          'Keep it 0.15 to 0.25 bar above your highest boost target.',
          'Boost overshoots while the turbo spools, so too tight a cut trips on every pull.',
        ],
        route: 'Raise it in 0.05 bar steps whenever you raise the boost target.',
        change: { kind: 'abs', green: [0.05, 0.25], max: 1, unit: 'bar' },
      },
    );
  }
  defs.push(revLimiterDef(redline));
  return defs;
}

const refIat = (map: number) => 32 + Math.max(0, map - 100) * 0.12;
const refAfr = (map: number, p: PetrolPhys) => stockAfr(map, p.turbo ? 0 : 1);

function stockAfr(map: number, na: number): number {
  if (map <= 60) return 14.7;
  if (map <= 80) return 14.7 - ((map - 60) / 20) * 0.9;
  if (map <= 100) return 13.8 - ((map - 80) / 20) * (na ? 1.0 : 0.8);
  if (map <= 130) return 13.0 - ((map - 100) / 30) * 1.0;
  if (map <= 160) return 12.0 - ((map - 130) / 30) * 0.4;
  return 11.6 - Math.min(0.2, ((map - 160) / 60) * 0.2);
}

function petrolStockTune(car: { rows: number[]; cols: number[]; phys: PetrolPhys; boost: number[] | null; overboost: number; revLimit: number }): Tune {
  const { rows, cols, phys } = car;
  const na = phys.turbo ? 0 : 1;
  const maps: Partial<Record<MapId, number[][]>> = {};
  maps.fuelVE = grid(rows, cols, (r, c) => round(petrolTrueVE(phys, c, r) * 100 * 2, 0) / 2);
  maps.afrTarget = grid(rows, cols, (r) => round(stockAfr(r, na), 1));
  maps.ignition = grid(rows, cols, (r, c) => {
    const afr = stockAfr(r, na);
    const kl = knockLimit(phys, c, r, refIat(r) + 6, afr, 98) - 1.5;
    const best = mbt(phys, c, r);
    return Math.round(Math.min(best, kl) * 2) / 2;
  });
  if (car.boost) maps.boostTarget = [car.boost];
  if (phys.turbo) maps.boostLimiter = [[car.overboost]];
  maps.revLimiter = [[car.revLimit]];
  return { maps, revMode: 'soft', knockControl: true, octane: 98, nitrous: noNitrous() };
}

// ===================================================================
// The garage
// ===================================================================
const haldenPhys: DieselPhys = {
  vcyl: 0.492e-3,
  cyl: 4,
  ve: [
    [1000, 0.86],
    [1500, 0.89],
    [2000, 0.92],
    [2500, 0.93],
    [3000, 0.92],
    [3500, 0.9],
    [4000, 0.87],
    [4500, 0.83],
  ],
  kT: 6.9,
  fricA: 12,
  fricB: 0.004,
  cr: 16.5,
  turboGain: 215,
  turboE0: 62,
  spoolRpm: 1420,
  spoolW: 200,
  turboSafeAbs: 270,
  icStock: 0.68,
  icBig: 0.86,
};

const kisoPhys: PetrolPhys = {
  vcyl: 0.4995e-3,
  cyl: 4,
  ve: [
    [1000, 0.78],
    [2000, 0.86],
    [3000, 0.91],
    [4000, 0.94],
    [5000, 0.955],
    [5500, 0.95],
    [6000, 0.925],
    [6500, 0.885],
    [7000, 0.835],
    [7500, 0.78],
  ],
  kAir: 0.094,
  fricA: 14,
  fricB: 0.0035,
  mbtBase: 25,
  mbtRpmGain: 7,
  klBase: 24,
  klRpmGain: 5,
  klBoost: 0.115,
  turbo: {
    stock: { spoolRpm: 3300, spoolW: 330, maxBar: 1.25, chokeRpm: 6000, chokeRate: 0.12, eff: 0.68, safeBar: 1.15 },
    hybrid: { spoolRpm: 3700, spoolW: 360, maxBar: 1.7, chokeRpm: 6800, chokeRate: 0.1, eff: 0.72, safeBar: 1.55 },
  },
  icStock: 0.62,
  icBig: 0.85,
  injectorStock: 480,
  pumpStock: 26,
  pumpUprated: 48,
  basePressure: 3,
};

const roninPhys: PetrolPhys = {
  vcyl: 0.4997e-3,
  cyl: 6,
  ve: [
    [1000, 0.82],
    [2000, 0.9],
    [3000, 0.95],
    [4000, 0.98],
    [4500, 0.98],
    [5000, 0.97],
    [5500, 0.94],
    [6000, 0.9],
    [6500, 0.85],
    [7000, 0.8],
  ],
  kAir: 0.091,
  fricA: 18,
  fricB: 0.004,
  mbtBase: 24,
  mbtRpmGain: 7,
  klBase: 25.5,
  klRpmGain: 5,
  klBoost: 0.11,
  turbo: {
    stock: { spoolRpm: 2400, spoolW: 260, maxBar: 1.35, chokeRpm: 5800, chokeRate: 0.15, eff: 0.72, safeBar: 1.25 },
    hybrid: { spoolRpm: 3450, spoolW: 330, maxBar: 2.3, chokeRpm: 6600, chokeRate: 0.12, eff: 0.75, safeBar: 2.1 },
  },
  icStock: 0.7,
  icBig: 0.88,
  injectorStock: 550,
  pumpStock: 40,
  pumpUprated: 72,
  basePressure: 3,
};

const bravadoPhys: PetrolPhys = {
  vcyl: 0.708e-3,
  cyl: 8,
  ve: [
    [1000, 0.82],
    [2000, 0.88],
    [3000, 0.91],
    [4000, 0.93],
    [4500, 0.93],
    [5000, 0.9],
    [5500, 0.86],
    [6000, 0.81],
    [6500, 0.76],
  ],
  kAir: 0.079,
  fricA: 30,
  fricB: 0.004,
  mbtBase: 27,
  mbtRpmGain: 3,
  klBase: 29.5,
  klRpmGain: 2,
  klBoost: 0.1,
  turbo: null,
  icStock: 0,
  icBig: 0,
  injectorStock: 315,
  pumpStock: 34,
  pumpUprated: 55,
  basePressure: 4,
};

const K_ROWS = [40, 70, 100, 130, 160, 190, 220, 250];
const K_COLS = [2000, 2500, 3000, 3500, 4000, 4500, 5000, 5500, 6000, 6500, 7000, 7500];
const R_ROWS = [40, 70, 100, 140, 180, 220, 260, 300];
const R_COLS = [1500, 2000, 2500, 3000, 3500, 4000, 4500, 5000, 5500, 6000, 6500, 7000];
const B_ROWS = [20, 30, 40, 50, 60, 70, 85, 100];
const B_COLS = [1000, 1500, 2000, 2500, 3000, 3500, 4000, 4500, 5000, 5500, 6000, 6500];

const kisoBoost = K_COLS.map((c) => (c <= 2000 ? 0.45 : c <= 2500 ? 0.58 : c <= 3000 ? 0.7 : c <= 6000 ? 0.75 : c <= 6500 ? 0.73 : c <= 7000 ? 0.71 : 0.69));
const roninBoost = R_COLS.map((c) => (c <= 1500 ? 0.6 : c <= 2000 ? 0.95 : c <= 5500 ? 1.1 : c <= 6000 ? 1.05 : c <= 6500 ? 1.0 : 0.95));

export const CARS: Record<CarId, Car> = {
  halden: {
    id: 'halden',
    name: 'Halden 2.0 CRD',
    badge: 'DIESEL',
    engine: '2.0 common-rail diesel · 4 cyl',
    blurb: 'A family saloon with a torquey diesel. Fuel limiters, smoke and cylinder pressure.',
    origin: 'DE',
    kind: 'diesel',
    body: 'sedan',
    paint: '#8c9198',
    paintDark: '#4c5158',
    redline: 4500,
    idle: 850,
    pullStart: 1000,
    pullEnd: 4500,
    gear: '4th',
    kmhPer1000: 33,
    inertia: 1.75,
    safety: { egtWarn: 780, egtDanger: 820, egtFail: 920, pcylWarn: 160, pcylDanger: 180, pcylFail: 215, clutchStock: 430, clutchUprated: 620 },
    diesel: haldenPhys,
    maps: dieselMaps(4500),
    stockTune: dieselStockTune,
    stockHardware: () => stockHw(0),
  },
  kiso: {
    id: 'kiso',
    name: 'Kiso 2.0 T',
    badge: 'TURBO',
    engine: '2.0 turbo petrol · 4 cyl',
    blurb: 'A light rear-drive coupé with a small turbo. Fuel tables, spark and knock.',
    origin: 'JP',
    kind: 'petrol',
    body: 'coupe',
    paint: '#c8302c',
    paintDark: '#7a1b19',
    redline: 7300,
    idle: 900,
    pullStart: 2500,
    pullEnd: 7300,
    gear: '4th',
    kmhPer1000: 25,
    inertia: 3.2,
    safety: { egtWarn: 920, egtDanger: 960, egtFail: 1060, pcylWarn: 999, pcylDanger: 999, pcylFail: 9999, clutchStock: 520, clutchUprated: 750 },
    petrol: kisoPhys,
    maps: petrolMaps(K_ROWS, K_COLS, kisoPhys, 7300, true, 1.15),
    stockTune: () => petrolStockTune({ rows: K_ROWS, cols: K_COLS, phys: kisoPhys, boost: kisoBoost, overboost: 1.0, revLimit: 7400 }),
    stockHardware: () => stockHw(480),
  },
  ronin: {
    id: 'ronin',
    name: 'Ronin 3.0 T',
    badge: 'TURBO',
    engine: '3.0 turbo inline-six',
    blurb: 'A big-power fastback. Turbos, injectors, fuel pumps and customer faults.',
    origin: 'JP',
    kind: 'petrol',
    body: 'fastback',
    paint: '#2f5fd0',
    paintDark: '#1a3478',
    redline: 7000,
    idle: 750,
    pullStart: 2500,
    pullEnd: 7000,
    gear: '4th',
    kmhPer1000: 27,
    inertia: 1.55,
    safety: { egtWarn: 920, egtDanger: 960, egtFail: 1060, pcylWarn: 999, pcylDanger: 999, pcylFail: 9999, clutchStock: 900, clutchUprated: 1200 },
    petrol: roninPhys,
    maps: petrolMaps(R_ROWS, R_COLS, roninPhys, 7000, true, 1.25),
    stockTune: () => petrolStockTune({ rows: R_ROWS, cols: R_COLS, phys: roninPhys, boost: roninBoost, overboost: 1.4, revLimit: 7100 }),
    stockHardware: () => stockHw(550),
  },
  bravado: {
    id: 'bravado',
    name: 'Bravado 5.7 V8',
    badge: 'V8 · N2O',
    engine: '5.7 V8 · naturally aspirated',
    blurb: 'An old-school muscle car with a nitrous kit in the boot. Wet, dry, bottle pressure and timing.',
    origin: 'US',
    kind: 'petrol',
    body: 'muscle',
    paint: '#3d424c',
    paintDark: '#1c1f25',
    redline: 6000,
    idle: 700,
    pullStart: 2000,
    pullEnd: 6000,
    gear: '4th',
    kmhPer1000: 36,
    inertia: 1.7,
    safety: { egtWarn: 880, egtDanger: 930, egtFail: 1030, pcylWarn: 999, pcylDanger: 999, pcylFail: 9999, clutchStock: 900, clutchUprated: 1200 },
    petrol: bravadoPhys,
    maps: petrolMaps(B_ROWS, B_COLS, bravadoPhys, 6000, false, 0),
    stockTune: () => {
      const t = petrolStockTune({ rows: B_ROWS, cols: B_COLS, phys: bravadoPhys, boost: null, overboost: 0, revLimit: 6200 });
      t.nitrous = { ...t.nitrous, kit: 'wet', offRpm: 6000 };
      return t;
    },
    stockHardware: () => stockHw(315),
  },
};

export const CAR_ORDER: CarId[] = ['halden', 'kiso', 'ronin', 'bravado'];

export function mapDef(car: Car, id: MapId): MapDef | undefined {
  return car.maps.find((m) => m.id === id);
}

export function turboSpec(car: Car, hw: Hardware) {
  const t = car.petrol?.turbo;
  if (!t) return null;
  return hw.turbo === 'hybrid' && t.hybrid ? t.hybrid : t.stock;
}

/** kPa gauge → absolute */
export const abs = (gaugeKpa: number) => gaugeKpa + ATM;
export const clampMap = (def: MapDef, v: number) => clamp(v, def.min, def.max);
