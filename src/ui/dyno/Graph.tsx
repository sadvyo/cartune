import { useEffect, useRef } from 'react';
import { getSession, stockPull, useLive, useStore } from '../../state/store';
import { fmt, type Units } from '../../state/units';
import type { Car } from '../../sim/cars';
import type { ChannelId, PullResult, Sample } from '../../sim/types';
import { useFrame } from '../common';

const css = (v: string) => getComputedStyle(document.documentElement).getPropertyValue(v).trim() || '#fff';

export interface ChannelDef {
  id: ChannelId;
  label: string;
  color: string;
  dashed?: boolean;
  get: (s: Sample) => number | undefined;
  range: [number, number];
  show: (v: number) => string;
}

export function channelsFor(car: Car, units: Units): ChannelDef[] {
  const tU = fmt.tempUnit(units);
  const bU = fmt.boostUnit(units);
  const boostRange: [number, number] = units === 'metric' ? (car.kind === 'diesel' ? [0, 2.5] : [-1, 2.5]) : car.kind === 'diesel' ? [0, 36] : [-15, 36];
  const common: ChannelDef[] = [
    { id: 'rpm', label: 'RPM', color: '#e6edf1', get: (s) => s.rpm, range: [0, car.redline + 800], show: (v) => Math.round(v).toLocaleString('en-US') },
    { id: 'boost', label: `Boost ${bU}`, color: '#3ad1f0', get: (s) => fmt.boostNum(s.boost, units), range: boostRange, show: (v) => v.toFixed(units === 'metric' ? 2 : 1) },
    { id: 'boostTarget', label: 'Boost target', color: '#3ad1f0', dashed: true, get: (s) => fmt.boostNum(s.boostTarget, units), range: boostRange, show: (v) => v.toFixed(units === 'metric' ? 2 : 1) },
  ];
  if (car.kind === 'diesel')
    return [
      ...common,
      { id: 'fuelMg', label: 'Fuel mg', color: '#ffcc33', get: (s) => s.fuelMg, range: [0, 90], show: (v) => v.toFixed(1) },
      { id: 'airMg', label: 'Air mg', color: '#8fd0ff', get: (s) => s.airMg, range: [0, 1500], show: (v) => Math.round(v).toString() },
      { id: 'afr', label: 'AFR', color: '#b28cff', get: (s) => Math.min(s.afr, 40), range: [10, 40], show: (v) => v.toFixed(1) },
      { id: 'smoke', label: 'Smoke %', color: '#9aa3ab', get: (s) => s.smoke, range: [0, 100], show: (v) => Math.round(v).toString() },
      { id: 'egt', label: `EGT ${tU}`, color: '#ff6b3d', get: (s) => fmt.tempNum(s.egt, units), range: units === 'metric' ? [200, 1000] : [400, 1850], show: (v) => Math.round(v).toString() },
      { id: 'soi', label: 'Inj. timing °', color: '#7ee0a3', get: (s) => s.soi, range: [0, 25], show: (v) => v.toFixed(1) },
      { id: 'pcyl', label: 'Cyl bar', color: '#ff4d6d', get: (s) => s.pcyl, range: [0, 240], show: (v) => Math.round(v).toString() },
      { id: 'iat', label: `IAT ${tU}`, color: '#6fa8dc', get: (s) => fmt.tempNum(s.iat, units), range: units === 'metric' ? [0, 120] : [32, 250], show: (v) => Math.round(v).toString() },
    ];
  const out: ChannelDef[] = [
    ...common,
    { id: 'wgdc', label: 'WGDC %', color: '#5b8def', get: (s) => s.wgdc, range: [0, 110], show: (v) => Math.round(v).toString() },
    { id: 'afr', label: 'AFR', color: '#b28cff', get: (s) => Math.min(s.afr, 20), range: [9, 18], show: (v) => v.toFixed(2) },
    { id: 'afrTarget', label: 'AFR target', color: '#b28cff', dashed: true, get: (s) => s.afrTarget, range: [9, 18], show: (v) => v.toFixed(1) },
    { id: 'timing', label: 'Timing °', color: '#7ee0a3', get: (s) => s.timing, range: [-5, 45], show: (v) => v.toFixed(1) },
    { id: 'kr', label: 'KR °', color: '#ff4d6d', get: (s) => s.kr, range: [0, 10], show: (v) => v.toFixed(1) },
    { id: 'idc', label: 'Inj. duty %', color: '#ffcc33', get: (s) => s.idc, range: [0, 110], show: (v) => Math.round(v).toString() },
    { id: 'fp', label: 'Fuel press.', color: '#f5a524', get: (s) => s.fp, range: [0, 7], show: (v) => v.toFixed(1) },
    { id: 'egt', label: `EGT ${tU}`, color: '#ff6b3d', get: (s) => fmt.tempNum(s.egt, units), range: units === 'metric' ? [200, 1100] : [400, 2000], show: (v) => Math.round(v).toString() },
    { id: 'iat', label: `IAT ${tU}`, color: '#6fa8dc', get: (s) => fmt.tempNum(s.iat, units), range: units === 'metric' ? [0, 120] : [32, 250], show: (v) => Math.round(v).toString() },
  ];
  if (car.id === 'bravado') out.push({ id: 'bottle', label: 'Bottle psi', color: '#e6edf1', dashed: true, get: (s) => s.bottle, range: [0, 1400], show: (v) => Math.round(v).toString() });
  return out.filter((c) => c.id !== 'wgdc' || !!car.petrol?.turbo);
}

