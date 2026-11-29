import { clamp, curve } from './util';

export const AMBIENT_C = 25;
export const ATM = 101.3; // kPa

export interface DieselPhys {
  vcyl: number; // m^3 per cylinder
  cyl: number;
  ve: [number, number][];
  kT: number; // Nm per mg of fuel per stroke (whole engine, indicated)
  fricA: number;
  fricB: number;
  cr: number;
  turboGain: number; // kPa the turbo can add at full energy
  turboE0: number;
  spoolRpm: number;
  spoolW: number;
  turboSafeAbs: number; // kPa abs
  icStock: number;
  icBig: number;
}

export interface TurboSpec {
  spoolRpm: number;
  spoolW: number;
  maxBar: number;
  chokeRpm: number;
  chokeRate: number; // bar lost per 1000 rpm past chokeRpm
  eff: number;
  safeBar: number;
}

export interface PetrolPhys {
  vcyl: number;
  cyl: number;
  ve: [number, number][];
  kAir: number; // Nm per mg of air per cylinder (indicated, whole engine scales by cyl)
  fricA: number;
  fricB: number;
  mbtBase: number;
  mbtRpmGain: number;
  klBase: number;
  klRpmGain: number;
  klBoost: number;
  turbo: { stock: TurboSpec; hybrid?: TurboSpec } | null;
  icStock: number;
  icBig: number;
  injectorStock: number;
  pumpStock: number; // g/s of fuel the pump can move at base pressure
  pumpUprated: number;
  basePressure: number; // bar
}

export const airDensity = (kPaAbs: number, tC: number) => (kPaAbs * 1000) / (287.05 * (tC + 273.15));

/** Compressor outlet temperature, then what is left after the intercooler. */
export function chargeTemp(pr: number, eff: number, icEff: number, soak = 0): number {
  const tin = AMBIENT_C + 273.15;
  const tout = tin * (1 + (Math.pow(Math.max(pr, 1), 0.2857) - 1) / eff);
  const after = tout - icEff * (tout - tin);
  return after - 273.15 + soak;
}

// ---------- diesel ----------
export const dieselVE = (p: DieselPhys, rpm: number) => curve(p.ve, rpm);

/** Highest boost (kPa abs) the turbo can make at this rpm for this much fuel. */
export function dieselTurboCap(p: DieselPhys, rpm: number, fuelMg: number): number {
  const energy = (fuelMg * rpm) / 1000;
  const spool = 1 / (1 + Math.exp(-(rpm - p.spoolRpm) / p.spoolW));
  return ATM + p.turboGain * (1 - Math.exp(-energy / p.turboE0)) * spool;
}

/** Best-efficiency start of injection, a little ahead of the stock map. */
export const dieselSoiStock = (rpm: number, fuel: number) => 2 + (3 * (rpm - 1000)) / 1000 + 0.06 * fuel;

// ---------- petrol ----------
export function petrolTrueVE(p: PetrolPhys, rpm: number, mapKpa: number): number {
  const wot = curve(p.ve, rpm);
  const throttle = 0.86 + 0.14 * Math.min(1, mapKpa / 100);
  const back = 1 - 0.0003 * Math.max(0, mapKpa - 120);
  return wot * throttle * back;
}

export function mbt(p: PetrolPhys, rpm: number, mapKpa: number): number {
  return (
    p.mbtBase +
    p.mbtRpmGain * clamp((rpm - 2000) / 5000, 0, 1) -
    0.1 * Math.max(0, mapKpa - 100) +
    0.11 * Math.max(0, 100 - mapKpa)
  );
}

/** Spark advance where this engine starts to knock. Hidden from the player (except as safe-line hints). */
export function knockLimit(
  p: PetrolPhys,
  rpm: number,
  mapKpa: number,
  iat: number,
  afr: number,
  octane: number,
  nitrousHp = 0,
): number {
  const afrTerm = afr > 12 ? -2.4 * (afr - 12) : 1.5 * Math.min(1, 12 - afr);
  return (
    p.klBase +
    p.klRpmGain * clamp((rpm - 1500) / 5000, 0, 1) -
    p.klBoost * Math.max(0, mapKpa - 100) +
    0.1 * Math.max(0, 100 - mapKpa) -
    0.12 * (iat - 30) +
    afrTerm +
    1.2 * (octane - 98) -
    (2.2 * nitrousHp) / 50
  );
}

/** How much of best torque you get at this AFR (petrol). */
export const afrEff = (afr: number) => clamp(1 - 0.018 * (afr - 12.8) * (afr - 12.8), 0.55, 1);
/** Torque lost for spark away from MBT. */
export const sparkEff = (deltaDeg: number) => clamp(1 - 0.0011 * deltaDeg * deltaDeg, 0.4, 1);

export function turboCapBar(t: TurboSpec, rpm: number): number {
  const spool = 1 / (1 + Math.exp(-(rpm - t.spoolRpm) / t.spoolW));
  const choke = Math.max(0, rpm - t.chokeRpm) / 1000 * t.chokeRate;
  return Math.max(0, t.maxBar * spool - choke);
}
