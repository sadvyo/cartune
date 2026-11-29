import { useRef, type ReactElement } from 'react';
import { getSession, stockPull, useLive, useStore } from '../../state/store';
import { fmt } from '../../state/units';
import { turboSpec } from '../../sim/cars';
import type { Sample } from '../../sim/types';
import { useFrame } from '../common';

const current = (): Sample | null => {
  const l = useLive.getState();
  return l.scrubSample ?? l.sample ?? null;
};

// ------------------------------------------------------------------ gauge
interface GaugeSpec {
  id: string;
  label: string;
  min: number;
  max: number;
  major: number;
  minor: number;
  red?: number;
  blueTo?: number;
  labelDiv?: number;
  marker?: (s: Sample) => number | null;
  value: (s: Sample) => number;
  text: (v: number) => string;
  sub?: (s: Sample) => string;
  subLabel?: string;
}

const A0 = 135;
const SWEEP = 270;
const polar = (cx: number, cy: number, r: number, deg: number) => {
  const a = ((deg - 90) * Math.PI) / 180;
  return [cx + r * Math.cos(a), cy + r * Math.sin(a)] as const;
};
const angleOf = (g: GaugeSpec, v: number) => -A0 + (SWEEP * (Math.min(g.max, Math.max(g.min, v)) - g.min)) / (g.max - g.min);
function arc(cx: number, cy: number, r: number, d0: number, d1: number) {
  const [x0, y0] = polar(cx, cy, r, d0);
  const [x1, y1] = polar(cx, cy, r, d1);
  return `M${x0} ${y0} A${r} ${r} 0 ${d1 - d0 > 180 ? 1 : 0} 1 ${x1} ${y1}`;
}

function Gauge({ g }: { g: GaugeSpec }) {
  const needle = useRef<SVGGElement>(null);
  const mark = useRef<SVGGElement>(null);
  const val = useRef<SVGTextElement>(null);
  const sub = useRef<SVGTextElement>(null);
  const shown = useRef(g.min);
  useFrame((dt) => {
    const s = current();
    if (!s) return;
    const v = g.value(s);
    shown.current += (v - shown.current) * Math.min(1, dt * 14);
    needle.current?.setAttribute('transform', `rotate(${angleOf(g, shown.current)} 100 100)`);
    if (val.current) val.current.textContent = g.text(v);
    if (sub.current && g.sub) sub.current.textContent = g.sub(s);
    if (mark.current && g.marker) {
      const m = g.marker(s);
      mark.current.style.display = m === null ? 'none' : '';
      if (m !== null) mark.current.setAttribute('transform', `rotate(${angleOf(g, m)} 100 100)`);
    }
  });
  const ticks: ReactElement[] = [];
  const nums: ReactElement[] = [];
  for (let v = g.min; v <= g.max + 1e-9; v += g.minor) {
    const isMajor = Math.abs(((v - g.min) / g.major) % 1) < 1e-6 || Math.abs(((v - g.min) / g.major) % 1) > 1 - 1e-6;
    const deg = angleOf(g, v) ;
    const [x0, y0] = polar(100, 100, 84, deg);
    const [x1, y1] = polar(100, 100, isMajor ? 72 : 78, deg);
    ticks.push(<line key={`t${v}`} x1={x0} y1={y0} x2={x1} y2={y1} className={isMajor ? 'g-tick major' : 'g-tick'} />);
    if (isMajor) {
      const [tx, ty] = polar(100, 100, 60, deg);
      const lv = g.labelDiv ? v / g.labelDiv : v;
      nums.push(
        <text key={`n${v}`} x={tx} y={ty + 4} className={g.red !== undefined && v >= g.red ? 'g-num red' : 'g-num'} textAnchor="middle">
          {Number.isInteger(lv) ? lv : lv.toFixed(1)}
        </text>,
      );
    }
  }
  return (
    <svg className="gauge" viewBox="0 0 200 200" role="img" aria-label={g.label}>
      <circle cx="100" cy="100" r="96" className="g-bezel" />
      <circle cx="100" cy="100" r="90" className="g-face" />
      {g.blueTo !== undefined && <path d={arc(100, 100, 84, angleOf(g, g.min), angleOf(g, g.blueTo))} className="g-blue" />}
      {g.red !== undefined && <path d={arc(100, 100, 84, angleOf(g, g.red), angleOf(g, g.max))} className="g-red" />}
      {ticks}
      {nums}
      {g.marker && (
        <g ref={mark}>
          <path d="M100 13 L104 22 L96 22 Z" className="g-marker" />
        </g>
      )}
      <text x="100" y="140" textAnchor="middle" className="g-val" ref={val}>
        0
      </text>
      <text x="100" y="154" textAnchor="middle" className="g-label">
        {g.label}
      </text>
      {g.sub && (
        <>
          <text x="100" y="174" textAnchor="middle" className="g-sub" ref={sub}>
            –
          </text>
          <text x="100" y="185" textAnchor="middle" className="g-label">
            {g.subLabel}
          </text>
        </>
      )}
      <g ref={needle}>
        <path d="M98.2 104 L100 22 L101.8 104 Z" className="g-needle" />
      </g>
      <circle cx="100" cy="100" r="7" className="g-hub" />
    </svg>
  );
}

