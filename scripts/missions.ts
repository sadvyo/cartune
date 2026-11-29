import { CARS } from '../src/sim/cars';
import { runPullInstant } from '../src/sim/runner';
import { judge, describeChanges } from '../src/sim/analysis';
import { veCorrection } from '../src/sim/tuneOps';
import { MISSIONS, missionById } from '../src/content/missions';
import type { Hardware, Tune } from '../src/sim/types';

function setupFor(id: string) {
  const m = missionById(id)!;
  const car = CARS[m.car];
  const t = car.stockTune();
  const h = car.stockHardware();
  m.setup?.(t, h);
  const stock = runPullInstant(car, car.stockTune(), car.stockHardware());
  return { m, car, t, h, stock };
}

function evalTune(id: string, label: string, mod?: (t: Tune, h: Hardware) => void, passes = 1) {
  const { m, car, t, h, stock } = setupFor(id);
  mod?.(t, h);
  let r = runPullInstant(car, t, h);
  for (let i = 1; i < passes; i++) {
    const c = veCorrection(car, t, r);
    if (c) t.maps.fuelVE = c.table;
    r = runPullInstant(car, t, h);
  }
  const v = judge(r, m.goals ?? [], { car, stock, tune: t, hw: h });
  const goals = (m.goals ?? []).map((g, i) => `${v.starHits[i] ? '✓' : '✗'}${g.star} ${g.label} (${g.status(r, { car, stock, tune: t, hw: h })})`).join(' | ');
  console.log(`\n[${id}] ${label}: ${Math.round(r.peakPower)} hp / ${Math.round(r.peakTorque)} Nm (stock ${Math.round(stock.peakPower)}) badge=${v.badge} stars=${v.stars} score=${v.score} health ${r.healthAfter.toFixed(1)} afrErr ${r.afrErrMax.toFixed(2)} knock ${r.maxKnock.toFixed(1)}/${r.maxKr.toFixed(1)} egt ${Math.round(r.peakEgt)} smoke ${Math.round(r.maxSmoke)} pcyl ${Math.round(r.peakPcyl)} idc ${Math.round(r.maxIdc)} ev=${r.events.join(',')}`);
  if (goals) console.log('   goals: ' + goals);
  console.log('   advice: ' + v.advice.text + (v.advice.map ? ` [${v.advice.map} ${JSON.stringify(v.advice.select)}]` : '') + (v.advice.shop ? ` [shop ${v.advice.shop}]` : ''));
  if (v.causes.length) console.log('   causes: ' + v.causes.map((c) => c.title).join('; '));
  return { r, t, h };
}

const only = process.argv[2];
const want = (id: string) => !only || id.startsWith(only);

