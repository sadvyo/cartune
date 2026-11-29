import { FLAG, type Sample } from '../sim/types';
import type { DynoState } from '../sim/runner';

/** A small synthesized engine: firing-frequency oscillators, diesel clatter, turbo whistle, blow-off, knock pings and pops. */
class EngineAudio {
  private ctx?: AudioContext;
  private master?: GainNode;
  private osc1?: OscillatorNode;
  private osc2?: OscillatorNode;
  private engGain?: GainNode;
  private lp?: BiquadFilterNode;
  private clatGain?: GainNode;
  private clatLfo?: OscillatorNode;
  private clatDepth?: GainNode;
  private turbo?: OscillatorNode;
  private turboGain?: GainNode;
  private hissGain?: GainNode;
  private rollGain?: GainNode;
  private noise?: AudioBuffer;
  private enabled = true;
  private cyl = 4;
  private diesel = false;
  private turboCar = true;
  private lastBoost = 0;
  private lastBang = false;
  private knockAcc = 0;

  ensure() {
    if (!this.enabled) return;
    try {
      if (!this.ctx) this.build();
      if (this.ctx && this.ctx.state === 'suspended') void this.ctx.resume();
    } catch {
      /* no audio on this device */
    }
  }

  setEnabled(on: boolean) {
    this.enabled = on;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(on ? 0.32 : 0, this.ctx.currentTime, 0.05);
  }

  setCar(cyl: number, diesel: boolean, turbo: boolean) {
    this.cyl = cyl;
    this.diesel = diesel;
    this.turboCar = turbo;
    if (this.osc2) this.osc2.type = cyl === 8 ? 'square' : 'triangle';
  }

  private build() {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    const master = ctx.createGain();
    master.gain.value = this.enabled ? 0.32 : 0;
    master.connect(ctx.destination);
    this.master = master;

    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.noise = buf;

    // engine body
    const shaper = ctx.createWaveShaper();
    const curve = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) {
      const x = (i / 1023) * 2 - 1;
      curve[i] = Math.tanh(x * 2.6);
    }
    shaper.curve = curve;
    const mix = ctx.createGain();
    mix.gain.value = 0.5;
    this.osc1 = ctx.createOscillator();
    this.osc1.type = 'sawtooth';
    this.osc2 = ctx.createOscillator();
    this.osc2.type = this.cyl === 8 ? 'square' : 'triangle';
    const g2 = ctx.createGain();
    g2.gain.value = 0.55;
    this.osc1.connect(mix);
    this.osc2.connect(g2).connect(mix);
    this.lp = ctx.createBiquadFilter();
    this.lp.type = 'lowpass';
    this.lp.Q.value = 2.2;
    this.engGain = ctx.createGain();
    this.engGain.gain.value = 0;
    mix.connect(shaper).connect(this.lp).connect(this.engGain).connect(master);
    this.osc1.start();
    this.osc2.start();

    // diesel clatter: noise amplitude-modulated at firing frequency
    const cn = this.noiseSource();
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 2600;
    bp.Q.value = 1.4;
    this.clatGain = ctx.createGain();
    this.clatGain.gain.value = 0;
    const am = ctx.createGain();
    am.gain.value = 0;
    this.clatLfo = ctx.createOscillator();
    this.clatLfo.type = 'square';
    this.clatDepth = ctx.createGain();
    this.clatDepth.gain.value = 0.5;
    this.clatLfo.connect(this.clatDepth).connect(am.gain);
    cn.connect(bp).connect(am).connect(this.clatGain).connect(master);
    this.clatLfo.start();

    // turbo whistle
    this.turbo = ctx.createOscillator();
    this.turbo.type = 'sine';
    this.turboGain = ctx.createGain();
    this.turboGain.gain.value = 0;
    this.turbo.connect(this.turboGain).connect(master);
    this.turbo.start();

    // nitrous hiss
    const hn = this.noiseSource();
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 3200;
    this.hissGain = ctx.createGain();
    this.hissGain.gain.value = 0;
    hn.connect(hp).connect(this.hissGain).connect(master);

