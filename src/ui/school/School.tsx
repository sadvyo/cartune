import { useState } from 'react';
import { useStore } from '../../state/store';
import { MODULES, SCHOOL_ORDER, missionById } from '../../content/missions';
import { BOOKS } from '../../content/handbook';
import { LEVELS, type Level } from '../../content/quizzes';
import { PLUG_PAGES } from '../../content/plugs';
import { examMission, todayKey } from '../../content/exam';
import { CARS } from '../../sim/cars';
import { Stars } from '../common';

type Tab = 'lessons' | 'cert' | 'handbook' | 'turbos' | 'nitrous' | 'plugs';

export function levelStatus(level: Level, progress: Record<string, { done: boolean }>, quiz: Record<string, { passed: boolean }>, exams: Record<string, boolean>) {
  const missionsDone = level.missions.filter((m) => progress[m]?.done).length;
  const quizOk = !!quiz[level.id]?.passed;
  const examOk = !level.exam || Object.values(exams).some(Boolean);
  return { missionsDone, quizOk, examOk, complete: missionsDone === level.missions.length && quizOk && examOk };
}

export function School() {
  const [tab, setTab] = useState<Tab>('lessons');
  const progress = useStore((s) => s.progress);
  const quiz = useStore((s) => s.quiz);
  const exams = useStore((s) => s.exams);
  const done = SCHOOL_ORDER.filter((id) => progress[id]?.done).length;
  const certs = LEVELS.filter((l) => levelStatus(l, progress, quiz, exams).complete).length;
  const books = BOOKS.map((b) => ({ id: b.id as Tab, title: b.title, n: b.pages.length }));
  return (
    <div className="school">
      <h1 className="page-title">Tuning school</h1>
      <div className="school-tabs">
        <div className="tabs big" role="tablist">
          <button role="tab" aria-selected={tab === 'lessons'} className={tab === 'lessons' ? 'on' : ''} onClick={() => setTab('lessons')}>
            Lessons <small>{done}/{SCHOOL_ORDER.length}</small>
          </button>
          <button role="tab" aria-selected={tab === 'cert'} className={tab === 'cert' ? 'on' : ''} onClick={() => setTab('cert')}>
            Certification <small>{certs}/3</small>
          </button>
        </div>
        <div className="tabs" role="tablist">
          {books.map((b) => (
            <button key={b.id} role="tab" aria-selected={tab === b.id} className={tab === b.id ? 'on' : ''} onClick={() => setTab(b.id)}>
              {b.title} <small>{b.n} pages</small>
            </button>
          ))}
          <button role="tab" aria-selected={tab === 'plugs'} className={tab === 'plugs' ? 'on' : ''} onClick={() => setTab('plugs')}>
            Spark plugs <small>7 in 3D</small>
          </button>
        </div>
      </div>
      {tab === 'lessons' && <Lessons />}
      {tab === 'cert' && <Certification />}
      {(tab === 'handbook' || tab === 'turbos' || tab === 'nitrous') && <BookPages book={tab} />}
      {tab === 'plugs' && <Plugs />}
    </div>
  );
}

