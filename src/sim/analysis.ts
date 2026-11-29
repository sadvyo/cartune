import { CARS, mapDef, turboSpec, type Car } from './cars';
import { FLAG, type Cause, type Hardware, type MapId, type PullResult, type Tune } from './types';
import { fmtInt } from './util';

export type Badge = 'safe' | 'risky' | 'killer';

export interface Selection {
  r0: number;
  r1: number;
  c0: number;
  c1: number;
}

export interface Advice {
  kind: 'fix' | 'do' | 'done' | 'shop' | 'info';
  text: string;
  map?: MapId;
  select?: Selection | 'all';
  button?: string;
  shop?: string;
  rebuild?: boolean;
  star?: number;
  goal?: string;
}

export interface GoalCtx {
  car: Car;
  stock: PullResult;
  tune: Tune;
  hw: Hardware;
}

export interface Goal {
  id: string;
  star: 1 | 2 | 3;
  label: string;
  check: (r: PullResult, c: GoalCtx) => boolean;
  status: (r: PullResult, c: GoalCtx) => string;
  advise?: (r: PullResult, c: GoalCtx) => Advice | null;
}

// ------------------------------------------------------------------
// formatting helpers (units are always shown in the ECU's own terms here)
const rpmS = (v: number) => fmtInt(Math.round(v / 50) * 50);
const bar = (kpa: number) => (kpa / 100).toFixed(2);

export function axisIndexRange(axis: number[] | null, lo: number, hi: number): [number, number] {
  if (!axis) return [0, 0];
  let a = 0;
  let b = axis.length - 1;
  for (let i = 0; i < axis.length; i++) if (axis[i] <= lo) a = i;
  for (let i = axis.length - 1; i >= 0; i--) if (axis[i] >= hi) b = i;
  return [Math.min(a, b), Math.max(a, b)];
}

export function region(car: Car, map: MapId, rowLo: number | null, rowHi: number | null, rpmLo: number, rpmHi: number): Selection {
  const def = mapDef(car, map)!;
  const [r0, r1] = def.rowAxis && rowLo !== null && rowHi !== null ? axisIndexRange(def.rowAxis, rowLo, rowHi) : [0, def.rowAxis ? def.rowAxis.length - 1 : 0];
  const [c0, c1] = axisIndexRange(def.colAxis, rpmLo, rpmHi);
  return { r0, r1, c0, c1 };
}

/** Cells the pull leaned on hardest, as a rectangle. */
export function usedRegion(r: PullResult, map: MapId, minShare = 0.12): Selection | null {
  const used = r.used[map];
  const car = CARS[r.carId];
  const def = mapDef(car, map);
  if (!used || !def) return null;
  const cols = def.colAxis ? def.colAxis.length : 1;
  let max = 0;
  for (const v of used) max = Math.max(max, v);
  if (max <= 0) return null;
  let r0 = 99, r1 = -1, c0 = 99, c1 = -1;
  used.forEach((v, i) => {
    if (v >= max * minShare) {
      const rr = Math.floor(i / cols);
      const cc = i % cols;
      r0 = Math.min(r0, rr);
      r1 = Math.max(r1, rr);
      c0 = Math.min(c0, cc);
      c1 = Math.max(c1, cc);
    }
  });
  return r1 < 0 ? null : { r0, r1, c0, c1 };
}

export const cellCount = (s: Selection | 'all', car: Car, map: MapId) => {
  if (s === 'all') {
    const d = mapDef(car, map)!;
    return (d.rowAxis?.length ?? 1) * (d.colAxis?.length ?? 1);
  }
  return (s.r1 - s.r0 + 1) * (s.c1 - s.c0 + 1);
};

function peakSample<K extends keyof PullResult['samples'][number]>(r: PullResult, key: K) {
  let best = r.samples[0];
  for (const s of r.samples) if (((s[key] as number) ?? -1e9) > ((best?.[key] as number) ?? -1e9)) best = s;
  return best;
}

function firstWith(r: PullResult, flag: number) {
  return r.samples.find((s) => s.flags & flag);
}

const tapsFor = (pct: number) => Math.max(1, Math.ceil(pct / 5));
const timesWord = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);

