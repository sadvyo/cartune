import { useEffect, lazy, Suspense } from 'react';
import { getSession, useLive, useStore } from '../state/store';
import { engineAudio } from '../audio/engineSound';
import { useFrame } from './common';
import { TopBar, BottomNav } from './TopBar';
import { DynoPage } from './dyno/DynoPage';
import { Garage } from './garage/Garage';
import { School } from './school/School';
import { BookOverlay } from './school/Handbook';
import { QuizOverlay } from './school/Quiz';
import { CertOverlay } from './school/Certificate';
import { HelpOverlay, ConfirmOverlay } from './Help';

const PlugViewer = lazy(() => import('./plugs/PlugViewer'));

function useDynoLoop() {
  const sound = useStore((s) => s.settings.sound);
  const car = useStore((s) => s.car);
  useEffect(() => engineAudio.setEnabled(sound), [sound]);
  useEffect(() => {
    engineAudio.setCar(car.diesel?.cyl ?? car.petrol?.cyl ?? 4, car.kind === 'diesel', car.kind === 'diesel' || !!car.petrol?.turbo);
  }, [car]);
  useFrame((dt) => {
    const sess = getSession();
    const s = sess.tick(dt);
    const live = useLive.getState();
    useLive.setState({ sample: s, state: sess.state, frame: live.frame + 1 });
    engineAudio.update(s, sess.state, dt);
  });
}

export function App() {
  useDynoLoop();
  const view = useStore((s) => s.view);
  const overlay = useStore((s) => s.overlay);
  const toast = useStore((s) => s.toast);
  const close = () => useStore.getState().openOverlay(null);

  useEffect(() => {
    const unlock = () => engineAudio.ensure();
    window.addEventListener('pointerdown', unlock, { once: true });
    return () => window.removeEventListener('pointerdown', unlock);
  }, []);

  return (
    <div className="app">
      <TopBar />
      <main className="main">
        {view === 'dyno' && <DynoPage />}
        {view === 'garage' && <Garage />}
        {view === 'school' && <School />}
      </main>
      <BottomNav />
      {overlay?.kind === 'plug' && (
        <Suspense fallback={<div className="modal-back" />}>
          <PlugViewer condition={overlay.condition} fromPull={overlay.fromPull} onClose={close} />
        </Suspense>
      )}
      {overlay?.kind === 'book' && <BookOverlay book={overlay.book} page={overlay.page} onClose={close} />}
      {overlay?.kind === 'quiz' && <QuizOverlay level={overlay.level} onClose={close} />}
      {overlay?.kind === 'cert' && <CertOverlay level={overlay.level} onClose={close} />}
      {overlay?.kind === 'help' && <HelpOverlay onClose={close} />}
      {overlay?.kind === 'confirm' && <ConfirmOverlay title={overlay.title} body={overlay.body} ok={overlay.ok} run={overlay.run} onClose={close} />}
      {toast && (
        <div className="toast" role="status" key={toast.id}>
          {toast.text}
        </div>
      )}
    </div>
  );
}
