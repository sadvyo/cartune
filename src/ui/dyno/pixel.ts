/** A tiny software rasteriser for the pixel-art dyno bay. Everything is drawn on a 240×120 grid. */
export type RGB = [number, number, number];

export const W = 240;
export const H = 120;

export class Px {
  w: number;
  h: number;
  img: ImageData;
  d: Uint8ClampedArray;
  constructor(w = W, h = H) {
    this.w = w;
    this.h = h;
    this.img = new ImageData(w, h);
    this.d = this.img.data;
  }
  clear() {
    this.d.fill(0);
  }
  copy(o: Px) {
    this.d.set(o.d);
  }
  set(x: number, y: number, c: RGB, a = 1) {
    x |= 0;
    y |= 0;
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = (y * this.w + x) * 4;
    const d = this.d;
    if (a >= 1 || d[i + 3] === 0) {
      if (a >= 1) {
        d[i] = c[0];
        d[i + 1] = c[1];
        d[i + 2] = c[2];
        d[i + 3] = 255;
        return;
      }
      d[i] = c[0];
      d[i + 1] = c[1];
      d[i + 2] = c[2];
      d[i + 3] = Math.round(a * 255);
      return;
    }
    d[i] = d[i] + (c[0] - d[i]) * a;
    d[i + 1] = d[i + 1] + (c[1] - d[i + 1]) * a;
    d[i + 2] = d[i + 2] + (c[2] - d[i + 2]) * a;
    d[i + 3] = Math.max(d[i + 3], a * 255);
  }
  rect(x: number, y: number, w: number, h: number, c: RGB, a = 1) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, c, a);
  }
  line(x0: number, y0: number, x1: number, y1: number, c: RGB, a = 1) {
    x0 = Math.round(x0);
    y0 = Math.round(y0);
    x1 = Math.round(x1);
    y1 = Math.round(y1);
    const dx = Math.abs(x1 - x0);
    const dy = -Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    for (let n = 0; n < 2000; n++) {
      this.set(x0, y0, c, a);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) {
        err += dy;
        x0 += sx;
      }
      if (e2 <= dx) {
        err += dx;
        y0 += sy;
      }
    }
  }
  disc(cx: number, cy: number, r: number, c: RGB, a = 1) {
    for (let y = -r; y <= r; y++)
      for (let x = -r; x <= r; x++) if (x * x + y * y <= r * r + r * 0.6) this.set(cx + x, cy + y, c, a);
  }
  ring(cx: number, cy: number, r0: number, r1: number, c: RGB, a = 1) {
    for (let y = -r1; y <= r1; y++)
      for (let x = -r1; x <= r1; x++) {
        const q = x * x + y * y;
        if (q <= r1 * r1 + r1 * 0.6 && q > r0 * r0 + r0 * 0.6) this.set(cx + x, cy + y, c, a);
      }
  }
  /** even-odd scanline fill; color can depend on the pixel */
  poly(pts: [number, number][], color: RGB | ((x: number, y: number) => RGB | null), ox = 0, oy = 0, a = 1) {
    let minY = Infinity, maxY = -Infinity;
    for (const p of pts) {
      minY = Math.min(minY, p[1]);
      maxY = Math.max(maxY, p[1]);
    }
    for (let y = Math.floor(minY); y <= Math.ceil(maxY); y++) {
      const yc = y + 0.5;
      const xs: number[] = [];
      for (let i = 0; i < pts.length; i++) {
        const [x0, y0] = pts[i];
        const [x1, y1] = pts[(i + 1) % pts.length];
        if ((y0 <= yc && y1 > yc) || (y1 <= yc && y0 > yc)) xs.push(x0 + ((yc - y0) / (y1 - y0)) * (x1 - x0));
      }
      xs.sort((p, q) => p - q);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        for (let x = Math.ceil(xs[k] - 0.5); x <= Math.floor(xs[k + 1] - 0.5); x++) {
          const c = typeof color === 'function' ? color(x, y) : color;
          if (c) this.set(x + ox, y + oy, c, a);
        }
      }
    }
  }
  /** draw another Px on top (with its alpha) */
  blit(o: Px, ox: number, oy: number) {
    for (let y = 0; y < o.h; y++)
      for (let x = 0; x < o.w; x++) {
        const i = (y * o.w + x) * 4;
        const a = o.d[i + 3];
        if (a) this.set(x + ox, y + oy, [o.d[i], o.d[i + 1], o.d[i + 2]], a / 255);
      }
  }
}