// ------------------------------------------------------------------
// Why it happened
export function causes(r: PullResult): Cause[] {
  const car = CARS[r.carId];
  const out: Cause[] = [];
  const ev = new Set(r.events);
  const s = car.safety;
  const diesel = car.kind === 'diesel';

  if (r.failed) {
    if (ev.has('fail:pcyl')) {
      out.push({
        id: 'fail-pcyl',
        title: 'Cylinder pressure broke the engine',
        body: `Peak cylinder pressure hit ${Math.round(r.peakPcyl)} bar. The injection starts too early, so the fuel burns while the piston is still on its way up and the pressure has nowhere to go. That is the hard knocking sound that bends rods and lifts head gaskets.`,
        causedBy: 'Injection timing',
        map: 'injectionTiming',
        severity: 'fail',
      });
    }
    if (ev.has('fail:egt')) {
      out.push({
        id: 'fail-egt',
        title: 'Exhaust heat melted a piston',
        body: `Exhaust gas went past ${s.egtFail} °C and stayed there. ${diesel ? 'Too much fuel for the air burns late and dumps its heat into the pistons and the turbo.' : 'A lean mixture or late spark dumps the heat into the pistons and valves instead of pushing on them.'}`,
        causedBy: diesel ? 'Smoke limiter' : 'Fuel',
        map: diesel ? 'smokeLimiter' : 'fuelVE',
        severity: 'fail',
      });
    }
    if (ev.has('fail:knock')) {
      out.push({
        id: 'fail-knock',
        title: 'Detonation cracked a piston',
        body: `The engine knocked by about ${r.maxKnock.toFixed(1)}° past its limit with knock control off, so nothing pulled the timing back. Each knock is a pressure spike that hammers the piston crown until it cracks.`,
        causedBy: 'Ignition timing',
        map: 'ignition',
        severity: 'fail',
      });
    }
    if (ev.has('fail:overrev')) {
      out.push({
        id: 'fail-overrev',
        title: 'Valves met pistons',
        body: `The rev limiter let the engine spin far past its ${fmtInt(car.redline)} rpm design. The valve springs could not keep up and the valves touched the pistons.`,
        causedBy: 'Rev limiter',
        map: 'revLimiter',
        severity: 'fail',
      });
    }
    if (ev.has('fail:worn')) {
      out.push({
        id: 'fail-worn',
        title: 'Worn out',
        body: 'Damage from earlier pulls added up until the engine gave in. Each pull with knock, heat or high pressure takes a little more out of it.',
        causedBy: 'Earlier pulls',
        severity: 'fail',
      });
    }
  }

  if (diesel && r.maxSmoke > 12) {
    const first = r.samples.find((x) => (x.smoke ?? 0) > 12);
    out.push({
      id: 'smoke',
      title: 'Black smoke',
      body: `From about ${rpmS(first?.rpm ?? car.pullStart)} rpm the engine got more fuel than its air could burn. The unburnt fuel left the exhaust as black smoke (up to ${Math.round(r.maxSmoke)}% opacity). The smoke limiter is the map that is meant to stop this, and yours allows too much fuel for the air.`,
      causedBy: 'Smoke limiter',
      map: 'smokeLimiter',
      severity: r.maxSmoke > 40 ? 'fail' : 'warn',
    });
  }
  if (ev.has('limp')) {
    const at = firstWith(r, FLAG.LIMP);
    const lim = r.tuneSnapshot.maps.boostLimiter?.[0][0] ?? 0;
    out.push({
      id: 'limp',
      title: 'Limp mode',
      body: `At ${rpmS(at?.rpm ?? 0)} rpm real boost climbed over your boost limiter (${fmtInt(lim)} mbar). The ECU assumed something had broken, cut the fuel and capped the boost for the rest of the pull. Boost always overshoots a little while the turbo spools, so the limiter needs room above the target.`,
      causedBy: 'Boost limiter',
      map: 'boostLimiter',
      severity: 'warn',
    });
  }
  if (ev.has('overboost')) {
    const at = firstWith(r, FLAG.LIMP);
    const lim = r.tuneSnapshot.maps.boostLimiter?.[0][0] ?? 0;
    out.push({
      id: 'overboost',
      title: 'Overboost cut',
      body: `At ${rpmS(at?.rpm ?? 0)} rpm boost went past your overboost cut of ${lim.toFixed(2)} bar, so the ECU cut fuel and held boost low for the rest of the pull. Give the cut some room above the target: boost overshoots as the turbo comes on.`,
      causedBy: 'Overboost cut',
      map: 'boostLimiter',
      severity: 'warn',
    });
  }
  if (ev.has('turbo')) {
    out.push({
      id: 'turbo',
      title: 'Turbo past its safe range',
      body: diesel
        ? `Boost reached ${fmtInt(r.peakBoost * 10 + 1013)} mbar absolute. Past 2700 this turbo spins faster than its wheels are made for; the bearings and the compressor wheel pay for it.`
        : `Boost reached ${bar(r.peakBoost)} bar, past the ${turboSpec(car, r.hardwareSnapshot)?.safeBar.toFixed(2)} bar this turbo is happy at. It is spinning too fast and mostly heating the air.`,
      causedBy: 'Boost target',
      map: 'boostTarget',
      severity: 'warn',
    });
  }
  if (ev.has('clutch')) {
    const at = firstWith(r, FLAG.CLUTCH);
    const cap = r.hardwareSnapshot.clutch === 'uprated' ? s.clutchUprated : s.clutchStock;
    out.push({
      id: 'clutch',
      title: 'The clutch slipped',
      body: `At ${rpmS(at?.rpm ?? 0)} rpm the engine made more torque than the clutch can hold (about ${cap} Nm). The revs flared, the rollers did not see the power and the clutch plate got hot. ${r.hardwareSnapshot.clutch === 'stock' ? 'Trim the torque limiter in the mid-range, or fit a stronger clutch.' : ''}`,
      causedBy: diesel ? 'Torque limiter' : 'Clutch',
      map: diesel ? 'torqueLimiter' : undefined,
      severity: 'warn',
    });
  }
  if (diesel && r.peakPcyl > s.pcylWarn && !r.failed) {
    out.push({
      id: 'pcyl',
      title: 'High cylinder pressure',
      body: `Cylinder pressure peaked at ${Math.round(r.peakPcyl)} bar (keep it under ${s.pcylWarn}). Boost, fuel and early injection all add to it; injection timing adds the most per step, about 4 to 5 bar a degree.`,
      causedBy: 'Injection timing',
      map: 'injectionTiming',
      severity: r.peakPcyl > s.pcylDanger ? 'fail' : 'warn',
    });
  }
  if (diesel && ev.has('dknock') && !r.failed) {
    out.push({
      id: 'dknock',
      title: 'Harsh combustion',
      body: 'The injection starts so early that the fuel lights all at once. You hear it as a hard rattle. It makes little extra power and a lot of stress.',
      causedBy: 'Injection timing',
      map: 'injectionTiming',
      severity: 'warn',
    });
  }
  if (r.peakEgt > s.egtWarn && !ev.has('fail:egt')) {
    const at = peakSample(r, 'egt');
    out.push({
      id: 'egt',
      title: 'Hot exhaust',
      body: diesel
        ? `Exhaust gas peaked at ${Math.round(r.peakEgt)} °C around ${rpmS(at.rpm)} rpm (keep it under ${s.egtWarn}). On a diesel, heat comes from fuel the air can barely burn. More boost or a touch more injection advance cools it; more fuel heats it.`
        : `Exhaust gas peaked at ${Math.round(r.peakEgt)} °C around ${rpmS(at.rpm)} rpm (keep it under ${s.egtWarn}). A lean mixture or spark that fires late both push heat into the exhaust.`,
      causedBy: diesel ? 'Fuel vs air' : r.afrErrMax > 0.4 ? 'Fuel VE' : 'AFR target / timing',
      map: diesel ? 'torqueLimiter' : r.afrErrMax > 0.4 ? 'fuelVE' : 'afrTarget',
      severity: r.peakEgt > s.egtDanger ? 'fail' : 'warn',
    });
  }
  if (ev.has('knock') && !ev.has('fail:knock')) {
    const at = firstWith(r, FLAG.KNOCK);
    const ctl = r.tuneSnapshot.knockControl;
    out.push({
      id: 'knock',
      title: 'Knock',
      body: ctl
        ? `From about ${rpmS(at?.rpm ?? 0)} rpm the mixture went off by itself before the flame front reached it. Knock control caught it and pulled up to ${r.maxKr.toFixed(1)}° of timing (KR in the log), which costs power. The timing map is past what this fuel and boost can take.`
        : `From about ${rpmS(at?.rpm ?? 0)} rpm the engine knocked and knock control was off, so nothing pulled the timing back. Every knock is a pressure spike on the pistons.`,
      causedBy: 'Ignition timing',
      map: 'ignition',
      severity: ctl ? 'warn' : 'fail',
    });
  }
  if (ev.has('pump')) {
    out.push({
      id: 'pump',
      title: 'The fuel pump ran out',
      body: `Fuel pressure fell to ${r.minFp.toFixed(1)} bar near the top. The ECU asked for more fuel and the injectors opened for longer, but the pump could not keep the rail full, so the mixture went lean anyway. More fuel in the tables cannot fix this.`,
      causedBy: 'Fuel pump',
      severity: 'warn',
    });
  } else if (ev.has('lean')) {
    const lean = r.afrErrByRpm.filter((e) => e.err > 0.4);
    out.push({
      id: 'lean',
      title: 'Lean on boost',
      body: `The mixture ran ${r.afrErrMax.toFixed(1)} AFR leaner than the target${lean.length ? ` at ${rpmS(lean[0].rpm)}–${rpmS(lean[lean.length - 1].rpm)} rpm` : ''}. Lean on boost means hot pistons and knock. Usually the VE table thinks less air is coming in than really is.`,
      causedBy: 'Fuel VE',
      map: 'fuelVE',
      severity: 'warn',
    });
  }
  if (ev.has('idc')) {
    out.push({
      id: 'idc',
      title: 'Injectors flat out',
      body: `Injector duty hit ${Math.round(r.maxIdc)}%. At high rpm there is only a few milliseconds per cycle, and these injectors are open for almost all of it. They cannot deliver more fuel, whatever the tables say.`,
      causedBy: 'Injector size',
      severity: 'warn',
    });
  }
  if (ev.has('n2o-low')) {
    out.push({
      id: 'n2o-low',
      title: 'Nitrous at low rpm',
      body: 'The shot came in below about 2,300 rpm. There is little airflow to carry the fuel and nitrous into the cylinders, so it pools in the manifold and can light there. Bring the window switch on later.',
      causedBy: 'Window switch',
      severity: 'warn',
    });
  }
  if (ev.has('backfire') || ev.has('backfire-cut')) {
    out.push({
      id: 'backfire',
      title: 'Backfire',
      body: ev.has('backfire-cut')
        ? 'The rev limiter cut the fuel while nitrous was still flowing. Nitrous with no fuel to burn lit in the intake: a bang that can split an intake manifold. Turn the shot off about 200 rpm below the limiter.'
        : 'Nitrous and fuel pooled in the intake at low rpm and lit there. Bring the shot in later.',
      causedBy: 'Window switch',
      severity: 'fail',
    });
  }
  if (r.samples.some((x) => x.n2o) && r.carId === 'bravado') {
    const shot = r.samples.filter((x) => x.n2o);
    const avg = shot.reduce((a, x) => a + x.afr, 0) / shot.length;
    if (avg < 11.6) {
      out.push({
        id: 'n2o-rich',
        title: 'Rich on the shot',
        body: `With the shot on, the mixture averaged ${avg.toFixed(1)} AFR. ${r.tuneSnapshot.nitrous.heater ? 'The kit is adding more fuel than its nitrous can burn.' : 'The bottle is cold, so its pressure is low and less nitrous flows through the jet, but the fuel side still flows the same. Turn the bottle heater on.'}`,
        causedBy: 'Bottle pressure',
        severity: 'info',
      });
    } else if (avg > 12.7) {
      out.push({
        id: 'n2o-lean',
        title: 'Lean on the shot',
        body: `With the shot on, the mixture averaged ${avg.toFixed(1)} AFR. ${r.tuneSnapshot.nitrous.kit === 'dry' ? 'On a dry kit the ECU has to add the fuel. Raise the fuel added toward 100% of the chart.' : 'Bottle pressure is high, so more nitrous flows than the fuel jet was sized for.'}`,
        causedBy: r.tuneSnapshot.nitrous.kit === 'dry' ? 'Fuel added' : 'Bottle pressure',
        severity: 'warn',
      });
    }
  }
  return out;
}

