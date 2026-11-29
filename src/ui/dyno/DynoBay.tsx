import { useEffect, useMemo, useRef } from 'react';
import { getSession, useLive, useStore } from '../../state/store';
import type { Car } from '../../sim/cars';
import { FLAG, type Hardware, type Sample } from '../../sim/types';
import type { DynoState } from '../../sim/runner';
import { useFrame, prefersReducedMotion } from '../common';
import { BODIES, H, Px, W, drawWheel, hex, mix, renderBody, shade, text, type RGB } from './pixel';

const X0 = 62;
const Y0 = 63;
const REAR = X0 + 24;
const FRONT = X0 + 92;
const WY = Y0 + 28;

function buildBackground(): Px {
  const p = new Px();
  // wall: brick
  for (let y = 0; y < 86; y++)
    for (let x = 0; x < W; x++) {
      const row = Math.floor(y / 5);
      const off = row % 2 ? 6 : 0;
      const bx = Math.floor((x + off) / 12);
      const mortar = y % 5 === 4 || (x + off) % 12 === 11;
      const v = ((bx * 73 + row * 31) % 9) - 4;
      const base: RGB = [26 + v, 32 + v, 42 + v];
      const vign = 1 - Math.abs(x - W / 2) / (W * 1.4);
      p.set(x, y, mortar ? [15, 19, 26] : shade(base, 0.72 + vign * 0.35));
    }
  // ceiling pipe
  p.rect(0, 3, W, 3, [56, 64, 74]);
  p.rect(0, 3, W, 1, [84, 94, 106]);
  for (let x = 14; x < W; x += 46) p.rect(x, 2, 3, 6, [40, 46, 54]);
  // sign
  p.rect(6, 28, 48, 14, [176, 118, 26]);
  p.rect(7, 29, 46, 12, [222, 156, 44]);
  text(p, 'DYNO BAY 01', 9, 33, [40, 26, 6]);
  // wall fan housing
  p.rect(176, 22, 28, 28, [58, 64, 72]);
  p.rect(178, 24, 24, 24, [14, 16, 20]);
  // extinguisher
  p.rect(16, 58, 6, 18, [196, 38, 34]);
  p.rect(16, 58, 2, 18, [232, 80, 70]);
  p.rect(17, 55, 4, 3, [30, 30, 30]);
  p.rect(16, 64, 6, 2, [230, 230, 230]);
  p.line(21, 56, 25, 66, [30, 30, 30]);
  // toolbox + monitor
  p.rect(208, 56, 28, 30, [170, 30, 36]);
  p.rect(208, 56, 28, 2, [226, 70, 70]);
  for (let y = 61; y < 85; y += 6) {
    p.rect(209, y, 26, 1, [110, 18, 22]);
    p.rect(219, y + 2, 6, 1, [210, 210, 214]);
  }
  p.rect(220, 52, 3, 4, [40, 44, 50]);
  p.rect(210, 38, 24, 15, [36, 40, 46]);
  p.rect(211, 39, 22, 13, [8, 18, 14]);
  // floor
  for (let y = 86; y < H; y++)
    for (let x = 0; x < W; x++) {
      const t = (y - 86) / 34;
      const n = ((x * 17 + y * 29) % 7) - 3;
      p.set(x, y, [40 - t * 8 + n, 44 - t * 8 + n, 50 - t * 8 + n]);
    }
  p.rect(0, 86, W, 1, [70, 78, 88]);
  for (let x = 30; x < W; x += 60) p.rect(x, 87, 1, 33, [48, 53, 60]);
  // hazard tape
  for (let y = 111; y < 117; y++) for (let x = 0; x < W; x++) p.set(x, y, (x + y) % 8 < 4 ? [236, 190, 40] : [24, 22, 18]);
  // roller pits
  for (const cx of [REAR, FRONT]) {
    p.rect(cx - 15, 99, 30, 7, [10, 11, 13]);
    p.rect(cx - 15, 99, 30, 1, [92, 100, 110]);
  }
  // strap anchors
  for (const x of [56, 186]) p.rect(x, 106, 3, 2, [120, 126, 134]);
  // floor fan housing
  p.disc(198, 92, 12, [52, 58, 66]);
  p.disc(198, 92, 10, [16, 18, 22]);
  p.rect(196, 104, 4, 6, [52, 58, 66]);
  p.rect(190, 109, 16, 2, [52, 58, 66]);
  return p;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  kind: 'smoke' | 'haze' | 'flame' | 'steam';
  dark: number;
}

