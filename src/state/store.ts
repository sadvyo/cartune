import { create } from 'zustand';
import { CARS, mapDef, type Car } from '../sim/cars';
import { DynoSession, runPullInstant, type DynoState } from '../sim/runner';
import { describeChanges, judge, type Advice, type Selection, type Verdict } from '../sim/analysis';
import { applyEdit, veCorrection, type EditOp } from '../sim/tuneOps';
import type { CarId, ChannelId, Hardware, MapId, NitrousCfg, PullResult, Sample, Tune } from '../sim/types';
import { MISSIONS, missionById, type CoachEvent, type Mission, type ShopItem, type StepCtx } from '../content/missions';
import { examMission, todayKey } from '../content/exam';
import { plugCondition, type PlugCondition } from '../sim/plugs';
import type { Units } from './units';

export type View = 'dyno' | 'garage' | 'school';
export type Panel = MapId | 'shop';
export type Overlay =
  | null
  | { kind: 'plug'; condition: PlugCondition; fromPull: boolean }
  | { kind: 'book'; book: string; page: number }
  | { kind: 'quiz'; level: string }
  | { kind: 'cert'; level: string }
  | { kind: 'help' }
  | { kind: 'confirm'; title: string; body: string; ok: string; run: () => void };

export interface CoachState {
  stepIdx: number;
  since: string[];
  answers: Record<string, number>;
  wrong: number;
  complete: boolean;
}
export interface Progress {
  stars: number;
  best: number;
  done: boolean;
}
interface MissionSave {
  tune: Tune;
  hw: Hardware;
  health: number;
  coach: CoachState;
}
export interface Settings {
  units: Units;
  sound: boolean;
  safeHints: boolean;
  name: string;
}

const STORAGE = 'cartune-v1';
const freshCoach = (): CoachState => ({ stepIdx: 0, since: [], answers: {}, wrong: 0, complete: false });

// ------------------------------------------------------------------ persistence
interface Persisted {
  settings: Settings;
  progress: Record<string, Progress>;
  quiz: Record<string, { best: number; passed: boolean }>;
  exams: Record<string, boolean>;
  saves: Record<string, MissionSave>;
  lastMission: string;
  certNames: Record<string, string>;
}
function loadPersisted(): Partial<Persisted> {
  try {
    const raw = localStorage.getItem(STORAGE);
    return raw ? (JSON.parse(raw) as Partial<Persisted>) : {};
  } catch {
    return {};
  }
}
const persisted = loadPersisted();
let saves: Record<string, MissionSave> = persisted.saves ?? {};

// ------------------------------------------------------------------ session (lives outside React)
let session: DynoSession;
export const getSession = () => session;

const stockPulls = new Map<CarId, PullResult>();
export function stockPull(car: CarId): PullResult {
  let r = stockPulls.get(car);
  if (!r) {
    const c = CARS[car];
    r = runPullInstant(c, c.stockTune(), c.stockHardware());
    stockPulls.set(car, r);
  }
  return r;
}

export function resolveMission(id: string): Mission {
  if (id === 'exam') return examMission(todayKey());
  return missionById(id) ?? MISSIONS[0];
}
const saveKey = (id: string) => (id === 'exam' ? `exam-${todayKey()}` : id);

// ------------------------------------------------------------------ live telemetry store (60 fps)
export interface Live {
  sample: Sample;
  state: DynoState;
  frame: number;
  scrubSample: Sample | null;
}
export const useLive = create<Live>(() => ({
  sample: null as unknown as Sample,
  state: 'idle',
  frame: 0,
  scrubSample: null,
}));