export function badge(r: PullResult, cs: Cause[]): Badge {
  if (r.failed || r.healthBefore - r.healthAfter >= 3 || cs.some((c) => c.severity === 'fail')) return 'killer';
  if (cs.some((c) => c.severity === 'warn')) return 'risky';
  return 'safe';
}

// ------------------------------------------------------------------
// Goal factories (stars)
export const G = {
  gain(star: 1 | 2 | 3, pct: number): Goal {
    return {
      id: `gain${pct}`,
      star,
      label: `+${pct}% power`,
      check: (r, c) => r.peakPower >= c.stock.peakPower * (1 + pct / 100) - 0.5,
      status: (r, c) => `${Math.round(r.peakPower)} hp, needs ${Math.ceil(c.stock.peakPower * (1 + pct / 100))}`,
      advise: (r, c) => powerAdvice(r, c, c.stock.peakPower * (1 + pct / 100), star),
    };
  },
  power(star: 1 | 2 | 3, hp: number): Goal {
    return {
      id: `hp${hp}`,
      star,
      label: `${hp} hp`,
      check: (r) => r.peakPower >= hp - 0.5,
      status: (r) => `${Math.round(r.peakPower)} hp, needs ${hp}`,
      advise: (r, c) => powerAdvice(r, c, hp, star),
    };
  },
  powerBand(star: 1 | 2 | 3, tol: number): Goal {
    return {
      id: 'band',
      star,
      label: `Power within ${tol} hp of stock`,
      check: (r, c) => Math.abs(r.peakPower - c.stock.peakPower) <= tol,
      status: (r, c) => `${Math.round(r.peakPower)} hp vs stock ${Math.round(c.stock.peakPower)}`,
      advise: (r, c) => {
        const d = r.peakPower - c.stock.peakPower;
        const pct = Math.max(2, Math.round((Math.abs(d) / c.stock.peakPower) * 100));
        return {
          kind: 'do',
          star,
          text: `For the power star, peak power is ${Math.round(r.peakPower)} hp and needs to stay within ${tol} hp of stock (${Math.round(c.stock.peakPower)}). ${d > 0 ? `Take about ${pct}% out` : `Put about ${pct}% back`} of the torque limiter from 3,000 rpm up: tap ${d > 0 ? '−%' : '+%'} ${timesWord(tapsFor(pct))}.`,
          map: 'torqueLimiter',
          select: region(c.car, 'torqueLimiter', null, null, 3000, 4500),
          button: 'Open Torque limiter',
        };
      },
    };
  },
  egtBelowStock(star: 1 | 2 | 3, drop: number): Goal {
    return {
      id: 'egtdrop',
      star,
      label: `EGT ${drop} °C cooler than stock`,
      check: (r, c) => r.peakEgt <= c.stock.peakEgt - drop,
      status: (r, c) => `${Math.round(r.peakEgt)} °C, needs ${Math.round(c.stock.peakEgt - drop)} or less`,
      advise: (r, c) => ({
        kind: 'do',
        star,
        text: `For the heat star, EGT peaked at ${Math.round(r.peakEgt)} °C and needs to be ${Math.round(c.stock.peakEgt - drop)} or less. More air cools a diesel: add 100 mbar of boost in the high-fuel rows from 2,500 rpm up, and half a degree of injection timing. Check cylinder pressure after.`,
        map: 'boostTarget',
        select: region(c.car, 'boostTarget', 40, 70, 2500, 4500),
        button: 'Open Boost target',
      }),
    };
  },
  maxSmoke(star: 1 | 2 | 3, pct: number): Goal {
    return {
      id: `smoke${pct}`,
      star,
      label: pct === 0 ? 'No smoke' : `Smoke under ${pct}%`,
      check: (r) => r.maxSmoke <= pct + 0.5,
      status: (r) => `${Math.round(r.maxSmoke)}%, needs ${pct}% or less`,
      advise: (r, c) => {
        const s = peakSample(r, 'smoke');
        const air = s.airMg ?? 900;
        const pctCut = Math.min(25, Math.max(5, Math.round((1 - (s.afr ?? 17) / 17.5) * -100)));
        return {
          kind: 'do',
          star,
          text: `For the clean star, smoke peaked at ${Math.round(r.maxSmoke)}% around ${rpmS(s.rpm)} rpm and needs to be ${pct}% or less. There was ${Math.round(air)} mg of air and ${Math.round(s.fuelMg ?? 0)} mg of fuel (AFR ${(s.afr ?? 0).toFixed(1)}). In the smoke limiter, take about ${pctCut}% out around that air and rpm: tap −% ${timesWord(tapsFor(pctCut))}.`,
          map: 'smokeLimiter',
          select: region(c.car, 'smokeLimiter', air - 150, air + 150, s.rpm - 500, s.rpm + 500),
          button: 'Open Smoke limiter',
        };
      },
    };
  },
  maxEgt(star: 1 | 2 | 3, c: number): Goal {
    return {
      id: `egt${c}`,
      star,
      label: `EGT under ${c} °C`,
      check: (r) => r.peakEgt <= c,
      status: (r) => `${Math.round(r.peakEgt)} °C, needs ${c} or less`,
      advise: (r, ctx) => egtAdvice(r, ctx, c, star),
    };
  },
  maxPcyl(star: 1 | 2 | 3, b: number): Goal {
    return {
      id: `pcyl${b}`,
      star,
      label: `Cylinder pressure under ${b} bar`,
      check: (r) => r.peakPcyl <= b,
      status: (r) => `${Math.round(r.peakPcyl)} bar, needs ${b} or less`,
      advise: (r) => {
        const over = r.peakPcyl - b;
        const deg = Math.max(0.5, Math.ceil(over / 4.5 / 0.5) * 0.5);
        const taps = Math.round(deg / 0.5);
        return {
          kind: 'do',
          star,
          text: `For the pressure star, cylinder pressure peaked at ${Math.round(r.peakPcyl)} bar and needs to be ${b} or less. Take ${deg}° of timing out: select all of the injection timing map and tap − ${timesWord(taps)}.`,
          map: 'injectionTiming',
          select: 'all',
          button: 'Open Injection timing',
        };
      },
    };
  },
  noLimp(star: 1 | 2 | 3): Goal {
    return {
      id: 'nolimp',
      star,
      label: 'No limp mode',
      check: (r) => !r.events.includes('limp') && !r.events.includes('overboost'),
      status: (r) => (r.events.includes('limp') || r.events.includes('overboost') ? 'limp mode tripped' : 'clean'),
      advise: (r, c) => limpAdvice(r, c, star),
    };
  },
  noClutch(star: 1 | 2 | 3): Goal {
    return {
      id: 'noclutch',
      star,
      label: 'Clutch holds',
      check: (r) => !r.events.includes('clutch'),
      status: (r) => (r.events.includes('clutch') ? 'clutch slipped' : 'holding'),
      advise: (r, c) => {
        const at = firstWith(r, FLAG.CLUTCH);
        const cap = c.hw.clutch === 'uprated' ? c.car.safety.clutchUprated : c.car.safety.clutchStock;
        return {
          kind: 'do',
          star,
          text: `The clutch slipped at ${rpmS(at?.rpm ?? 2000)} rpm: the engine made more than the ${cap} Nm it can hold. Take 5% out of the torque limiter around there and pull again.`,
          map: 'torqueLimiter',
          select: region(c.car, 'torqueLimiter', null, null, (at?.rpm ?? 2000) - 500, (at?.rpm ?? 2000) + 1000),
          button: 'Open Torque limiter',
        };
      },
    };
  },
  turboSafe(star: 1 | 2 | 3): Goal {
    return {
      id: 'turbosafe',
      star,
      label: 'Turbo in its safe range',
      check: (r) => !r.events.includes('turbo'),
      status: (r) => (r.events.includes('turbo') ? 'turbo overspeed' : 'in range'),
      advise: (r, c) => ({
        kind: 'do',
        star,
        text:
          c.car.kind === 'diesel'
            ? `Boost reached ${fmtInt(r.peakBoost * 10 + 1013)} mbar, past the turbo's 2700. Bring the boost target down to 2650 or less wherever it is higher.`
            : `Boost reached ${bar(r.peakBoost)} bar, past what this turbo likes. Take 0.1 bar out of the boost target at the top.`,
        map: 'boostTarget',
        select: 'all',
        button: 'Open Boost target',
      }),
    };
  },
  noKnock(star: 1 | 2 | 3): Goal {
    return {
      id: 'noknock',
      star,
      label: 'No knock',
      check: (r) => r.maxKnock <= 0 && r.maxKr < 0.1,
      status: (r) => (r.maxKnock > 0 ? `knock up to ${r.maxKnock.toFixed(1)}°, KR ${r.maxKr.toFixed(1)}°` : 'clean'),
      advise: (r, c) => knockAdvice(r, c, star),
    };
  },
  afrWithin(star: 1 | 2 | 3, tol: number): Goal {
    return {
      id: `afr${tol}`,
      star,
      label: `AFR within ${tol} of target`,
      check: (r) => r.afrErrByRpm.length > 0 && r.afrErrByRpm.every((e) => Math.abs(e.err) <= tol + 0.02),
      status: (r) => (r.afrErrByRpm.length ? `worst ${r.afrErrMax > 0 ? '+' : ''}${r.afrErrMax.toFixed(2)}` : 'make a full-throttle pull'),
      advise: (r, c) => afrAdvice(r, c, tol, star),
    };
  },
  noDamage(star: 1 | 2 | 3): Goal {
    return {
      id: 'nodamage',
      star,
      label: 'No engine damage',
      check: (r) => r.healthBefore - r.healthAfter < 0.15 && !r.failed,
      status: (r) => `−${(r.healthBefore - r.healthAfter).toFixed(1)}% this pull`,
      advise: (r) => {
        const cs = causes(r);
        const c = cs.find((x) => x.severity !== 'info');
        return {
          kind: 'fix',
          star,
          text: c ? `This pull hurt the engine: ${c.title.toLowerCase()}. ${c.body.split('. ').slice(-1)[0]}` : 'This pull hurt the engine. Back off your last change.',
          map: c?.map,
          select: 'all',
          button: c?.map ? `Open ${mapName(r, c.map)}` : undefined,
        };
      },
    };
  },
  idcBelow(star: 1 | 2 | 3, pct: number): Goal {
    return {
      id: `idc${pct}`,
      star,
      label: `Injector duty under ${pct}%`,
      check: (r) => r.maxIdc <= pct,
      status: (r) => `${Math.round(r.maxIdc)}%, needs ${pct}% or less`,
      advise: () => ({
        kind: 'shop',
        star,
        text: 'The injectors are running out of time. Fit bigger injectors in the Shop; the shop sets the new injector size in the ECU for you.',
        shop: 'injectors',
        button: 'Open the Shop',
      }),
    };
  },
  custom(star: 1 | 2 | 3, id: string, label: string, check: Goal['check'], status: Goal['status'], advise?: Goal['advise']): Goal {
    return { id, star, label, check, status, advise };
  },
};