class Scene {
  bg = buildBackground();
  px = new Px();
  body: Px;
  rim: RGB;
  wheel = 0;
  roller = 0;
  fan = 0;
  floorFan = 0;
  t = 0;
  flick = 0;
  parts: Particle[] = [];
  lastBang = false;
  constructor(car: Car) {
    this.body = renderBody(car.body, car.paint);
    this.rim = BODIES[car.body].rim;
  }

  draw(dt: number, s: Sample, state: DynoState, monitor: number[], diesel: boolean, calm: boolean) {
    const p = this.px;
    p.copy(this.bg);
    this.t += dt;
    const running = state !== 'off' && s.rpm > 50;
    const kmh = s.kmh ?? 0;
    const load = state === 'pull' || state === 'hold' ? s.pedal : 0;
    const failed = (s.flags & FLAG.FAIL) !== 0 || s.health <= 0;

    // neon tubes with glow and the odd flicker
    if (!calm && Math.random() < dt * 0.15) this.flick = 0.12;
    this.flick = Math.max(0, this.flick - dt);
    const on = this.flick > 0 && Math.floor(this.flick * 40) % 2 ? 0.35 : 1;
    this.tube(20, 13, 70, [58, 214, 240], on);
    this.tube(140, 15, 60, [255, 80, 170], 1);

    // wall fan
    this.fan += dt * (running ? 6 : 2);
    for (let k = 0; k < 4; k++) {
      const a = this.fan + (k * Math.PI) / 2;
      p.line(190, 36, 190 + Math.cos(a) * 10, 36 + Math.sin(a) * 10, [70, 78, 88]);
      p.line(190, 36, 190 + Math.cos(a + 0.25) * 9, 36 + Math.sin(a + 0.25) * 9, [52, 58, 66]);
    }
    p.disc(190, 36, 2, [90, 98, 110]);

    // monitor: last or live power trace
    if (monitor.length > 1) {
      const max = Math.max(...monitor, 1);
      for (let i = 0; i < 20; i++) {
        const v = monitor[Math.floor((i / 20) * (monitor.length - 1))];
        const y = 50 - Math.round((v / max) * 9);
        p.set(212 + i, y, [80, 230, 140]);
      }
    } else {
      p.rect(213, 46, 18, 1, [30, 80, 50]);
    }
    if (running && Math.floor(this.t * 2) % 2) p.set(232, 40, [80, 230, 140]);

    // rollers
    this.roller += dt * kmh * 0.9;
    for (const cx of [REAR, FRONT])
      for (const rx of [cx - 6, cx + 6]) {
        p.disc(rx, 102, 3, [74, 80, 88]);
        const a = this.roller;
        p.line(rx, 102, rx + Math.cos(a) * 3, 102 + Math.sin(a) * 3, [150, 158, 168]);
      }

    // car with a little shake under load
    const shake = !calm && running && load > 0.5 && Math.random() < 0.5 ? (Math.random() < 0.5 ? -1 : 0) : 0;
    p.blit(this.body, X0, Y0 + shake);
    this.wheel += dt * kmh * 0.55;
    drawWheel(p, REAR, WY + shake * 0, this.wheel, this.rim);
    drawWheel(p, FRONT, WY, this.wheel, this.rim);
    // straps
    p.line(X0 + 10, Y0 + 26, 57, 106, [232, 120, 30]);
    p.line(X0 + 110, Y0 + 26, 187, 106, [232, 120, 30]);

    // exhaust glow when hot
    const ex = X0 + 1;
    const ey = Y0 + 28;
    p.rect(ex - 1, ey, 3, 2, [60, 60, 64]);
    if (s.egt > 700) p.set(ex - 1, ey + 1, mix([120, 40, 20], [255, 140, 60], Math.min(1, (s.egt - 700) / 300)));

    // particles
    if (running && !calm) {
      const smoke = s.smoke ?? 0;
      const rate = diesel ? smoke * 0.9 + load * 8 : load * 6;
      let n = rate * dt;
      while (n > 0) {
        if (Math.random() < n) {
          const dark = diesel ? Math.min(1, smoke / 60) : 0;
          this.parts.push({ x: ex - 2, y: ey + Math.random() * 2, vx: -18 - Math.random() * 26 - kmh * 0.12, vy: -3 - Math.random() * 7, life: 0, max: 0.8 + Math.random() * 0.9 + dark, kind: dark > 0.08 ? 'smoke' : 'haze', dark });
        }
        n -= 1;
      }
      const bang = (s.flags & FLAG.BANG) !== 0;
      if (bang && !this.lastBang) {
        for (let i = 0; i < 16; i++)
          this.parts.push({ x: ex - 2, y: ey + Math.random() * 2, vx: -40 - Math.random() * 60, vy: -6 + Math.random() * 12, life: 0, max: 0.12 + Math.random() * 0.15, kind: 'flame', dark: 0 });
      }
      this.lastBang = bang;
      if (s.flags & FLAG.CUT && !diesel && Math.random() < dt * 8)
        this.parts.push({ x: ex - 2, y: ey + 1, vx: -50, vy: 0, life: 0, max: 0.1, kind: 'flame', dark: 0 });
    }
    if (failed && !calm && Math.random() < dt * 14)
      this.parts.push({ x: X0 + 96 + Math.random() * 14, y: Y0 + 14, vx: -4 + Math.random() * 8, vy: -10 - Math.random() * 8, life: 0, max: 1.6, kind: 'steam', dark: 0 });

    const keep: Particle[] = [];
    for (const q of this.parts) {
      q.life += dt;
      if (q.life > q.max) continue;
      q.x += q.vx * dt;
      q.y += q.vy * dt;
      q.vx *= 1 - dt * 0.8;
      const f = q.life / q.max;
      if (q.kind === 'flame') {
        const c: RGB = f < 0.3 ? [255, 240, 160] : f < 0.6 ? [255, 160, 40] : [220, 60, 20];
        p.set(q.x, q.y, c);
        p.set(q.x + 1, q.y, c, 0.6);
      } else if (q.kind === 'steam') {
        const r = 1 + Math.floor(f * 3);
        p.disc(q.x, q.y, r, [200, 204, 210], 0.35 * (1 - f));
      } else {
        const r = Math.floor(f * (q.kind === 'smoke' ? 4 : 2));
        const c: RGB = q.kind === 'smoke' ? mix([90, 90, 92], [16, 16, 18], q.dark) : [120, 128, 138];
        const a = (q.kind === 'smoke' ? 0.25 + q.dark * 0.55 : 0.12) * (1 - f);
        p.disc(q.x, q.y, r, c, a);
      }
      keep.push(q);
    }
    this.parts = keep.slice(-500);

    // floor fan
    this.floorFan += dt * (running ? 4 + kmh * 0.12 : 0.5);
    for (let k = 0; k < 3; k++) {
      const a = this.floorFan + (k * Math.PI * 2) / 3;
      p.line(198, 92, 198 + Math.cos(a) * 8, 92 + Math.sin(a) * 8, [96, 104, 116]);
    }
    p.disc(198, 92, 1, [140, 148, 160]);
    return p;
  }

