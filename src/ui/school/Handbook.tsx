import { useState } from 'react';
import { bookById, type Page } from '../../content/handbook';
import { Modal, Rich } from '../common';

function Diagram({ kind }: { kind: NonNullable<Page['diagram']> }) {
  const stroke = 'var(--text-3)';
  switch (kind) {
    case 'chain':
      return (
        <svg viewBox="0 0 320 120" className="diagram" role="img" aria-label="Fuel chain: four limits, the lowest wins">
          {[
            ["Driver's wish", 60, false],
            ['Torque limiter', 52, true],
            ['Smoke limiter', 54, false],
            ['Protection', 90, false],
          ].map(([n, v, on], i) => (
            <g key={String(n)} transform={`translate(0 ${10 + i * 26})`}>
              <text x="0" y="13" className="dg-t">
                {n as string}
              </text>
              <rect x="110" y="3" width={(v as number) * 2.2} height="12" rx="2" fill={on ? 'var(--hazard)' : 'var(--line-2)'} />
              <text x={116 + (v as number) * 2.2} y="13" className="dg-t">
                {v === 90 ? '–' : `${v} mg`}
              </text>
            </g>
          ))}
        </svg>
      );
    case 'afr':
      return (
        <svg viewBox="0 0 320 90" className="diagram" role="img" aria-label="AFR scale">
          <defs>
            <linearGradient id="afrg" x1="0" x2="1">
              <stop offset="0" stopColor="#3a6ea5" />
              <stop offset="0.5" stopColor="#7ee0a3" />
              <stop offset="1" stopColor="#ff6b3d" />
            </linearGradient>
          </defs>
          <rect x="10" y="30" width="300" height="14" rx="3" fill="url(#afrg)" />
          {[
            [10, 'rich'],
            [11.5, '11.5 boost'],
            [12.8, '12.8 power'],
            [14.7, '14.7 cruise'],
            [17, '17 diesel smoke line'],
          ].map(([v, l]) => {
            const x = 10 + (((v as number) - 10) / 8) * 300;
            return (
              <g key={String(l)}>
                <line x1={x} x2={x} y1="26" y2="48" stroke="var(--text)" />
                <text x={x} y={(v as number) % 2 > 1 ? 18 : 64} textAnchor="middle" className="dg-t">
                  {l}
                </text>
              </g>
            );
          })}
          <text x="10" y="84" className="dg-t">
            ← more fuel
          </text>
          <text x="310" y="84" textAnchor="end" className="dg-t">
            more air →
          </text>
        </svg>
      );
    case 'spark':
      return (
        <svg viewBox="0 0 320 130" className="diagram" role="img" aria-label="Torque rises with timing up to MBT, knock comes earlier on boost">
          <line x1="30" y1="110" x2="310" y2="110" stroke={stroke} />
          <line x1="30" y1="110" x2="30" y2="10" stroke={stroke} />
          <path d="M30 100 C 110 40, 170 26, 230 26 S 290 34, 310 44" fill="none" stroke="var(--torque)" strokeWidth="2.5" />
          <line x1="230" y1="20" x2="230" y2="110" stroke="var(--ok)" strokeDasharray="4 3" />
          <text x="230" y="14" textAnchor="middle" className="dg-t">
            MBT
          </text>
          <rect x="175" y="10" width="135" height="100" fill="var(--bad)" opacity="0.12" />
          <text x="180" y="104" className="dg-t">
            knock on boost
          </text>
          <text x="40" y="124" className="dg-t">
            more spark advance →
          </text>
          <text x="36" y="22" className="dg-t">
            torque
          </text>
        </svg>
      );
    case 'turbo':
      return (
        <svg viewBox="0 0 320 110" className="diagram" role="img" aria-label="Exhaust spins the turbine, the compressor pushes air into the engine">
          <rect x="120" y="30" width="80" height="50" rx="6" fill="var(--panel-2)" stroke={stroke} />
          <text x="160" y="60" textAnchor="middle" className="dg-t">
            engine
          </text>
          <circle cx="60" cy="40" r="18" fill="none" stroke="var(--cyan)" strokeWidth="2" />
          <circle cx="60" cy="80" r="18" fill="none" stroke="var(--warn)" strokeWidth="2" />
          <line x1="60" y1="58" x2="60" y2="62" stroke={stroke} strokeWidth="4" />
          <text x="18" y="44" className="dg-t">
            comp.
          </text>
          <text x="12" y="84" className="dg-t">
            turbine
          </text>
          <path d="M78 40 H120" stroke="var(--cyan)" strokeWidth="2" />
          <path d="M120 70 H78" stroke="var(--warn)" strokeWidth="2" />
          <path d="M60 98 V106 H300" stroke="var(--warn)" strokeWidth="2" opacity="0.6" />
          <text x="230" y="100" className="dg-t">
            exhaust out
          </text>
          <text x="88" y="34" className="dg-t">
            boost
          </text>
          <path d="M60 4 V22" stroke="var(--cyan)" strokeWidth="2" opacity="0.6" />
          <text x="68" y="12" className="dg-t">
            fresh air in
          </text>
        </svg>
      );
    case 'shot':
      return (
        <svg viewBox="0 0 320 130" className="diagram" role="img" aria-label="A shot adds the same power everywhere, so its torque gain falls with rpm">
          <line x1="30" y1="110" x2="310" y2="110" stroke={stroke} />
          <path d="M30 90 C 120 70, 200 62, 310 66" fill="none" stroke="var(--hazard)" strokeWidth="1.5" opacity="0.4" />
          <path d="M90 50 C 160 32, 220 26, 310 30" fill="none" stroke="var(--hazard)" strokeWidth="2.5" />
          <path d="M90 78 V50" stroke="var(--text)" strokeDasharray="3 3" />
          <text x="94" y="68" className="dg-t">
            +100 hp
          </text>
          <path d="M280 66 V31" stroke="var(--text)" strokeDasharray="3 3" />
          <text x="236" y="52" className="dg-t">
            +100 hp
          </text>
          <text x="40" y="124" className="dg-t">
            3,000 rpm: window opens
          </text>
        </svg>
      );
    case 'bottle':
      return (
        <svg viewBox="0 0 320 90" className="diagram" role="img" aria-label="Bottle pressure: cold is rich, warm is right, hot is lean">
          <rect x="10" y="34" width="300" height="14" rx="3" fill="var(--line-2)" />
          <rect x="160" y="34" width="40" height="14" fill="var(--ok)" />
          <text x="20" y="26" className="dg-t">
            650 psi: rich, soft
          </text>
          <text x="180" y="26" textAnchor="middle" className="dg-t">
            900–950: right
          </text>
          <text x="300" y="66" textAnchor="end" className="dg-t">
            1,100: lean, knock
          </text>
        </svg>
      );
    case 'sheet':
      return (
        <svg viewBox="0 0 320 120" className="diagram" role="img" aria-label="A dyno sheet: torque flat, power rising">
          <line x1="30" y1="104" x2="310" y2="104" stroke={stroke} />
          <path d="M30 70 C 70 30, 110 28, 200 30 S 290 44, 310 56" fill="none" stroke="var(--torque)" strokeWidth="2.5" />
          <path d="M30 98 C 120 80, 220 40, 310 34" fill="none" stroke="var(--hazard)" strokeWidth="2.5" />
          <text x="200" y="22" className="dg-t">
            torque
          </text>
          <text x="250" y="52" className="dg-t">
            power
          </text>
          <text x="30" y="118" className="dg-t">
            rpm →
          </text>
        </svg>
      );
  }
}

export function BookOverlay({ book, page, onClose }: { book: string; page: number; onClose: () => void }) {
  const b = bookById(book);
  const [i, setI] = useState(Math.min(page, b.pages.length - 1));
  const p = b.pages[i];
  return (
    <Modal onClose={onClose} label={`${b.title}: ${p.title}`}>
      <div className="reader">
        <div className="reader-head">
          <span className="muted">
            {b.title} · page {i + 1} of {b.pages.length}
          </span>
          <div className="dots" aria-hidden="true">
            {b.pages.map((_, k) => (
              <i key={k} className={k === i ? 'on' : k < i ? 'past' : ''} />
            ))}
          </div>
        </div>
        <h2 className="reader-title">{p.title}</h2>
        {p.diagram && <Diagram kind={p.diagram} />}
        {p.body.map((para, k) => (
          <p key={k}>
            <Rich text={para} />
          </p>
        ))}
        <div className="reader-nav">
          <button className="btn" disabled={i === 0} onClick={() => setI(i - 1)}>
            Previous
          </button>
          {i < b.pages.length - 1 ? (
            <button className="btn primary" onClick={() => setI(i + 1)}>
              Next page
            </button>
          ) : (
            <button className="btn primary" onClick={onClose}>
              Done
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}