function mapName(r: PullResult, id: MapId) {
  return mapDef(CARS[r.carId], id)?.name ?? id;
}

// ------------------------------------------------------------------
function limpAdvice(r: PullResult, c: GoalCtx, star: number): Advice {
  const diesel = c.car.kind === 'diesel';
  const lim = c.tune.maps.boostLimiter?.[0][0] ?? 0;
  if (diesel) {
    const peakTgt = Math.max(...(c.tune.maps.boostTarget ?? [[0]]).flat());
    const want = Math.min(2700, Math.max(lim + 50, Math.ceil((peakTgt + 150) / 25) * 25));
    return {
      kind: 'fix',
      star,
      text: `Limp mode: real boost went over your boost limiter of ${fmtInt(lim)} mbar. Your highest boost target is ${fmtInt(peakTgt)}, and boost overshoots while the turbo spools. Set the limiter to about ${fmtInt(want)} (never past 2700): type it in the Set box or tap + ${timesWord(Math.max(1, Math.round((want - lim) / 25)))}.`,
      map: 'boostLimiter',
      select: 'all',
      button: 'Open Boost limiter',
    };
  }
  const peakTgt = Math.max(...(c.tune.maps.boostTarget ?? [[0]]).flat());
  const want = Math.round((peakTgt + 0.2) * 20) / 20;
  return {
    kind: 'fix',
    star,
    text: `Overboost cut: boost went past ${lim.toFixed(2)} bar. Your boost target peaks at ${peakTgt.toFixed(2)} bar and boost overshoots as the turbo comes on. Set the overboost cut to about ${want.toFixed(2)} bar.`,
    map: 'boostLimiter',
    select: 'all',
    button: 'Open Overboost cut',
  };
}

