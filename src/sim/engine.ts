import type { Car } from './cars';
import { turboSpec } from './cars';
import {
  ATM,
  AMBIENT_C,
  afrEff,
  airDensity,
  chargeTemp,
  dieselSoiStock,
  dieselTurboCap,
  dieselVE,
  knockLimit,
  mbt,
  petrolTrueVE,
  sparkEff,
  turboCapBar,
} from './physics';
import { FLAG, type Hardware, type MapId, type Sample, type Tune } from './types';
import { clamp, lookup, rng } from './util';

const D_RPM = [1000, 1500, 2000, 2500, 3000, 3500, 4000, 4500];
const D_PEDAL = [10, 20, 30, 40, 50, 60, 80, 100];
const D_AIR = [300, 450, 600, 750, 900, 1050, 1200, 1350];
const D_FUEL = [0, 10, 20, 30, 40, 50, 60, 70];

export interface StepIn {
  rpm: number;
  pedal: number; // 0..1
  dt: number;
  t: number;
  /** pull in progress (enables nitrous window etc.) */
  pulling: boolean;
}

/** One engine with memory: boost, heat, knock retard, damage. */
export class EngineSim {
  car: Car;
  tune: Tune;
  hw: Hardware;
  boost = 0; // kPa gauge
  boostVel = 0;
  egt = 250;
  iatSoak = 0;
  kr = 0;
  limp = false;
  overboostTimer = 0;
  fuelPrev = 0;
  health: number;
  failed = false;
  failReason = '';
  bottle = 950;
  egtHot = 0;
  knockHard = 0;
  cutOn = false;
  bangTimer = 0;
  events = new Set<string>();
  used: Partial<Record<MapId, Float32Array>> = {};
  rand = rng(7);

  constructor(car: Car, tune: Tune, hw: Hardware, health = 100) {
    this.car = car;
    this.tune = tune;
    this.hw = hw;
    this.health = health;
    this.bottle = this.bottleBase();
    this.resetUsage();
  }

  bottleBase() {
    const n = this.tune.nitrous;
    return n.heater ? n.bottlePsi : 650;
  }

  resetUsage() {
    this.used = {};
    for (const def of this.car.maps) {
      const t = this.tune.maps[def.id];
      if (t) this.used[def.id] = new Float32Array(t.length * t[0].length);
    }
  }

  /** Called when a new pull starts. */
  beginPull() {
    this.limp = false;
    this.kr = 0;
    this.events.clear();
    this.egtHot = 0;
    this.knockHard = 0;
    this.resetUsage();
  }

  step(inp: StepIn): Sample {
    return this.car.kind === 'diesel' ? this.stepDiesel(inp) : this.stepPetrol(inp);
  }

  private damage(pct: number) {
    if (this.failed) return;
    this.health = Math.max(0, this.health - pct);
    if (this.health <= 0) this.fail('worn');
  }

  fail(reason: string) {
    if (this.failed) return;
    this.failed = true;
    this.failReason = reason;
    this.health = 0;
    this.events.add('fail:' + reason);
  }