const nice = (v: number) => {
  const p = Math.pow(10, Math.floor(Math.log10(Math.max(1, v))));
  const m = v / p;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p;
};

export function Graph() {
  const car = useStore((s) => s.car);
  const units = useStore((s) => s.settings.units);
  const pulls = useStore((s) => s.pulls);
  const tab = useStore((s) => s.graphTab);
  const channels = useStore((s) => s.channels);
  const scrub = useStore((s) => s.scrub);
  const state = useLive((s) => s.state);
  const canvas = useRef<HTMLCanvasElement>(null);
  const dirty = useRef(true);
  const valuesRef = useRef<HTMLDivElement>(null);
  const defs = channelsFor(car, units);
  const { setGraphTab, toggleChannel, setScrub } = useStore.getState();
  const last = pulls[pulls.length - 1];

  useEffect(() => {
    dirty.current = true;
  }, [pulls, tab, channels, scrub, units, car]);

  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const ro = new ResizeObserver(() => (dirty.current = true));
    ro.observe(c);
    return () => ro.disconnect();
  }, []);

  useFrame(() => {
    const c = canvas.current;
    if (!c) return;
    const live = state === 'pull' || state === 'hold' || state === 'coast';
    if (!dirty.current && !live) return;
    dirty.current = false;
    const dpr = window.devicePixelRatio || 1;
    const w = c.clientWidth;
    const h = c.clientHeight;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
    }
    const ctx = c.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const sess = getSession();
    if (tab === 'dyno') drawDyno(ctx, w, h, car, units, pulls, state === 'pull' ? sess.samples : null, scrub);
    else drawLog(ctx, w, h, defs.filter((d) => channels.includes(d.id)), state === 'hold' ? sess.holdLog : state === 'pull' ? sess.samples : last?.samples ?? [], state === 'pull' || state === 'hold' ? null : scrub);
    // values under the cursor
    const vEl = valuesRef.current;
    if (vEl) {
      const s = useLive.getState().scrubSample;
      if (s && tab === 'log') {
        vEl.textContent = defs
          .filter((d) => channels.includes(d.id))
          .map((d) => `${d.label} ${d.get(s) !== undefined ? d.show(d.get(s)!) : '–'}`)
          .join('   ');
      } else vEl.textContent = '';
    }
  });

  const onPointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!last || state === 'pull') return;
    if (e.type === 'pointermove' && e.buttons === 0 && e.pointerType !== 'mouse') return;
    if (e.type === 'pointermove' && e.buttons === 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const pad = PAD;
    const frac = Math.max(0, Math.min(1, (x - pad.l) / (rect.width - pad.l - pad.r)));
    let idx = 0;
    if (tab === 'dyno') {
      const rpm = car.pullStart + frac * (car.pullEnd - car.pullStart);
      let best = 1e9;
      last.samples.forEach((s, i) => {
        const d = Math.abs(s.rpm - rpm);
        if (d < best) {
          best = d;
          idx = i;
        }
      });
    } else idx = Math.round(frac * (last.samples.length - 1));
    setScrub(idx);
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const scrubSample = last && scrub !== null ? last.samples[scrub] : null;

  return (
    <div className="card graph-card">
      <div className="card-head">
        <div className="tabs" role="tablist" aria-label="Graph">
          <button role="tab" aria-selected={tab === 'dyno'} className={tab === 'dyno' ? 'on' : ''} onClick={() => setGraphTab('dyno')}>
            Dyno sheet
          </button>
          <button role="tab" aria-selected={tab === 'log'} className={tab === 'log' ? 'on' : ''} onClick={() => setGraphTab('log')}>
            Log
          </button>
        </div>
        {tab === 'dyno' ? (
          <div className="legend">
            <span className="lg lg-power">Power hp</span>
            <span className="lg lg-torque">Torque {fmt.torqueUnit(units)}</span>
            <span className="lg lg-stock">Stock</span>
            {pulls.length > 1 && <span className="lg lg-prev">Last pull</span>}
          </div>
        ) : (
          <span className="card-note">{state === 'hold' ? 'Holding: live log' : 'Drag across the log to read every channel'}</span>
        )}
      </div>
      <canvas
        ref={canvas}
        className="graph-canvas"
        onPointerDown={onPointer}
        onPointerMove={onPointer}
        aria-label={tab === 'dyno' ? 'Dyno sheet: power and torque against rpm' : 'Datalog'}
        role="img"
      />
      {tab === 'log' && (
        <div className="channels" role="group" aria-label="Log channels">
          {defs.map((d) => (
            <button
              key={d.id}
              className={channels.includes(d.id) ? 'ch on' : 'ch'}
              style={{ ['--ch' as string]: d.color }}
              onClick={() => toggleChannel(d.id)}
              aria-pressed={channels.includes(d.id)}
            >
              <i className={d.dashed ? 'dash' : ''} />
              {d.label}
            </button>
          ))}
        </div>
      )}
      <div className="graph-foot">
        {scrubSample ? (
          <>
            <span className="scrub-at">
              Replaying {Math.round(scrubSample.rpm).toLocaleString('en-US')} rpm
              {tab === 'dyno' && ` · ${Math.round(scrubSample.power)} hp · ${fmt.torque(scrubSample.torque, units).v} ${fmt.torqueUnit(units)}`}
            </span>
            <button className="link" onClick={() => setScrub(null)}>
              Back to live
            </button>
          </>
        ) : (
          <span className="card-note">{last ? 'Drag across the graph to replay any moment of the last pull.' : 'Your pulls draw here, over the stock curve.'}</span>
        )}
      </div>
      {tab === 'log' && <div className="log-values" ref={valuesRef} aria-live="polite" />}
    </div>
  );
}