function egtAdvice(r: PullResult, c: GoalCtx, limit: number, star: number): Advice {
  const at = peakSample(r, 'egt');
  if (c.car.kind === 'diesel') {
    const pcylRoom = r.peakPcyl < c.car.safety.pcylWarn - 6;
    if (pcylRoom)
      return {
        kind: 'do',
        star,
        text: `For the heat star, EGT peaked at ${Math.round(r.peakEgt)} °C around ${rpmS(at.rpm)} rpm and needs to be ${limit} or less. Half a degree of earlier injection burns the fuel sooner and cooler: select the injection timing from ${rpmS(Math.max(2500, at.rpm - 1000))} rpm up and tap + once.`,
        map: 'injectionTiming',
        select: region(c.car, 'injectionTiming', 30, 70, Math.max(2500, at.rpm - 1000), 4500),
        button: 'Open Injection timing',
      };
    return {
      kind: 'do',
      star,
      text: `For the heat star, EGT peaked at ${Math.round(r.peakEgt)} °C around ${rpmS(at.rpm)} rpm and needs to be ${limit} or less. Take 5% fuel out of the torque limiter there: tap −% once.`,
      map: 'torqueLimiter',
      select: region(c.car, 'torqueLimiter', null, null, at.rpm - 500, 4500),
      button: 'Open Torque limiter',
    };
  }
  if (r.afrErrMax > 0.3) return afrAdvice(r, c, 0.3, star);
  return {
    kind: 'do',
    star,
    text: `For the heat star, EGT peaked at ${Math.round(r.peakEgt)} °C around ${rpmS(at.rpm)} rpm and needs to be ${limit} or less. Run a little richer on boost: in the AFR target, select the boost rows from ${rpmS(at.rpm - 1000)} rpm up and tap − 3 times (−0.3 AFR).`,
    map: 'afrTarget',
    select: region(c.car, 'afrTarget', 130, 300, at.rpm - 1000, 9000),
    button: 'Open AFR target',
  };
}

