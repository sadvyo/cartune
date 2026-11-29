import { CARS } from '../sim/cars';
import { G } from '../sim/analysis';
import type { CarId } from '../sim/types';
import { hashString, rng } from '../sim/util';
import type { Mission } from './missions';

export function todayKey(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** The practical exam: a fresh broken map every day, the same for everyone on that date. */
export function examMission(dateKey = todayKey()): Mission {
  const rand = rng(hashString('cartune-exam-' + dateKey));
  const car: CarId = rand() < 0.5 ? 'kiso' : 'ronin';
  const c = CARS[car];
  const ve = c.maps.find((m) => m.id === 'fuelVE')!;
  const rows = ve.rowAxis!;
  const cols = ve.colAxis!;
  const hiCols = cols.filter((x) => x >= 3500);
  const spots: { c0: number; f: number }[] = [];
  const n = 2 + Math.floor(rand() * 2);
  for (let i = 0; i < n; i++) {
    const start = hiCols[Math.floor(rand() * (hiCols.length - 2))];
    const lean = rand() < 0.65;
    spots.push({ c0: cols.indexOf(start), f: lean ? 0.88 + rand() * 0.05 : 1.06 + rand() * 0.05 });
  }
  const tStart = cols.indexOf(hiCols[Math.floor(rand() * (hiCols.length - 3))]);
  const tAdd = 3 + Math.round(rand() * 3) / 2;
  return {
    id: 'exam',
    car,
    num: 0,
    title: "Today's broken map",
    blurb: `A ${c.name} with something wrong in the fuel and the timing. Find it and fix it. A new map every day.`,
    kind: 'exam',
    module: 'Certification',
    intro: `The practical exam for ${dateKey}. This ${c.name} came in from another shop: the fuel table and the spark map have both been touched. Get the AFR within 0.3 of target, clear every bit of knock, keep EGT out of the red and keep the stock power.`,
    setup: (t) => {
      t.maps.fuelVE = t.maps.fuelVE!.map((row, i) =>
        row.map((v, j) => {
          let f = 1;
          for (const s of spots) if (rows[i] >= 100 && j >= s.c0 && j <= s.c0 + 2) f *= s.f;
          return Math.round(v * f * 2) / 2;
        }),
      );
      t.maps.ignition = t.maps.ignition!.map((row, i) => row.map((v, j) => (rows[i] >= 100 && j >= tStart && j <= tStart + 2 ? v + tAdd : v)));
    },
    shop: ['plug', 'smoketest', 'wideband', 'knockctl'],
    goals: [
      G.afrWithin(1, 0.3),
      G.noKnock(1),
      G.maxEgt(1, c.safety.egtWarn),
      G.custom(
        1,
        'keep',
        'Keep the stock power',
        (r, ctx) => r.peakPower >= ctx.stock.peakPower * 0.97,
        (r, ctx) => `${Math.round(r.peakPower)} hp, needs ${Math.ceil(ctx.stock.peakPower * 0.97)}`,
      ),
    ],
  };
}