const PAD = { l: 40, r: 14, t: 14, b: 26 };

function drawDyno(ctx: CanvasRenderingContext2D, w: number, h: number, car: Car, units: Units, pulls: PullResult[], live: Sample[] | null, scrub: number | null) {
  const pad = PAD;
  const pw = w - pad.l - pad.r;
  const ph = h - pad.t - pad.b;
  const stock = stockPull(car.id);
  const conv = (nm: number) => fmt.torqueNum(nm, units);
  let maxV = Math.max(stock.peakPower, conv(stock.peakTorque));
  for (const p of pulls) maxV = Math.max(maxV, p.peakPower, conv(p.peakTorque));
  if (live) for (const s of live) maxV = Math.max(maxV, s.power, conv(s.torque));
  const step = nice((maxV * 1.08) / 4);
  const top = Math.ceil((maxV * 1.08) / step) * step;
  const x = (rpm: number) => pad.l + ((rpm - car.pullStart) / (car.pullEnd - car.pullStart)) * pw;
  const y = (v: number) => pad.t + ph - (v / top) * ph;
  const line = css('--line');
  const text3 = css('--text-3');

  // grid
  ctx.font = '600 11px "Barlow Condensed", sans-serif';
  ctx.fillStyle = text3;
  ctx.strokeStyle = line;
  ctx.lineWidth = 1;
  for (let v = 0; v <= top + 1e-6; v += step) {
    ctx.beginPath();
    ctx.moveTo(pad.l, Math.round(y(v)) + 0.5);
    ctx.lineTo(w - pad.r, Math.round(y(v)) + 0.5);
    ctx.stroke();
    ctx.textAlign = 'right';
    ctx.fillText(String(Math.round(v)), pad.l - 6, y(v) + 4);
  }
  const rStep = car.pullEnd - car.pullStart > 4000 ? 1000 : 500;
  ctx.textAlign = 'center';
  for (let r = Math.ceil(car.pullStart / rStep) * rStep; r <= car.pullEnd; r += rStep) {
    ctx.beginPath();
    ctx.moveTo(Math.round(x(r)) + 0.5, pad.t);
    ctx.lineTo(Math.round(x(r)) + 0.5, pad.t + ph);
    ctx.strokeStyle = line;
    ctx.globalAlpha = 0.5;
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.fillText(r.toLocaleString('en-US'), x(r), h - 8);
  }


  const curve = (rpm: number[], vals: number[], color: string, width: number, dash: number[] = [], alpha = 1) => {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.setLineDash(dash);
    ctx.lineJoin = 'round';
    ctx.beginPath();
    let started = false;
    vals.forEach((v, i) => {
      if (!Number.isFinite(v)) {
        started = false;
        return;
      }
      if (!started) ctx.moveTo(x(rpm[i]), y(v));
      else ctx.lineTo(x(rpm[i]), y(v));
      started = true;
    });
    ctx.stroke();
    ctx.restore();
  };
  const P = css('--hazard');
  const T = css('--torque');
  curve(stock.rpm, stock.power, text3, 1.4, [5, 4]);
  curve(stock.rpm, stock.torque.map(conv), text3, 1.4, [5, 4]);
  if (pulls.length > 1) {
    const prev = pulls[pulls.length - 2];
    curve(prev.rpm, prev.power, P, 1.5, [], 0.3);
    curve(prev.rpm, prev.torque.map(conv), T, 1.5, [], 0.3);
  }
  if (live && live.length > 1) {
    curve(live.map((s) => s.rpm), live.map((s) => s.power), P, 2.4);
    curve(live.map((s) => s.rpm), live.map((s) => conv(s.torque)), T, 2.4);
    return;
  }
  const last = pulls[pulls.length - 1];
  if (!last) return;
  curve(last.rpm, last.power, P, 2.4);
  curve(last.rpm, last.torque.map(conv), T, 2.4);
  // peak markers
  const mark = (rpm: number, v: number, label: string, color: string, above: boolean) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x(rpm), y(v), 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = '700 12px "Barlow Condensed", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = css('--text');
    ctx.fillText(label, Math.min(w - pad.r - 24, Math.max(pad.l + 24, x(rpm))), y(v) + (above ? -9 : 17));
  };
  mark(last.peakTorqueRpm, conv(last.peakTorque), `${fmt.torque(last.peakTorque, units).v} ${fmt.torqueUnit(units)}`, T, true);
  mark(last.peakPowerRpm, last.peakPower, `${Math.round(last.peakPower)} hp`, P, conv(last.peakTorque) - last.peakPower > top * 0.08 ? true : false);
  // scrub cursor
  if (scrub !== null && last.samples[scrub]) {
    const s = last.samples[scrub];
    ctx.strokeStyle = css('--cyan');
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(x(s.rpm), pad.t);
    ctx.lineTo(x(s.rpm), pad.t + ph);
    ctx.stroke();
    ctx.setLineDash([]);
  }
}

