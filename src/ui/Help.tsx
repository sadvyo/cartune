import { Modal } from './common';
import { useStore } from '../state/store';

export function HelpOverlay({ onClose }: { onClose: () => void }) {
  return (
    <Modal onClose={onClose} label="How CarTune works">
      <div className="reader">
        <h2 className="reader-title">How CarTune works</h2>
        <p>
          You are the tuner. Each car sits on a dyno. Pick a job in the <b>Garage</b>, make a baseline pull, then change the ECU maps on the right and pull again.
        </p>
        <ol className="help-list">
          <li>
            <b>Run pull</b> sweeps the engine through its rev range at the pedal you choose. <b>Hold</b> keeps it at one rpm so you can watch it settle.
          </li>
          <li>
            In a map, <b>drag across the table</b> to select cells, then use − and + (one step), −% and +%, or type a value and press Set. Undo works per map.
          </li>
          <li>
            The <b>coach</b> reads every pull and tells you the next move, which map it is in and how many taps. Stages are scored out of 100 with up to three stars.
          </li>
          <li>
            <b>Why it happened</b> explains anything that went wrong in plain words, and links to the map that caused it.
          </li>
          <li>
            The <b>Parts &amp; shop</b> tab has hardware, fuel, diagnostics (smoke test, wideband check, spark plugs) and the nitrous kit.
          </li>
          <li>
            The <b>School</b> has the lesson list, the Handbook, Turbo and Nitrous books, the spark plug reader and the certificates.
          </li>
        </ol>
        <p className="muted">
          Every car, engine and number in CarTune is made up for training. The physics are simplified so cause and effect are easy to see. Nothing here is advice for tuning a real car.
        </p>
        <div className="reader-nav">
          <button
            className="link"
            onClick={() => {
              if (confirm('Clear all stars, quiz results and saved tunes on this device?')) useStore.getState().resetProgress();
            }}
          >
            Clear my progress
          </button>
          <button className="btn primary" onClick={onClose}>
            Got it
          </button>
        </div>
      </div>
    </Modal>
  );
}