function knockAdvice(r: PullResult, c: GoalCtx, star: number): Advice {
  const ks = r.samples.filter((s) => (s.knock ?? 0) > 0);
  const lo = ks.length ? Math.min(...ks.map((s) => s.rpm)) : c.car.pullStart;
  const hi = ks.length ? Math.max(...ks.map((s) => s.rpm)) : c.car.pullEnd;
  const deg = Math.max(1, Math.ceil(Math.max(r.maxKnock, r.maxKr / 2) + 0.5));
  const used = usedRegion(r, 'ignition');
  const reg = region(c.car, 'ignition', null, null, lo - 250, hi + 250);
  const sel: Selection = used ? { r0: used.r0, r1: used.r1, c0: reg.c0, c1: reg.c1 } : reg;
  const n = r.samples.some((s) => s.n2o);
  if (n) {
    return {
      kind: 'fix',
      star,
      text: `Knock with the shot on, from ${rpmS(lo)} rpm. Nitrous makes the burn faster and hotter, so it needs less timing: about 2° per 50 hp of shot. Raise "Timing pulled" in the Nitrous kit by ${deg}°.`,
      shop: 'nitrous',
      button: 'Open the Nitrous kit',
    };
  }
  return {
    kind: 'fix',
    star,
    text: `Knock from ${rpmS(lo)} to ${rpmS(hi)} rpm${r.maxKr > 0 ? `, and the ECU pulled up to ${r.maxKr.toFixed(1)}°` : ''}. Take ${deg}° out of the ignition cells the pull used there: tap − ${timesWord(deg * 2)} (half a degree a tap).`,
    map: 'ignition',
    select: sel,
    button: 'Open Ignition timing',
  };
}

function afrAdvice(r: PullResult, c: GoalCtx, tol: number, star: number): Advice {
  if (r.events.includes('pump')) {
    return {
      kind: 'shop',
      star,
      text: `Fuel pressure dropped to ${r.minFp.toFixed(1)} bar at the top: the pump cannot keep up, so more fuel in the tables does nothing. Fit the uprated fuel pump in the Shop, then correct the VE again.`,
      shop: 'pump',
      button: 'Open the Shop',
    };
  }
  if (r.maxIdc > 96) {
    return {
      kind: 'shop',
      star,
      text: `Injector duty hit ${Math.round(r.maxIdc)}%: the injectors are open for the whole cycle and cannot add more. Fit bigger injectors in the Shop.`,
      shop: 'injectors',
      button: 'Open the Shop',
    };
  }
  const bad = r.afrErrByRpm.filter((e) => Math.abs(e.err) > tol);
  const lo = bad.length ? bad[0].rpm : c.car.pullStart;
  const hi = bad.length ? bad[bad.length - 1].rpm : c.car.pullEnd;
  const dir = r.afrErrMax > 0 ? 'lean' : 'rich';
  return {
    kind: 'do',
    star,
    text: `For the fuel star, the AFR was up to ${Math.abs(r.afrErrMax).toFixed(2)} ${dir} of the target at ${rpmS(lo)}–${rpmS(hi)} rpm and needs to be within ${tol}. Open Fuel VE and press Apply correction: it scales every cell the pull used by measured AFR ÷ target. Then pull again.`,
    map: 'fuelVE',
    select: usedRegion(r, 'fuelVE') ?? 'all',
    button: 'Open Fuel VE',
  };
}