    // roller rumble
    const rn = this.noiseSource();
    const rl = ctx.createBiquadFilter();
    rl.type = 'lowpass';
    rl.frequency.value = 180;
    this.rollGain = ctx.createGain();
    this.rollGain.gain.value = 0;
    rn.connect(rl).connect(this.rollGain).connect(master);
  }

  private noiseSource() {
    const ctx = this.ctx!;
    const s = ctx.createBufferSource();
    s.buffer = this.noise!;
    s.loop = true;
    s.start(0, Math.random() * 1.5);
    return s;
  }

  private burst(freq: number, type: BiquadFilterType, dur: number, vol: number, sweepTo?: number) {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noise!;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = type === 'bandpass' ? 2.5 : 0.8;
    const g = ctx.createGain();
    const t = ctx.currentTime;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t, Math.random());
    src.stop(t + dur + 0.05);
  }

  private thump() {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const o = ctx.createOscillator();
    o.type = 'sine';
    const g = ctx.createGain();
    const t = ctx.currentTime;
    o.frequency.setValueAtTime(90, t);
    o.frequency.exponentialRampToValueAtTime(38, t + 0.16);
    g.gain.setValueAtTime(0.9, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + 0.22);
    this.burst(900, 'lowpass', 0.12, 0.7);
  }

  update(s: Sample, state: DynoState, dt: number) {
    const ctx = this.ctx;
    if (!ctx || !this.enabled || !s) return;
    const t = ctx.currentTime;
    const running = state !== 'off' && s.rpm > 100;
    const fire = (s.rpm / 60) * (this.cyl / 2);
    const load = Math.max(0, Math.min(1, s.pedal));
    const k = 0.04;
    this.osc1!.frequency.setTargetAtTime(Math.max(8, fire), t, k);
    this.osc2!.frequency.setTargetAtTime(Math.max(4, fire / 2), t, k);
    const cut = this.diesel ? 300 + load * 900 + s.rpm * 0.12 : 420 + load * 1900 + s.rpm * 0.18;
    this.lp!.frequency.setTargetAtTime(cut, t, k);
    const vol = running ? (s.flags & FLAG.CUT ? 0.12 : 0.22 + load * 0.5) * (this.diesel ? 0.8 : 1) : 0;
    this.engGain!.gain.setTargetAtTime(vol, t, 0.05);
    this.clatLfo!.frequency.setTargetAtTime(Math.max(4, fire), t, k);
    this.clatGain!.gain.setTargetAtTime(running && this.diesel ? 0.08 + load * 0.12 + (s.flags & FLAG.KNOCK ? 0.25 : 0) : 0, t, 0.05);

    const boostBar = Math.max(0, s.boost) / 100;
    if (this.turboCar) {
      this.turbo!.frequency.setTargetAtTime(1400 + boostBar * 2600 + s.rpm * 0.25, t, 0.08);
      this.turboGain!.gain.setTargetAtTime(running ? Math.min(0.05, boostBar * 0.035) : 0, t, 0.08);
      const drop = (this.lastBoost - boostBar) / Math.max(dt, 1e-3);
      if (!this.diesel && drop > 2.5 && this.lastBoost > 0.35) this.burst(2400, 'bandpass', 0.38, 0.5, 500);
    }
    this.lastBoost = boostBar;
    this.hissGain!.gain.setTargetAtTime(s.n2o ? 0.06 : 0, t, 0.05);
    this.rollGain!.gain.setTargetAtTime(Math.min(0.5, s.kmh / 250) * (state === 'off' ? 0 : 1), t, 0.1);

    if (!this.diesel && (s.knock ?? 0) > 0) {
      this.knockAcc += dt * (6 + (s.knock ?? 0) * 4);
      if (this.knockAcc > 1) {
        this.knockAcc = 0;
        this.burst(6500, 'bandpass', 0.03, 0.35);
      }
    }
    const bang = !!(s.flags & FLAG.BANG);
    if (bang && !this.lastBang) this.thump();
    this.lastBang = bang;
  }
}

export const engineAudio = new EngineAudio();