  private tube(x: number, y: number, len: number, c: RGB, on: number) {
    const p = this.px;
    for (let dy = -6; dy <= 7; dy++) {
      const a = (0.16 * on) / (1 + Math.abs(dy) * 0.9);
      for (let i = -4; i < len + 4; i++) p.set(x + i, y + dy, c, a);
    }
    p.rect(x, y, len, 2, on > 0.5 ? mix(c, [255, 255, 255], 0.55) : shade(c, 0.5));
  }
}

const CHIPS: { flag: number; label: string; tip: string; when?: (diesel: boolean, car: Car) => boolean }[] = [
  { flag: FLAG.LIMP, label: 'LIMP', tip: 'Limp mode or overboost cut' },
  { flag: FLAG.TURBO, label: 'TURBO', tip: "Boost past the turbo's safe range", when: (d, c) => d || !!c.petrol?.turbo },
  { flag: FLAG.EGT, label: 'EGT', tip: 'Exhaust temperature over the warning line' },
  { flag: FLAG.SMOKE, label: 'SMOKE', tip: 'Visible black smoke', when: (d) => d },
  { flag: FLAG.LEAN, label: 'LEAN', tip: 'Lean on boost', when: (d, c) => !d && !!c.petrol?.turbo },
  { flag: FLAG.KNOCK, label: 'KNOCK', tip: 'Knock (petrol) or harsh combustion (diesel)' },
  { flag: FLAG.CLUTCH, label: 'CLUTCH', tip: 'Clutch slipping' },
  { flag: FLAG.N2O, label: 'N2O', tip: 'Nitrous spraying', when: (d, c) => c.id === 'bravado' },
];

