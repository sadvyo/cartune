import type { Car } from './cars';
import { EngineSim } from './engine';
import { FLAG, type Hardware, type PullResult, type Sample, type Tune } from './types';
import { smooth } from './util';

export type DynoState = 'off' | 'idle' | 'pull' | 'coast' | 'hold';

const SUB = 1 / 240;
const LOG_EVERY = 0.04;

let pullIds = 1;

/** Drives an EngineSim on the rollers: key on/off, pulls, holds, coast-down and logging. */
export class DynoSession {
  car: Car;
  sim: EngineSim;
  state: DynoState = 'idle';
  rpm: number;
  t = 0;
  pedal = 1;
  holdRpm: number;
  samples: Sample[] = [];
  holdLog: Sample[] = [];
  live: Sample;
  private logAcc = 0;
  private atLimiter = 0;
  private aborted = false;
  private healthBefore = 100;
  private pullPedal = 1;
  onPullDone?: (r: PullResult) => void;

  constructor(car: Car, tune: Tune, hw: Hardware, health = 100) {
    this.car = car;
    this.sim = new EngineSim(car, tune, hw, health);
    this.rpm = car.idle;
    this.holdRpm = Math.round((car.pullStart + car.pullEnd) / 2 / 250) * 250;
    this.live = this.sim.step({ rpm: this.rpm, pedal: 0, dt: SUB, t: 0, pulling: false });
  }

  setTune(tune: Tune) {
    this.sim.tune = tune;
  }
  setHardware(hw: Hardware) {
    this.sim.hw = hw;
  }

  get failed() {
    return this.sim.failed;
  }

  keyOff() {
    if (this.state === 'pull') this.lift();
    this.state = 'off';
    this.sim.limp = false;
  }
  keyOn() {
    if (this.sim.failed) return;
    if (this.state === 'off') {
      this.state = 'idle';
      this.rpm = this.car.idle;
    }
  }

  rebuild() {
    this.sim.failed = false;
    this.sim.failReason = '';
    this.sim.health = 100;
    this.sim.limp = false;
    this.sim.boost = 0;
    this.sim.boostVel = 0;
    this.sim.egt = 250;
    this.state = 'idle';
    this.rpm = this.car.idle;
  }

  startPull(pedal: number) {
    if (this.sim.failed || this.state === 'pull' || this.state === 'coast') return false;
    this.state = 'pull';
    this.pullPedal = pedal;
    this.pedal = pedal;
    this.rpm = this.car.pullStart;
    this.t = 0;
    this.samples = [];
    this.logAcc = LOG_EVERY;
    this.atLimiter = 0;
    this.aborted = false;
    this.healthBefore = this.sim.health;
    this.sim.boost = 0;
    this.sim.boostVel = 0;
    this.sim.beginPull();
    return true;
  }

  lift() {
    if (this.state === 'pull') {
      this.aborted = this.rpm < this.car.pullEnd - 300;
      this.state = 'coast';
    } else if (this.state === 'hold') {
      this.state = 'idle';
    }
  }

  startHold(pedal: number) {
    if (this.sim.failed || this.state === 'pull' || this.state === 'coast' || this.state === 'off') return;
    this.state = 'hold';
    this.pedal = pedal;
    this.sim.limp = false;
    this.sim.resetUsage();
  }

  /** Advance real time. Returns the live sample. */
  tick(dtReal: number): Sample {
    let remaining = Math.min(dtReal, 0.1);
    let last = this.live;
    while (remaining > 1e-6) {
      const dt = Math.min(SUB, remaining);
      remaining -= dt;
      last = this.substep(dt);
    }
    this.live = last;
    return last;
  }

