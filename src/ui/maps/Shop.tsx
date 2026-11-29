import type { ReactNode } from 'react';
import { useStore } from '../../state/store';
import type { ShopItem } from '../../content/missions';
import { Seg } from '../common';

function Row({ title, desc, children, off }: { title: string; desc: string; children: ReactNode; off?: boolean }) {
  return (
    <div className={off ? 'shop-row off' : 'shop-row'}>
      <div className="shop-txt">
        <b>{title}</b>
        <span>{off ? 'Not part of this job.' : desc}</span>
      </div>
      <div className="shop-ctl">{children}</div>
    </div>
  );
}

function Stepper({ value, step, min, max, onChange, fmt }: { value: number; step: number; min: number; max: number; onChange: (v: number) => void; fmt?: (v: number) => string }) {
  return (
    <div className="stepper">
      <button onClick={() => onChange(Math.max(min, value - step))} aria-label="Less">
        −
      </button>
      <span className="stepper-v">{fmt ? fmt(value) : value}</span>
      <button onClick={() => onChange(Math.min(max, value + step))} aria-label="More">
        +
      </button>
    </div>
  );
}

export function Shop() {
  const car = useStore((s) => s.car);
  const hw = useStore((s) => s.hw);
  const tune = useStore((s) => s.tune);
  const mission = useStore((s) => s.mission);
  const health = useStore((s) => s.health);
  const { shop, setNitrous } = useStore.getState();
  const ok = (i: ShopItem) => mission.shop.includes(i);
  const petrol = car.kind === 'petrol';
  const n = tune.nitrous;
  const p = car.petrol;

  return (
    <div className="shop">
      <h3 className="shop-h">Parts</h3>
      {car.kind === 'diesel' || p?.turbo ? (
        <Row title="Intercooler" desc="A bigger front-mount cools the charge: denser air, more room for fuel, less knock." off={!ok('intercooler')}>
          <button className={hw.intercooler === 'big' ? 'btn on' : 'btn'} disabled={!ok('intercooler')} onClick={() => shop('intercooler')}>
            {hw.intercooler === 'big' ? 'Big fitted' : 'Fit big intercooler'}
          </button>
        </Row>
      ) : null}
      <Row title="Clutch" desc={`Stock holds about ${car.safety.clutchStock} Nm; uprated about ${car.safety.clutchUprated} Nm.`} off={!ok('clutch')}>
        <button className={hw.clutch === 'uprated' ? 'btn on' : 'btn'} disabled={!ok('clutch')} onClick={() => shop('clutch')}>
          {hw.clutch === 'uprated' ? 'Uprated fitted' : 'Fit uprated clutch'}
        </button>
      </Row>
      {p?.turbo?.hybrid && (
        <Row title="Turbo" desc="A hybrid turbo: bigger compressor wheel, more boost up top, a little more lag." off={!ok('turbo')}>
          <button className={hw.turbo === 'hybrid' ? 'btn on' : 'btn'} disabled={!ok('turbo')} onClick={() => shop('turbo')}>
            {hw.turbo === 'hybrid' ? 'Hybrid fitted' : 'Fit hybrid turbo'}
          </button>
        </Row>
      )}
      {p && (
        <Row title="Injectors" desc="Bigger injectors deliver more fuel in the same time. The shop updates the ECU's injector size." off={!ok('injectors')}>
          <Seg
            small
            label="Injector size"
            value={hw.injectorCc}
            onChange={(v) => shop('injectors', v)}
            options={[p.injectorStock, Math.round(p.injectorStock * 1.5 / 50) * 50, 1000, 1300].filter((v, i, a) => a.indexOf(v) === i).map((v) => ({ v, label: `${v}cc`, disabled: !ok('injectors') }))}
          />
        </Row>
      )}
      {p && (
        <Row title="Fuel pump" desc="Moves fuel from the tank to the rail. If it cannot keep up, fuel pressure falls and the mixture goes lean." off={!ok('pump')}>
          <button className={hw.pump === 'uprated' ? 'btn on' : 'btn'} disabled={!ok('pump')} onClick={() => shop('pump')}>
            {hw.faults.weakPump ? 'Replace the pump' : hw.pump === 'uprated' ? 'Uprated fitted' : 'Fit uprated pump'}
          </button>
        </Row>
      )}

      {petrol && (
        <>
          <h3 className="shop-h">Fuel and safety</h3>
          <Row title="Fuel" desc="Higher octane resists knock, so the engine takes more timing and boost." off={!ok('octane')}>
            <Seg
              small
              label="Octane"
              value={tune.octane}
              onChange={(v) => shop('octane', v)}
              options={[95, 98, 102].map((v) => ({ v: v as 95 | 98 | 102, label: v === 102 ? '102 race' : `${v}`, disabled: !ok('octane') }))}
            />
          </Row>
          <Row title="Knock control" desc="The ECU listens for knock and pulls timing when it hears it." off={!ok('knockctl')}>
            <button className={tune.knockControl ? 'btn on' : 'btn danger'} disabled={!ok('knockctl')} onClick={() => shop('knockctl')}>
              {tune.knockControl ? 'On' : 'OFF'}
            </button>
          </Row>
        </>
      )}

      <h3 className="shop-h">Diagnostics</h3>
      {petrol && (
        <Row title="Pull a spark plug" desc="The plug records how the engine has been burning. Read it in 3D." off={!ok('plug')}>
          <button className="btn" disabled={!ok('plug')} onClick={() => shop('plug')}>
            Pull a plug
          </button>
        </Row>
      )}
      {(car.kind === 'diesel' || p?.turbo) && (
        <Row title="Smoke test" desc="Pump smoke into the intake under pressure and watch for leaks." off={!ok('smoketest')}>
          <button className="btn" disabled={!ok('smoketest')} onClick={() => shop('smoketest')}>
            Run smoke test
          </button>
        </Row>
      )}
      {petrol && (
        <Row title="Wideband sensor" desc="Check the AFR sensor against a reference and swap it if it reads wrong." off={!ok('wideband')}>
          <button className="btn" disabled={!ok('wideband')} onClick={() => shop('wideband')}>
            Check and replace
          </button>
        </Row>
      )}

      {car.id === 'bravado' && (
        <>
          <h3 className="shop-h">Nitrous kit</h3>
          <div className={ok('nitrous') ? 'n2o' : 'n2o off'}>
            {!ok('nitrous') && <p className="muted">Not part of this job.</p>}
            <div className="n2o-grid">
              <label>Kit</label>
              <Seg
                small
                label="Kit type"
                value={n.kit}
                onChange={(kit) => setNitrous({ kit, armed: kit === 'none' ? false : n.armed })}
                options={[
                  { v: 'none', label: 'Off', disabled: !ok('nitrous') },
                  { v: 'wet', label: 'Wet', disabled: !ok('nitrous') },
                  { v: 'dry', label: 'Dry', disabled: !ok('nitrous') },
                ]}
              />
              <label>Arm</label>
              <button className={n.armed ? 'btn on n2o-arm' : 'btn n2o-arm'} disabled={!ok('nitrous') || n.kit === 'none'} onClick={() => setNitrous({ armed: !n.armed })}>
                {n.armed ? 'ARMED' : 'Arm the shot'}
              </button>
              <label>Shot</label>
              <Seg
                small
                label="Shot size"
                value={n.shot}
                onChange={(shot) => setNitrous({ shot })}
                options={[50, 75, 100, 125, 150, 175].map((v) => ({ v, label: `${v}`, disabled: !ok('nitrous') }))}
              />
              <label>Timing pulled</label>
              <Stepper value={n.retard} step={0.5} min={0} max={14} onChange={(retard) => ok('nitrous') && setNitrous({ retard })} fmt={(v) => `${v.toFixed(1)}°`} />
              <label>On at</label>
              <Stepper value={n.onRpm} step={250} min={1500} max={5000} onChange={(onRpm) => ok('nitrous') && setNitrous({ onRpm })} fmt={(v) => `${v.toLocaleString('en-US')} rpm`} />
              <label>Off at</label>
              <Stepper value={n.offRpm} step={50} min={3000} max={7000} onChange={(offRpm) => ok('nitrous') && setNitrous({ offRpm })} fmt={(v) => `${v.toLocaleString('en-US')} rpm`} />
              {n.kit === 'dry' && (
                <>
                  <label>Fuel added</label>
                  <Stepper value={n.fuelPct} step={5} min={50} max={130} onChange={(fuelPct) => ok('nitrous') && setNitrous({ fuelPct })} fmt={(v) => `${v}% of chart`} />
                </>
              )}
              <label>Bottle heater</label>
              <div className="n2o-heater">
                <button className={n.heater ? 'btn on' : 'btn'} disabled={!ok('nitrous')} onClick={() => setNitrous({ heater: !n.heater })}>
                  {n.heater ? 'On' : 'Off'}
                </button>
                {n.heater ? (
                  <Stepper value={n.bottlePsi} step={25} min={800} max={1200} onChange={(bottlePsi) => ok('nitrous') && setNitrous({ bottlePsi })} fmt={(v) => `${v} psi`} />
                ) : (
                  <span className="muted">Cold bottle: about 650 psi</span>
                )}
              </div>
            </div>
            <p className="muted small">Wet kits spray their own fuel with the nitrous. Dry kits only spray nitrous, and the ECU adds the fuel through the injectors.</p>
          </div>
        </>
      )}

      <h3 className="shop-h">Engine</h3>
      <Row title="Motor health" desc={health >= 99.95 ? 'Fresh.' : `${health.toFixed(1)}% left. Knock, heat and pressure wear it down.`}>
        <button className="btn" onClick={() => shop('rebuild')} disabled={health >= 99.95}>
          Rebuild
        </button>
      </Row>
    </div>
  );
}
