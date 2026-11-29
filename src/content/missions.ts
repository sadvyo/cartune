import { CARS, type Car } from '../sim/cars';
import { G, type Goal, type Verdict } from '../sim/analysis';
import type { CarId, Hardware, MapId, PullResult, Tune } from '../sim/types';

export type CoachEvent =
  | { type: 'pull'; result: PullResult; verdict: Verdict }
  | { type: 'map'; map: MapId }
  | { type: 'edit'; map: MapId }
  | { type: 'correction' }
  | { type: 'graph'; tab: 'dyno' | 'log' }
  | { type: 'channel'; ch: string; on: boolean }
  | { type: 'scrub' }
  | { type: 'shop'; item: string }
  | { type: 'setting'; key: string }
  | { type: 'plug' }
  | { type: 'answer'; correct: boolean }
  | { type: 'hold' };

export interface StepCtx {
  car: Car;
  tune: Tune;
  hw: Hardware;
  stock: PullResult;
  pulls: PullResult[];
  since: Set<string>;
}

export interface Question {
  prompt: string;
  options: { text: string; correct?: boolean; why: string }[];
}

export interface Step {
  id: string;
  text: string;
  tip?: string;
  done?: (ev: CoachEvent, c: StepCtx) => boolean;
  question?: Question;
  open?: { map?: MapId; shop?: string; tab?: 'log' | 'dyno' };
}

export type ShopItem =
  | 'intercooler'
  | 'clutch'
  | 'turbo'
  | 'injectors'
  | 'pump'
  | 'octane'
  | 'knockctl'
  | 'smoketest'
  | 'wideband'
  | 'plug'
  | 'nitrous';

export interface Mission {
  id: string;
  car: CarId;
  num: number;
  title: string;
  blurb: string;
  kind: 'lesson' | 'stage' | 'customer' | 'free' | 'exam';
  module: string;
  intro: string;
  setup?: (t: Tune, h: Hardware) => void;
  shop: ShopItem[];
  steps?: Step[];
  goals?: Goal[];
}

// ------------------------------------------------------------------ helpers
const pull = (ev: CoachEvent): ev is Extract<CoachEvent, { type: 'pull' }> => ev.type === 'pull';
const okPull = (ev: CoachEvent) => pull(ev) && !ev.result.failed;
const answered = (ev: CoachEvent) => ev.type === 'answer' && ev.correct;
const scaleRows = (t: number[][], rows: number[], pred: (row: number, col: number) => boolean, f: number, cols: number[]) =>
  t.map((r, i) => r.map((v, j) => (pred(rows[i], cols[j]) ? Math.round(v * f * 2) / 2 : v)));
const axes = (car: CarId) => {
  const d = CARS[car].maps.find((m) => m.id === 'fuelVE')!;
  return { rows: d.rowAxis!, cols: d.colAxis! };
};
const wot = (r: PullResult) => r.pedal >= 0.95;
const afrOk = (r: PullResult, tol: number) => r.afrErrByRpm.length > 3 && r.afrErrByRpm.every((e) => Math.abs(e.err) <= tol + 0.02);

const DIAG: ShopItem[] = ['plug', 'smoketest', 'wideband', 'knockctl'];

