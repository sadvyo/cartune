import { useEffect, useMemo, useRef, useState } from 'react';
import { CAR_ORDER, CARS, type Car } from '../../sim/cars';
import { missionsForCar } from '../../content/missions';
import { useStore } from '../../state/store';
import { Stars } from '../common';
import { Px, drawWheel, renderBody, BODIES } from '../dyno/pixel';

function CarSprite({ car, scale = 3 }: { car: Car; scale?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const p = new Px(124, 40);
    p.rect(0, 37, 124, 1, [60, 66, 74]);
    p.blit(renderBody(car.body, car.paint), 2, 1);
    drawWheel(p, 26, 29, 0.4, BODIES[car.body].rim);
    drawWheel(p, 94, 29, 1.1, BODIES[car.body].rim);
    const s = document.createElement('canvas');
    s.width = 124;
    s.height = 40;
    s.getContext('2d')!.putImageData(p.img, 0, 0);
    c.width = 124 * scale;
    c.height = 40 * scale;
    const ctx = c.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(s, 0, 0, c.width, c.height);
  }, [car, scale]);
  return <canvas ref={ref} className="sprite" role="img" aria-label={car.name} />;
}

const KIND: Record<string, string> = { lesson: 'Lesson', stage: 'Stage', customer: 'Customer car', free: 'Free play', exam: 'Exam' };

export function Garage() {
  const missionId = useStore((s) => s.missionId);
  const progress = useStore((s) => s.progress);
  const current = useStore((s) => s.car.id);
  const [idx, setIdx] = useState(() => Math.max(0, CAR_ORDER.indexOf(current)));
  const car = CARS[CAR_ORDER[idx]];
  const missions = useMemo(() => missionsForCar(car.id), [car.id]);
  const scored = missions.filter((m) => m.kind !== 'free');
  const got = scored.reduce((a, m) => a + (progress[m.id]?.stars ?? 0), 0);
  const totalAll = CAR_ORDER.reduce((a, id) => a + missionsForCar(id).filter((m) => m.kind !== 'free').length * 3, 0);
  const gotAll = Object.entries(progress).reduce((a, [, p]) => a + p.stars, 0);
  const { loadMission } = useStore.getState();
  return (
    <div className="garage">
      <div className="garage-head">
        <h1 className="page-title">Garage</h1>
        <span className="muted">
          {gotAll} / {totalAll} stars
        </span>
      </div>
      <div className="car-strip" role="tablist" aria-label="Cars">
        {CAR_ORDER.map((id, i) => {
          const c = CARS[id];
          const ms = missionsForCar(id).filter((m) => m.kind !== 'free');
          const s = ms.reduce((a, m) => a + (progress[m.id]?.stars ?? 0), 0);
          return (
            <button key={id} role="tab" aria-selected={i === idx} className={i === idx ? 'car-thumb on' : 'car-thumb'} onClick={() => setIdx(i)}>
              <CarSprite car={c} scale={1} />
              <span>
                ★ {s}/{ms.length * 3}
              </span>
            </button>
          );
        })}
      </div>
      <div className="car-card">
        <div className="car-stage">
          <button className="car-nav" onClick={() => setIdx((idx + CAR_ORDER.length - 1) % CAR_ORDER.length)} aria-label="Previous car">
            ‹
          </button>
          <CarSprite car={car} scale={4} />
          <button className="car-nav" onClick={() => setIdx((idx + 1) % CAR_ORDER.length)} aria-label="Next car">
            ›
          </button>
          <span className="tag car-tag">{car.badge}</span>
        </div>
        <div className="car-info">
          <div>
            <h2 className="car-name">
              <span className="origin">{car.origin}</span> {car.name}
            </h2>
            <p className="muted">{car.engine}</p>
          </div>
          <span className="car-stars">
            ★ {got}/{scored.length * 3}
          </span>
        </div>
        <p className="car-blurb">{car.blurb}</p>
        <ol className="jobs">
          {missions.map((m) => {
            const p = progress[m.id];
            const active = m.id === missionId;
            return (
              <li key={m.id}>
                <button className={active ? 'job-row on' : 'job-row'} onClick={() => loadMission(m.id)}>
                  <span className="job-num">{m.kind === 'free' ? '∞' : m.num}</span>
                  <span className="job-txt">
                    <b>
                      {active && <span className="arrow">▸ </span>}
                      {m.title}
                    </b>
                    <span>{m.blurb}</span>
                  </span>
                  <span className="job-meta">
                    <span className="kind">{KIND[m.kind]}</span>
                    {m.kind !== 'free' && <Stars n={p?.stars ?? 0} />}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}

export { CarSprite };
