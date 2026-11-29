export type EngineKind = 'diesel' | 'petrol';
export type CarId = 'halden' | 'kiso' | 'ronin' | 'bravado';

export type MapId =
  | 'driversWish'
  | 'torqueLimiter'
  | 'smokeLimiter'
  | 'boostTarget'
  | 'boostLimiter'
  | 'injectionTiming'
  | 'fuelVE'
  | 'afrTarget'
  | 'ignition'
  | 'revLimiter';

export interface SafeLine {
  /** cell value is past the safe line when above (or below) this value */
  kind: 'above' | 'below';
  value: (row: number, col: number, stock: number) => number;
  label: string;
}

export interface MapDef {
  id: MapId;
  name: string;
  unit: string;
  desc: string;
  /** handbook page id for "Tell me more" */
  more: string;
  rowLabel: string;
  rowAxis: number[] | null;
  rowFmt?: (v: number) => string;
  colLabel: string;
  colAxis: number[] | null;
  step: number;
  decimals: number;
  min: number;
  max: number;
  safe?: SafeLine;
  rule: string[];
  route: string;
  /** "biggest change" bar: green zone and scale */
  change: { kind: 'pct' | 'abs'; green: [number, number]; max: number; unit: string };
  /** big single-value editor: slider range + hatched zone start */
  single?: { lo: number; hi: number; dangerFrom: number; dangerLabel: string; note: (v: number, stock: number) => string };
}

export interface NitrousCfg {
  kit: 'none' | 'wet' | 'dry';
  armed: boolean;
  shot: number; // hp rating of the jet pair
  onRpm: number;
  offRpm: number;
  retard: number; // degrees pulled while spraying
  fuelPct: number; // dry kit: % of the fuel chart the ECU adds
  heater: boolean;
  bottlePsi: number; // pressure when the heater is off (cold bottle) or set point
}

export interface Tune {
  maps: Partial<Record<MapId, number[][]>>;
  revMode: 'soft' | 'hard';
  knockControl: boolean;
  octane: 95 | 98 | 102;
  nitrous: NitrousCfg;
}

export interface Faults {
  weakPump?: boolean;
  boostLeak?: number; // fraction of boost lost, 0..0.4
  widebandBias?: number; // AFR points the sensor reads leaner than reality
  wornPlugs?: boolean;
}

export interface Hardware {
  intercooler: 'stock' | 'big';
  clutch: 'stock' | 'uprated';
  turbo: 'stock' | 'hybrid';
  injectorCc: number;
  pump: 'stock' | 'uprated';
  faults: Faults;
}

export const FLAG = {
  LIMP: 1,
  TURBO: 2,
  EGT: 4,
  SMOKE: 8,
  KNOCK: 16,
  CLUTCH: 32,
  N2O: 64,
  CUT: 128,
  FAIL: 256,
  LEAN: 512,
  PRESS: 1024,
  BANG: 2048,
} as const;

/** One moment of the engine on the dyno. Units: kPa gauge, °C, Nm, hp. */
export interface Sample {
  t: number;
  rpm: number;
  kmh: number;
  pedal: number;
  torque: number;
  power: number;
  boost: number;
  boostTarget: number;
  iat: number;
  egt: number;
  afr: number;
  flags: number;
  health: number;
  // diesel
  fuelMg?: number;
  wish?: number;
  tlim?: number;
  slim?: number;
  prot?: number;
  limiter?: number; // 0 wish, 1 torque limiter, 2 smoke limiter, 3 protection
  airMg?: number;
  smoke?: number;
  soi?: number;
  pcyl?: number;
  // petrol
  afrTarget?: number;
  afrReal?: number;
  timing?: number;
  kr?: number;
  knock?: number;
  idc?: number;
  fp?: number;
  wgdc?: number;
  n2o?: number;
  bottle?: number;
}

export type ChannelId =
  | 'rpm'
  | 'boost'
  | 'boostTarget'
  | 'afr'
  | 'afrTarget'
  | 'egt'
  | 'iat'
  | 'timing'
  | 'kr'
  | 'idc'
  | 'fp'
  | 'fuelMg'
  | 'airMg'
  | 'smoke'
  | 'soi'
  | 'pcyl'
  | 'torque'
  | 'power'
  | 'bottle'
  | 'wgdc';

export interface Cause {
  id: string;
  title: string;
  body: string;
  causedBy: string;
  map?: MapId;
  severity: 'info' | 'warn' | 'fail';
}

export interface PullResult {
  id: number;
  carId: CarId;
  pedal: number;
  samples: Sample[];
  /** rpm bins for the dyno sheet */
  rpm: number[];
  power: number[];
  torque: number[];
  peakPower: number;
  peakPowerRpm: number;
  peakTorque: number;
  peakTorqueRpm: number;
  peakBoost: number; // kPa gauge
  peakEgt: number;
  peakIat: number;
  maxSmoke: number;
  peakPcyl: number;
  maxKnock: number; // degrees over the limit (raw)
  maxKr: number;
  maxIdc: number;
  minFp: number;
  afrMin: number;
  afrMax: number;
  /** worst AFR error vs target on boost/WOT, signed (+ = lean) */
  afrErrMax: number;
  afrErrByRpm: { rpm: number; err: number }[];
  flagsSeen: number;
  failed: boolean;
  aborted: boolean;
  healthBefore: number;
  healthAfter: number;
  used: Partial<Record<MapId, Float32Array>>;
  tuneSnapshot: Tune;
  hardwareSnapshot: Hardware;
  events: string[];
}
