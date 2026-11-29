import { useMemo, useState } from 'react';
import { LEVELS } from '../../content/quizzes';
import { useStore } from '../../state/store';
import { Modal } from '../common';

export function QuizOverlay({ level, onClose }: { level: string; onClose: () => void }) {
  const l = LEVELS.find((x) => x.id === level)!;
  const order = useMemo(() => l.quiz.map((_, i) => i).sort(() => Math.random() - 0.5), [l]);
  const [i, setI] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [score, setScore] = useState(0);
  const [done, setDone] = useState(false);
  const q = l.quiz[order[i]];
  const pass = Math.ceil(l.quiz.length * 0.8);

  const choose = (k: number) => {
    if (picked !== null) return;
    setPicked(k);
    if (k === q.answer) setScore((s) => s + 1);
  };
  const next = () => {
    if (i + 1 >= l.quiz.length) {
      setDone(true);
      useStore.getState().quizDone(l.id, score, l.quiz.length);
      return;
    }
    setI(i + 1);
    setPicked(null);
  };
  return (
    <Modal onClose={onClose} label={`${l.name} quiz`}>
      <div className="quiz">
        <div className="reader-head">
          <span className="muted">
            {l.name} quiz · {done ? 'result' : `question ${i + 1} of ${l.quiz.length}`}
          </span>
          <span className="muted">Pass mark {pass}/{l.quiz.length}</span>
        </div>
        {done ? (
          <div className="quiz-done">
            <p className="quiz-score">
              {score}/{l.quiz.length}
            </p>
            <p>{score >= pass ? 'Passed. That part of the certificate is ticked off.' : `Not this time: you need ${pass}. The Handbook pages cover every question.`}</p>
            <button className="btn primary" onClick={onClose}>
              Close
            </button>
          </div>
        ) : (
          <>
            <h2 className="reader-title">{q.q}</h2>
            <div className="q-options">
              {q.options.map((o, k) => (
                <button key={k} className={picked === null ? 'q-opt' : k === q.answer ? 'q-opt right' : picked === k ? 'q-opt wrong' : 'q-opt dim'} onClick={() => choose(k)}>
                  {o}
                </button>
              ))}
            </div>
            {picked !== null && (
              <div className={picked === q.answer ? 'q-why right' : 'q-why wrong'}>
                <b>{picked === q.answer ? 'Right.' : 'Not quite.'}</b> {q.why}
                <button className="btn small primary" onClick={next}>
                  {i + 1 >= l.quiz.length ? 'See the result' : 'Next question'}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