if (want('halden-stage1')) {
  evalTune('halden-stage1', 'baseline');
  evalTune('halden-stage1', 'tl+10% top', (t) => {
    t.maps.torqueLimiter = [t.maps.torqueLimiter![0].map((v, i) => (i >= 4 ? Math.round(v * 1.1) : v))];
  });
  evalTune('halden-stage1', 'solution', (t) => {
    t.maps.torqueLimiter = [[34, 46, 56, 58, 61, 60, 57, 50]];
    t.maps.driversWish![7] = t.maps.driversWish![7].map((v) => v + 10);
    t.maps.boostTarget = t.maps.boostTarget!.map((r, i) => (i >= 5 ? r.map((v, c) => (c >= 3 ? Math.min(2600, v + 200) : v)) : r));
    t.maps.smokeLimiter = t.maps.smokeLimiter!.map((r, i) => (i >= 5 ? r.map((v, c) => (c >= 3 ? Math.round(v * 1.12) : v)) : r));
    t.maps.boostLimiter = [[2725]];
  });
}
if (want('halden-stage2')) {
  evalTune('halden-stage2', 'solution', (t, h) => {
    h.intercooler = 'big';
    h.clutch = 'uprated';
    t.maps.torqueLimiter = [[36, 50, 62, 64, 66, 66, 63, 56]];
    t.maps.driversWish![7] = t.maps.driversWish![7].map((v) => v + 14);
    t.maps.boostTarget = t.maps.boostTarget!.map((r, i) => (i >= 5 ? r.map((v, c) => (c >= 3 ? Math.min(2650, v + 300) : v)) : r));
    t.maps.smokeLimiter = t.maps.smokeLimiter!.map((r, i) => (i >= 5 ? r.map((v, c) => (c >= 3 ? Math.round(v * 1.2) : v)) : r));
    t.maps.boostLimiter = [[2700]];
  });
}
if (want('halden-eco')) {
  evalTune('halden-eco', 'solution', (t) => {
    t.maps.boostTarget = t.maps.boostTarget!.map((r, i) => (i >= 4 ? r.map((v, c) => (c >= 4 ? v + 200 : v)) : r));
    t.maps.boostLimiter = [[2600]];
    t.maps.injectionTiming = t.maps.injectionTiming!.map((r) => r.map((v) => v + 0.5));
  });
}
if (want('halden-fix')) {
  evalTune('halden-fix', 'baseline');
}
if (want('kiso-fuel')) {
  evalTune('kiso-fuel', 'baseline');
  evalTune('kiso-fuel', 'after 1 correction', undefined, 2);
  evalTune('kiso-fuel', 'after 2 corrections', undefined, 3);
}
if (want('kiso-spark')) {
  evalTune('kiso-spark', 'baseline');
  for (const add of [1, 2, 3, 4, 5]) evalTune('kiso-spark', `+${add}`, (t) => (t.maps.ignition = t.maps.ignition!.map((r) => r.map((v) => v + add))));
}
if (want('kiso-boost')) {
  evalTune('kiso-boost', '1.1 bar', (t) => {
    t.maps.boostTarget = [t.maps.boostTarget![0].map((v, i) => (i >= 3 ? 1.1 : v))];
    t.maps.boostLimiter = [[1.3]];
  }, 2);
  evalTune('kiso-boost', '1.15 + 102 + ic + timing', (t, h) => {
    h.intercooler = 'big';
    t.octane = 102;
    t.maps.boostTarget = [t.maps.boostTarget![0].map((v, i) => (i >= 3 ? 1.15 : v))];
    t.maps.boostLimiter = [[1.35]];
    t.maps.ignition = t.maps.ignition!.map((r) => r.map((v) => v + 3));
  }, 3);
}
if (want('kiso-flat')) {
  evalTune('kiso-flat', 'baseline');
  evalTune('kiso-flat', 'corrected (pump still weak)', undefined, 2);
  evalTune('kiso-flat', 'new pump, corrected x2', (t, h) => {
    h.faults = {};
    h.pump = 'uprated';
  }, 3);
}
if (want('ronin-leak')) {
  evalTune('ronin-leak', 'baseline');
}
if (want('ronin-wideband')) {
  evalTune('ronin-wideband', 'baseline');
  evalTune('ronin-wideband', 'sensor fixed', (t, h) => (h.faults = {}));
  evalTune('ronin-wideband', 'sensor fixed + corrected', (t, h) => (h.faults = {}), 3);
}
if (want('ronin-plugs')) {
  evalTune('ronin-plugs', 'baseline');
}
if (want('ronin-bigturbo')) {
  evalTune('ronin-bigturbo', 'baseline');
  evalTune('ronin-bigturbo', '2.0 bar stock fuel', (t) => {
    t.maps.boostTarget = [t.maps.boostTarget![0].map((v, i) => (i >= 4 ? 2.0 : v))];
    t.maps.boostLimiter = [[2.25]];
  });
  evalTune('ronin-bigturbo', '2.1 + inj + pump + 102 + timing', (t, h) => {
    h.injectorCc = 1000;
    h.pump = 'uprated';
    h.intercooler = 'big';
    t.octane = 102;
    t.maps.boostTarget = [t.maps.boostTarget![0].map((v, i) => (i >= 4 ? 2.1 : v))];
    t.maps.boostLimiter = [[2.35]];
    t.maps.ignition = t.maps.ignition!.map((r) => r.map((v) => v + 3));
  }, 3);
}
if (want('bravado')) {
  evalTune('bravado-shot', 'armed', (t) => (t.nitrous.armed = true));
  evalTune('bravado-timing', 'baseline');
  evalTune('bravado-timing', 'retard 6', (t) => (t.nitrous.retard = 6));
  evalTune('bravado-dry', 'baseline');
  evalTune('bravado-dry', '100%', (t) => (t.nitrous.fuelPct = 100));
  evalTune('bravado-bottle', 'baseline');
  evalTune('bravado-bottle', 'heater', (t) => (t.nitrous.heater = true));
  evalTune('bravado-window', 'baseline');
  evalTune('bravado-window', 'fixed', (t) => {
    t.nitrous.onRpm = 3000;
    t.nitrous.offRpm = 5700;
  });
}
console.log('\nmissions:', MISSIONS.length);
void describeChanges;