// ------------------------------------------------------------------ main store
export interface Store {
  view: View;
  settings: Settings;
  missionId: string;
  mission: Mission;
  car: Car;
  tune: Tune;
  hw: Hardware;
  stockTune: Tune;
  undo: Partial<Record<MapId, number[][][]>>;
  panel: Panel;
  selection: Selection | null;
  mapView: 'table' | '3d';
  graphTab: 'dyno' | 'log';
  channels: ChannelId[];
  pedal: number;
  pulls: PullResult[];
  verdict: Verdict | null;
  changes: string[];
  delta: { hp: number; nm: number } | null;
  scrub: number | null;
  coach: CoachState;
  coachOpen: boolean;
  progress: Record<string, Progress>;
  quiz: Record<string, { best: number; passed: boolean }>;
  exams: Record<string, boolean>;
  certNames: Record<string, string>;
  overlay: Overlay;
  toast: { text: string; id: number } | null;
  health: number;

  setView: (v: View) => void;
  setSetting: <K extends keyof Settings>(k: K, v: Settings[K]) => void;
  loadMission: (id: string, fresh?: boolean) => void;
  setPanel: (p: Panel) => void;
  setSelection: (s: Selection | null) => void;
  setMapView: (v: 'table' | '3d') => void;
  edit: (op: EditOp) => void;
  undoMap: () => void;
  resetMap: () => void;
  resetAll: () => void;
  applyCorrection: () => void;
  setRevMode: (m: 'soft' | 'hard') => void;
  setNitrous: (n: Partial<NitrousCfg>) => void;
  shop: (item: ShopItem | 'rebuild', arg?: unknown) => void;
  setPedal: (p: number) => void;
  runPull: () => void;
  lift: () => void;
  hold: () => void;
  setHoldRpm: (rpm: number) => void;
  keyToggle: () => void;
  rebuild: () => void;
  setGraphTab: (t: 'dyno' | 'log') => void;
  toggleChannel: (c: ChannelId) => void;
  setScrub: (i: number | null) => void;
  coachEvent: (ev: CoachEvent) => void;
  answer: (option: number) => void;
  nextStep: () => void;
  setCoachOpen: (o: boolean) => void;
  followAdvice: (a: Advice) => void;
  openOverlay: (o: Overlay) => void;
  showToast: (t: string) => void;
  quizDone: (level: string, score: number, total: number) => void;
  setCertName: (level: string, name: string) => void;
  resetProgress: () => void;
}

const defaultChannels = (car: Car): ChannelId[] =>
  car.kind === 'diesel' ? ['rpm', 'boost', 'fuelMg', 'smoke', 'egt'] : ['rpm', 'boost', 'afr', 'afrTarget', 'kr', 'egt'];

let toastId = 1;
let saveTimer: number | undefined;