  // =================================================================
  private stepDiesel({ rpm, pedal, dt, t, pulling }: StepIn): Sample {
    const car = this.car;
    const p = car.diesel!;
    const m = this.tune.maps;
    const s = car.safety;
    const used = pulling ? this.used : undefined;
    let flags = 0;

    const pAbs = ATM + this.boost;
    const ic = this.hw.intercooler === 'big' ? p.icBig : p.icStock;
    const iat = chargeTemp(pAbs / ATM, 0.7, ic, this.iatSoak);
    const rho = airDensity(pAbs, iat);
    const airMg = dieselVE(p, rpm) * p.vcyl * rho * 1e6;

    const pedalPct = pedal * 100;
    const wish = pedal <= 0.001 ? 0 : lookup(m.driversWish!, D_PEDAL, D_RPM, Math.max(10, pedalPct), rpm, used?.driversWish, dt) * Math.min(1, pedalPct / 10);
    const tlim = lookup(m.torqueLimiter!, null, D_RPM, 0, rpm, used?.torqueLimiter, dt);
    const slim = lookup(m.smokeLimiter!, D_AIR, D_RPM, airMg, rpm, used?.smokeLimiter, dt);
    let prot = Infinity;
    if (this.limp) prot = Math.min(prot, tlim * 0.6);
    const revLim = m.revLimiter![0][0];
    if (rpm >= revLim) {
      const cut = this.tune.revMode === 'hard' ? 0 : clamp(1 - (rpm - revLim) / 120, 0, 1);
      prot = Math.min(prot, wish * cut);
      flags |= FLAG.CUT;
    }
    if (this.failed) prot = 0;
    const chain = [wish, tlim, slim, prot];
    let limiter = 0;
    for (let i = 1; i < 4; i++) if (chain[i] < chain[limiter]) limiter = i;
    const fuel = Math.max(0, chain[limiter]);

    // boost
    let tgtAbs = lookup(m.boostTarget!, D_FUEL, D_RPM, fuel, rpm, used?.boostTarget, dt) / 10;
    if (this.limp) tgtAbs = Math.min(tgtAbs, 150);
    const capAbs = dieselTurboCap(p, rpm, fuel);
    const setp = Math.min(tgtAbs, capAbs) - ATM;
    this.track(setp, dt, 7.5, 0.6, capAbs - ATM + 10);
    const boostAbs = ATM + this.boost;
    const limAbs = m.boostLimiter![0][0] / 10;
    if (boostAbs > limAbs && pulling && !this.limp) {
      this.limp = true;
      this.events.add('limp');
    }
    if (this.limp) flags |= FLAG.LIMP;
    if (boostAbs > p.turboSafeAbs) {
      flags |= FLAG.TURBO;
      if (pulling) {
        this.events.add('turbo');
        this.damage(((boostAbs - p.turboSafeAbs) / 10) * 0.12 * dt);
      }
    }

    const afr = fuel > 0.5 ? airMg / fuel : 60;
    const soi = lookup(m.injectionTiming!, D_FUEL, D_RPM, fuel, rpm, used?.injectionTiming, dt);
    const dSoi = soi - dieselSoiStock(rpm, fuel);
    const effSoi = clamp(1 - 0.004 * (dSoi - 2) * (dSoi - 2), 0.5, 1);
    const effAfr = afr >= 18 ? 1 : clamp(1 - 0.03 * Math.pow(18 - afr, 1.5), 0.35, 1);
    const tInd = fuel * p.kT * effSoi * effAfr;
    const tFric = p.fricA + p.fricB * rpm;
    let torque = tInd - tFric;
    const clutch = this.hw.clutch === 'uprated' ? s.clutchUprated : s.clutchStock;
    if (torque > clutch && pulling) {
      torque = clutch * (0.86 + 0.06 * this.rand());
      flags |= FLAG.CLUTCH;
      this.events.add('clutch');
    }
    const smoke = afr >= 18 ? 0 : Math.min(100, 9 * Math.pow(18 - afr, 1.6));
    if (smoke > 12) flags |= FLAG.SMOKE;

    const egtT = 100 + 8000 / Math.max(afr, 6) + 0.045 * rpm + 1.2 * fuel - 12 * dSoi;
    this.egt += (egtT - this.egt) * (1 - Math.exp(-dt / 0.7));
    if (this.egt > s.egtWarn) flags |= FLAG.EGT;

    const adv = Math.max(0, dSoi - 3);
    const pcyl = (boostAbs / 100) * Math.pow(p.cr, 1.32) + fuel * 0.9 * (1 + 0.045 * dSoi + 0.012 * adv * adv);
    if (pcyl > s.pcylWarn) flags |= FLAG.PRESS;
    if (dSoi > 3.5 && fuel > 20) flags |= FLAG.KNOCK;

    if (pulling && !this.failed) {
      if (pcyl > s.pcylFail) this.fail('pcyl');
      else if (pcyl > s.pcylDanger) this.damage((pcyl - s.pcylDanger) * 0.05 * dt);
      if (this.egt > s.egtDanger) {
        this.damage((this.egt - s.egtDanger) * 0.02 * dt);
        if (this.egt > s.egtFail) {
          this.egtHot += dt;
          if (this.egtHot > 0.8) this.fail('egt');
        }
      }
      if (flags & FLAG.SMOKE) this.events.add('smoke');
      if (flags & FLAG.KNOCK) this.events.add('dknock');
      // heat soak while working hard
      this.iatSoak = Math.min(12, this.iatSoak + dt * 0.6 * Math.max(0, boostAbs / ATM - 1));
    } else {
      this.iatSoak = Math.max(0, this.iatSoak - dt * 0.8);
    }
    if (this.failed) {
      flags |= FLAG.FAIL;
      torque = -tFric;
    }
    this.fuelPrev = fuel;

    return {
      t,
      rpm,
      kmh: (rpm / 1000) * car.kmhPer1000,
      pedal,
      torque,
      power: (torque * rpm) / 7121,
      boost: this.boost,
      boostTarget: tgtAbs - ATM,
      iat,
      egt: this.egt,
      afr,
      flags,
      health: this.health,
      fuelMg: fuel,
      wish,
      tlim,
      slim,
      prot: Number.isFinite(prot) ? prot : undefined,
      limiter,
      airMg,
      smoke,
      soi,
      pcyl,
    };
  }

