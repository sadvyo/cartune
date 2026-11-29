import { useLive, useStore, type View } from '../state/store';
import { engineAudio } from '../audio/engineSound';

export function Logo() {
  return (
    <span className="logo" aria-label="CarTune">
      <svg viewBox="0 0 40 28" width="34" height="24" aria-hidden="true">
        <path d="M4 24a16 16 0 1 1 32 0" fill="none" stroke="var(--line-2)" strokeWidth="4" strokeLinecap="round" />
        <path d="M4 24A16 16 0 0 1 28.5 10.5" fill="none" stroke="var(--hazard)" strokeWidth="4" strokeLinecap="round" />
        <path d="M20 24 30 12" stroke="var(--text)" strokeWidth="3" strokeLinecap="round" />
        <circle cx="20" cy="24" r="3" fill="var(--text)" />
      </svg>
      <span className="logo-word">
        Car<b>Tune</b>
      </span>
    </span>
  );
}

export function PullButton({ big }: { big?: boolean }) {
  const state = useLive((s) => s.state);
  const health = useStore((s) => s.health);
  const failed = useLive((s) => (s.sample ? s.sample.health <= 0 : false)) || health <= 0;
  const { runPull, lift, rebuild } = useStore.getState();
  const cls = big ? 'pull-btn big' : 'pull-btn';
  if (failed && state !== 'pull' && state !== 'coast')
    return (
      <button className={cls + ' rebuild'} onClick={rebuild}>
        Rebuild engine
      </button>
    );
  if (state === 'pull')
    return (
      <button className={cls + ' lift'} onClick={lift}>
        Lift
      </button>
    );
  if (state === 'coast')
    return (
      <button className={cls + ' coast'} disabled>
        Coming down
      </button>
    );
  if (state === 'hold')
    return (
      <button className={cls + ' lift'} onClick={lift}>
        Stop hold
      </button>
    );
  return (
    <button
      className={cls}
      onClick={() => {
        engineAudio.ensure();
        runPull();
      }}
    >
      <span className="pull-tri" aria-hidden="true">
        ▶
      </span>
      Run pull
    </button>
  );
}

const NAV: { v: View; label: string }[] = [
  { v: 'dyno', label: 'Dyno' },
  { v: 'garage', label: 'Garage' },
  { v: 'school', label: 'School' },
];

export function TopBar() {
  const view = useStore((s) => s.view);
  const settings = useStore((s) => s.settings);
  const { setView, setSetting, openOverlay } = useStore.getState();
  return (
    <header className="topbar">
      <div className="topbar-in">
        <button className="brand" onClick={() => setView('garage')}>
          <Logo />
          <span className="brand-sub">Remap simulator</span>
        </button>
        <nav className="nav" aria-label="Main">
          {NAV.map((n) => (
            <button key={n.v} className={view === n.v ? 'nav-btn on' : 'nav-btn'} onClick={() => setView(n.v)} aria-current={view === n.v ? 'page' : undefined}>
              {n.label}
            </button>
          ))}
        </nav>
        <div className="topbar-pull">{view === 'dyno' && <PullButton />}</div>
        <div className="topbar-tools">
          <button
            className="tool"
            onClick={() => setSetting('units', settings.units === 'metric' ? 'imperial' : 'metric')}
            title="Switch units"
            aria-label={`Units: ${settings.units}. Switch.`}
          >
            {settings.units === 'metric' ? 'Nm · bar · °C' : 'lb-ft · psi · °F'}
          </button>
          <button
            className={settings.sound ? 'tool icon' : 'tool icon off'}
            onClick={() => setSetting('sound', !settings.sound)}
            aria-label={settings.sound ? 'Mute engine sound' : 'Turn engine sound on'}
            title={settings.sound ? 'Sound on' : 'Sound off'}
          >
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
              <path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor" />
              {settings.sound ? (
                <path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
              ) : (
                <path d="M16 9l5 6M21 9l-5 6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
              )}
            </svg>
          </button>
          <button className="tool icon" onClick={() => openOverlay({ kind: 'help' })} aria-label="How CarTune works" title="How it works">
            ?
          </button>
          <span className="sim-tag" title="Every car, engine and number here is made up for training.">
            Training sim · fictional cars
          </span>
        </div>
      </div>
    </header>
  );
}

export function BottomNav() {
  const view = useStore((s) => s.view);
  const setView = useStore.getState().setView;
  return (
    <nav className="bottomnav" aria-label="Main">
      {NAV.map((n) => (
        <button key={n.v} className={view === n.v ? 'on' : ''} onClick={() => setView(n.v)}>
          <span className="bn-ico" aria-hidden="true">
            {n.v === 'dyno' ? '◔' : n.v === 'garage' ? '▭' : '✎'}
          </span>
          {n.label}
        </button>
      ))}
    </nav>
  );
}
