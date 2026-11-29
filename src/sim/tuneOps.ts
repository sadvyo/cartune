import type { Car } from './cars';
import { mapDef } from './cars';
import type { Selection } from './analysis';
import { ATM } from './physics';
import type { MapDef, MapId, PullResult, Tune } from './types';
import { axisPos, clamp, cloneTable } from './util';

export const roundTo = (v: number, decimals: number, step: number) => {
  const q = Math.pow(10, decimals);
  // snap to the map's step when it is coarser than its decimals
  const s = step >= 1 / q ? step : 1 / q;
  const snapped = s >= 1 ? Math.round(v / s) * s : Math.round(v * q) / q;
  return Math.round(snapped * q) / q;
};

export function normSel(sel: Selection | 'all', t: number[][]): Selection {
  if (sel === 'all') return { r0: 0, r1: t.length - 1, c0: 0, c1: t[0].length - 1 };
  return {
    r0: Math.min(sel.r0, sel.r1),
    r1: Math.max(sel.r0, sel.r1),
    c0: Math.min(sel.c0, sel.c1),
    c1: Math.max(sel.c0, sel.c1),
  };
}

export type EditOp = { kind: 'step'; dir: 1 | -1 } | { kind: 'pct'; pct: number } | { kind: 'set'; value: number } | { kind: 'smooth' };

export function applyEdit(def: MapDef, table: number[][], sel: Selection | 'all', op: EditOp): number[][] {
  const out = cloneTable(table);
  const s = normSel(sel, table);
  for (let r = s.r0; r <= s.r1; r++)
    for (let c = s.c0; c <= s.c1; c++) {
      let v = table[r][c];
      if (op.kind === 'step') v = v + op.dir * def.step;
      else if (op.kind === 'pct') v = v * (1 + op.pct / 100);
      else if (op.kind === 'set') v = op.value;
      else if (op.kind === 'smooth') {
        let sum = 0;
        let n = 0;
        for (let dr = -1; dr <= 1; dr++)
          for (let dc = -1; dc <= 1; dc++) {
            const rr = r + dr;
            const cc = c + dc;
            if (rr >= 0 && rr < table.length && cc >= 0 && cc < table[0].length) {
              const w = dr === 0 && dc === 0 ? 2 : 1;
              sum += table[rr][cc] * w;
              n += w;
            }
          }
        v = sum / n;
      }
      const dec = op.kind === 'pct' || op.kind === 'smooth' ? def.decimals : def.decimals;
      out[r][c] = clamp(roundTo(v, dec, op.kind === 'step' ? def.step : Math.pow(10, -def.decimals)), def.min, def.max);
    }
  return out;
}

/** VE correction from a pull: each used cell × (measured AFR ÷ target AFR), weighted by how much the pull used it. */
export function veCorrection(car: Car, tune: Tune, r: PullResult): { table: number[][]; cells: number; avgPct: number } | null {
  const def = mapDef(car, 'fuelVE');
  const table = tune.maps.fuelVE;
  if (!def || !table) return null;
  const rows = def.rowAxis!;
  const cols = def.colAxis!;
  const num = table.map((row) => row.map(() => 0));
  const den = table.map((row) => row.map(() => 0));
  for (const s of r.samples) {
    if (s.afrTarget === undefined || s.pedal < 0.3) continue;
    if (s.rpm < car.pullStart + 200) continue;
    if (s.flags & (128 | 256)) continue; // rev cut, failure
    if (s.n2o) continue;
    const map = s.boost + ATM;
    const [r0, r1, rf] = axisPos(rows, map);
    const [c0, c1, cf] = axisPos(cols, s.rpm);
    const ratio = s.afr / s.afrTarget;
    const add = (rr: number, cc: number, w: number) => {
      num[rr][cc] += ratio * w;
      den[rr][cc] += w;
    };
    add(r0, c0, (1 - rf) * (1 - cf));
    add(r0, c1, (1 - rf) * cf);
    add(r1, c0, rf * (1 - cf));
    add(r1, c1, rf * cf);
  }
  let maxW = 0;
  den.forEach((row) => row.forEach((w) => (maxW = Math.max(maxW, w))));
  if (maxW <= 0) return null;
  const out = cloneTable(table);
  let cells = 0;
  let sumPct = 0;
  for (let i = 0; i < table.length; i++)
    for (let j = 0; j < table[0].length; j++) {
      const w = den[i][j];
      if (w < maxW * 0.05) continue;
      const ratio = num[i][j] / w;
      // trust the cell in proportion to how much data it saw
      const trust = Math.min(1, w / (maxW * 0.35));
      const f = 1 + (ratio - 1) * trust;
      const nv = clamp(roundTo(table[i][j] * f, def.decimals, def.step), def.min, def.max);
      if (Math.abs(nv - table[i][j]) >= def.step / 2) {
        cells++;
        sumPct += (nv / table[i][j] - 1) * 100;
      }
      out[i][j] = nv;
    }
  // fill the row above the highest used row a little so interpolation near the edge is not left behind
  return { table: out, cells, avgPct: cells ? sumPct / cells : 0 };
}

export function cloneTune(t: Tune): Tune {
  return structuredClone(t);
}

export function mapDiffers(a: number[][] | undefined, b: number[][] | undefined) {
  if (!a || !b) return false;
  for (let i = 0; i < a.length; i++) for (let j = 0; j < a[i].length; j++) if (Math.abs(a[i][j] - b[i][j]) > 1e-9) return true;
  return false;
}

export function biggestChange(def: MapDef, cur: number[][], stock: number[][]): number {
  let best = 0;
  for (let i = 0; i < cur.length; i++)
    for (let j = 0; j < cur[i].length; j++) {
      const d = def.change.kind === 'pct' ? (stock[i][j] ? (cur[i][j] / stock[i][j] - 1) * 100 : 0) : cur[i][j] - stock[i][j];
      if (Math.abs(d) > Math.abs(best)) best = d;
    }
  return best;
}

export function pastSafe(def: MapDef, r: number, c: number, v: number, stockV: number): boolean {
  if (!def.safe) return false;
  const rowV = def.rowAxis ? def.rowAxis[r] : 0;
  const colV = def.colAxis ? def.colAxis[c] : 0;
  const lim = def.safe.value(rowV, colV, stockV);
  return def.safe.kind === 'above' ? v > lim + 1e-9 : v < lim - 1e-9;
}

export type { MapId };
