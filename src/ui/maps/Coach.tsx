import { useState } from 'react';
import { useStore } from '../../state/store';
import { cellCount } from '../../sim/analysis';
import { mapDef } from '../../sim/cars';
import { Rich } from '../common';

export function Coach() {
  const mission = useStore((s) => s.mission);
  const coach = useStore((s) => s.coach);
  const open = useStore((s) => s.coachOpen);
  const verdict = useStore((s) => s.verdict);
  const panel = useStore((s) => s.panel);
  const car = useStore((s) => s.car);
  const pulls = useStore((s) => s.pulls);
  const { setCoachOpen, answer, nextStep, followAdvice, setPanel, setGraphTab } = useStore.getState();
  const [hint, setHint] = useState(true);
  const [route, setRoute] = useState(false);
  const steps = mission.steps;
  const def = panel !== 'shop' ? mapDef(car, panel) : undefined;

  return (
    <div className={open ? 'coach open' : 'coach'}>
      <button className="coach-head" onClick={() => setCoachOpen(!open)} aria-expanded={open}>
        <span>
          <b>Your tuning coach</b>
          <small>{steps ? `${mission.title}: step by step` : 'What to change next, step by step'}</small>
        </span>
        <span className="chev" aria-hidden="true" />
      </button>
      {open && (
        <div className="coach-body">
          {steps ? (
            <ol className="steps">
              {steps.map((st, i) => {
                const done = i < coach.stepIdx || coach.complete;
                const cur = i === coach.stepIdx && !coach.complete;
                const picked = coach.answers[st.id];
                return (
                  <li key={st.id} className={done ? 'done' : cur ? 'cur' : ''}>
                    <span className="step-n" aria-hidden="true">
                      {done ? '✓' : i + 1}
                    </span>
                    <div className="step-body">
                      {cur || done ? (
                        <p>
                          <Rich text={st.text} />
                        </p>
                      ) : (
                        <p className="muted">Step {i + 1}</p>
                      )}
                      {cur && st.tip && <p className="step-tip">{st.tip}</p>}
                      {cur && st.open && (
                        <div className="step-actions">
                          {st.open.map && (
                            <button className="btn small" onClick={() => setPanel(st.open!.map!)}>
                              Open {mapDef(car, st.open.map)?.name}
                            </button>
                          )}
                          {st.open.shop && (
                            <button className="btn small" onClick={() => followAdvice({ kind: 'shop', text: '', shop: st.open!.shop })}>
                              Open the Shop
                            </button>
                          )}
                          {st.open.tab && (
                            <button className="btn small" onClick={() => setGraphTab(st.open!.tab!)}>
                              Show the {st.open.tab === 'log' ? 'log' : 'dyno sheet'}
                            </button>
                          )}
                        </div>
                      )}
                      {cur && st.question && (
                        <div className="question">
                          <p className="q-prompt">{st.question.prompt}</p>
                          <div className="q-options">
                            {st.question.options.map((o, k) => {
                              const chosen = picked === k;
                              return (
                                <button
                                  key={k}
                                  className={chosen ? (o.correct ? 'q-opt right' : 'q-opt wrong') : 'q-opt'}
                                  onClick={() => answer(k)}
                                  aria-pressed={chosen}
                                >
                                  {o.text}
                                </button>
                              );
                            })}
                          </div>
                          {picked !== undefined && (
                            <div className={st.question.options[picked].correct ? 'q-why right' : 'q-why wrong'}>
                              <b>{st.question.options[picked].correct ? 'Right.' : 'Not quite.'}</b> {st.question.options[picked].why.replace(/^Right\.\s*/, '')}
                              {st.question.options[picked].correct && (
                                <button className="btn small primary" onClick={nextStep}>
                                  Continue
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </li>
                );
              })}
              {coach.complete && <li className="done all">Lesson complete. Pick the next job in the Garage, or keep tuning here.</li>}
            </ol>
          ) : (
            <div className="next">
              <p className="next-label">Do this next</p>
              {!verdict || !pulls.length ? (
                <p>
                  <Rich text={`${mission.intro} Make a baseline pull first: press **RUN PULL**.`} />
                </p>
              ) : (
                <>
                  <p>
                    <Rich text={verdict.advice.text} />
                  </p>
                  {verdict.advice.map && verdict.advice.map !== panel && hint && (
                    <div className="hint">
                      <p className="hint-label">Hint · not this map</p>
                      <p className="muted">This move is somewhere else:</p>
                      <div className="hint-row">
                        <button className="btn primary" onClick={() => followAdvice(verdict.advice)}>
                          Open {mapDef(car, verdict.advice.map)?.name}
                          {verdict.advice.select ? ` · ${cellCount(verdict.advice.select, car, verdict.advice.map)} cells` : ''}
                        </button>
                        <button className="link" onClick={() => setHint(false)}>
                          Hide hint
                        </button>
                      </div>
                    </div>
                  )}
                  {verdict.advice.map && verdict.advice.map === panel && verdict.advice.select && (
                    <button className="btn small" onClick={() => followAdvice(verdict.advice)}>
                      Select those cells again
                    </button>
                  )}
                  {(verdict.advice.shop || verdict.advice.rebuild) && (
                    <button className="btn primary" onClick={() => followAdvice(verdict.advice)}>
                      {verdict.advice.button ?? 'Open the Shop'}
                    </button>
                  )}
                </>
              )}
              {def && (
                <>
                  <button className="disclose" onClick={() => setRoute(!route)} aria-expanded={route}>
                    The usual route for this map
                  </button>
                  {route && (
                    <p className="muted">
                      <Rich text={def.route} />
                    </p>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