function powerAdvice(r: PullResult, c: GoalCtx, targetHp: number, star: number): Advice {
  const need = targetHp - r.peakPower;
  const pct = Math.max(3, Math.round((need / Math.max(1, r.peakPower)) * 100));
  const car = c.car;
  if (r.events.includes('limp') || r.events.includes('overboost')) return limpAdvice(r, c, star);
  if (car.kind === 'diesel') {
    const top = r.samples.filter((s) => s.rpm >= 3000);
    const counts = [0, 0, 0, 0];
    for (const s of top) counts[s.limiter ?? 1]++;
    const lim = counts.indexOf(Math.max(...counts));
    if (lim === 0) {
      return {
        kind: 'do',
        star,
        text: `For the power star you need about ${Math.round(need)} hp more (${Math.round(r.peakPower)} of ${Math.round(targetHp)}). From 3,000 rpm up the driver's wish is the lowest in the fuel chain, so the pedal is the ceiling. Raise the 100% row: tap +% twice.`,
        map: 'driversWish',
        select: { r0: 7, r1: 7, c0: 0, c1: 7 },
        button: "Open Driver's wish",
      };
    }
    if (lim === 2) {
      const sAir = top.length ? top[Math.floor(top.length / 2)].airMg ?? 1000 : 1000;
      const boostTop = Math.max(...(c.tune.maps.boostTarget ?? [[0]]).flat());
      if (boostTop < 2600) {
        return {
          kind: 'do',
          star,
          text: `For the power star you need about ${Math.round(need)} hp more. Up top the smoke limiter is holding fuel back: there is only about ${Math.round(sAir)} mg of air. Add air first: in the boost target, select the high-fuel rows from 2,500 rpm up and tap + 10 times (+100 mbar). Then raise the boost limiter to match.`,
          map: 'boostTarget',
          select: region(car, 'boostTarget', 40, 70, 2500, 4500),
          button: 'Open Boost target',
        };
      }
      return {
        kind: 'do',
        star,
        text: `For the power star you need about ${Math.round(need)} hp more. The smoke limiter is the lowest in the chain up top and boost is already near the turbo's limit. Lift the high-air rows of the smoke limiter 5% (AFR stays near 17): tap +% once.`,
        map: 'smokeLimiter',
        select: region(car, 'smokeLimiter', 900, 1350, 3000, 4500),
        button: 'Open Smoke limiter',
      };
    }
    // torque limiter (or protection)
    const wishTop = c.tune.maps.driversWish?.[7] ?? [60];
    const tlTop = c.tune.maps.torqueLimiter?.[0] ?? [0];
    const wishShort = wishTop.some((w, i) => w < tlTop[i] * (1 + pct / 100) + 2);
    return {
      kind: 'do',
      star,
      text: `For the power star you need about ${Math.round(need)} hp more (${Math.round(r.peakPower)} of ${Math.round(targetHp)}). From 3,000 rpm up the torque limiter is the lowest in the fuel chain. Raise it there by about ${pct}%: tap +% ${timesWord(tapsFor(pct))}.${wishShort ? " Lift the driver's wish 100% row too, or it becomes the new ceiling." : ''}`,
      map: 'torqueLimiter',
      select: region(car, 'torqueLimiter', null, null, 3000, 4500),
      button: 'Open Torque limiter',
    };
  }
  // petrol
  if (r.maxKr > 0.5 || r.maxKnock > 0) return knockAdvice(r, c, star);
  if (Math.abs(r.afrErrMax) > 0.4) return afrAdvice(r, c, 0.3, star);
  if (r.maxIdc > 92) return { kind: 'shop', star, text: `You need about ${Math.round(need)} hp more, but the injectors are already at ${Math.round(r.maxIdc)}% duty. Fit bigger injectors in the Shop before adding boost.`, shop: 'injectors', button: 'Open the Shop' };
  if (r.events.includes('pump')) return afrAdvice(r, c, 0.3, star);
  const t = turboSpec(car, c.hw);
  if (t) {
    const tgt = c.tune.maps.boostTarget![0];
    const maxT = Math.max(...tgt);
    if (maxT < t.safeBar - 0.05) {
      const add = Math.min(0.2, Math.round((t.safeBar - maxT) * 20) / 20);
      return {
        kind: 'do',
        star,
        text: `For the power star you need about ${Math.round(need)} hp more. The turbo has room: raise the boost target from ${rpmS(t.spoolRpm)} rpm up by ${add.toFixed(2)} bar (tap + ${timesWord(Math.round(add / 0.05))}), and the overboost cut by the same. Then check knock and AFR.`,
        map: 'boostTarget',
        select: region(car, 'boostTarget', null, null, t.spoolRpm, 9000),
        button: 'Open Boost target',
      };
    }
  }
  const used = usedRegion(r, 'ignition');
  return {
    kind: 'do',
    star,
    text: `For the power star you need about ${Math.round(need)} hp more. ${t ? 'Boost is at the turbo\'s safe line, so look at spark: ' : ''}add 1° of timing to the ignition cells the pull used (tap + twice) and pull again. Stop at the first knock.${c.tune.octane < 102 ? ' Race fuel (102) in the Shop lets you run more timing.' : ''}`,
    map: 'ignition',
    select: used ?? 'all',
    button: 'Open Ignition timing',
  };
}

// ------------------------------------------------------------------
export interface Verdict {
  badge: Badge;
  causes: Cause[];
  stars: number;
  starHits: boolean[];
  score: number;
  advice: Advice;
}