export function Gauges() {
  const car = useStore((s) => s.car);
  const hw = useStore((s) => s.hw);
  const units = useStore((s) => s.settings.units);
  const nitrous = useStore((s) => s.tune.nitrous.kit !== 'none');
  const rpmMax = Math.ceil((car.redline + 1000) / 1000) * 1000;
  const specs: GaugeSpec[] = [
    {
      id: 'rpm',
      label: 'RPM ×1000',
      min: 0,
      max: rpmMax,
      major: 1000,
      minor: 500,
      red: car.redline,
      blueTo: car.idle + 300,
      labelDiv: 1000,
      value: (s) => s.rpm,
      text: (v) => Math.round(v).toLocaleString('en-US'),
      sub: (s) => fmt.temp(s.egt, units).v,
      subLabel: `EGT ${fmt.tempUnit(units)}`,
    },
  ];
  const t = turboSpec(car, hw);
  if (car.kind === 'diesel' || t) {
    const maxBar = car.kind === 'diesel' ? 2.5 : Math.ceil((t!.maxBar + 0.3) * 2) / 2;
    const metric = units === 'metric';
    specs.push({
      id: 'boost',
      label: `BOOST ${metric ? 'BAR' : 'PSI'}`,
      min: metric ? (car.kind === 'diesel' ? 0 : -1) : car.kind === 'diesel' ? 0 : -15,
      max: metric ? maxBar : Math.ceil((maxBar * 14.5) / 5) * 5,
      major: metric ? 0.5 : 5,
      minor: metric ? 0.25 : 2.5,
      red: metric ? (car.kind === 'diesel' ? 1.69 : t!.safeBar) : (car.kind === 'diesel' ? 1.69 : t!.safeBar) * 14.5,
      marker: (s) => (s.boostTarget > 1 ? fmt.boostNum(s.boostTarget, units) : null),
      value: (s) => fmt.boostNum(s.boost, units),
      text: (v) => (Math.abs(v) < 0.005 ? (metric ? '0.00' : '0.0') : metric ? v.toFixed(2) : v.toFixed(1)),
    });
  } else if (nitrous) {
    specs.push({
      id: 'bottle',
      label: 'N2O BOTTLE PSI',
      min: 0,
      max: 1400,
      major: 200,
      minor: 100,
      red: 1050,
      blueTo: 800,
      labelDiv: 100,
      value: (s) => s.bottle ?? getSession().sim.bottle,
      text: (v) => Math.round(v).toString(),
    });
  } else {
    specs.push({
      id: 'map',
      label: 'MANIFOLD KPA',
      min: 0,
      max: 110,
      major: 20,
      minor: 10,
      value: (s) => s.boost + 101.3,
      text: (v) => Math.round(v).toString(),
    });
  }
  if (car.kind === 'diesel') {
    specs.push({
      id: 'pcyl',
      label: 'CYL PRESSURE BAR',
      min: 0,
      max: 240,
      major: 40,
      minor: 20,
      red: car.safety.pcylWarn,
      value: (s) => s.pcyl ?? 0,
      text: (v) => Math.round(v).toString(),
      sub: (s) => `${Math.round(s.fuelMg ?? 0)} mg`,
      subLabel: 'FUEL / STROKE',
    });
  } else {
    specs.push({
      id: 'afr',
      label: 'WIDEBAND AFR',
      min: 10,
      max: 20,
      major: 2,
      minor: 1,
      red: 15,
      marker: (s) => (s.afrTarget !== undefined && s.pedal > 0.2 ? s.afrTarget : null),
      value: (s) => Math.min(20, s.afr),
      text: (v) => (v >= 19.9 ? '20+' : v.toFixed(1)),
      sub: (s) => (s.kr && s.kr > 0.05 ? `−${s.kr.toFixed(1)}°` : `${(s.timing ?? 0).toFixed(1)}°`),
      subLabel: 'TIMING / KR',
    });
  }
  return (
    <div className="gauges">
      {specs.map((g) => (
        <Gauge key={`${g.id}-${units}-${car.id}`} g={g} />
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ big numbers
export function PowerBlock() {
  const car = useStore((s) => s.car);
  const units = useStore((s) => s.settings.units);
  const pulls = useStore((s) => s.pulls);
  const state = useLive((s) => s.state);
  const hpRef = useRef<HTMLSpanElement>(null);
  const nmRef = useRef<HTMLSpanElement>(null);
  const last = pulls[pulls.length - 1];
  const stock = stockPull(car.id);
  useFrame(() => {
    if (state !== 'pull') return;
    const sm = getSession().samples;
    let hp = 0;
    let nm = 0;
    for (const s of sm) {
      hp = Math.max(hp, s.power);
      nm = Math.max(nm, s.torque);
    }
    if (hpRef.current) hpRef.current.textContent = Math.round(hp).toString();
    if (nmRef.current) nmRef.current.textContent = fmt.torque(nm, units).v;
  });
  const hp = last ? last.peakPower : stock.peakPower;
  const nm = last ? last.peakTorque : stock.peakTorque;
  const dHp = last ? last.peakPower - stock.peakPower : 0;
  const dNm = last ? last.peakTorque - stock.peakTorque : 0;
  const pct = last ? (dHp / stock.peakPower) * 100 : 0;
  return (
    <div className="power">
      <div className="power-cell">
        <span className="power-tag">Peak power</span>
        <span className="power-num">
          <span ref={hpRef}>{Math.round(hp)}</span>
          <small>hp</small>
        </span>
        {!last && <span className="power-delta">Stock</span>}
        {last && (
          <span className={dHp >= 0.5 ? 'power-delta up' : dHp <= -0.5 ? 'power-delta down' : 'power-delta'}>
            {Math.abs(dHp) < 0.5 ? 'Stock' : `${dHp > 0 ? '+' : '−'}${Math.round(Math.abs(dHp))} hp vs stock (${pct > 0 ? '+' : '−'}${Math.abs(pct).toFixed(0)}%)`}
          </span>
        )}
      </div>
      <div className="power-cell">
        <span className="power-tag">Peak torque</span>
        <span className="power-num">
          <span ref={nmRef}>{fmt.torque(nm, units).v}</span>
          <small>{fmt.torqueUnit(units)}</small>
        </span>
        {!last && <span className="power-delta">Stock</span>}
        {last && (
          <span className={dNm >= 0.5 ? 'power-delta up' : dNm <= -0.5 ? 'power-delta down' : 'power-delta'}>
            {Math.abs(dNm) < 0.5 ? 'Stock' : `${dNm > 0 ? '+' : '−'}${fmt.torque(Math.abs(dNm), units).v} ${fmt.torqueUnit(units)} vs stock`}
          </span>
        )}
      </div>
      {!last && <p className="power-hint">That is the factory figure. Make a pull to see what this car makes today.</p>}
    </div>
  );
}

// ------------------------------------------------------------------ stats row
export function StatsRow() {
  const car = useStore((s) => s.car);
  const units = useStore((s) => s.settings.units);
  const pulls = useStore((s) => s.pulls);
  const last = pulls[pulls.length - 1];
  if (!last) return null;
  const s = car.safety;
  const stats =
    car.kind === 'diesel'
      ? [
          { label: 'Peak boost', v: fmt.boost(last.peakBoost, units), frac: (last.peakBoost + 101) / 270, warn: last.peakBoost + 101.3 > 270 },
          { label: 'Peak EGT', v: fmt.temp(last.peakEgt, units), frac: last.peakEgt / s.egtDanger, warn: last.peakEgt > s.egtWarn },
          { label: 'Smoke', v: { v: Math.round(last.maxSmoke).toString(), unit: '%' }, frac: last.maxSmoke / 40, warn: last.maxSmoke > 12 },
          { label: 'Cyl pressure', v: { v: Math.round(last.peakPcyl).toString(), unit: 'bar' }, frac: last.peakPcyl / s.pcylDanger, warn: last.peakPcyl > s.pcylWarn },
        ]
      : [
          { label: 'Peak boost', v: fmt.boost(last.peakBoost, units), frac: Math.max(0, last.peakBoost) / 220, warn: last.events.includes('turbo') },
          { label: 'Peak EGT', v: fmt.temp(last.peakEgt, units), frac: last.peakEgt / s.egtDanger, warn: last.peakEgt > s.egtWarn },
          { label: 'Knock retard', v: { v: last.maxKr.toFixed(1), unit: '°' }, frac: last.maxKr / 6, warn: last.maxKr > 0 || last.maxKnock > 0 },
          { label: 'Injector duty', v: { v: Math.round(last.maxIdc).toString(), unit: '%' }, frac: last.maxIdc / 100, warn: last.maxIdc > 90 },
        ];
  return (
    <div className="stats">
      {stats.map((x) => (
        <div key={x.label} className={x.warn ? 'stat warn' : 'stat'}>
          <span className="stat-label">{x.label}</span>
          <span className="stat-v">
            {x.v.v}
            <small>{x.v.unit}</small>
          </span>
          <span className="stat-bar">
            <i style={{ width: `${Math.max(2, Math.min(100, x.frac * 100))}%` }} />
          </span>
        </div>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ live strip
export function LiveStrip() {
  const car = useStore((s) => s.car);
  const units = useStore((s) => s.settings.units);
  const refs = useRef<Record<string, HTMLSpanElement | null>>({});
  const items =
    car.kind === 'diesel'
      ? ['gear', 'speed', 'power', 'fuel', 'smoke', 'motor']
      : ['gear', 'speed', 'power', 'timing', 'knock', 'motor'];
  const labels: Record<string, string> = {
    gear: 'Gear',
    speed: units === 'metric' ? 'km/h' : 'mph',
    power: 'hp now',
    fuel: 'Fuel mg',
    smoke: 'Smoke',
    timing: 'Timing',
    knock: 'Knock',
    motor: 'Motor',
  };
  useFrame(() => {
    const s = current();
    if (!s) return;
    const set = (k: string, v: string, warn = false) => {
      const el = refs.current[k];
      if (el) {
        el.textContent = v;
        el.parentElement?.classList.toggle('warn', warn);
      }
    };
    set('gear', s.kmh > 1 ? car.gear : 'N');
    set('speed', fmt.speed(s.kmh, units).v);
    set('power', Math.max(0, Math.round(s.power)).toString());
    set('fuel', (s.fuelMg ?? 0).toFixed(1));
    set('smoke', `${Math.round(s.smoke ?? 0)}%`, (s.smoke ?? 0) > 12);
    set('timing', `${(s.timing ?? 0).toFixed(1)}°`);
    set('knock', (s.knock ?? 0) > 0 ? 'YES' : (s.kr ?? 0) > 0.05 ? `KR ${(s.kr ?? 0).toFixed(1)}` : 'clean', (s.knock ?? 0) > 0 || (s.kr ?? 0) > 0.05);
    set('motor', `${s.health.toFixed(s.health < 100 ? 1 : 0)}%`, s.health < 97);
  });
  return (
    <div className="live-strip" aria-label="Live readings">
      {items.map((k) => (
        <div key={k} className="ls-item">
          <span className="ls-label">{labels[k]}</span>
          <span className="ls-v" ref={(el) => void (refs.current[k] = el)}>
            –
          </span>
        </div>
      ))}
    </div>
  );
}
