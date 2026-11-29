import { useState } from 'react';
import { useStore } from '../../state/store';
import { mapDef } from '../../sim/cars';
import { biggestChange, normSel } from '../../sim/tuneOps';
import type { MapDef } from '../../sim/types';
import { Rich, Seg } from '../common';
import { Coach } from './Coach';
import { Legend, MapTable } from './MapTable';
import { Map3D } from './Map3D';
import { Shop } from './Shop';

export function MapsPanel() {
  const car = useStore((s) => s.car);
  const panel = useStore((s) => s.panel);
  const { setPanel, resetAll } = useStore.getState();
  return (
    <section className="card maps" id="maps-panel" aria-label="ECU maps">
      <div className="maps-head">
        <h2 className="maps-title">ECU maps</h2>
        <button className="link" onClick={resetAll}>
          Reset all to stock
        </button>
      </div>
      <Coach />
      <div className="maps-body">
        <nav className="map-list" aria-label="Maps">
          {car.maps.map((m, i) => (
            <button key={m.id} className={panel === m.id ? 'map-item on' : 'map-item'} onClick={() => setPanel(m.id)} aria-current={panel === m.id}>
              <small>Map {i + 1}</small>
              {m.name}
            </button>
          ))}
          <button className={panel === 'shop' ? 'map-item shop on' : 'map-item shop'} onClick={() => setPanel('shop')} aria-current={panel === 'shop'}>
            <small>Workshop</small>
            Parts & shop
          </button>
        </nav>
        <div className="map-main">{panel === 'shop' ? <Shop /> : <MapEditor def={mapDef(car, panel)!} />}</div>
      </div>
    </section>
  );
}