function Lessons() {
  const progress = useStore((s) => s.progress);
  const { loadMission } = useStore.getState();
  return (
    <div className="modules">
      {MODULES.map((mod) => {
        const ms = SCHOOL_ORDER.map((id) => missionById(id)!).filter((m) => m.module === mod);
        if (!ms.length) return null;
        return (
          <section key={mod} className="module">
            <h2 className="module-title">{mod}</h2>
            <ol className="lesson-list">
              {ms.map((m) => {
                const p = progress[m.id];
                return (
                  <li key={m.id}>
                    <button className={p?.done ? 'lesson done' : 'lesson'} onClick={() => loadMission(m.id)}>
                      <span className="lesson-car">{CARS[m.car].name}</span>
                      <b>{m.title}</b>
                      <span className="lesson-blurb">{m.blurb}</span>
                      <span className="lesson-meta">
                        <span className="kind">{m.kind === 'lesson' ? `${m.steps?.length ?? 0} steps` : m.kind === 'customer' ? 'Customer car' : 'Stage · 3 stars'}</span>
                        <Stars n={p?.stars ?? 0} />
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </section>
        );
      })}
    </div>
  );
}

function Certification() {
  const progress = useStore((s) => s.progress);
  const quiz = useStore((s) => s.quiz);
  const exams = useStore((s) => s.exams);
  const { openOverlay, loadMission } = useStore.getState();
  const exam = examMission();
  const passedToday = !!exams[todayKey()];
  return (
    <div className="cert">
      <div className="levels">
        {LEVELS.map((l, i) => {
          const st = levelStatus(l, progress, quiz, exams);
          return (
            <section key={l.id} className={st.complete ? 'level done' : 'level'}>
              <div className="level-head">
                <span className="level-badge" aria-hidden="true">
                  {i + 1}
                </span>
                <div>
                  <h2>{l.name}</h2>
                  <p className="muted">{l.blurb}</p>
                </div>
              </div>
              <ul className="reqs">
                {l.missions.map((id) => {
                  const m = missionById(id)!;
                  return (
                    <li key={id} className={progress[id]?.done ? 'ok' : ''}>
                      <button className="link" onClick={() => loadMission(id)}>
                        {m.title}
                      </button>{' '}
                      <span className="muted">({CARS[m.car].name})</span>
                    </li>
                  );
                })}
                <li className={st.quizOk ? 'ok' : ''}>
                  <button className="link" onClick={() => openOverlay({ kind: 'quiz', level: l.id })}>
                    {l.name} quiz
                  </button>{' '}
                  <span className="muted">{quiz[l.id] ? `best ${quiz[l.id].best}/${l.quiz.length}` : '8 questions, pass at 80%'}</span>
                </li>
                {l.exam && (
                  <li className={st.examOk ? 'ok' : ''}>
                    <button className="link" onClick={() => loadMission('exam')}>
                      The practical exam
                    </button>{' '}
                    <span className="muted">fix a broken map</span>
                  </li>
                )}
              </ul>
              <div className="level-foot">
                <span className="muted">
                  {st.missionsDone}/{l.missions.length} jobs · quiz {st.quizOk ? 'passed' : 'to do'}
                  {l.exam ? ` · exam ${st.examOk ? 'passed' : 'to do'}` : ''}
                </span>
                <button className="btn primary" disabled={!st.complete} onClick={() => openOverlay({ kind: 'cert', level: l.id })}>
                  {st.complete ? 'Get the certificate' : 'Certificate locked'}
                </button>
              </div>
            </section>
          );
        })}
      </div>
      <section className="broken">
        <h2>Today's broken map</h2>
        <p>{exam.blurb}</p>
        <p className="muted">{exam.intro}</p>
        <div className="broken-foot">
          <span className={passedToday ? 'badge safe' : 'badge'}>
            <i aria-hidden="true" />
            {passedToday ? 'Fixed today' : 'Not fixed yet'}
          </span>
          <button className="btn primary" onClick={() => loadMission('exam')}>
            Fix today's map
          </button>
        </div>
      </section>
    </div>
  );
}

function BookPages({ book }: { book: string }) {
  const b = BOOKS.find((x) => x.id === book)!;
  const { openOverlay } = useStore.getState();
  return (
    <div className="book">
      <p className="muted">{b.blurb}</p>
      <ol className="pages">
        {b.pages.map((p, i) => (
          <li key={p.id}>
            <button className="page-card" onClick={() => openOverlay({ kind: 'book', book: b.id, page: i })}>
              <span className="page-n">Page {i + 1}</span>
              <b>{p.title}</b>
              <span>{p.summary}</span>
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}

function Plugs() {
  const { openOverlay } = useStore.getState();
  return (
    <div className="book">
      <p className="muted">Seven conditions and what each one means. Open one to turn it in 3D, switch between the firing end and the whole plug, and see how the strap reads timing.</p>
      <ol className="pages">
        {PLUG_PAGES.map((p, i) => (
          <li key={p.id}>
            <button className="page-card" onClick={() => openOverlay({ kind: 'plug', condition: p.id, fromPull: false })}>
              <span className="page-n">Page {i + 1}</span>
              <b>{p.title}</b>
              <span>{p.fix}</span>
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}