  /** second-order boost response: a little overshoot while spooling, like a real controller */
  private track(setp: number, dt: number, w: number, z: number, ceiling: number) {
    const rising = setp > this.boost;
    const ww = rising ? w : w * 1.6;
    const acc = ww * ww * (setp - this.boost) - 2 * z * ww * this.boostVel;
    this.boostVel += acc * dt;
    this.boost += this.boostVel * dt;
    if (this.boost > ceiling) {
      this.boost = ceiling;
      this.boostVel = Math.min(0, this.boostVel);
    }
    if (this.boost < -70) {
      this.boost = -70;
      this.boostVel = 0;
    }
  }

  // =================================================================
  private stepPetrol({ rpm, pedal, dt, t, pulling }: StepIn): Sample {
    const car = this.car;
    const p = car.petrol!;
    const m = this.tune.maps;
    const s = car.safety;
    const hw = this.hw;
    const used = pulling ? this.used : undefined;
    const defs = car.maps;
    const ve = defs.find((d) => d.id === 'fuelVE')!;
    const rows = ve.rowAxis!;
    const cols = ve.colAxis!;
    let flags = 0;

    const turbo = turboSpec(car, hw);
    const leak = hw.faults.boostLeak ?? 0;
    let tgtBar = 0;
    let wgdc = 0;
    if (turbo) {
      tgtBar = lookup(m.boostTarget!, null, cols, 0, rpm, used?.boostTarget, dt) * clamp((pedal - 0.8) / 0.2, 0, 1);
      if (this.limp) tgtBar = Math.min(tgtBar, 0.3);
      const cap = turboCapBar(turbo, rpm);
      const reach = cap * (1 - leak);
      const setp = Math.min(tgtBar, reach) * 100;
      this.track(setp, dt, 6.5, 0.55, cap * 100 + 6);
      wgdc = tgtBar > 0.02 ? clamp((100 * (tgtBar / (1 - leak))) / Math.max(0.05, cap), 0, 100) : 0;
    } else {
      this.boost = 0;
    }
    const throttleMap = pedal < 0.8 ? 30 + 71.3 * Math.pow(pedal / 0.8, 0.8) : ATM;
    const mapKpa = turbo && pedal >= 0.8 ? Math.max(ATM + this.boost, throttleMap) : Math.min(throttleMap, ATM);
    const boostBar = Math.max(0, mapKpa - ATM) / 100;

    if (turbo && pulling) {
      const ob = m.boostLimiter![0][0];
      if (boostBar > ob && !this.limp) {
        this.limp = true;
        this.overboostTimer = 0.35;
        this.events.add('overboost');
      }
    }
    if (this.limp) flags |= FLAG.LIMP;
    if (turbo && boostBar > turbo.safeBar + 0.05) {
      flags |= FLAG.TURBO;
      if (pulling) {
        this.events.add('turbo');
        this.damage((boostBar - turbo.safeBar) * 0.8 * dt);
      }
    }

    const ic = hw.intercooler === 'big' ? p.icBig : p.icStock;
    const iat = turbo
      ? chargeTemp(mapKpa / ATM, turbo.eff, ic, this.iatSoak) + 55 * leak
      : AMBIENT_C + 8 + this.iatSoak;
    const rho = airDensity(mapKpa, iat);
    const airMg = petrolTrueVE(p, rpm, mapKpa) * p.vcyl * rho * 1e6;

    // ECU fuel calc (speed density)
    const veTab = lookup(m.fuelVE!, rows, cols, mapKpa, rpm, used?.fuelVE, dt) / 100;
    const afrTgt = lookup(m.afrTarget!, rows, cols, mapKpa, rpm, used?.afrTarget, dt);
    const estAir = veTab * p.vcyl * rho * 1e6;
    let fuelCmd = estAir / afrTgt;

    // nitrous
    const nc = this.tune.nitrous;
    const nitrousReady = nc.kit !== 'none' && nc.armed;
    const spraying = nitrousReady && pulling && pedal >= 0.95 && rpm >= nc.onRpm && rpm <= nc.offRpm && !this.failed;
    let aN = 0;
    let fN = 0;
    let n2oHp = 0;
    if (spraying) {
      flags |= FLAG.N2O;
      this.events.add('n2o');
      this.bottle = Math.max(300, this.bottle - 28 * dt * (nc.shot / 100));
      const flowF = Math.sqrt(this.bottle / 950);
      const tShot = (nc.shot * 7121) / Math.max(rpm, 1000);
      const aShot = tShot / (p.cyl * p.kAir * 0.97);
      aN = aShot * flowF;
      n2oHp = nc.shot * flowF;
      if (nc.kit === 'wet') fN = aShot / 12;
      else fuelCmd += (aShot / 12) * (nc.fuelPct / 100);
      if (rpm < 2300) {
        this.events.add('n2o-low');
        if (nc.kit === 'wet' && this.rand() < dt * 3) {
          flags |= FLAG.BANG;
          this.events.add('backfire');
          this.damage(6);
        }
      }
    } else {
      const base = this.bottleBase();
      this.bottle += (base - this.bottle) * Math.min(1, dt * 0.25);
    }

    // injectors and pump
    const flow = (hw.injectorCc * 0.74) / 60; // mg per ms
    const cycleMs = 120000 / Math.max(rpm, 300);
    const dead = 0.35;
    const idc = ((fuelCmd / flow + dead) / cycleMs) * 100;
    const fuelInj = Math.min(fuelCmd, Math.max(0, (cycleMs * 0.98 - dead) * flow));
    const demand = (fuelInj * p.cyl * rpm) / 120 / 1000; // g/s
    const pumpCap = (hw.pump === 'uprated' ? p.pumpUprated : p.pumpStock) * (hw.faults.weakPump ? 0.52 : 1) * (1 - 0.08 * boostBar);
    const pumpFrac = demand > pumpCap ? pumpCap / demand : 1;
    const fp = p.basePressure + boostBar - (1 - pumpFrac) * 7;
    let fuelDel = fuelInj * pumpFrac;

    // rev limiter
    const revLim = m.revLimiter![0][0];
    let cut = 1;
    if (rpm >= revLim) {
      flags |= FLAG.CUT;
      if (this.tune.revMode === 'hard') {
        cut = 0;
        if (!this.cutOn) {
          this.cutOn = true;
          this.bangTimer = 0.06;
        }
      } else cut = clamp(1 - (rpm - revLim) / 120, 0, 1);
    } else if (this.cutOn && rpm < revLim - 150) this.cutOn = false;
    if (this.bangTimer > 0) {
      this.bangTimer -= dt;
      flags |= FLAG.BANG;
      this.events.add('pops');
    }
    if (spraying && cut < 0.5) {
      flags |= FLAG.BANG;
      if (!this.events.has('backfire-cut')) {
        this.events.add('backfire-cut');
        this.damage(12);
      }
    }
    if (this.limp && this.overboostTimer > 0) {
      this.overboostTimer -= dt;
      cut = Math.min(cut, 0.15);
    }
    if (this.failed) cut = 0;
    // a cut drops whole cylinders: the ones still firing keep their mixture,
    // but the wideband sees the unburnt air from the cut ones and reads lean
    const fuelComb = fuelDel + fN;
    const afrComb = fuelComb > 0.01 ? (airMg + aN) / fuelComb : 22;
    const afr = afrComb;
    const afrSeen = cut < 0.999 ? Math.min(22, afrComb / Math.max(cut, 0.05)) : afrComb;
    const wbBias = hw.faults.widebandBias ?? 0;
    const afrRead = wbBias ? afrSeen + wbBias * (0.4 + 0.6 * Math.min(1, mapKpa / 160)) + (this.rand() - 0.5) * 0.5 : afrSeen;

    // spark & knock
    const ign = lookup(m.ignition!, rows, cols, mapKpa, rpm, used?.ignition, dt);
    const retard = spraying ? nc.retard : 0;
    const ignEff = ign - this.kr - retard;
    const best = mbt(p, rpm, mapKpa) - (1.5 * n2oHp) / 50;
    const kl = knockLimit(p, rpm, mapKpa, iat, Math.min(afr, 16), this.tune.octane, n2oHp);
    const knockI = cut > 0.3 && pedal > 0.3 ? ignEff - kl : -1;
    let knockOut = 0;
    if (knockI > 0) {
      flags |= FLAG.KNOCK;
      knockOut = knockI;
      if (pulling) {
        this.events.add('knock');
        if (this.tune.knockControl) {
          this.kr = Math.min(12, this.kr + (1.5 + knockI) * dt * 8);
          this.damage(0.08 * knockI * dt);
        } else {
          this.damage(0.45 * knockI * dt);
          if (knockI > 4.5) {
            this.knockHard += dt;
            if (this.knockHard > 0.4) this.fail('knock');
          }
        }
      }
    } else {
      this.kr = Math.max(0, this.kr - 2.5 * dt);
    }

    // torque
    const tInd = p.cyl * (airMg + aN) * p.kAir * afrEff(afr) * sparkEff(ignEff - best) * cut;
    const tFric = p.fricA + p.fricB * rpm;
    let torque = tInd - tFric;
    const clutch = hw.clutch === 'uprated' ? s.clutchUprated : s.clutchStock;
    if (torque > clutch && pulling) {
      torque = clutch * (0.86 + 0.06 * this.rand());
      flags |= FLAG.CLUTCH;
      this.events.add('clutch');
    }

    // exhaust temperature
    const load = Math.min(1, mapKpa / 100);
    const egtT =
      300 +
      (0.042 * rpm + 220) * load +
      0.55 * Math.max(0, mapKpa - 100) +
      55 * (Math.min(afr, 16.5) - 12) * load +
      8 * Math.max(0, best - ignEff) * load +
      0.25 * n2oHp +
      (flags & FLAG.BANG ? 120 : 0);
    this.egt += (egtT - this.egt) * (1 - Math.exp(-dt / 0.7));
    if (this.egt > s.egtWarn) flags |= FLAG.EGT;
    if (afr > 12.9 && mapKpa > 125 && cut > 0.5) flags |= FLAG.LEAN;

    if (pulling && !this.failed) {
      if (flags & FLAG.LEAN) {
        this.events.add('lean');
        this.damage((afr - 12.9) * 0.3 * dt);
      }
      if (this.egt > s.egtDanger) {
        this.damage((this.egt - s.egtDanger) * 0.02 * dt);
        if (this.egt > s.egtFail) {
          this.egtHot += dt;
          if (this.egtHot > 0.8) this.fail('egt');
        }
      }
      if (rpm > car.redline + 600) this.fail('overrev');
      else if (rpm > car.redline + 300) {
        this.events.add('overrev');
        this.damage(1.5 * dt);
      }
      this.iatSoak = Math.min(14, this.iatSoak + dt * 0.7 * Math.max(0, mapKpa / ATM - 1) + (turbo ? 0 : dt * 0.3));
    } else {
      this.iatSoak = Math.max(0, this.iatSoak - dt * 0.8);
    }
    if (idc > 95 && pulling) this.events.add('idc');
    if (pumpFrac < 0.97 && pulling) this.events.add('pump');
    if (this.failed) {
      flags |= FLAG.FAIL;
      torque = -tFric;
    }

    return {
      t,
      rpm,
      kmh: (rpm / 1000) * car.kmhPer1000,
      pedal,
      torque,
      power: (torque * rpm) / 7121,
      boost: mapKpa - ATM,
      boostTarget: tgtBar * 100,
      iat,
      egt: this.egt,
      afr: afrRead,
      flags,
      health: this.health,
      afrTarget: afrTgt,
      afrReal: afrComb,
      timing: ignEff,
      kr: this.kr,
      knock: knockOut,
      idc: Math.min(idc, 120),
      fp,
      wgdc,
      n2o: spraying ? 1 : 0,
      bottle: nitrousReady ? this.bottle : undefined,
      airMg,
    };
  }
}