function drawLog(ctx: CanvasRenderingContext2D, w: number, h: number, defs: ChannelDef[], samples: Sample[], scrub: number | null) {
  const pad = PAD;
  const pw = w - pad.l - pad.r;
  const ph = h - pad.t - pad.b;
  const line = css('--line');
  ctx.strokeStyle = line;
  ctx.lineWidth = 1;
  for (let i = 0; i <= 4; i++) {
    const yy = Math.round(pad.t + (ph * i) / 4) + 0.5;
    ctx.beginPath();
    ctx.moveTo(pad.l, yy);
    ctx.lineTo(w - pad.r, yy);
    ctx.stroke();
  }
  ctx.font = '600 11px "Barlow Condensed", sans-serif';
  ctx.fillStyle = css('--text-3');
  if (!samples.length) {
    ctx.textAlign = 'center';
    ctx.fillText('Make a pull (or hold an rpm) to record a log.', w / 2, h / 2);
    return;
  }
  const t0 = samples[0].t;
  const t1 = samples[samples.length - 1].t;
  const dur = Math.max(0.5, t1 - t0);
  const x = (i: number) => pad.l + ((samples[i].t - t0) / dur) * pw;
  ctx.textAlign = 'center';
  for (let s = 0; s <= dur; s += dur > 12 ? 4 : dur > 6 ? 2 : 1) ctx.fillText(`${s}s`, pad.l + (s / dur) * pw, h - 8);
  for (const d of defs) {
    const [lo, hi] = d.range;
    ctx.strokeStyle = d.color;
    ctx.lineWidth = d.dashed ? 1.3 : 1.8;
    ctx.setLineDash(d.dashed ? [5, 4] : []);
    ctx.beginPath();
    let started = false;
    samples.forEach((s, i) => {
      const v = d.get(s);
      if (v === undefined || !Number.isFinite(v)) {
        started = false;
        return;
      }
      const yy = pad.t + ph - ((Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo)) * ph;
      if (!started) ctx.moveTo(x(i), yy);
      else ctx.lineTo(x(i), yy);
      started = true;
    });
    ctx.stroke();
  }
  ctx.setLineDash([]);
  if (scrub !== null && samples[scrub]) {
    ctx.strokeStyle = css('--cyan');
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(x(scrub), pad.t);
    ctx.lineTo(x(scrub), pad.t + ph);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.textAlign = 'left';
    ctx.fillStyle = css('--text');
    ctx.fillText(`${Math.round(samples[scrub].rpm).toLocaleString('en-US')} rpm`, Math.min(w - 70, x(scrub) + 6), pad.t + 12);
  }
}