  private substep(dt: number): Sample {
    const car = this.car;
    this.t += dt;
    switch (this.state) {
      case 'off': {
        this.rpm = Math.max(0, this.rpm - 1500 * dt);
        const s = this.sim.step({ rpm: Math.max(this.rpm, 1), pedal: 0, dt, t: this.t, pulling: false });
        return { ...s, rpm: this.rpm, torque: 0, power: 0, boost: Math.min(0, s.boost) * 0, kmh: 0 };
      }
      case 'idle': {
        this.rpm += (car.idle - this.rpm) * Math.min(1, dt * 4);
        const s = this.sim.step({ rpm: this.rpm, pedal: 0, dt, t: this.t, pulling: false });
        return { ...s, kmh: 0, torque: Math.max(0, s.torque) * 0, power: 0 };
      }
      case 'hold': {
        this.rpm += Math.sign(this.holdRpm - this.rpm) * Math.min(Math.abs(this.holdRpm - this.rpm), 1500 * dt);
        const s = this.sim.step({ rpm: this.rpm, pedal: this.pedal, dt, t: this.t, pulling: true });
        this.logAcc += dt;
        if (this.logAcc >= LOG_EVERY) {
          this.logAcc = 0;
          this.holdLog.push(s);
          if (this.holdLog.length > 500) this.holdLog.shift();
        }
        if (this.sim.failed) this.state = 'coast';
        return s;
      }
      case 'pull': {
        const s = this.sim.step({ rpm: this.rpm, pedal: this.pullPedal, dt, t: this.t, pulling: true });
        let rate = s.torque * car.inertia;
        if (s.torque > 0) rate = Math.max(rate, 140);
        if (s.flags & FLAG.CLUTCH) rate += 350;
        this.rpm += rate * dt;
        this.logAcc += dt;
        if (this.logAcc >= LOG_EVERY) {
          this.logAcc = 0;
          this.samples.push(s);
        }
        const lim = this.sim.tune.maps.revLimiter?.[0][0] ?? 99999;
        if (this.rpm >= lim - 30) this.atLimiter += dt;
        if (this.sim.failed) {
          this.aborted = true;
          this.state = 'coast';
        } else if (this.rpm >= car.pullEnd || this.atLimiter > 0.9 || this.t > 25) {
          this.state = 'coast';
        } else if (this.rpm < car.pullStart - 400 && this.t > 1) {
          this.aborted = true;
          this.state = 'coast';
        }
        return s;
      }
      case 'coast': {
        this.rpm = Math.max(car.idle, this.rpm - 1900 * dt);
        const s = this.sim.step({ rpm: this.rpm, pedal: 0, dt, t: this.t, pulling: false });
        if (this.rpm <= car.idle + 1) {
          const wasPull = this.samples.length > 0;
          this.state = this.sim.failed ? 'off' : 'idle';
          if (wasPull) {
            const res = buildResult(this, this.pullPedal, this.aborted);
            this.samples = [];
            this.onPullDone?.(res);
          }
        }
        return { ...s, torque: 0, power: 0 };
      }
    }
  }

  get healthAtStart() {
    return this.healthBefore;
  }
}