export function judge(r: PullResult, goals: Goal[], ctx: GoalCtx): Verdict {
  const cs = causes(r);
  const b = badge(r, cs);
  const hits = goals.map((g) => g.check(r, ctx));
  // a star counts only if all goals for that star level and below are met
  let stars = 0;
  for (const lvl of [1, 2, 3] as const) {
    const gs = goals.map((g, i) => [g, hits[i]] as const).filter(([g]) => g.star === lvl);
    if (!gs.length) continue;
    if (gs.every(([, h]) => h) && stars === lvl - 1) stars = lvl;
  }
  if (r.failed) stars = 0;

  // score: power progress + safety
  const pg = goals.find((g) => g.id.startsWith('gain') || g.id.startsWith('hp'));
  let prog = goals.length ? hits.filter(Boolean).length / goals.length : 1;
  if (pg) {
    const target = pg.id.startsWith('gain') ? ctx.stock.peakPower * (1 + Number(pg.id.slice(4)) / 100) : Number(pg.id.slice(2));
    const gained = r.peakPower - ctx.stock.peakPower;
    const want = Math.max(1, target - ctx.stock.peakPower);
    prog = Math.max(0, Math.min(1, gained / want));
  }
  const warns = cs.filter((c) => c.severity === 'warn').length;
  const safety = b === 'killer' ? 0 : Math.max(0, 1 - warns * 0.25);
  const score = r.failed ? 0 : Math.round(60 * prog + 40 * safety);

  let advice: Advice;
  if (r.failed) {
    advice = {
      kind: 'fix',
      rebuild: true,
      text: 'That engine is finished. In Maps, tap Undo to take back your last change, then go up in smaller steps: 5% fuel, 50 mbar of boost or half a degree of timing at a time.',
      button: 'Rebuild the engine',
    };
  } else {
    const firstMiss = goals.map((g, i) => [g, hits[i]] as const).sort((a, b) => a[0].star - b[0].star).find(([, h]) => !h);
    if (!firstMiss) {
      advice = { kind: 'done', text: 'All three stars. That is a tune a customer can drive home. Try free play, or the next job in the Garage.' };
    } else {
      const [g] = firstMiss;
      advice = g.advise?.(r, ctx) ?? { kind: 'do', star: g.star, text: `${g.label}: ${g.status(r, ctx)}.` };
      advice = { ...advice, goal: g.id };
    }
  }
  return { badge: b, causes: cs, stars, starHits: hits, score, advice };
}

// ------------------------------------------------------------------
// What changed since the last pull
export function describeChanges(car: Car, prev: { tune: Tune; hw: Hardware } | null, cur: { tune: Tune; hw: Hardware }): string[] {
  if (!prev) return [];
  const out: string[] = [];
  for (const def of car.maps) {
    const a = prev.tune.maps[def.id];
    const b = cur.tune.maps[def.id];
    if (!a || !b) continue;
    let n = 0;
    let sum = 0;
    let sumAbs = 0;
    for (let i = 0; i < a.length; i++)
      for (let j = 0; j < a[i].length; j++) {
        const d = b[i][j] - a[i][j];
        if (Math.abs(d) > 1e-9) {
          n++;
          sum += a[i][j] !== 0 ? d / a[i][j] : 0;
          sumAbs += d;
        }
      }
    if (!n) continue;
    const cells = n === 1 ? '1 cell' : `${n} cells`;
    if (!def.colAxis) {
      out.push(`${def.name} ${prev.tune.maps[def.id]![0][0].toFixed(def.decimals)} → ${b[0][0].toFixed(def.decimals)}`);
    } else if (def.change.kind === 'pct') {
      const p = (sum / n) * 100;
      out.push(`${def.name} ${p >= 0 ? '+' : '−'}${Math.abs(p).toFixed(Math.abs(p) < 1 ? 1 : 0)}% on ${cells}`);
    } else {
      const d = sumAbs / n;
      out.push(`${def.name} ${d >= 0 ? '+' : '−'}${Math.abs(d).toFixed(def.decimals)}${def.change.unit === '°' ? '°' : ' ' + def.change.unit} on ${cells}`);
    }
  }
  if (prev.tune.revMode !== cur.tune.revMode) out.push(`Rev limiter now ${cur.tune.revMode} cut`);
  if (prev.tune.knockControl !== cur.tune.knockControl) out.push(`Knock control ${cur.tune.knockControl ? 'on' : 'OFF'}`);
  if (prev.tune.octane !== cur.tune.octane) out.push(`Fuel ${prev.tune.octane} → ${cur.tune.octane} octane`);
  const pn = prev.tune.nitrous;
  const cn = cur.tune.nitrous;
  if (pn.armed !== cn.armed) out.push(`Nitrous ${cn.armed ? 'armed' : 'off'}`);
  if (pn.kit !== cn.kit) out.push(`Nitrous kit: ${cn.kit}`);
  if (pn.shot !== cn.shot) out.push(`Shot ${pn.shot} → ${cn.shot} hp`);
  if (pn.retard !== cn.retard) out.push(`Timing pulled on the shot ${pn.retard}° → ${cn.retard}°`);
  if (pn.onRpm !== cn.onRpm || pn.offRpm !== cn.offRpm) out.push(`Window ${fmtInt(cn.onRpm)}–${fmtInt(cn.offRpm)} rpm`);
  if (pn.fuelPct !== cn.fuelPct) out.push(`Dry fuel added ${pn.fuelPct}% → ${cn.fuelPct}%`);
  if (pn.heater !== cn.heater || pn.bottlePsi !== cn.bottlePsi) out.push(`Bottle ${cn.heater ? `heater on, ${cn.bottlePsi} psi` : 'heater off'}`);
  const ph = prev.hw;
  const ch = cur.hw;
  if (ph.intercooler !== ch.intercooler) out.push(ch.intercooler === 'big' ? 'Fitted the big intercooler' : 'Stock intercooler back on');
  if (ph.clutch !== ch.clutch) out.push(ch.clutch === 'uprated' ? 'Fitted the uprated clutch' : 'Stock clutch back in');
  if (ph.turbo !== ch.turbo) out.push(ch.turbo === 'hybrid' ? 'Fitted the hybrid turbo' : 'Stock turbo back on');
  if (ph.injectorCc !== ch.injectorCc) out.push(`Injectors ${ph.injectorCc} → ${ch.injectorCc} cc`);
  if (ph.pump !== ch.pump) out.push(ch.pump === 'uprated' ? 'Fitted the uprated fuel pump' : 'Stock pump back in');
  const pf = JSON.stringify(ph.faults);
  const cf = JSON.stringify(ch.faults);
  if (pf !== cf) out.push('Repaired a fault');
  return out;
}
