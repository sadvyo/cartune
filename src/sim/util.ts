export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const round = (v: number, d = 0) => {
  const p = Math.pow(10, d);
  return Math.round(v * p) / p;
};

/** Piecewise-linear interpolation over [x, y] points (sorted by x). */
export function curve(points: [number, number][], x: number): number {
  if (x <= points[0][0]) return points[0][1];
  const last = points[points.length - 1];
  if (x >= last[0]) return last[1];
  for (let i = 1; i < points.length; i++) {
    const [x1, y1] = points[i];
    if (x <= x1) {
      const [x0, y0] = points[i - 1];
      return lerp(y0, y1, (x - x0) / (x1 - x0));
    }
  }
  return last[1];
}

/** Find the index pair and fraction for a value on an axis (clamped). */
export function axisPos(axis: number[], v: number): [number, number, number] {
  const n = axis.length;
  if (n === 1 || v <= axis[0]) return [0, 0, 0];
  if (v >= axis[n - 1]) return [n - 1, n - 1, 0];
  for (let i = 1; i < n; i++) {
    if (v <= axis[i]) {
      const f = (v - axis[i - 1]) / (axis[i] - axis[i - 1]);
      return [i - 1, i, f];
    }
  }
  return [n - 1, n - 1, 0];
}

/**
 * Bilinear lookup in a table[rows][cols]. rowAxis may be null (single row),
 * colAxis may be null (single value). Optionally accumulates usage weights
 * (same shape, flattened) so the UI can mark the cells a pull used.
 */
export function lookup(
  table: number[][],
  rowAxis: number[] | null,
  colAxis: number[] | null,
  rowVal: number,
  colVal: number,
  used?: Float32Array,
  w = 1,
): number {
  const [r0, r1, rf] = rowAxis ? axisPos(rowAxis, rowVal) : [0, 0, 0];
  const [c0, c1, cf] = colAxis ? axisPos(colAxis, colVal) : [0, 0, 0];
  const v00 = table[r0][c0], v01 = table[r0][c1], v10 = table[r1][c0], v11 = table[r1][c1];
  const top = lerp(v00, v01, cf);
  const bot = lerp(v10, v11, cf);
  if (used) {
    const cols = table[0].length;
    used[r0 * cols + c0] += w * (1 - rf) * (1 - cf);
    used[r0 * cols + c1] += w * (1 - rf) * cf;
    used[r1 * cols + c0] += w * rf * (1 - cf);
    used[r1 * cols + c1] += w * rf * cf;
  }
  return lerp(top, bot, rf);
}

export const cloneTable = (t: number[][]) => t.map((r) => r.slice());

/** Small deterministic RNG (mulberry32). */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Moving-average smoothing that keeps array length. */
export function smooth(arr: number[], k: number): number[] {
  if (k <= 0) return arr.slice();
  const out: number[] = new Array(arr.length);
  for (let i = 0; i < arr.length; i++) {
    let s = 0, n = 0;
    for (let j = i - k; j <= i + k; j++) {
      if (j >= 0 && j < arr.length && Number.isFinite(arr[j])) {
        s += arr[j];
        n++;
      }
    }
    out[i] = n ? s / n : arr[i];
  }
  return out;
}

export const fmtInt = (v: number) => Math.round(v).toLocaleString('en-US');