function MapEditor({ def }: { def: MapDef }) {
  const table = useStore((s) => s.tune.maps[def.id])!;
  const stock = useStore((s) => s.stockTune.maps[def.id])!;
  const pulls = useStore((s) => s.pulls);
  const selection = useStore((s) => s.selection);
  const mapView = useStore((s) => s.mapView);
  const safeHints = useStore((s) => s.settings.safeHints);
  const revMode = useStore((s) => s.tune.revMode);
  const undoDepth = useStore((s) => s.undo[def.id]?.length ?? 0);
  const car = useStore((s) => s.car);
  const { edit, undoMap, resetMap, setMapView, setSetting, applyCorrection, setRevMode, openOverlay, setSelection } = useStore.getState();
  const [pct, setPct] = useState(5);
  const [setVal, setSetVal] = useState('');
  const [rule, setRule] = useState(false);
  const last = pulls[pulls.length - 1];
  const used = last && last.carId === car.id ? last.used[def.id] : undefined;
  const single = !def.colAxis;
  const big = biggestChange(def, table, stock);
  const ch = def.change;
  const selCount = selection && !single ? (() => {
    const s = normSel(selection, table);
    return (s.r1 - s.r0 + 1) * (s.c1 - s.c0 + 1);
  })() : 0;

  const doSet = () => {
    const v = parseFloat(setVal);
    if (!Number.isFinite(v)) return;
    edit({ kind: 'set', value: v });
  };
  return (
    <div
      className="editor"
      onKeyDown={(e) => {
        if ((e.target as HTMLElement).tagName === 'INPUT') return;
        if (e.key === '+' || e.key === '=') edit({ kind: 'step', dir: 1 });
        else if (e.key === '-' || e.key === '_') edit({ kind: 'step', dir: -1 });
        else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') undoMap();
        else if (e.key.toLowerCase() === 'a' && !single) setSelection({ r0: 0, r1: table.length - 1, c0: 0, c1: table[0].length - 1 });
        else return;
        e.preventDefault();
      }}
    >
      <p className="map-desc">
        <Rich text={def.desc} />{' '}
        <button className="link small" onClick={() => openOverlay({ kind: 'book', book: 'handbook', page: 0, ...(pageFor(def.more) ?? {}) })}>
          Tell me more
        </button>
      </p>
      <div className="map-titlebar">
        <h3 className="map-name">
          {def.name} <span className="map-unit">{def.unit}</span>
        </h3>
        {!single && (
          <Seg
            small
            label="View"
            value={mapView}
            onChange={setMapView}
            options={[
              { v: 'table', label: 'Table' },
              { v: '3d', label: '3D' },
            ]}
          />
        )}
      </div>

      {single ? (
        <SingleValue def={def} value={table[0][0]} stock={stock[0][0]} />
      ) : mapView === '3d' ? (
        <Map3D def={def} table={table} stock={stock} selection={selection} />
      ) : (
        <>
          <MapTable def={def} table={table} stock={stock} used={used} />
          <Legend hasSafe={!!def.safe && safeHints} />
        </>
      )}

      {def.id === 'revLimiter' && (
        <div className="rev-mode">
          <span className="ctl-label">Cut type</span>
          <Seg
            label="Rev limiter cut type"
            value={revMode}
            onChange={setRevMode}
            options={[
              { v: 'soft', label: 'Soft cut' },
              { v: 'hard', label: 'Hard cut' },
            ]}
          />
        </div>
      )}

      <div className="toolbar" role="toolbar" aria-label="Edit the selected cells">
        <button className="tb" onClick={() => edit({ kind: 'step', dir: -1 })} title={`− ${def.step} ${def.unit}`} aria-label={`Lower by ${def.step}`}>
          −
        </button>
        <button className="tb" onClick={() => edit({ kind: 'step', dir: 1 })} title={`+ ${def.step} ${def.unit}`} aria-label={`Raise by ${def.step}`}>
          +
        </button>
        <span className="tb-sep" />
        <button className="tb" onClick={() => edit({ kind: 'pct', pct: -pct })} aria-label={`Lower by ${pct} percent`}>
          −%
        </button>
        <label className="tb-pct">
          <input type="number" min={1} max={50} value={pct} onChange={(e) => setPct(Math.max(1, Math.min(50, Number(e.target.value) || 5)))} aria-label="Percent step" />%
        </label>
        <button className="tb" onClick={() => edit({ kind: 'pct', pct })} aria-label={`Raise by ${pct} percent`}>
          +%
        </button>
        <span className="tb-sep" />
        <input
          className="tb-set"
          inputMode="decimal"
          placeholder={single ? String(table[0][0]) : ''}
          value={setVal}
          onChange={(e) => setSetVal(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && doSet()}
          aria-label="Value to set"
        />
        <button className="tb" onClick={doSet}>
          Set
        </button>
        <button className="tb" onClick={() => edit({ kind: 'smooth' })} disabled={single}>
          Smooth
        </button>
        <button className="tb" onClick={undoMap} disabled={!undoDepth}>
          Undo
        </button>
        <button className="tb" onClick={resetMap}>
          Reset map
        </button>
        {def.id === 'fuelVE' && (
          <button className="tb accent" onClick={applyCorrection} title="Scale every used cell by measured AFR ÷ target AFR">
            Apply correction
          </button>
        )}
      </div>
      <p className="tb-note">
        {single
          ? `Use − and + to move it in steps of ${def.step} ${def.unit}, or type a number in the Set box.`
          : selCount
            ? `${selCount} ${selCount === 1 ? 'cell' : 'cells'} selected. − and + move them ${def.step}${def.unit.startsWith('deg') ? '°' : ''} a tap; keys + − and Ctrl+Z work too.`
            : 'Drag across the table to select cells. Click a heading to take a whole row or column.'}
      </p>

      <div className="change">
        <div className="change-top">
          <span className="change-label">Biggest change in this map</span>
          <b>{Math.abs(big) < 1e-9 ? 'stock' : `${big > 0 ? '+' : '−'}${Math.abs(big).toFixed(ch.kind === 'pct' ? 0 : def.decimals)}${ch.kind === 'pct' ? '%' : ch.unit === '°' ? '°' : ' ' + ch.unit}`}</b>
          <span className="change-note">{Math.abs(big) < 1e-9 ? 'nothing raised yet' : big > 0 ? 'raised' : 'lowered'}</span>
        </div>
        <div className="change-track" aria-hidden="true">
          <i className="green" style={{ left: `${(ch.green[0] / ch.max) * 100}%`, width: `${((ch.green[1] - ch.green[0]) / ch.max) * 100}%` }} />
          <i className="mark" style={{ left: `${Math.max(0, Math.min(100, (Math.abs(big) / ch.max) * 100))}%` }} />
        </div>
        <div className="change-scale">
          <span>stock</span>
          {ch.green[0] > 0 && (
            <span style={{ left: `${(ch.green[0] / ch.max) * 100}%` }}>
              +{ch.green[0]}
              {ch.kind === 'pct' ? '%' : ch.unit === '°' ? '°' : ''}
            </span>
          )}
          <span style={{ left: `${(ch.green[1] / ch.max) * 100}%` }}>
            +{ch.green[1]}
            {ch.kind === 'pct' ? '%' : ch.unit === '°' ? '°' : ` ${ch.unit}`}
          </span>
        </div>
      </div>

      <div className="rule">
        <button className="disclose" onClick={() => setRule(!rule)} aria-expanded={rule}>
          How much? Rule of thumb
        </button>
        <label className="toggle">
          <input type="checkbox" checked={safeHints} onChange={(e) => setSetting('safeHints', e.target.checked)} />
          <span>Safe-line hints</span>
        </label>
      </div>
      {rule && (
        <ul className="rule-list">
          {def.rule.map((r) => (
            <li key={r}>
              <Rich text={r} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function SingleValue({ def, value, stock }: { def: MapDef; value: number; stock: number }) {
  const s = def.single!;
  const pos = (v: number) => Math.max(0, Math.min(100, ((v - s.lo) / (s.hi - s.lo)) * 100));
  return (
    <div className="single">
      <div className="single-num">
        {value.toFixed(def.decimals)}
        <small>{def.unit}</small>
      </div>
      <p className="muted">{s.note(value, stock)}</p>
      <div className="single-track" aria-hidden="true">
        <i className="danger" style={{ left: `${pos(s.dangerFrom)}%` }} />
        <i className="stock" style={{ left: `${pos(stock)}%` }} />
        <i className="you" style={{ left: `${pos(value)}%` }} />
      </div>
      <div className="single-legend">
        <span>
          <i className="you" /> Your setting {value.toFixed(def.decimals)}
        </span>
        <span>
          <i className="stock" /> Stock {stock.toFixed(def.decimals)}
        </span>
        <span>
          <i className="danger" /> {s.dangerLabel}
        </span>
      </div>
    </div>
  );
}

import { pageIndex } from '../../content/handbook';
function pageFor(topic: string): { book: string; page: number } | undefined {
  return pageIndex(topic);
}
