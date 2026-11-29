import { useRef } from 'react';
import { useStore } from '../../state/store';
import type { MapDef } from '../../sim/types';
import type { Selection } from '../../sim/analysis';
import { pastSafe } from '../../sim/tuneOps';

/** thermal ramp: cold slate → teal → amber → hot orange */
const RAMP: [number, number, number][] = [
  [26, 40, 49],
  [27, 66, 74],
  [44, 104, 96],
  [150, 132, 52],
  [214, 128, 44],
  [232, 84, 40],
];
export function heat(t: number): string {
  const x = Math.max(0, Math.min(1, t)) * (RAMP.length - 1);
  const i = Math.min(RAMP.length - 2, Math.floor(x));
  const f = x - i;
  const a = RAMP[i];
  const b = RAMP[i + 1];
  return `rgb(${Math.round(a[0] + (b[0] - a[0]) * f)}, ${Math.round(a[1] + (b[1] - a[1]) * f)}, ${Math.round(a[2] + (b[2] - a[2]) * f)})`;
}

export function rangeOf(t: number[][], s?: number[][]) {
  let lo = Infinity;
  let hi = -Infinity;
  for (const tbl of s ? [t, s] : [t]) for (const r of tbl) for (const v of r) {
    lo = Math.min(lo, v);
    hi = Math.max(hi, v);
  }
  if (hi - lo < 1e-9) hi = lo + 1;
  return [lo, hi] as const;
}

const inSel = (s: Selection | null, r: number, c: number) =>
  !!s && r >= Math.min(s.r0, s.r1) && r <= Math.max(s.r0, s.r1) && c >= Math.min(s.c0, s.c1) && c <= Math.max(s.c0, s.c1);

export function MapTable({ def, table, stock, used }: { def: MapDef; table: number[][]; stock: number[][]; used?: Float32Array }) {
  const selection = useStore((s) => s.selection);
  const safeHints = useStore((s) => s.settings.safeHints);
  const setSel = useStore.getState().setSelection;
  const drag = useRef<{ r: number; c: number } | null>(null);
  const [lo, hi] = rangeOf(table, stock);
  const rows = table.length;
  const cols = table[0].length;
  let maxUse = 0;
  if (used) for (const u of used) maxUse = Math.max(maxUse, u);

  const start = (r: number, c: number, e: React.PointerEvent) => {
    e.preventDefault();
    if (e.shiftKey && selection) setSel({ ...selection, r1: r, c1: c });
    else setSel({ r0: r, r1: r, c0: c, c1: c });
    drag.current = { r, c };
    (e.currentTarget as HTMLElement).releasePointerCapture?.(e.pointerId);
  };
  const move = (r: number, c: number) => {
    if (!drag.current || !selection) return;
    setSel({ ...selection, r1: r, c1: c });
  };
  const end = () => (drag.current = null);

  const rowLabel = (i: number) => (def.rowAxis ? (def.rowFmt ? def.rowFmt(def.rowAxis[i]) : String(def.rowAxis[i])) : def.rowFmt ? def.rowFmt(0) : 'MAX');
  return (
    <div className="mt-wrap" onPointerUp={end} onPointerLeave={end}>
      <table className="mt" aria-label={`${def.name} table`}>
        <thead>
          <tr>
            <th>
              <button className="mt-all" onClick={() => setSel({ r0: 0, r1: rows - 1, c0: 0, c1: cols - 1 })} title="Select the whole map">
                ALL
              </button>
            </th>
            {def.colAxis!.map((c, j) => (
              <th key={c} scope="col">
                <button className="mt-axis" onClick={() => setSel({ r0: 0, r1: rows - 1, c0: j, c1: j })} title={`Select the ${c} rpm column`}>
                  {c}
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.map((row, i) => (
            <tr key={i}>
              <th scope="row">
                <button className="mt-axis" onClick={() => setSel({ r0: i, r1: i, c0: 0, c1: cols - 1 })} title="Select this row">
                  {rowLabel(i)}
                </button>
              </th>
              {row.map((v, j) => {
                const st = stock[i][j];
                const changed = Math.abs(v - st) > 1e-9;
                const u = used && maxUse > 0 ? used[i * cols + j] / maxUse : 0;
                const unsafe = safeHints && pastSafe(def, i, j, v, st);
                const sel = inSel(selection, i, j);
                const t = (v - lo) / (hi - lo);
                return (
                  <td
                    key={j}
                    className={`mt-cell${sel ? ' sel' : ''}${unsafe ? ' unsafe' : ''}`}
                    style={{ background: heat(t), color: t > 0.62 ? '#14100a' : undefined }}
                    onPointerDown={(e) => start(i, j, e)}
                    onPointerEnter={() => move(i, j)}
                    title={`${def.rowAxis ? rowLabel(i) + ' · ' : ''}${def.colAxis![j]} rpm: ${v.toFixed(def.decimals)}${changed ? ` (stock ${st.toFixed(def.decimals)})` : ''}`}
                  >
                    {changed && <i className="mk-changed" aria-hidden="true" />}
                    {u > 0.12 && <i className="mk-used" aria-hidden="true" style={{ opacity: 0.45 + u * 0.55 }} />}
                    {v.toFixed(def.decimals)}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Legend({ hasSafe }: { hasSafe: boolean }) {
  return (
    <div className="mt-legend">
      <span>
        <i className="lg-ramp" /> low to high
      </span>
      <span>
        <i className="lg-changed" /> changed from stock
      </span>
      <span>
        <i className="lg-used" /> used in the last pull
      </span>
      {hasSafe && (
        <span>
          <i className="lg-unsafe" /> past the safe line
        </span>
      )}
    </div>
  );
}
