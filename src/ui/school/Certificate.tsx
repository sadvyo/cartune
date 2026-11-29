import { useEffect, useRef, useState } from 'react';
import { LEVELS } from '../../content/quizzes';
import { useStore } from '../../state/store';
import { Modal } from '../common';

function draw(c: HTMLCanvasElement, levelName: string, name: string, date: string) {
  const w = 1600;
  const h = 1100;
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  g.fillStyle = '#0c1216';
  g.fillRect(0, 0, w, h);
  // dyno-sheet grid
  g.strokeStyle = 'rgba(58,209,240,0.07)';
  g.lineWidth = 1;
  for (let x = 0; x < w; x += 40) {
    g.beginPath();
    g.moveTo(x + 0.5, 0);
    g.lineTo(x + 0.5, h);
    g.stroke();
  }
  for (let y = 0; y < h; y += 40) {
    g.beginPath();
    g.moveTo(0, y + 0.5);
    g.lineTo(w, y + 0.5);
    g.stroke();
  }
  // hazard bands
  for (const y of [0, h - 26]) for (let x = -40; x < w + 40; x += 40) {
    g.fillStyle = '#ffcc33';
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + 20, y);
    g.lineTo(x + 46, y + 26);
    g.lineTo(x + 26, y + 26);
    g.closePath();
    g.fill();
  }
  // a power curve across the sheet
  g.strokeStyle = 'rgba(255,204,51,0.35)';
  g.lineWidth = 6;
  g.beginPath();
  g.moveTo(120, 900);
  g.bezierCurveTo(500, 820, 1000, 420, 1480, 360);
  g.stroke();
  g.textAlign = 'center';
  g.fillStyle = '#9fb0bb';
  g.font = '600 34px "Barlow", sans-serif';
  g.fillText('CarTune tuning school certifies that', w / 2, 260);
  g.fillStyle = '#e6edf1';
  g.font = 'italic 800 120px "Barlow Condensed", sans-serif';
  g.fillText(name || 'Your name', w / 2, 420);
  g.fillStyle = '#9fb0bb';
  g.font = '600 34px "Barlow", sans-serif';
  g.fillText('has completed every job, quiz and exam for', w / 2, 510);
  g.fillStyle = '#ffcc33';
  g.font = 'italic 800 140px "Barlow Condensed", sans-serif';
  g.fillText(levelName.toUpperCase(), w / 2, 670);
  g.fillStyle = '#6b7f8c';
  g.font = '500 28px "Barlow", sans-serif';
  g.fillText(`${date} · CarTune remap simulator · training certificate, fictional cars`, w / 2, 980);
}

export function CertOverlay({ level, onClose }: { level: string; onClose: () => void }) {
  const l = LEVELS.find((x) => x.id === level)!;
  const saved = useStore((s) => s.certNames[level]);
  const [name, setName] = useState(saved ?? useStore.getState().settings.name ?? '');
  const ref = useRef<HTMLCanvasElement>(null);
  const [png, setPng] = useState('');
  const date = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  useEffect(() => {
    if (!ref.current) return;
    draw(ref.current, l.name, name, date);
    try {
      setPng(ref.current.toDataURL('image/png'));
    } catch {
      setPng('');
    }
  }, [name, l, date]);
  const download = () => {
    const c = ref.current;
    if (!c) return;
    useStore.getState().setCertName(level, name);
    useStore.getState().setSetting('name', name);
    const a = document.createElement('a');
    a.download = `cartune-${l.id}-certificate.png`;
    a.href = c.toDataURL('image/png');
    a.click();
  };
  return (
    <Modal onClose={onClose} label={`${l.name} certificate`} wide>
      <div className="certificate">
        <h2 className="reader-title">{l.name} certificate</h2>
        <label className="field">
          <span>Name on the certificate</span>
          <input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="Your name" />
        </label>
        <canvas ref={ref} className="cert-canvas" hidden={!!png} role="img" aria-label={`Certificate: ${name}, ${l.name}`} />
        {png && <img className="cert-canvas" src={png} alt={`Certificate: ${name}, ${l.name}`} />}
        <p className="muted small">If the download does not start, right-click or long-press the certificate and save the image.</p>
        <div className="reader-nav">
          <button className="btn" onClick={onClose}>
            Close
          </button>
          <button className="btn primary" onClick={download} disabled={!name.trim()}>
            Download PNG
          </button>
        </div>
      </div>
    </Modal>
  );
}
