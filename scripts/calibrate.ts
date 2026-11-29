import { CARS } from '../src/sim/cars';
import { runPullInstant } from '../src/sim/runner';
import type { CarId, Hardware, Tune, PullResult } from '../src/sim/types';

const f = (v: number, d = 0) => (Number.isFinite(v) ? v.toFixed(d) : '-');

function show(label: string, r: PullResult) {
  console.log(
    `\n== ${label}: ${f(r.peakPower)} hp @${r.peakPowerRpm}  ${f(r.peakTorque)} Nm @${r.peakTorqueRpm} | boost ${f(r.peakBoost / 100, 2)} bar | EGT ${f(r.peakEgt)} | IAT ${f(r.peakIat)} | smoke ${f(r.maxSmoke)} | pcyl ${f(r.peakPcyl)} | knock ${f(r.maxKnock, 1)} kr ${f(r.maxKr, 1)} | idc ${f(r.maxIdc)} fp ${f(r.minFp, 1)} | afr ${f(r.afrMin, 1)}-${f(r.afrMax, 1)} err ${f(r.afrErrMax, 2)} | health ${f(r.healthAfter, 1)} | ev ${r.events.join(',')} | failed ${r.failed} | dur ${f(r.samples.length * 0.04, 1)}s`,
  );
  const step = Math.max(1, Math.floor(r.samples.length / 14));
  for (let i = 0; i < r.samples.length; i += step) {
    const s = r.samples[i];
    const extra =
      s.fuelMg !== undefined
        ? `fuel ${f(s.fuelMg, 1)} [w${f(s.wish!, 0)} t${f(s.tlim!, 0)} s${f(s.slim!, 0)}] lim${s.limiter} air ${f(s.airMg!)} afr ${f(s.afr, 1)} smoke ${f(s.smoke!)} pcyl ${f(s.pcyl!)} soi ${f(s.soi!, 1)}`
        : `afr ${f(s.afr, 2)}/${f(s.afrTarget!, 1)} ign ${f(s.timing!, 1)} kr ${f(s.kr!, 1)} kn ${f(s.knock!, 1)} idc ${f(s.idc!)} fp ${f(s.fp!, 1)} wg ${f(s.wgdc!)}${s.bottle ? ' btl ' + f(s.bottle) : ''}${s.n2o ? ' N2O' : ''}`;
    console.log(
      `  ${f(s.rpm).padStart(5)} rpm  T ${f(s.torque).padStart(4)}  P ${f(s.power).padStart(4)}  boost ${f(s.boost / 100, 2)}/${f(s.boostTarget / 100, 2)}  egt ${f(s.egt)} iat ${f(s.iat)}  ${extra}`,
    );
  }
}

function run(id: CarId, label: string, mod?: (t: Tune, h: Hardware) => void) {
  const car = CARS[id];
  const t = car.stockTune();
  const h = car.stockHardware();
  mod?.(t, h);
  show(`${car.name} ${label}`, runPullInstant(car, t, h));
}

const which = process.argv[2];
if (!which || which === 'halden') {
  run('halden', 'stock');
  run('halden', 'stage1-ish', (t) => {
    t.maps.torqueLimiter = [t.maps.torqueLimiter![0].map((v) => Math.round(v * 1.22))];
    t.maps.driversWish![7] = t.maps.driversWish![7].map((v) => v + 12);
    t.maps.boostTarget = t.maps.boostTarget!.map((r, i) => (i >= 5 ? r.map((v, c) => (c >= 3 ? v + 150 : v)) : r));
    t.maps.smokeLimiter = t.maps.smokeLimiter!.map((r, i) => r.map((v) => (i >= 4 ? Math.round(v * 1.12) : v)));
    t.maps.boostLimiter = [[2650]];
  });
  run('halden', 'engine killer', (t) => {
    t.maps.torqueLimiter = [t.maps.torqueLimiter![0].map((v) => v + 30)];
    t.maps.driversWish![7] = t.maps.driversWish![7].map((v) => v + 30);
    t.maps.smokeLimiter = t.maps.smokeLimiter!.map((r) => r.map((v) => v + 40));
    t.maps.injectionTiming = t.maps.injectionTiming!.map((r) => r.map((v) => v + 14));
  });
}
if (!which || which === 'kiso') {
  run('kiso', 'stock');
  run('kiso', 'boost 1.0 bar', (t) => {
    t.maps.boostTarget = [t.maps.boostTarget![0].map((v) => (v >= 0.7 ? v + 0.25 : v))];
    t.maps.boostLimiter = [[1.25]];
  });
  run('kiso', 'weak pump', (t, h) => {
    h.faults.weakPump = true;
  });
  run('kiso', '+4 timing no knock ctrl', (t) => {
    t.maps.ignition = t.maps.ignition!.map((r) => r.map((v) => v + 4));
    t.knockControl = false;
  });
}
if (!which || which === 'ronin') {
  run('ronin', 'stock');
  run('ronin', 'hybrid 1.8 bar', (t, h) => {
    h.turbo = 'hybrid';
    t.maps.boostTarget = [t.maps.boostTarget![0].map((v, i) => (i >= 4 ? 1.8 : v))];
    t.maps.boostLimiter = [[2.05]];
  });
  run('ronin', 'hybrid 2.1 bar', (t, h) => {
    h.turbo = 'hybrid';
    t.maps.boostTarget = [t.maps.boostTarget![0].map((v, i) => (i >= 4 ? 2.1 : v))];
    t.maps.boostLimiter = [[2.35]];
  });
  run('ronin', 'hybrid 2.1 bar + 1000cc + pump + 102', (t, h) => {
    h.turbo = 'hybrid';
    h.injectorCc = 1000;
    h.pump = 'uprated';
    t.octane = 102;
    t.maps.boostTarget = [t.maps.boostTarget![0].map((v, i) => (i >= 4 ? 2.1 : v))];
    t.maps.boostLimiter = [[2.35]];
    t.maps.fuelVE = t.maps.fuelVE!.map((r) => r.map((v) => v * (1000 / 550) / (1000 / 550)));
  });
  run('ronin', 'boost leak', (t, h) => {
    h.faults.boostLeak = 0.25;
  });
}
if (!which || which === 'bravado') {
  run('bravado', 'stock');
  run('bravado', 'wet 100 shot no retard', (t) => {
    t.nitrous = { ...t.nitrous, kit: 'wet', armed: true, shot: 100 };
  });
  run('bravado', 'wet 100 shot 4 retard', (t) => {
    t.nitrous = { ...t.nitrous, kit: 'wet', armed: true, shot: 100, retard: 4 };
  });
  run('bravado', 'wet 150 cold bottle', (t) => {
    t.nitrous = { ...t.nitrous, kit: 'wet', armed: true, shot: 150, retard: 6, heater: false };
  });
}