function buildResult(sess: DynoSession, pedal: number, aborted: boolean): PullResult {
  const car = sess.car;
  const samples = sess.samples;
  const sim = sess.sim;
  const lo = car.pullStart;
  const hi = car.pullEnd;
  const rpm: number[] = [];
  const tq: number[] = [];
  for (let r = lo; r <= hi; r += 100) {
    let sum = 0;
    let n = 0;
    for (const s of samples) {
      if (Math.abs(s.rpm - r) <= 60 && !(s.flags & FLAG.FAIL)) {
        sum += s.torque;
        n++;
      }
    }
    rpm.push(r);
    tq.push(n ? sum / n : NaN);
  }
  // trim trailing empty bins (aborted or limiter below pull end)
  while (tq.length && !Number.isFinite(tq[tq.length - 1])) {
    tq.pop();
    rpm.pop();
  }
  const torque = smooth(tq, 1).map((v) => (Number.isFinite(v) ? Math.max(0, v) : v));
  const power = torque.map((t, i) => (t * rpm[i]) / 7121);

  let peakPower = 0, peakPowerRpm = lo, peakTorque = 0, peakTorqueRpm = lo;
  power.forEach((p, i) => {
    if (p > peakPower) {
      peakPower = p;
      peakPowerRpm = rpm[i];
    }
  });
  torque.forEach((t, i) => {
    if (t > peakTorque) {
      peakTorque = t;
      peakTorqueRpm = rpm[i];
    }
  });

  let peakBoost = -100, peakEgt = 0, peakIat = 0, maxSmoke = 0, peakPcyl = 0, maxKnock = 0, maxKr = 0, maxIdc = 0, minFp = 99;
  let afrMin = 99, afrMax = 0, flagsSeen = 0;
  const errBins = new Map<number, { s: number; n: number }>();
  for (const s of samples) {
    flagsSeen |= s.flags;
    peakBoost = Math.max(peakBoost, s.boost);
    peakEgt = Math.max(peakEgt, s.egt);
    peakIat = Math.max(peakIat, s.iat);
    if (s.smoke !== undefined) maxSmoke = Math.max(maxSmoke, s.smoke);
    if (s.pcyl !== undefined) peakPcyl = Math.max(peakPcyl, s.pcyl);
    if (s.knock !== undefined) maxKnock = Math.max(maxKnock, s.knock);
    if (s.kr !== undefined) maxKr = Math.max(maxKr, s.kr);
    if (s.idc !== undefined) maxIdc = Math.max(maxIdc, s.idc);
    if (s.fp !== undefined) minFp = Math.min(minFp, s.fp);
    const settled = s.rpm > lo + 250 && !(s.flags & (FLAG.CUT | FLAG.FAIL));
    if (settled && s.afr < 40) {
      afrMin = Math.min(afrMin, s.afr);
      afrMax = Math.max(afrMax, s.afr);
    }
    if (settled && s.afrTarget !== undefined && s.pedal >= 0.95) {
      const k = Math.round(s.rpm / 500) * 500;
      const b = errBins.get(k) ?? { s: 0, n: 0 };
      b.s += s.afr - s.afrTarget;
      b.n++;
      errBins.set(k, b);
    }
  }
  const afrErrByRpm = [...errBins.entries()].sort((a, b) => a[0] - b[0]).map(([r, b]) => ({ rpm: r, err: b.s / b.n }));
  let afrErrMax = 0;
  for (const e of afrErrByRpm) if (Math.abs(e.err) > Math.abs(afrErrMax)) afrErrMax = e.err;

  const used: PullResult['used'] = {};
  for (const [k, arr] of Object.entries(sim.used)) used[k as keyof typeof used] = Float32Array.from(arr as Float32Array);

  return {
    id: pullIds++,
    carId: car.id,
    pedal,
    samples: samples.slice(),
    rpm,
    power,
    torque,
    peakPower,
    peakPowerRpm,
    peakTorque,
    peakTorqueRpm,
    peakBoost,
    peakEgt,
    peakIat,
    maxSmoke,
    peakPcyl,
    maxKnock,
    maxKr,
    maxIdc,
    minFp: minFp === 99 ? 0 : minFp,
    afrMin: afrMin === 99 ? 0 : afrMin,
    afrMax,
    afrErrMax,
    afrErrByRpm,
    flagsSeen,
    failed: sim.failed,
    aborted: aborted || sim.failed,
    healthBefore: sess.healthAtStart,
    healthAfter: sim.health,
    used,
    tuneSnapshot: structuredClone(sim.tune),
    hardwareSnapshot: structuredClone(sim.hw),
    events: [...sim.events],
  };
}

/** Run a whole pull instantly (no animation). Used for stock baselines and by the calibration script. */
export function runPullInstant(car: Car, tune: Tune, hw: Hardware, pedal = 1, health = 100): PullResult {
  const sess = new DynoSession(car, tune, hw, health);
  let result: PullResult | null = null;
  sess.onPullDone = (r) => (result = r);
  sess.startPull(pedal);
  let guard = 0;
  while (!result && guard++ < 20000) sess.tick(0.05);
  return result!;
}
