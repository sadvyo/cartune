import { useStore } from '../../state/store';
import { Stars } from '../common';
import { DynoBay } from './DynoBay';
import { Gauges, LiveStrip, PowerBlock, StatsRow } from './Instruments';
import { Graph } from './Graph';
import { ChainCard, Controls, ResultCard } from './Panels';
import { MapsPanel } from '../maps/MapsPanel';

export function DynoPage() {
  const car = useStore((s) => s.car);
  const mission = useStore((s) => s.mission);
  const stars = useStore((s) => s.progress[s.missionId]?.stars ?? 0);
  const { setView, loadMission, openOverlay } = useStore.getState();
  return (
    <div className="dyno-page">
      <div className="col col-left">
        <DynoBay />
        <LiveStrip />
        <header className="job">
          <div className="job-top">
            <span className="job-car">
              {car.name} <span className="tag">{car.badge}</span>
            </span>
            {mission.kind !== 'free' && <Stars n={stars} size={16} />}
          </div>
          <h1 className="job-title">{mission.title}</h1>
          <p className="job-blurb">{mission.blurb}</p>
          <div className="job-actions">
            <button className="link" onClick={() => setView('garage')}>
              Change job
            </button>
            <button
              className="link"
              onClick={() =>
                openOverlay({
                  kind: 'confirm',
                  title: 'Start this job over?',
                  body: 'The maps, parts, engine and lesson steps go back to how this job starts. Your stars stay.',
                  ok: 'Start over',
                  run: () => loadMission(mission.id, true),
                })
              }
            >
              Start over
            </button>
          </div>
        </header>
        <PowerBlock />
        <div className="only-mobile">
          <ResultCard />
        </div>
        <Gauges />
        <StatsRow />
        <Graph />
        <ChainCard />
        <Controls />
      </div>
      <div className="col col-right">
        <div className="only-desktop">
          <ResultCard />
        </div>
        <MapsPanel />
      </div>
    </div>
  );
}