export const MISSIONS: Mission[] = [
  // ================================================================ HALDEN (diesel)
  {
    id: 'halden-first',
    car: 'halden',
    num: 1,
    title: 'First pull',
    blurb: 'Learn the dyno: pull, read the sheet, follow the fuel chain.',
    kind: 'lesson',
    module: 'Dyno basics',
    intro: 'Every job starts the same way: a baseline pull on the stock map, so you know what the car makes before you touch anything.',
    shop: [],
    steps: [
      {
        id: 'p1',
        text: 'Press **RUN PULL**. The dyno holds the car in 4th gear and the engine sweeps from 1,000 to 4,500 rpm at full pedal.',
        done: okPull,
      },
      {
        id: 'q1',
        text: 'Read the result: peak power and peak torque at the top of the left column. The dashed line on the graph is stock; every pull from now on draws over it.',
        question: {
          prompt: 'Where does this diesel make its peak torque?',
          options: [
            { text: 'Low down, around 2,000–2,500 rpm', correct: true, why: 'Right. Diesels make their torque early: the turbo is up to boost by 2,000 rpm and the torque limiter holds it flat from there.' },
            { text: 'Right at the top, near 4,500 rpm', why: 'Look again: torque is flat from about 2,000 and falls away at the top. It is power that peaks high, because power is torque × rpm.' },
            { text: 'At 1,000 rpm, as soon as the pull starts', why: 'At 1,000 rpm the turbo has not spooled yet, so there is little air and the smoke limiter keeps the fuel low.' },
          ],
        },
      },
      {
        id: 's1',
        text: '**Drag across the graph** to replay any moment. Stop around 2,000 rpm and read the **fuel chain** under the graph: the ECU always uses the lowest of the limits.',
        done: (ev) => ev.type === 'scrub',
      },
      {
        id: 'q2',
        text: 'Each bar in the fuel chain is one map. The highlighted one is in control.',
        question: {
          prompt: 'At 2,000 rpm, which map decides how much fuel goes in?',
          options: [
            { text: "Driver's wish", why: "At full pedal the driver's wish asks for 60 mg, but the ECU takes the lowest number, and something else is lower." },
            { text: 'Torque limiter', correct: true, why: 'Yes. 52 mg: the torque limiter is the lowest, so it is in control. That is the map that makes power on a diesel.' },
            { text: 'Smoke limiter', why: 'Close. At 2,000 the smoke limiter allows about 53–54 mg, just above the torque limiter, so it is not in control here. Below 1,800 rpm, before the turbo is up to boost, it is.' },
          ],
        },
      },
      {
        id: 'l1',
        text: 'Open the **Log** tab on the graph and switch on the **Fuel** and **Boost** channels. Fuel follows boost until about 2,000 rpm: no air, no fuel.',
        done: (ev) => (ev.type === 'channel' && ev.on && (ev.ch === 'fuelMg' || ev.ch === 'boost')) || (ev.type === 'graph' && ev.tab === 'log'),
        open: { tab: 'log' },
      },
      {
        id: 'p2',
        text: 'Last one: choose **50%** pedal under the graph and pull again. Now the driver\'s wish asks for less than any limiter allows, so it is the one in control.',
        done: (ev) => pull(ev) && ev.result.pedal <= 0.55,
      },
    ],
  },
  {
    id: 'halden-stage1',
    car: 'halden',
    num: 2,
    title: 'Stage 1',
    blurb: '+25 to +30% power, clean and safe.',
    kind: 'stage',
    module: 'Diesel remaps',
    intro: 'The customer wants a Stage 1: noticeably quicker, no smoke, nothing that will hurt the engine. Stock turbo, stock clutch. Start with the torque limiter: +10% from 3,000 rpm up, then pull and follow the coach.',
    shop: ['plug'],
    goals: [G.gain(1, 25), G.noLimp(1), G.maxSmoke(2, 5), G.maxEgt(2, 780), G.noClutch(2), G.maxPcyl(3, 155), G.turboSafe(3)],
  },
  {
    id: 'halden-stage2',
    car: 'halden',
    num: 3,
    title: 'Stage 2',
    blurb: 'See what cooler intake air and a stronger clutch change on the dyno.',
    kind: 'stage',
    module: 'Diesel remaps',
    intro: 'Now the Shop is open: a bigger intercooler for cooler, denser air, and an uprated clutch that holds about 620 Nm. Aim for +40%.',
    shop: ['intercooler', 'clutch'],
    goals: [G.gain(1, 40), G.noLimp(1), G.maxSmoke(2, 5), G.maxEgt(2, 800), G.noClutch(2), G.maxPcyl(3, 165), G.turboSafe(3)],
  },
  {
    id: 'halden-eco',
    car: 'halden',
    num: 4,
    title: 'Eco',
    blurb: 'Same power, cooler and easier on the engine.',
    kind: 'stage',
    module: 'Diesel remaps',
    intro: 'A taxi firm wants their engines to last. Keep the power where it is, but bring the exhaust heat down. Hint: on a diesel, more air means a cooler burn.',
    shop: [],
    goals: [G.powerBand(1, 5), G.egtBelowStock(2, 30), G.maxSmoke(2, 0), G.maxPcyl(3, 152), G.noLimp(3)],
  },
  {
    id: 'halden-fix',
    car: 'halden',
    num: 5,
    title: 'Fix a bad Stage 1',
    blurb: "Someone else's tune: make it safe, keep it quick.",
    kind: 'stage',
    module: 'Diesel remaps',
    intro: 'A customer bought this tune online. It smokes, it slips and the turbo whistles like a kettle. Make it safe first, then keep as much of the power as you can.',
    setup: (t) => {
      t.maps.torqueLimiter = [t.maps.torqueLimiter![0].map((v) => Math.round(v * 1.35))];
      t.maps.driversWish![7] = t.maps.driversWish![7].map((v) => v + 18);
      t.maps.smokeLimiter = t.maps.smokeLimiter!.map((r) => r.map((v) => Math.round(v * 1.25)));
      t.maps.boostTarget = t.maps.boostTarget!.map((r, i) => (i >= 4 ? r.map((v, j) => (j >= 2 ? v + 420 : v)) : r));
      t.maps.boostLimiter = [[2950]];
      t.maps.injectionTiming = t.maps.injectionTiming!.map((r) => r.map((v) => v + 2.5));
    },
    shop: [],
    goals: [G.noDamage(1), G.noClutch(1), G.turboSafe(1), G.maxSmoke(2, 5), G.maxEgt(2, 780), G.maxPcyl(2, 160), G.gain(3, 22)],
  },

  // ================================================================ KISO (2.0T)
  {
    id: 'kiso-fuel',
    car: 'kiso',
    num: 1,
    title: 'Fuel it right',
    blurb: 'Read the wideband, correct the VE table.',
    kind: 'lesson',
    module: 'Fuel',
    intro: "Someone has been in this ECU before you. The fuel table does not match the engine any more. Your job: make the mixture match the target.",
    setup: (t) => {
      const { rows, cols } = axes('kiso');
      t.maps.fuelVE = scaleRows(t.maps.fuelVE!, rows, (r, c) => r >= 130 && c >= 4500 && c <= 6500, 0.92, cols);
      t.maps.fuelVE = scaleRows(t.maps.fuelVE!, rows, (r, c) => c >= 2500 && c <= 3500, 1.05, cols);
    },
    shop: DIAG,
    steps: [
      { id: 'p1', text: 'Make a pull and watch the **AFR** gauge against its target.', done: okPull },
      {
        id: 'q1',
        text: 'Open the **Log** and switch on **AFR** and **AFR target**. Drag across the log to read them at any moment.',
        open: { tab: 'log' },
        question: {
          prompt: 'Where is the mixture leanest compared with its target?',
          options: [
            { text: 'Between about 4,500 and 6,500 rpm', correct: true, why: 'Right. There the AFR reads well above the target line: more air is arriving than the VE table thinks.' },
            { text: 'At the start, 2,500 to 3,500 rpm', why: 'That part is a little rich: the AFR sits under the target line.' },
            { text: 'It is on target everywhere', why: 'Look at the gap between the AFR and AFR target lines from 4,500 rpm up.' },
          ],
        },
      },
      {
        id: 'm1',
        text: 'Open **Fuel VE**. The dots mark the cells this pull used. Lean cells need a higher VE: the ECU is underestimating the air.',
        done: (ev) => ev.type === 'map' && ev.map === 'fuelVE',
        open: { map: 'fuelVE' },
      },
      {
        id: 'c1',
        text: 'Press **Apply correction**. Every used cell becomes old VE × measured AFR ÷ target AFR.',
        done: (ev) => ev.type === 'correction',
      },
      {
        id: 'p2',
        text: 'Pull again. If anything is still off, correct and pull once more.',
        tip: 'Ticks on a pull with the AFR within 0.3 of the target all the way.',
        done: (ev) => pull(ev) && wot(ev.result) && afrOk(ev.result, 0.3),
      },
    ],
  },
  {
    id: 'kiso-spark',
    car: 'kiso',
    num: 2,
    title: 'Timing and knock',
    blurb: 'Find the torque in the spark map without breaking anything.',
    kind: 'lesson',
    module: 'Spark',
    intro: 'This map is lazy: the timing is well behind where the engine wants it. Find the torque, then find the edge, then step back from it.',
    setup: (t) => {
      t.maps.ignition = t.maps.ignition!.map((r) => r.map((v) => v - 3));
    },
    shop: DIAG,
    steps: [
      { id: 'p1', text: 'Make a baseline pull.', done: okPull },
      {
        id: 'e1',
        text: 'Open **Ignition timing**, select the cells the pull used (the dots) and add 1°: tap **+** twice. Then pull again.',
        open: { map: 'ignition' },
        done: (ev, c) => pull(ev) && c.since.has('edit:ignition') && c.pulls.length >= 2 && ev.result.peakTorque > c.pulls[0].peakTorque + 1,
      },
      {
        id: 'q1',
        text: 'More torque, same air and fuel.',
        question: {
          prompt: 'Why does an earlier spark make more torque?',
          options: [
            { text: 'The burn peaks just after top dead centre, where it pushes hardest', correct: true, why: 'Right. The mixture takes time to burn. Light it earlier and peak pressure lands just after TDC, when the piston can turn it into torque.' },
            { text: 'An earlier spark has more energy', why: 'The spark is the same either way. What changes is when the pressure peaks.' },
            { text: 'It adds fuel', why: 'Fuel comes from the VE and AFR maps, not timing.' },
          ],
        },
      },
      {
        id: 'k1',
        text: 'Keep adding 1° to the used cells and pulling until **KR** (knock retard) shows in the log, or torque stops rising.',
        open: { tab: 'log' },
        done: (ev) => pull(ev) && (ev.result.maxKr > 0 || ev.result.maxKnock > 0),
      },
      {
        id: 'b1',
        text: 'Knock control saved you by pulling timing. Take **2°** back out of the cells that knocked and make a clean pull.',
        tip: 'Ticks on a pull with no knock and more torque than your first pull.',
        done: (ev, c) => pull(ev) && ev.result.maxKr === 0 && ev.result.maxKnock <= 0 && ev.result.peakTorque > c.pulls[0].peakTorque * 1.02,
      },
      {
        id: 'q2',
        text: 'One more thing to know before you touch a customer car.',
        question: {
          prompt: 'What happens if knock control is switched off and the map knocks?',
          options: [
            { text: 'It keeps knocking and the pistons take every hit', correct: true, why: 'Right. Knock control is the safety net. Without it, every knock is a hammer blow on the piston crown until something cracks.' },
            { text: 'Nothing. Knock is only a noise', why: 'Knock is a pressure spike. The noise is the piston ringing from the hit.' },
            { text: 'The ECU adds fuel instead', why: 'Some ECUs do add fuel on knock, but only with knock control working.' },
          ],
        },
      },
    ],
  },
  {
    id: 'kiso-boost',
    car: 'kiso',
    num: 3,
    title: 'More boost',
    blurb: '+15 to +20%: boost, fuel and spark together.',
    kind: 'stage',
    module: 'Boost',
    intro: 'A Stage 1 for the coupé. Raise the boost target and the overboost cut, then keep the fuel and spark in check. Race fuel and a bigger intercooler are on the shelf if you want them.',
    shop: ['octane', 'intercooler', ...DIAG],
    goals: [G.gain(1, 15), G.noLimp(1), G.noKnock(2), G.afrWithin(2, 0.4), G.gain(3, 20), G.maxEgt(3, 940)],
  },
  {
    id: 'kiso-hardcut',
    car: 'kiso',
    num: 4,
    title: 'Hardcut',
    blurb: 'A hard rev limiter that bangs off the limit.',
    kind: 'lesson',
    module: 'Just for fun',
    intro: 'The owner wants it to bang off the limiter at car meets. You can do it, as long as you understand what it costs.',
    shop: DIAG,
    steps: [
      { id: 's1', text: 'Open **Rev limiter** and switch it to **Hard cut**.', open: { map: 'revLimiter' }, done: (ev, c) => c.tune.revMode === 'hard' },
      {
        id: 's2',
        text: 'Set the limit to **7,000 rpm**, below where the pull ends, so the engine will sit on it.',
        done: (ev, c) => (c.tune.maps.revLimiter?.[0][0] ?? 9999) <= 7050 && c.tune.revMode === 'hard',
      },
      { id: 'p1', text: 'Pull, and listen to it hit the limiter.', done: (ev) => pull(ev) && ev.result.events.includes('pops') },
      {
        id: 'q1',
        text: 'Bang, bang, bang.',
        question: {
          prompt: 'Why does a hard cut bang?',
          options: [
            { text: 'Unburnt fuel lights in the hot exhaust', correct: true, why: 'Right. The cut stops the spark or fuel on and off, so some mixture leaves the cylinder unburnt and lights in the exhaust. It is hard on the turbo and the catalyst.' },
            { text: 'The spark gets stronger at the limit', why: 'The spark does not change. The bang is fuel burning in the wrong place.' },
            { text: 'Boost spikes at the limiter', why: 'Boost drops when the engine is cut, it does not spike.' },
          ],
        },
      },
      {
        id: 's3',
        text: 'Now put it back: **soft cut** and **7,400 rpm**. The neighbours will thank you.',
        done: (ev, c) => c.tune.revMode === 'soft' && (c.tune.maps.revLimiter?.[0][0] ?? 0) >= 7300,
      },
    ],
  },
  {
    id: 'kiso-flat',
    car: 'kiso',
    num: 5,
    title: 'It goes flat up top',
    blurb: 'A customer car: lean at the top, and more fuel does nothing.',
    kind: 'customer',
    module: 'Finding the fault',
    intro: 'A customer says it pulls hard and then goes flat at the top. Read the log, find the part and prove it is fixed.',
    setup: (t, h) => {
      h.faults.weakPump = true;
    },
    shop: ['pump', ...DIAG],
    steps: [
      {
        id: 'p1',
        text: 'Tap **Log** over the graph, then pull. Watch the **AFR** against its target as the revs climb, and the **injector duty** under it.',
        open: { tab: 'log' },
        done: okPull,
      },
      {
        id: 'c1',
        text: 'Rule out the table first. On **Fuel VE**, press **Apply correction**, then pull again. If it were the table, it would come right.',
        open: { map: 'fuelVE' },
        done: (ev, c) => pull(ev) && c.since.has('correction'),
      },
      {
        id: 'q1',
        text: 'Still lean up top, even though the ECU asked for more fuel. Switch on the **FP** (fuel pressure) channel and look at the top of the pull.',
        question: {
          prompt: 'Make the call. What is wrong?',
          options: [
            { text: 'The VE table needs another correction', why: 'You just corrected it and the injector duty went up, but the AFR did not move. The ECU is asking; the fuel is not arriving.' },
            { text: 'The fuel pump cannot keep up', correct: true, why: 'Right. More fuel was asked for and none arrived: duty went up and fuel pressure fell away at the top. On a real car you would confirm it with a fuel pressure gauge.' },
            { text: 'Too much timing at the top', why: 'Timing does not make a mixture lean. The knock retard you see is a result of the lean mixture.' },
            { text: 'The wideband is reading wrong', why: 'EGT climbs and power falls exactly where it reads lean. A lying sensor would not heat the exhaust.' },
          ],
        },
      },
      { id: 's1', text: 'Shop work: **replace the fuel pump**.', open: { shop: 'pump' }, done: (ev) => ev.type === 'shop' && ev.item === 'pump' },
      {
        id: 'p2',
        text: 'Pull, then **Apply correction** again (the last one chased the pump, so the top is now rich), and pull until the wideband holds the target.',
        tip: 'Ticks on a pull within 0.3 of the target on the new pump.',
        done: (ev) => pull(ev) && wot(ev.result) && afrOk(ev.result, 0.3) && !ev.result.events.includes('pump'),
      },
    ],
  },

  // ================================================================ RONIN (3.0T)
  {
    id: 'ronin-leak',
    car: 'ronin',
    num: 1,
    title: 'Boost leak',
    blurb: 'Down on power since its last service.',
    kind: 'customer',
    module: 'Finding the fault',
    intro: 'Down on power since it was serviced. The owner says the boost gauge never reaches what it used to.',
    setup: (t, h) => {
      h.faults.boostLeak = 0.35;
    },
    shop: DIAG,
    steps: [
      { id: 'p1', text: 'Make a pull. Watch the **boost** gauge against the boost target.', done: okPull },
      {
        id: 'l1',
        text: 'Open the **Log** and switch on **Boost**, **Boost target** and **WGDC** (wastegate duty: how hard the controller is shutting the wastegate).',
        open: { tab: 'log' },
        done: (ev) => ev.type === 'channel' && ev.on && (ev.ch === 'wgdc' || ev.ch === 'boostTarget'),
      },
      {
        id: 'q1',
        text: 'Boost stops short of the target while the wastegate duty sits at 100%.',
        question: {
          prompt: 'What does that tell you?',
          options: [
            { text: 'The turbo is working flat out but the pressure escapes somewhere', correct: true, why: 'Right. The controller has shut the wastegate, so all the exhaust goes through the turbine. If boost still cannot reach the target, air is leaking out after the compressor.' },
            { text: 'The boost target is set too high', why: 'The same target made full boost before the service.' },
            { text: 'The turbo is too small', why: 'It is the stock turbo on the stock target, and it managed fine until last week.' },
          ],
        },
      },
      {
        id: 's1',
        text: 'Shop work: **smoke test** the intake. Smoke pumped into the system shows where the leak is.',
        open: { shop: 'smoketest' },
        done: (ev) => ev.type === 'shop' && ev.item === 'smoketest',
      },
      {
        id: 'p2',
        text: 'Pull again. Boost should hold its target and the power should come back.',
        tip: 'Ticks when the car makes its stock power again.',
        done: (ev, c) => pull(ev) && ev.result.peakPower >= c.stock.peakPower - 6,
      },
    ],
  },
  {
    id: 'ronin-wideband',
    car: 'ronin',
    num: 2,
    title: 'The sensor that lies',
    blurb: 'Sluggish, smells of fuel, and the AFR looks perfect.',
    kind: 'customer',
    module: 'Finding the fault',
    intro: 'Sluggish and it smells of fuel. The last shop says the AFR is perfect and showed the customer a screenshot to prove it.',
    setup: (t, h) => {
      h.faults.widebandBias = 1.3;
      const { rows, cols } = axes('ronin');
      t.maps.fuelVE = scaleRows(t.maps.fuelVE!, rows, (r) => r >= 100, 1.11, cols);
    },
    shop: DIAG,
    steps: [
      { id: 'p1', text: 'Pull and read the AFR. It looks right on target.', done: okPull },
      {
        id: 'pl',
        text: 'But power is down on a stock car and EGT is lower than it should be. **Pull a spark plug** in the Shop and read it.',
        open: { shop: 'plug' },
        done: (ev) => ev.type === 'plug',
      },
      {
        id: 'q1',
        text: 'Black, dry, sooty plug. Low EGT. Low power. The AFR reads on target.',
        question: {
          prompt: 'Make the call.',
          options: [
            { text: 'The wideband reads lean, so the real mixture is rich', correct: true, why: 'Right. Every piece of evidence says rich except one sensor. The last tuner added fuel until that sensor looked happy.' },
            { text: 'The plugs are the wrong heat range', why: 'A wrong heat range would not explain low power and low EGT together.' },
            { text: 'The fuel is fine; the timing is wrong', why: 'Timing would not soot up a plug like this. Rich mixtures do.' },
          ],
        },
      },
      { id: 's1', text: 'Shop work: **replace the wideband sensor**.', open: { shop: 'wideband' }, done: (ev) => ev.type === 'shop' && ev.item === 'wideband' },
      {
        id: 'p2',
        text: 'Pull: now the AFR reads the truth, and it is rich. **Apply correction** in Fuel VE and pull until it holds the target.',
        tip: 'Ticks on a pull with the AFR within 0.3 of the target.',
        done: (ev) => pull(ev) && wot(ev.result) && afrOk(ev.result, 0.3) && !ev.result.hardwareSnapshot.faults.widebandBias,
      },
    ],
  },
  {
    id: 'ronin-plugs',
    car: 'ronin',
    num: 3,
    title: 'Read the plugs',
    blurb: 'The plugs saw every combustion. Learn to read them.',
    kind: 'lesson',
    module: 'Spark',
    intro: 'The last tuner turned knock control off "so it would stop pulling timing", then added timing. Read what the engine has been through.',
    setup: (t) => {
      t.knockControl = false;
      const { rows, cols } = axes('ronin');
      t.maps.ignition = t.maps.ignition!.map((r, i) => r.map((v, j) => (rows[i] >= 140 && cols[j] >= 3000 ? v + 2.5 : v)));
    },
    shop: DIAG,
    steps: [
      { id: 'p1', text: 'Make a pull.', done: (ev) => pull(ev) },
      { id: 'pl', text: '**Pull a spark plug** in the Shop and look at the firing end. Drag to turn it.', open: { shop: 'plug' }, done: (ev) => ev.type === 'plug' },
      {
        id: 'q1',
        text: 'Look at the insulator nose and the ground strap.',
        question: {
          prompt: 'Black and silver specks on the insulator. Which condition is this?',
          options: [
            { text: 'Detonation', correct: true, why: 'Right. The specks are bits of aluminium from the piston, blasted off by knock and stuck to the porcelain.' },
            { text: 'Healthy', why: 'A healthy plug is light tan or grey with clean edges, no specks.' },
            { text: 'Carbon fouled', why: 'Carbon fouling is dry, velvety black soot all over, not bright specks.' },
            { text: 'Oil fouled', why: 'Oil fouling is wet, shiny and black.' },
          ],
        },
      },
      {
        id: 'f1',
        text: 'Turn **knock control** back on in the Shop and take **2.5°** out of the boost cells of the ignition map that the pull used.',
        done: (ev, c) => c.tune.knockControl && c.since.has('edit:ignition'),
      },
      { id: 'p2', text: 'Pull clean, with no knock in the log.', done: (ev) => pull(ev) && ev.result.maxKnock <= 0 && ev.result.maxKr === 0 },
    ],
  },
  {
    id: 'ronin-bigturbo',
    car: 'ronin',
    num: 4,
    title: 'Big turbo, real fuel',
    blurb: 'A hybrid turbo is fitted. Make it pay.',
    kind: 'stage',
    module: 'Boost',
    intro: 'The customer fitted a hybrid turbo that can push over 2 bar. The stock injectors and pump were sized for 380 hp. Raise the boost and keep everything else up with it.',
    setup: (t, h) => {
      h.turbo = 'hybrid';
    },
    shop: ['injectors', 'pump', 'octane', 'intercooler', ...DIAG],
    goals: [G.power(1, 500), G.noLimp(1), G.noKnock(2), G.afrWithin(2, 0.3), G.idcBelow(2, 90), G.power(3, 530), G.maxEgt(3, 950)],
  },

  // ================================================================ BRAVADO (V8 + nitrous)
  {
    id: 'bravado-shot',
    car: 'bravado',
    num: 1,
    title: 'The first shot',
    blurb: 'Arm the kit. Pull. See where the power comes from.',
    kind: 'lesson',
    module: 'Nitrous',
    intro: 'A wet nitrous kit with a 75 hp shot, set up by the book. Make a baseline, then arm it.',
    setup: (t) => {
      t.nitrous = { ...t.nitrous, kit: 'wet', shot: 75, armed: false, retard: 3, onRpm: 3000, offRpm: 6000, heater: true, bottlePsi: 950 };
    },
    shop: ['nitrous', ...DIAG],
    steps: [
      { id: 'p1', text: 'Make a pull with the kit off, so you have a baseline.', done: (ev) => pull(ev) && !ev.result.events.includes('n2o') },
      { id: 'a1', text: 'Open the **Nitrous kit** in the Shop and **arm** it. The shot comes in at 3,000 rpm when the window switch opens.', open: { shop: 'nitrous' }, done: (ev, c) => c.tune.nitrous.armed },
      { id: 'p2', text: 'Pull. Watch the power jump at 3,000 rpm.', done: (ev) => pull(ev) && ev.result.events.includes('n2o') },
      {
        id: 'q1',
        text: 'Compare the two curves on the graph.',
        question: {
          prompt: 'Against the first pull it adds about the same horsepower from 3,000 to the top. Why the same everywhere?',
          options: [
            { text: 'The jet meters a fixed flow of nitrous per second, and horsepower is energy per second', correct: true, why: 'Right. A fixed flow per second gives a fixed amount of extra energy per second. That is why a 75 shot adds about 75 hp everywhere, and why its torque gain shrinks as rpm rises.' },
            { text: 'The ECU adds it evenly', why: 'The ECU does not control a wet kit at all. The solenoids just open.' },
            { text: 'Torque stays the same, so power does too', why: 'Look at the torque curve: the gain is huge at 3,000 rpm and much smaller at 6,000.' },
          ],
        },
      },
    ],
  },
  {
    id: 'bravado-timing',
    car: 'bravado',
    num: 2,
    title: 'Timing for the shot',
    blurb: 'A 150 shot with no timing pulled.',
    kind: 'lesson',
    module: 'Nitrous',
    intro: 'Somebody jetted this kit up to a 150 shot and left the timing alone. Knock control is on, for now.',
    setup: (t) => {
      t.nitrous = { ...t.nitrous, kit: 'wet', shot: 150, armed: true, retard: 0, onRpm: 3000, offRpm: 6000, heater: true, bottlePsi: 950 };
    },
    shop: ['nitrous', ...DIAG],
    steps: [
      { id: 'p1', text: 'Pull with the shot and switch on the **KR** channel in the log.', open: { tab: 'log' }, done: (ev) => pull(ev) && ev.result.events.includes('n2o') },
      {
        id: 'q1',
        text: 'Knock control was busy the moment the shot came in.',
        question: {
          prompt: 'Why does nitrous need less spark advance?',
          options: [
            { text: 'More oxygen burns faster and hotter, so pressure peaks sooner', correct: true, why: 'Right. The burn speeds up, so the same spark timing now puts peak pressure too early, and knock follows.' },
            { text: 'Nitrous is cold', why: 'It is cold, and that helps a little, but the faster burn matters far more.' },
            { text: 'It actually needs more timing', why: 'The opposite: every nitrous kit comes with a timing retard rule.' },
          ],
        },
      },
      { id: 'r1', text: 'Rule of thumb: about **2° per 50 hp** of shot. Set **Timing pulled** to **6°** in the Nitrous kit.', open: { shop: 'nitrous' }, done: (ev, c) => c.tune.nitrous.retard >= 5.5 },
      { id: 'p2', text: 'Pull clean: no knock with the shot on.', done: (ev) => pull(ev) && ev.result.events.includes('n2o') && ev.result.maxKnock <= 0 && ev.result.maxKr === 0 },
    ],
  },
  {
    id: 'bravado-dry',
    car: 'bravado',
    num: 3,
    title: 'Wet and dry',
    blurb: 'A dry kit: the ECU brings the fuel.',
    kind: 'lesson',
    module: 'Nitrous',
    intro: 'This car runs a dry kit: only nitrous goes through the nozzle, and the ECU has to add the fuel through the injectors.',
    setup: (t) => {
      t.nitrous = { ...t.nitrous, kit: 'dry', shot: 100, armed: true, retard: 4, fuelPct: 70, onRpm: 3000, offRpm: 6000, heater: true, bottlePsi: 950 };
    },
    shop: ['nitrous', ...DIAG],
    steps: [
      { id: 'p1', text: 'Pull and watch the AFR when the shot comes in.', done: (ev) => pull(ev) && ev.result.events.includes('n2o') },
      {
        id: 'q1',
        text: 'The AFR jumps lean as soon as the window opens.',
        question: {
          prompt: 'Why?',
          options: [
            { text: 'The ECU only adds 70% of the fuel the shot needs', correct: true, why: 'Right. On a dry kit the fuel for the nitrous comes through the injectors, and this ECU is set to add only 70% of the chart.' },
            { text: 'The bottle is too cold', why: 'A cold bottle makes it rich, not lean.' },
            { text: 'The injectors are too small', why: 'Look at the duty: there is room. The ECU simply is not asking.' },
          ],
        },
      },
      { id: 'f1', text: 'Set **Fuel added** to **100%** of the chart in the Nitrous kit.', open: { shop: 'nitrous' }, done: (ev, c) => c.tune.nitrous.fuelPct >= 100 },
      {
        id: 'p2',
        text: 'Pull. The AFR on the shot should sit near 12 to 12.5. Watch the injector duty: the injectors now carry the shot\'s fuel too.',
        done: (ev) => pull(ev) && ev.result.events.includes('n2o') && ev.result.samples.filter((s) => s.n2o).every((s) => s.afr < 12.9),
      },
    ],
  },
  {
    id: 'bravado-bottle',
    car: 'bravado',
    num: 4,
    title: 'Bottle pressure is the tune',
    blurb: 'Cold morning, cold bottle.',
    kind: 'lesson',
    module: 'Nitrous',
    intro: 'A cold morning and the bottle heater is off. Same jets as yesterday, but the car feels flat.',
    setup: (t) => {
      t.nitrous = { ...t.nitrous, kit: 'wet', shot: 125, armed: true, retard: 5, onRpm: 3000, offRpm: 6000, heater: false, bottlePsi: 950 };
    },
    shop: ['nitrous', ...DIAG],
    steps: [
      { id: 'p1', text: 'Pull with the shot. Switch on the **Bottle** channel in the log.', open: { tab: 'log' }, done: (ev) => pull(ev) && ev.result.events.includes('n2o') },
      {
        id: 'q1',
        text: 'Rich on the shot and well short of 125 hp.',
        question: {
          prompt: 'Why?',
          options: [
            { text: 'Low bottle pressure: less nitrous flows through the jet, but the fuel side flows the same', correct: true, why: 'Right. Nitrous flow depends on bottle pressure; the fuel solenoid runs off the fuel pump and does not care. Cold bottle, rich shot.' },
            { text: 'The jets are too big', why: 'Bigger jets would make more power, not less.' },
            { text: 'The window switch comes on too late', why: 'It comes on at 3,000 as it should. Look at the AFR while it is on.' },
          ],
        },
      },
      { id: 'h1', text: 'Turn on the **bottle heater** and set it to about **950 psi**.', open: { shop: 'nitrous' }, done: (ev, c) => c.tune.nitrous.heater && c.tune.nitrous.bottlePsi >= 900 && c.tune.nitrous.bottlePsi <= 980 },
      { id: 'p2', text: 'Pull. Now the shot makes its power.', done: (ev, c) => pull(ev) && ev.result.peakPower >= c.stock.peakPower + 100 },
      {
        id: 'q2',
        text: 'The heater can overdo it too.',
        question: {
          prompt: 'What happens if the heater pushes the bottle to 1,100 psi?',
          options: [
            { text: 'More nitrous than the fuel jet was sized for: lean, then knock', correct: true, why: 'Right. Bottle pressure is the tune: too low is rich and soft, too high is lean and dangerous. Most kits are jetted for 900 to 950 psi.' },
            { text: 'More power with no downside', why: 'More nitrous with the same fuel leans the mixture out.' },
            { text: 'Nothing, pressure does not matter on a wet kit', why: 'It matters on every kit. The nitrous side always flows by pressure.' },
          ],
        },
      },
    ],
  },
  {
    id: 'bravado-window',
    car: 'bravado',
    num: 5,
    title: 'The window',
    blurb: 'When it sprays matters as much as how much.',
    kind: 'lesson',
    module: 'Nitrous',
    intro: 'The owner wired the kit to come on at 2,000 rpm and stay on above the rev limiter. He says it "pops a bit".',
    setup: (t) => {
      t.nitrous = { ...t.nitrous, kit: 'wet', shot: 100, armed: true, retard: 4, onRpm: 2000, offRpm: 6400, heater: true, bottlePsi: 950 };
      t.maps.revLimiter = [[5900]];
    },
    shop: ['nitrous', ...DIAG],
    steps: [
      { id: 'p1', text: 'Pull. Listen.', done: (ev) => pull(ev) },
      {
        id: 'q1',
        text: 'Two bangs: one at the start, one at the limiter.',
        question: {
          prompt: 'What causes the one at the limiter?',
          options: [
            { text: 'The limiter cuts fuel while nitrous is still flowing', correct: true, why: 'Right. Nitrous with no fuel to burn lights in the intake. Turn the shot off about 200 rpm below the limiter.' },
            { text: 'Too much timing', why: 'Timing would show as knock, not a bang in the intake.' },
            { text: 'The bottle is too hot', why: 'Bottle pressure is fine at 950.' },
          ],
        },
      },
      {
        id: 'w1',
        text: 'In the Nitrous kit, set the window to come on at **3,000 rpm** and go off at **5,700** (200 under the 5,900 limiter).',
        open: { shop: 'nitrous' },
        done: (ev, c) => c.tune.nitrous.onRpm >= 2800 && c.tune.nitrous.offRpm <= 5750,
      },
      { id: 'p2', text: 'Pull clean.', done: (ev) => pull(ev) && ev.result.events.includes('n2o') && !ev.result.events.some((e) => e.startsWith('backfire') || e === 'n2o-low') },
    ],
  },

  // ================================================================ free play
  ...(['halden', 'kiso', 'ronin', 'bravado'] as CarId[]).map(
    (car): Mission => ({
      id: `${car}-free`,
      car,
      num: 99,
      title: 'Free play',
      blurb: 'No goal, no score. Tune anything.',
      kind: 'free',
      module: 'Free play',
      intro: 'Everything in the Shop, every map open. Your tune is saved as you go.',
      shop: ['intercooler', 'clutch', 'turbo', 'injectors', 'pump', 'octane', 'nitrous', ...DIAG],
    }),
  ),
];

export const missionById = (id: string) => MISSIONS.find((m) => m.id === id);

export const MODULES = ['Dyno basics', 'Fuel', 'Spark', 'Boost', 'Diesel remaps', 'Finding the fault', 'Nitrous', 'Just for fun'];

export function missionsForCar(car: CarId) {
  return MISSIONS.filter((m) => m.car === car).sort((a, b) => a.num - b.num);
}

export const SCHOOL_ORDER = [
  'halden-first',
  'kiso-fuel',
  'kiso-spark',
  'halden-stage1',
  'kiso-boost',
  'kiso-flat',
  'ronin-leak',
  'ronin-plugs',
  'ronin-wideband',
  'halden-eco',
  'halden-stage2',
  'halden-fix',
  'ronin-bigturbo',
  'bravado-shot',
  'bravado-timing',
  'bravado-dry',
  'bravado-bottle',
  'bravado-window',
  'kiso-hardcut',
];