export const useStore = create<Store>((set, get) => {
  const persist = () => {
    window.clearTimeout(saveTimer);
    saveTimer = window.setTimeout(() => {
      const s = get();
      saves[saveKey(s.missionId)] = { tune: s.tune, hw: s.hw, health: session.sim.health, coach: s.coach };
      const data: Persisted = {
        settings: s.settings,
        progress: s.progress,
        quiz: s.quiz,
        exams: s.exams,
        saves,
        lastMission: s.missionId,
        certNames: s.certNames,
      };
      try {
        localStorage.setItem(STORAGE, JSON.stringify(data));
      } catch {
        /* storage full or blocked: progress just won't survive a reload */
      }
    }, 400);
  };

  const commitTune = (tune: Tune) => {
    session.setTune(tune);
    set({ tune });
    persist();
  };
  const commitHw = (hw: Hardware) => {
    session.setHardware(hw);
    set({ hw });
    persist();
  };

  const stepCtx = (): StepCtx => {
    const s = get();
    return { car: s.car, tune: s.tune, hw: s.hw, stock: stockPull(s.car.id), pulls: s.pulls, since: new Set(s.coach.since) };
  };

  const finishLesson = () => {
    const s = get();
    const stars = Math.max(1, 3 - Math.min(2, s.coach.wrong));
    const prev = s.progress[s.missionId];
    set({
      progress: { ...s.progress, [s.missionId]: { stars: Math.max(prev?.stars ?? 0, stars), best: Math.max(prev?.best ?? 0, 100), done: true } },
    });
    get().showToast(`Lesson complete: ${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}`);
  };

  function initMission(id: string, fresh = false) {
    const mission = resolveMission(id);
    const car = CARS[mission.car];
    const stockTune = car.stockTune();
    let tune = car.stockTune();
    let hw = car.stockHardware();
    mission.setup?.(tune, hw);
    let health = 100;
    let coach = freshCoach();
    const saved = !fresh ? saves[saveKey(mission.id)] : undefined;
    if (saved) {
      tune = saved.tune;
      hw = saved.hw;
      health = saved.health;
      coach = saved.coach ?? freshCoach();
    }
    session = new DynoSession(car, tune, hw, health);
    session.onPullDone = (r) => get().coachEvent({ type: 'pull', result: r, verdict: onPull(r) });
    if (health <= 0) session.sim.failed = true;
    useLive.setState({ sample: session.live, state: session.state, frame: 0, scrubSample: null });
    return { mission, car, tune, hw, stockTune, coach, health };
  }

  /** Judge a finished pull, work out what changed, update stars. */
  const onPull = (r: PullResult): Verdict => {
    const s = get();
    const goals = s.mission.goals ?? [];
    const ctx = { car: s.car, stock: stockPull(s.car.id), tune: s.tune, hw: s.hw };
    const verdict = judge(r, goals, ctx);
    if (!goals.length && !r.failed) {
      const c = verdict.causes.find((x) => x.severity !== 'info');
      verdict.advice = c
        ? { kind: 'fix', text: `Fix this first: ${c.title.toLowerCase()}. ${c.body}`, map: c.map, select: 'all', button: c.map ? `Open ${mapDef(s.car, c.map)?.name}` : undefined }
        : { kind: 'info', text: s.mission.steps ? '' : 'Clean pull. Change one thing at a time and pull again: the graph keeps your last pulls to compare.' };
    }
    const prevAdv = s.verdict?.advice;
    if (prevAdv?.goal && !r.failed && verdict.advice.kind !== 'done') {
      const g = goals.find((x) => x.id === prevAdv.goal);
      if (g && g.check(r, ctx) && verdict.advice.goal !== g.id) verdict.advice = { ...verdict.advice, text: 'Done. ' + verdict.advice.text };
    }
    const prev = s.pulls[s.pulls.length - 1];
    const changes = describeChanges(s.car, prev ? { tune: prev.tuneSnapshot, hw: prev.hardwareSnapshot } : null, {
      tune: r.tuneSnapshot,
      hw: r.hardwareSnapshot,
    });
    const delta = prev ? { hp: r.peakPower - prev.peakPower, nm: r.peakTorque - prev.peakTorque } : null;
    const progress = { ...s.progress };
    if (goals.length) {
      const p = progress[s.missionId] ?? { stars: 0, best: 0, done: false };
      progress[s.missionId] = {
        stars: Math.max(p.stars, verdict.stars),
        best: Math.max(p.best, verdict.score),
        done: p.done || verdict.stars > 0,
      };
      if (s.mission.kind === 'exam' && verdict.stars > 0) set({ exams: { ...s.exams, [todayKey()]: true } });
      if (verdict.stars > (p.stars ?? 0)) setTimeout(() => get().showToast(`${'★'.repeat(verdict.stars)} ${verdict.stars === 3 ? 'All three stars!' : 'New star'}`), 50);
    }
    set({
      pulls: [...s.pulls.slice(-7), r],
      verdict,
      changes,
      delta,
      scrub: null,
      progress,
      health: r.healthAfter,
      coachOpen: true,
    });
    useLive.setState({ scrubSample: null });
    persist();
    return verdict;
  };

  const first = initMission(persisted.lastMission ?? 'halden-first');

  return {
    view: 'dyno',
    settings: { units: 'metric', sound: true, safeHints: true, name: '', ...(persisted.settings ?? {}) },
    missionId: first.mission.id,
    mission: first.mission,
    car: first.car,
    tune: first.tune,
    hw: first.hw,
    stockTune: first.stockTune,
    undo: {},
    panel: first.car.maps[0].id,
    selection: null,
    mapView: 'table',
    graphTab: 'dyno',
    channels: defaultChannels(first.car),
    pedal: 1,
    pulls: [],
    verdict: null,
    changes: [],
    delta: null,
    scrub: null,
    coach: first.coach,
    coachOpen: true,
    progress: persisted.progress ?? {},
    quiz: persisted.quiz ?? {},
    exams: persisted.exams ?? {},
    certNames: persisted.certNames ?? {},
    overlay: null,
    toast: null,
    health: first.health,

    setView: (view) => {
      set({ view });
      window.scrollTo({ top: 0 });
    },
    setSetting: (k, v) => {
      set({ settings: { ...get().settings, [k]: v } });
      persist();
    },

    loadMission: (id, fresh = false) => {
      persist();
      const m = initMission(id, fresh);
      set({
        missionId: m.mission.id,
        mission: m.mission,
        car: m.car,
        tune: m.tune,
        hw: m.hw,
        stockTune: m.stockTune,
        undo: {},
        panel: m.car.maps[0].id,
        selection: null,
        pulls: [],
        verdict: null,
        changes: [],
        delta: null,
        scrub: null,
        coach: m.coach,
        coachOpen: true,
        channels: defaultChannels(m.car),
        graphTab: 'dyno',
        health: m.health,
        view: 'dyno',
        pedal: 1,
      });
      persist();
      window.scrollTo({ top: 0 });
    },

    setPanel: (panel) => {
      const s = get();
      if (panel !== 'shop') {
        const def = mapDef(s.car, panel);
        const single = def && !def.colAxis;
        set({ panel, selection: single ? { r0: 0, r1: 0, c0: 0, c1: 0 } : null });
        get().coachEvent({ type: 'map', map: panel });
      } else set({ panel, selection: null });
    },
    setSelection: (selection) => set({ selection }),
    setMapView: (mapView) => set({ mapView }),

    edit: (op) => {
      const s = get();
      if (s.panel === 'shop') return;
      const id = s.panel;
      const def = mapDef(s.car, id);
      const table = s.tune.maps[id];
      if (!def || !table) return;
      let sel: Selection | 'all' | null = s.selection;
      if (!def.colAxis) sel = 'all';
      if (!sel) {
        get().showToast('Select some cells first: drag across the table, or tap ALL.');
        return;
      }
      const next = applyEdit(def, table, sel, op);
      const undo = { ...s.undo, [id]: [...(s.undo[id] ?? []).slice(-30), table] };
      set({ undo });
      commitTune({ ...s.tune, maps: { ...s.tune.maps, [id]: next } });
      get().coachEvent({ type: 'edit', map: id });
    },
    undoMap: () => {
      const s = get();
      if (s.panel === 'shop') return;
      const stack = s.undo[s.panel];
      if (!stack?.length) return;
      const prev = stack[stack.length - 1];
      set({ undo: { ...s.undo, [s.panel]: stack.slice(0, -1) } });
      commitTune({ ...s.tune, maps: { ...s.tune.maps, [s.panel]: prev } });
      get().coachEvent({ type: 'edit', map: s.panel });
    },
    resetMap: () => {
      const s = get();
      if (s.panel === 'shop') return;
      const stock = s.stockTune.maps[s.panel];
      const cur = s.tune.maps[s.panel];
      if (!stock || !cur) return;
      set({ undo: { ...s.undo, [s.panel]: [...(s.undo[s.panel] ?? []), cur] } });
      commitTune({ ...s.tune, maps: { ...s.tune.maps, [s.panel]: structuredClone(stock) } });
      get().coachEvent({ type: 'edit', map: s.panel });
    },
    resetAll: () => {
      const s = get();
      const undo: Store['undo'] = {};
      for (const def of s.car.maps) {
        const cur = s.tune.maps[def.id];
        if (cur) undo[def.id] = [...(s.undo[def.id] ?? []), cur];
      }
      set({ undo });
      commitTune({ ...s.tune, maps: structuredClone(s.stockTune.maps), revMode: 'soft' });
      get().showToast('All maps back to stock. Undo works per map.');
    },
    applyCorrection: () => {
      const s = get();
      const last = s.pulls[s.pulls.length - 1];
      if (!last) {
        get().showToast('Make a pull first: the correction is worked out from its log.');
        return;
      }
      const c = veCorrection(s.car, s.tune, last);
      if (!c || c.cells === 0) {
        get().showToast('Nothing to correct: every cell the pull used is already on target.');
        get().coachEvent({ type: 'correction' });
        return;
      }
      const cur = s.tune.maps.fuelVE!;
      set({ undo: { ...s.undo, fuelVE: [...(s.undo.fuelVE ?? []), cur] }, panel: 'fuelVE' });
      commitTune({ ...s.tune, maps: { ...s.tune.maps, fuelVE: c.table } });
      get().showToast(`Corrected ${c.cells} cells, ${c.avgPct >= 0 ? '+' : ''}${c.avgPct.toFixed(1)}% on average. Pull again to check.`);
      get().coachEvent({ type: 'correction' });
    },
    setRevMode: (revMode) => {
      const s = get();
      commitTune({ ...s.tune, revMode });
      get().coachEvent({ type: 'setting', key: 'revMode' });
    },
    setNitrous: (n) => {
      const s = get();
      commitTune({ ...s.tune, nitrous: { ...s.tune.nitrous, ...n } });
      get().coachEvent({ type: 'setting', key: 'nitrous' });
    },

    shop: (item, arg) => {
      const s = get();
      const hw = structuredClone(s.hw);
      const say = (t: string) => get().showToast(t);
      switch (item) {
        case 'intercooler':
          hw.intercooler = hw.intercooler === 'big' ? 'stock' : 'big';
          say(hw.intercooler === 'big' ? 'Big front-mount intercooler fitted: cooler, denser charge air.' : 'Stock intercooler refitted.');
          break;
        case 'clutch':
          hw.clutch = hw.clutch === 'uprated' ? 'stock' : 'uprated';
          say(hw.clutch === 'uprated' ? `Uprated clutch fitted: holds about ${s.car.safety.clutchUprated} Nm.` : 'Stock clutch refitted.');
          break;
        case 'turbo':
          hw.turbo = hw.turbo === 'hybrid' ? 'stock' : 'hybrid';
          say(hw.turbo === 'hybrid' ? 'Hybrid turbo fitted: bigger compressor, spools later, flows far more.' : 'Stock turbo refitted.');
          break;
        case 'injectors': {
          const cc = typeof arg === 'number' ? arg : hw.injectorCc;
          hw.injectorCc = cc;
          say(`${cc} cc injectors fitted. The shop entered the new size in the ECU, so the fuel maths still adds up.`);
          break;
        }
        case 'pump':
          if (hw.faults.weakPump) {
            hw.faults = { ...hw.faults, weakPump: false };
            hw.pump = 'uprated';
            say('The old pump only made 3 bar on the bench at full flow. New uprated pump fitted.');
          } else {
            hw.pump = hw.pump === 'uprated' ? 'stock' : 'uprated';
            say(hw.pump === 'uprated' ? 'Uprated in-tank fuel pump fitted.' : 'Stock fuel pump refitted.');
          }
          break;
        case 'smoketest':
          if (hw.faults.boostLeak) {
            hw.faults = { ...hw.faults, boostLeak: 0 };
            say('Smoke pours out of the hose between the intercooler and the throttle: the coupler had split. New coupler fitted.');
          } else say('No leaks. The intake holds pressure with smoke in it.');
          break;
        case 'wideband':
          if (hw.faults.widebandBias) {
            hw.faults = { ...hw.faults, widebandBias: 0 };
            say('Against a reference sensor the old wideband read about 1.3 AFR lean. Replaced.');
          } else say('The wideband matches a reference sensor. It stays.');
          break;
        case 'octane': {
          const o = (typeof arg === 'number' ? arg : 98) as 95 | 98 | 102;
          commitTune({ ...s.tune, octane: o });
          say(o === 102 ? '102 race fuel in the tank: more knock margin.' : `${o} octane pump fuel in the tank.`);
          get().coachEvent({ type: 'shop', item });
          return;
        }
        case 'knockctl':
          commitTune({ ...s.tune, knockControl: !s.tune.knockControl });
          say(!s.tune.knockControl ? 'Knock control on: the ECU will pull timing when it hears knock.' : 'Knock control OFF. Nothing will save the engine from knock now.');
          get().coachEvent({ type: 'shop', item });
          get().coachEvent({ type: 'setting', key: 'knockControl' });
          return;
        case 'plug': {
          const last = s.pulls[s.pulls.length - 1];
          set({ overlay: { kind: 'plug', condition: plugCondition(last, s.hw), fromPull: true } });
          get().coachEvent({ type: 'plug' });
          return;
        }
        case 'rebuild':
          get().rebuild();
          return;
        case 'nitrous':
          return;
      }
      commitHw(hw);
      get().coachEvent({ type: 'shop', item });
    },

    setPedal: (pedal) => {
      set({ pedal });
      if (session.state === 'hold') session.pedal = pedal;
    },
    runPull: () => {
      if (session.failed) {
        get().showToast('The engine is broken. Rebuild it first.');
        return;
      }
      if (session.state === 'off') session.keyOn();
      if (session.startPull(get().pedal)) {
        set({ scrub: null, graphTab: get().graphTab });
        useLive.setState({ scrubSample: null });
      }
    },
    lift: () => session.lift(),
    hold: () => {
      if (session.state === 'hold') {
        session.lift();
        return;
      }
      if (session.failed) return;
      if (session.state === 'off') session.keyOn();
      session.startHold(get().pedal);
      get().coachEvent({ type: 'hold' });
    },
    setHoldRpm: (rpm) => {
      const c = get().car;
      session.holdRpm = Math.max(c.idle + 250, Math.min(c.redline + 200, rpm));
    },
    keyToggle: () => {
      if (session.state === 'off') session.keyOn();
      else session.keyOff();
    },
    rebuild: () => {
      session.rebuild();
      set({ health: 100 });
      get().showToast('Engine rebuilt. Take your last change back before you pull again.');
      persist();
    },

    setGraphTab: (graphTab) => {
      set({ graphTab });
      get().coachEvent({ type: 'graph', tab: graphTab });
    },
    toggleChannel: (c) => {
      const s = get();
      const on = !s.channels.includes(c);
      set({ channels: on ? [...s.channels, c] : s.channels.filter((x) => x !== c) });
      get().coachEvent({ type: 'channel', ch: c, on });
    },
    setScrub: (i) => {
      const s = get();
      const last = s.pulls[s.pulls.length - 1];
      set({ scrub: i });
      useLive.setState({ scrubSample: i !== null && last ? last.samples[Math.max(0, Math.min(last.samples.length - 1, i))] : null });
      if (i !== null) get().coachEvent({ type: 'scrub' });
    },

    coachEvent: (ev) => {
      const s = get();
      const steps = s.mission.steps;
      if (!steps || s.coach.complete) return;
      const key =
        ev.type === 'pull'
          ? 'pull'
          : ev.type === 'map' || ev.type === 'edit'
            ? `${ev.type}:${ev.map}`
            : ev.type === 'graph'
              ? `graph:${ev.tab}`
              : ev.type === 'channel'
                ? `channel:${ev.ch}`
                : ev.type === 'shop'
                  ? `shop:${ev.item}`
                  : ev.type === 'setting'
                    ? `setting:${ev.key}`
                    : ev.type;
      const since = s.coach.since.includes(key) ? s.coach.since : [...s.coach.since, key];
      set({ coach: { ...s.coach, since } });
      const step = steps[s.coach.stepIdx];
      if (!step || step.question) return;
      if (step.done?.(ev, stepCtx())) {
        const stepIdx = s.coach.stepIdx + 1;
        const complete = stepIdx >= steps.length;
        set({ coach: { ...get().coach, stepIdx, since: [], complete }, coachOpen: true });
        if (complete) finishLesson();
        persist();
      }
    },
    answer: (option) => {
      const s = get();
      const step = s.mission.steps?.[s.coach.stepIdx];
      if (!step?.question) return;
      const prev = s.coach.answers[step.id];
      const correct = !!step.question.options[option]?.correct;
      const firstTry = prev === undefined;
      set({
        coach: {
          ...s.coach,
          answers: { ...s.coach.answers, [step.id]: option },
          wrong: s.coach.wrong + (!correct && firstTry ? 1 : 0),
        },
      });
      get().coachEvent({ type: 'answer', correct });
      persist();
    },
    nextStep: () => {
      const s = get();
      const steps = s.mission.steps;
      if (!steps) return;
      const step = steps[s.coach.stepIdx];
      if (!step?.question) return;
      const a = s.coach.answers[step.id];
      if (a === undefined || !step.question.options[a]?.correct) return;
      const stepIdx = s.coach.stepIdx + 1;
      const complete = stepIdx >= steps.length;
      set({ coach: { ...s.coach, stepIdx, since: [], complete } });
      if (complete) finishLesson();
      persist();
    },
    setCoachOpen: (coachOpen) => set({ coachOpen }),

    followAdvice: (a) => {
      if (a.rebuild) {
        get().rebuild();
        return;
      }
      if (a.shop) {
        set({ panel: 'shop', selection: null, view: 'dyno' });
        setTimeout(() => document.getElementById('maps-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 30);
        return;
      }
      if (a.map) {
        const s = get();
        const def = mapDef(s.car, a.map);
        if (!def) return;
        const t = s.tune.maps[a.map]!;
        const sel = a.select === 'all' || !a.select ? { r0: 0, r1: t.length - 1, c0: 0, c1: t[0].length - 1 } : a.select;
        set({ panel: a.map, selection: sel, mapView: 'table', view: 'dyno' });
        get().coachEvent({ type: 'map', map: a.map });
        setTimeout(() => document.getElementById('maps-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 30);
      }
    },
    openOverlay: (overlay) => set({ overlay }),
    showToast: (text) => {
      const id = toastId++;
      set({ toast: { text, id } });
      setTimeout(() => {
        if (get().toast?.id === id) set({ toast: null });
      }, 4200);
    },
    quizDone: (level, score, total) => {
      const s = get();
      const passed = score / total >= 0.8;
      const prev = s.quiz[level];
      set({ quiz: { ...s.quiz, [level]: { best: Math.max(prev?.best ?? 0, score), passed: (prev?.passed ?? false) || passed } } });
      persist();
    },
    setCertName: (level, name) => {
      set({ certNames: { ...get().certNames, [level]: name } });
      persist();
    },
    resetProgress: () => {
      saves = {};
      set({ progress: {}, quiz: {}, exams: {}, certNames: {} });
      get().loadMission(get().missionId, true);
      persist();
      get().showToast('Progress cleared.');
    },
  };
});

export function missionStars(id: string) {
  return useStore.getState().progress[id]?.stars ?? 0;
}
