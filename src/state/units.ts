export type Units = 'metric' | 'imperial';

export const fmt = {
  power: (hp: number, _u: Units) => ({ v: Math.round(hp).toString(), unit: 'hp' }),
  torque: (nm: number, u: Units) => (u === 'metric' ? { v: Math.round(nm).toString(), unit: 'Nm' } : { v: Math.round(nm * 0.7376).toString(), unit: 'lb-ft' }),
  torqueNum: (nm: number, u: Units) => (u === 'metric' ? nm : nm * 0.7376),
  torqueUnit: (u: Units) => (u === 'metric' ? 'Nm' : 'lb-ft'),
  /** kPa gauge in, bar/psi out */
  boost: (kpa: number, u: Units, d = 2) => {
    const k = Math.abs(kpa) < 0.5 ? 0 : kpa;
    return u === 'metric' ? { v: (k / 100).toFixed(d), unit: 'bar' } : { v: (k * 0.145).toFixed(d === 2 ? 1 : d), unit: 'psi' };
  },
  boostNum: (kpa: number, u: Units) => (u === 'metric' ? kpa / 100 : kpa * 0.145),
  boostUnit: (u: Units) => (u === 'metric' ? 'bar' : 'psi'),
  temp: (c: number, u: Units) => (u === 'metric' ? { v: Math.round(c).toString(), unit: '°C' } : { v: Math.round((c * 9) / 5 + 32).toString(), unit: '°F' }),
  tempNum: (c: number, u: Units) => (u === 'metric' ? c : (c * 9) / 5 + 32),
  tempUnit: (u: Units) => (u === 'metric' ? '°C' : '°F'),
  speed: (kmh: number, u: Units) => (u === 'metric' ? { v: Math.round(kmh).toString(), unit: 'km/h' } : { v: Math.round(kmh * 0.6214).toString(), unit: 'mph' }),
  pressureBar: (bar: number, u: Units) => (u === 'metric' ? { v: bar.toFixed(1), unit: 'bar' } : { v: Math.round(bar * 14.5).toString(), unit: 'psi' }),
};

export const thousands = (v: number) => Math.round(v).toLocaleString('en-US');
