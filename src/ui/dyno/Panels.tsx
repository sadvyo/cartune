import { useEffect, useRef, useState } from 'react';
import { getSession, stockPull, useLive, useStore } from '../../state/store';
import { fmt } from '../../state/units';
import { cellCount } from '../../sim/analysis';
import { mapDef } from '../../sim/cars';
import type { Sample } from '../../sim/types';
import { Rich, Seg, Stars, useFrame } from '../common';
import { PullButton } from '../TopBar';

// ------------------------------------------------------------------ fuel chain / ECU moment
function pickSample(): { s: Sample | null; label: string } {
  const live = useLive.getState();
  const st = useStore.getState();
  const last = st.pulls[st.pulls.length - 1];
  if (live.scrubSample) return { s: live.scrubSample, label: 'replay' };
  if (live.state === 'pull' || live.state === 'hold' || live.state === 'coast') return { s: live.sample, label: 'live' };
  if (last && last.samples.length) {
    let best = last.samples[0];
    for (const x of last.samples) if (Math.abs(x.rpm - last.peakPowerRpm) < Math.abs(best.rpm - last.peakPowerRpm)) best = x;
    return { s: best, label: 'at peak power' };
  }
  return { s: live.sample, label: 'idle' };
}

export function ChainCard() {
  const car = useStore((s) => s.car);
  const units = useStore((s) => s.settings.units);
  const missionTitle = useStore((s) => s.mission.title);
  const [, force] = useState(0);
  const tick = useRef(0);
  useFrame((dt) => {
    tick.current += dt;
    if (tick.current > 1 / 12) {
      tick.current = 0;
      force((n) => (n + 1) % 1000);
    }
  });
  const { s, label } = pickSample();
  if (!s) return null;
  const at = `${missionTitle} · ${Math.round(s.rpm).toLocaleString('en-US')} rpm · ${label}`;

  if (car.kind === 'diesel') {
    const rows = [
      { name: "Driver's wish", v: s.wish ?? 0 },
      { name: 'Torque limiter', v: s.tlim ?? 0 },
      { name: 'Smoke limiter', v: s.slim ?? 0 },
      { name: 'Protection', v: s.prot ?? NaN },
    ];
    const max = 90;
    const side = [
      { name: `Boost ${fmt.boostUnit(units)}`, v: fmt.boost(s.boost, units).v, frac: s.boost / 170 },
      { name: `EGT ${fmt.tempUnit(units)}`, v: fmt.temp(s.egt, units).v, frac: s.egt / 850 },
      { name: 'Smoke', v: `${Math.round(s.smoke ?? 0)}%`, frac: (s.smoke ?? 0) / 40 },
      { name: 'Cyl pressure', v: `${Math.round(s.pcyl ?? 0)} bar`, frac: (s.pcyl ?? 0) / 190 },
    ];
    return (
      <div className="card chain">
        <div className="card-head">
          <h3 className="card-title">
            Fuel chain <span className="card-title-note">the ECU uses the lowest</span>
          </h3>
          <span className="card-note">{at}</span>
        </div>
        <div className="chain-grid">
          <div className="chain-col">
            {rows.map((r, i) => (
              <div key={r.name} className={s.limiter === i ? 'chain-row on' : 'chain-row'}>
                <span className="cr-name">{r.name}</span>
                <span className="cr-v">{Number.isFinite(r.v) ? r.v.toFixed(1) : '–'}</span>
                <span className="cr-bar">
                  <i style={{ width: `${Number.isFinite(r.v) ? Math.min(100, (r.v / max) * 100) : 0}%` }} />
                </span>
              </div>
            ))}
            <div className="chain-result">
              Injected <b>{(s.fuelMg ?? 0).toFixed(1)} mg</b> · air {Math.round(s.airMg ?? 0)} mg · AFR {Math.min(99, s.afr).toFixed(1)}
            </div>
          </div>
          <div className="chain-col">
            {side.map((r) => (
              <div key={r.name} className="chain-row side">
                <span className="cr-name">{r.name}</span>
                <span className="cr-v">{r.v}</span>
                <span className="cr-bar">
                  <i style={{ width: `${Math.max(0, Math.min(100, r.frac * 100))}%` }} />
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }
  // petrol
  const kr = s.kr ?? 0;
  const ob = useStore.getState().tune.maps.boostLimiter?.[0][0];
  const rows: { name: string; v: string; frac: number; warn?: boolean }[] = [];
  if (car.petrol?.turbo) {
    rows.push({ name: 'Boost target', v: fmt.boost(s.boostTarget, units).v, frac: s.boostTarget / 220 });
    rows.push({ name: 'Boost actual', v: fmt.boost(Math.max(0, s.boost), units).v, frac: Math.max(0, s.boost) / 220, warn: s.boostTarget > 5 && s.boost < s.boostTarget - 12 });
    if (ob !== undefined) rows.push({ name: 'Overboost cut', v: fmt.boost(ob * 100, units).v, frac: (ob * 100) / 220 });
  } else rows.push({ name: 'Manifold', v: `${Math.round(s.boost + 101.3)} kPa`, frac: (s.boost + 101.3) / 110 });
  rows.push({ name: 'AFR target', v: (s.afrTarget ?? 0).toFixed(1), frac: ((s.afrTarget ?? 10) - 9) / 9 });
  rows.push({ name: 'AFR measured', v: Math.min(22, s.afr).toFixed(2), frac: (Math.min(18, s.afr) - 9) / 9, warn: s.afrTarget !== undefined && s.afr - s.afrTarget > 0.5 && s.pedal > 0.9 });
  const side: { name: string; v: string; frac: number; warn?: boolean }[] = [
    { name: 'Timing map', v: `${((s.timing ?? 0) + kr).toFixed(1)}°`, frac: ((s.timing ?? 0) + kr) / 40 },
    { name: 'Knock retard', v: `${kr.toFixed(1)}°`, frac: kr / 8, warn: kr > 0.05 },
    { name: 'Injector duty', v: `${Math.round(s.idc ?? 0)}%`, frac: (s.idc ?? 0) / 100, warn: (s.idc ?? 0) > 90 },
    { name: 'Fuel pressure', v: fmt.pressureBar(s.fp ?? 0, units).v + ' ' + fmt.pressureBar(0, units).unit, frac: (s.fp ?? 0) / 7 },
  ];
  if (car.id === 'bravado') side.push({ name: 'Nitrous', v: s.n2o ? 'SPRAYING' : 'off', frac: s.n2o ? 1 : 0 });
  return (
    <div className="card chain">
      <div className="card-head">
        <h3 className="card-title">
          ECU at this moment <span className="card-title-note">what it asked for, what it got</span>
        </h3>
        <span className="card-note">{at}</span>
      </div>
      <div className="chain-grid">
        {[rows, side].map((col, ci) => (
          <div key={ci} className="chain-col">
            {col.map((r) => (
              <div key={r.name} className={r.warn ? 'chain-row side warn' : 'chain-row side'}>
                <span className="cr-name">{r.name}</span>
                <span className="cr-v">{r.v}</span>
                <span className="cr-bar">
                  <i style={{ width: `${Math.max(0, Math.min(100, r.frac * 100))}%` }} />
                </span>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ controls
export function Controls() {
  const pedal = useStore((s) => s.pedal);
  const car = useStore((s) => s.car);
  const state = useLive((s) => s.state);
  const { setPedal, hold, setHoldRpm, keyToggle } = useStore.getState();
  const [holdRpm, setLocal] = useState(() => getSession().holdRpm);
  useEffect(() => setLocal(getSession().holdRpm), [car]);
  const bump = (d: number) => {
    const v = Math.max(car.idle + 250, Math.min(car.redline, holdRpm + d));
    setLocal(v);
    setHoldRpm(v);
  };
  return (
    <div className="card controls">
      <div className="ctl-group">
        <span className="ctl-label">Pedal</span>
        <Seg
          label="Pedal"
          value={pedal}
          onChange={setPedal}
          options={[
            { v: 0.5, label: '50%' },
            { v: 0.8, label: '80%' },
            { v: 1, label: '100%' },
          ]}
        />
      </div>
      <div className="ctl-group">
        <span className="ctl-label">Hold rpm</span>
        <div className="stepper">
          <button onClick={() => bump(-250)} aria-label="250 rpm less">
            −
          </button>
          <span className="stepper-v">{holdRpm.toLocaleString('en-US')}</span>
          <button onClick={() => bump(250)} aria-label="250 rpm more">
            +
          </button>
        </div>
        <button className={state === 'hold' ? 'btn on' : 'btn'} onClick={hold} disabled={state === 'pull' || state === 'coast'}>
          {state === 'hold' ? 'Release' : 'Hold'}
        </button>
      </div>
      <div className="ctl-group">
        <button className="btn ghost" onClick={keyToggle} disabled={state === 'pull' || state === 'coast'}>
          {state === 'off' ? 'Key on' : 'Key off'}
        </button>
      </div>
      <div className="ctl-pull">
        <PullButton big />
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ result card
const BADGE = {
  safe: { text: 'Safe', cls: 'badge safe' },
  risky: { text: 'Risky', cls: 'badge risky' },
  killer: { text: 'Engine killer', cls: 'badge killer' },
};

export function ResultCard() {
  const verdict = useStore((s) => s.verdict);
  const pulls = useStore((s) => s.pulls);
  const changes = useStore((s) => s.changes);
  const delta = useStore((s) => s.delta);
  const car = useStore((s) => s.car);
  const mission = useStore((s) => s.mission);
  const units = useStore((s) => s.settings.units);
  const coach = useStore((s) => s.coach);
  const tune = useStore((s) => s.tune);
  const [why, setWhy] = useState(true);
  const last = pulls[pulls.length - 1];
  if (!verdict || !last) return null;
  const b = BADGE[verdict.badge];
  const adv = verdict.advice;
  const steps = mission.steps;
  const stepText = steps && !coach.complete ? steps[coach.stepIdx]?.text : null;
  const advText = steps ? (coach.complete ? 'Lesson complete. Pick the next job in the Garage, or keep experimenting here.' : stepText ?? '') : adv.text;
  const cells = adv.map && adv.select ? cellCount(adv.select, car, adv.map) : 0;
  const btn = !steps && adv.button ? (adv.map ? `${adv.button} · ${cells} ${cells === 1 ? 'cell' : 'cells'}` : adv.button) : null;
  const stock = stockPull(car.id);
  const stats =
    car.kind === 'diesel'
      ? [
          ['Peak boost', `${fmt.boost(last.peakBoost, units).v} ${fmt.boostUnit(units)}`],
          ['Peak EGT', `${fmt.temp(last.peakEgt, units).v} ${fmt.tempUnit(units)}`],
          ['Smoke', `${Math.round(last.maxSmoke)}%`],
          ['Cyl pressure', `${Math.round(last.peakPcyl)} bar`],
        ]
      : [
          ['Peak boost', `${fmt.boost(Math.max(0, last.peakBoost), units).v} ${fmt.boostUnit(units)}`],
          ['Peak EGT', `${fmt.temp(last.peakEgt, units).v} ${fmt.tempUnit(units)}`],
          ['Knock retard', `${last.maxKr.toFixed(1)}°`],
          ['AFR on load', `${last.afrMin.toFixed(1)} – ${last.afrMax.toFixed(1)}`],
        ];
  const lostHealth = last.healthBefore - last.healthAfter;
  return (
    <section className={`card result ${verdict.badge}`} aria-label="Last pull">
      <div className="result-top">
        <span className={b.cls}>
          <i aria-hidden="true" />
          {b.text}
        </span>
        <span className="card-note">
          {last.failed ? 'Engine failed' : last.aborted ? 'Pull aborted' : 'Pull complete'} · {Math.round(last.pedal * 100)}% pedal
        </span>
      </div>
      <div className="result-score">
        {mission.goals?.length ? (
          <span className="score">
            {verdict.score}
            <small>/100</small>
          </span>
        ) : (
          <span className="score small">{Math.round(last.peakPower)} hp</span>
        )}
        {mission.goals?.length ? <Stars n={verdict.stars} size={18} /> : null}
      </div>
      <p className="result-kicker">
        {car.name} · {mission.title} · {steps ? (coach.complete ? 'Done' : `Step ${coach.stepIdx + 1} of ${steps.length}`) : 'Do this next'}
      </p>
      {advText && (
        <p className="result-advice">
          <Rich text={advText} />
        </p>
      )}
      {btn && (
        <button className="btn primary" onClick={() => useStore.getState().followAdvice(adv)}>
          {btn}
        </button>
      )}
      {mission.goals?.length ? (
        <ul className="goals">
          {mission.goals.map((g, i) => (
            <li key={g.id} className={verdict.starHits[i] ? 'hit' : ''}>
              <span className="goal-star">{'★'.repeat(g.star)}</span>
              <span className="goal-label">{g.label}</span>
              <span className="goal-status">{g.status(last, { car, stock, tune, hw: last.hardwareSnapshot })}</span>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="changed">
        <h4>What changed since the last pull</h4>
        {pulls.length < 2 ? (
          <p className="muted">This is the first pull of the session.</p>
        ) : changes.length ? (
          <p>You changed: {changes.join('; ')}.</p>
        ) : (
          <p className="muted">Nothing changed since the last pull.</p>
        )}
        {delta && (
          <p>
            Result:{' '}
            <b className={delta.hp > 0.5 ? 'up' : delta.hp < -0.5 ? 'down' : ''}>
              {delta.hp >= 0 ? '+' : '−'}
              {Math.abs(Math.round(delta.hp))} hp
            </b>
            ,{' '}
            <b className={delta.nm > 0.5 ? 'up' : delta.nm < -0.5 ? 'down' : ''}>
              {delta.nm >= 0 ? '+' : '−'}
              {fmt.torque(Math.abs(delta.nm), units).v} {fmt.torqueUnit(units)}
            </b>
            .{last.failed ? ' The engine failed.' : ''}
          </p>
        )}
        {lostHealth >= 0.05 && <p className="down">The motor lost {lostHealth.toFixed(1)}% this pull ({last.healthAfter.toFixed(1)}% left).</p>}
      </div>
      <dl className="peaks">
        {stats.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      {verdict.causes.length > 0 && (
        <div className="why">
          <button className="why-head" onClick={() => setWhy(!why)} aria-expanded={why}>
            Why it happened
          </button>
          {why &&
            verdict.causes.map((c) => (
              <div key={c.id} className={`cause ${c.severity}`}>
                <h5>{c.title}</h5>
                <p>
                  <Rich text={c.body} />
                </p>
                <span className="caused-by">
                  Caused by:{' '}
                  {c.map ? (
                    <button className="link" onClick={() => useStore.getState().followAdvice({ kind: 'info', text: '', map: c.map, select: 'all' })}>
                      {mapDef(car, c.map)?.name ?? c.causedBy}
                    </button>
                  ) : (
                    c.causedBy
                  )}
                </span>
              </div>
            ))}
        </div>
      )}
    </section>
  );
}