export function partsLabel(car: Car, hw: Hardware) {
  const parts: string[] = [];
  if (hw.turbo === 'hybrid') parts.push('hybrid turbo');
  if (hw.intercooler === 'big') parts.push('big intercooler');
  if (hw.clutch === 'uprated') parts.push('uprated clutch');
  if (car.petrol && hw.injectorCc !== car.petrol.injectorStock) parts.push(`${hw.injectorCc} cc injectors`);
  if (hw.pump === 'uprated') parts.push('uprated pump');
  return parts.length ? parts.join(' · ') : 'stock parts';
}

export function DynoBay() {
  const car = useStore((s) => s.car);
  const hw = useStore((s) => s.hw);
  const pulls = useStore((s) => s.pulls);
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useMemo(() => new Scene(car), [car]);
  const calm = useMemo(() => prefersReducedMotion(), []);
  const scratch = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    return c;
  }, []);
  const chipRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const lastPower = pulls.length ? pulls[pulls.length - 1].power.filter(Number.isFinite) : [];
  const monitorRef = useRef<number[]>(lastPower);
  monitorRef.current = lastPower;

  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const fit = () => {
      const scale = Math.max(2, Math.ceil(((c.clientWidth || 480) * (window.devicePixelRatio || 1)) / W));
      c.width = W * scale;
      c.height = H * scale;
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(c);
    return () => ro.disconnect();
  }, []);

  const visibleChips = CHIPS.filter((c) => !c.when || c.when(car.kind === 'diesel', car));
  const seen = pulls.length ? pulls[pulls.length - 1].flagsSeen : 0;

  useFrame((dt) => {
    const c = canvas.current;
    if (!c) return;
    const live = useLive.getState();
    const s = live.scrubSample ?? live.sample;
    if (!s) return;
    const sess = getSession();
    const mon = sess.state === 'pull' ? sess.samples.map((x) => Math.max(0, x.power)) : monitorRef.current;
    const px = scene.draw(dt, s, live.scrubSample ? 'hold' : live.state, mon, car.kind === 'diesel', calm);
    const sctx = scratch.getContext('2d')!;
    sctx.putImageData(px.img, 0, 0);
    const ctx = c.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(scratch, 0, 0, c.width, c.height);
    // chips
    visibleChips.forEach((chip, i) => {
      const el = chipRefs.current[i];
      if (!el) return;
      const lit = (s.flags & chip.flag) !== 0;
      const was = (seen & chip.flag) !== 0 && live.state !== 'pull';
      el.className = lit ? 'chip lit' : was ? 'chip seen' : 'chip';
    });
  });

  return (
    <div className="bay">
      <canvas ref={canvas} className="bay-canvas" aria-label={`${car.name} strapped to the dyno`} role="img" />
      <div className="bay-label">
        <span>Fictional engine</span>
        <span>{partsLabel(car, hw)}</span>
      </div>
      <div className="chips" aria-label="Warning lights">
        {visibleChips.map((c, i) => (
          <span key={c.label} ref={(el) => void (chipRefs.current[i] = el)} className="chip" title={c.tip}>
            {c.label}
          </span>
        ))}
      </div>
    </div>
  );
}

export const _pixelHelpers = { hex };