export const hex = (h: string): RGB => {
  const n = parseInt(h.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
export const shade = (c: RGB, f: number): RGB => [
  Math.max(0, Math.min(255, c[0] * f)),
  Math.max(0, Math.min(255, c[1] * f)),
  Math.max(0, Math.min(255, c[2] * f)),
];
export const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

// 3×5 pixel font for the bay sign
const FONT: Record<string, string[]> = {
  D: ['110', '101', '101', '101', '110'],
  Y: ['101', '101', '010', '010', '010'],
  N: ['101', '111', '111', '111', '101'],
  O: ['010', '101', '101', '101', '010'],
  B: ['110', '101', '110', '101', '110'],
  A: ['010', '101', '111', '101', '101'],
  '0': ['111', '101', '101', '101', '111'],
  '1': ['010', '110', '010', '010', '111'],
  ' ': ['000', '000', '000', '000', '000'],
};
export function text(px: Px, s: string, x: number, y: number, c: RGB) {
  for (const ch of s) {
    const g = FONT[ch];
    if (g) g.forEach((row, j) => [...row].forEach((b, i) => b === '1' && px.set(x + i, y + j, c)));
    x += 4;
  }
}

// ------------------------------------------------------------------ car bodies (120 × 36 box, wheels at x 24 and 92, y 28, r 8)
type Body = {
  outline: [number, number][];
  windows: [number, number][][];
  extras?: (p: Px, paint: RGB) => void;
  rim: RGB;
};

export const BODIES: Record<'sedan' | 'coupe' | 'fastback' | 'muscle', Body> = {
  sedan: {
    outline: [[2, 30], [1, 25], [2, 21], [6, 19], [24, 18], [31, 17], [40, 9], [44, 8], [66, 8], [70, 9], [80, 16], [100, 18], [113, 20], [117, 22], [118, 26], [117, 30]],
    windows: [
      [[33, 17], [41, 10], [53, 10], [53, 17]],
      [[56, 10], [67, 10], [76, 16], [56, 16]],
    ],
    rim: [168, 174, 182],
  },
  coupe: {
    outline: [[2, 30], [1, 24], [3, 21], [10, 19], [30, 18], [36, 16], [46, 9], [50, 8], [64, 8], [68, 9], [78, 16], [98, 18], [112, 20], [117, 22], [118, 26], [117, 30]],
    windows: [
      [[39, 16], [47, 10], [55, 10], [55, 16]],
      [[57, 10], [66, 10], [75, 16], [57, 16]],
    ],
    extras: (p, paint) => {
      p.rect(2, 15, 12, 1, shade(paint, 0.6));
      p.rect(6, 16, 1, 3, shade(paint, 0.45));
    },
    rim: [190, 160, 90],
  },
  fastback: {
    outline: [[2, 30], [1, 24], [3, 20], [8, 18], [16, 18], [44, 8], [48, 7], [62, 7], [66, 8], [74, 15], [98, 17], [113, 20], [117, 22], [118, 26], [117, 30]],
    windows: [
      [[22, 17], [45, 9], [57, 9], [57, 16]],
      [[59, 9], [64, 9], [71, 15], [59, 15]],
    ],
    extras: (p, paint) => {
      p.rect(3, 17, 5, 1, shade(paint, 0.7));
    },
    rim: [70, 74, 82],
  },
  muscle: {
    outline: [[2, 30], [1, 22], [3, 18], [22, 17], [30, 16], [37, 10], [40, 9], [58, 9], [61, 10], [68, 15], [106, 15], [114, 17], [118, 19], [118, 27], [117, 30]],
    windows: [
      [[38, 15], [42, 10], [50, 10], [50, 15]],
      [[52, 10], [58, 10], [64, 15], [52, 15]],
    ],
    extras: (p, paint) => {
      p.poly([[82, 15], [84, 12], [94, 12], [96, 15]], shade(paint, 1.6));
      p.rect(84, 12, 10, 1, shade(paint, 2.2));
      p.rect(4, 21, 112, 1, [214, 170, 60]);
    },
    rim: [40, 40, 44],
  },
};

/** Pre-render a car body (without wheels) into its own little buffer. */
export function renderBody(kind: keyof typeof BODIES, paintHex: string): Px {
  const b = BODIES[kind];
  const p = new Px(120, 36);
  const paint = hex(paintHex);
  const light = mix(paint, [255, 255, 255], 0.32);
  const dark = shade(paint, 0.62);
  // top outline y per x, for highlight bands
  const top = new Array(120).fill(99);
  p.poly(b.outline, (x, y) => {
    if (y < top[x]) top[x] = y;
    return null;
  });
  p.poly(b.outline, (x, y) => {
    if (y - top[x] < 1.5) return light;
    if (y >= 27) return dark;
    if (y === 20 || y === 21) return mix(paint, [255, 255, 255], y === 20 ? 0.18 : 0.06);
    return paint;
  });
  // wheel wells
  for (const wx of [24, 92]) {
    for (let y = 17; y < 36; y++)
      for (let x = wx - 11; x <= wx + 11; x++) {
        const dx = x - wx;
        const dy = y - 28;
        if (dx * dx + dy * dy <= 10.5 * 10.5 && y <= 31) p.set(x, y, [10, 11, 13]);
      }
  }
  // glass
  for (const w of b.windows)
    p.poly(w, (x, y) => ((x + y * 0.8) % 11 < 2.2 ? [74, 96, 112] : [14, 20, 28]));
  // details
  p.rect(1, 21, 2, 3, [214, 40, 40]);
  p.rect(113, 21, 4, 2, [255, 236, 170]);
  p.rect(114, 25, 3, 2, [20, 20, 22]);
  p.rect(32, 28, 52, 1, shade(paint, 0.45));
  for (const x of [54, 79]) for (let y = 17; y < 27; y++) p.set(x, y, shade(paint, 0.72));
  p.rect(46, 20, 3, 1, light);
  p.rect(62, 20, 3, 1, light);
  b.extras?.(p, paint);
  return p;
}

export function drawWheel(p: Px, cx: number, cy: number, angle: number, rim: RGB) {
  p.disc(cx, cy, 8, [18, 18, 20]);
  p.ring(cx, cy, 7, 8, [32, 32, 36]);
  p.disc(cx, cy, 5, rim);
  p.disc(cx, cy, 4, shade(rim, 0.55));
  for (let k = 0; k < 5; k++) {
    const a = angle + (k * Math.PI * 2) / 5;
    p.line(cx, cy, cx + Math.cos(a) * 4.6, cy + Math.sin(a) * 4.6, rim);
  }
  p.disc(cx, cy, 1, shade(rim, 1.2));
}
