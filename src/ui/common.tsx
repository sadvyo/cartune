import { useEffect, useRef, type ReactNode } from 'react';
import { parseRich } from '../content/glossary';

export function Rich({ text, terms = true }: { text: string; terms?: boolean }) {
  const pieces = parseRich(text);
  return (
    <>
      {pieces.map((p, i) =>
        p.t === 'bold' ? (
          <strong key={i}>{p.v}</strong>
        ) : p.t === 'term' && terms ? (
          <span key={i} className="term" tabIndex={0}>
            {p.v}
            <span className="term-tip" role="tooltip">
              {p.def}
            </span>
          </span>
        ) : (
          <span key={i}>{p.v}</span>
        ),
      )}
    </>
  );
}

export function Stars({ n, of = 3, size = 14 }: { n: number; of?: number; size?: number }) {
  return (
    <span className="stars" aria-label={`${n} of ${of} stars`} style={{ fontSize: size }}>
      {Array.from({ length: of }, (_, i) => (
        <span key={i} className={i < n ? 'star on' : 'star'}>
          ★
        </span>
      ))}
    </span>
  );
}

export function Modal({ onClose, children, wide, label }: { onClose: () => void; children: ReactNode; wide?: boolean; label: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    ref.current?.focus();
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={wide ? 'modal wide' : 'modal'} role="dialog" aria-modal="true" aria-label={label} tabIndex={-1} ref={ref}>
        <button className="modal-x" onClick={onClose} aria-label="Close">
          ×
        </button>
        {children}
      </div>
    </div>
  );
}

export function Seg<T extends string | number>({
  value,
  options,
  onChange,
  small,
  label,
}: {
  value: T;
  options: { v: T; label: ReactNode; disabled?: boolean }[];
  onChange: (v: T) => void;
  small?: boolean;
  label?: string;
}) {
  return (
    <div className={small ? 'seg small' : 'seg'} role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={String(o.v)}
          role="radio"
          aria-checked={o.v === value}
          className={o.v === value ? 'on' : ''}
          disabled={o.disabled}
          onClick={() => onChange(o.v)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** requestAnimationFrame loop that stops when the component unmounts. */
export function useFrame(cb: (dt: number) => void) {
  const ref = useRef(cb);
  ref.current = cb;
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    const loop = (t: number) => {
      const dt = Math.min(0.1, (t - last) / 1000);
      last = t;
      ref.current(dt);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);
}

export const prefersReducedMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
