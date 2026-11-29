export interface QuizQ {
  q: string;
  options: string[];
  answer: number;
  why: string;
}

export interface Level {
  id: 'fundamentals' | 'advanced' | 'master';
  name: string;
  blurb: string;
  missions: string[];
  exam?: boolean;
  quiz: QuizQ[];
}

export const LEVELS: Level[] = [
  {
    id: 'fundamentals',
    name: 'Fundamentals',
    blurb: 'You can run a pull, read the sheet and the log, and fix fuel and spark on a healthy car.',
    missions: ['halden-first', 'kiso-fuel', 'kiso-spark'],
    quiz: [
      { q: 'A diesel makes 340 Nm at 2,000 rpm and 270 Nm at 4,000 rpm. Where is the power higher?', options: ['At 2,000 rpm', 'At 4,000 rpm', 'The same'], answer: 1, why: 'Power is torque × rpm: 340 × 2,000 is less than 270 × 4,000.' },
      { q: 'What does the ECU do with its fuel limits on a diesel?', options: ['Adds them up', 'Uses the highest', 'Uses the lowest'], answer: 2, why: "The fuel chain always takes the lowest of driver's wish, torque limiter, smoke limiter and protection." },
      { q: 'The wideband reads 12.6 where the target is 11.6 on boost. The mixture is…', options: ['Lean', 'Rich', 'On target'], answer: 0, why: 'A higher AFR than target means more air per unit of fuel: lean.' },
      { q: 'A VE cell reads 80% and the pull was 10% lean there. What is the corrected value?', options: ['72%', '88%', '80%, VE does not affect AFR'], answer: 1, why: 'New VE = old VE × measured ÷ target. 10% lean means 10% more air than the ECU thinks: 80 × 1.10 = 88.' },
      { q: 'What is MBT?', options: ['The most boost the turbo can make', 'The least spark advance for the best torque', 'The maximum before the rev limiter'], answer: 1, why: 'Minimum advance for best torque: more timing past it adds heat, not torque.' },
      { q: 'KR shows 3° in the log at 5,500 rpm. What happened?', options: ['The ECU added 3° of timing', 'The engine knocked and the ECU pulled 3°', 'The rev limiter cut in'], answer: 1, why: 'KR is knock retard: timing taken out because knock was heard.' },
      { q: 'You change three maps at once and the car loses 10 hp. What did you learn?', options: ['Which change cost the power', 'Very little: change one thing at a time', 'That the dyno is wrong'], answer: 1, why: 'With three changes you cannot tell which one did it.' },
      { q: 'Which pedal position does a full-throttle dyno pull use from the driver\'s wish?', options: ['The 100% row', 'The 50% row', 'All rows equally'], answer: 0, why: 'Only the full-pedal row is used at full pedal.' },
    ],
  },
  {
    id: 'advanced',
    name: 'Advanced Tuner',
    blurb: 'You can deliver a safe Stage 1 on diesel and petrol, and find faults on customer cars.',
    missions: ['halden-stage1', 'kiso-boost', 'kiso-flat', 'ronin-leak', 'ronin-plugs'],
    quiz: [
      { q: 'A diesel smokes at 1,800 rpm after you raised the smoke limiter. What is the cleaner way to get that fuel in?', options: ['Raise the torque limiter', 'Add boost first so there is more air', 'Advance injection timing a lot'], answer: 1, why: 'More air lets the same fuel burn cleanly. Fuel without air is smoke and heat.' },
      { q: 'LIMP lights halfway through a pull after you raised the boost target. Most likely cause?', options: ['Boost overshoot past the boost limiter', 'Too much smoke', 'The clutch slipped'], answer: 0, why: 'Raise the limiter about 150 mbar above the target, within the turbo\'s safe range.' },
      { q: 'Injector duty climbs after a VE correction but the top end stays lean and fuel pressure falls. The fault is…', options: ['The VE table', 'The fuel pump', 'The injectors are too big'], answer: 1, why: 'The ECU asked for more fuel and it did not arrive: the pump cannot hold rail pressure.' },
      { q: 'Boost falls short of target while WGDC sits at 100%. Where do you look?', options: ['A leak after the compressor', 'The spark plugs', 'The AFR target'], answer: 0, why: 'The controller is giving everything; pressure is escaping somewhere.' },
      { q: 'Black and silver specks on a spark plug insulator mean…', options: ['Oil fouling', 'Detonation', 'Too rich'], answer: 1, why: 'The specks are aluminium from the piston: the engine has been knocking.' },
      { q: 'About how much does each degree of extra diesel injection advance add to peak cylinder pressure here?', options: ['0.5 bar', '4 to 5 bar', '40 bar'], answer: 1, why: 'Small changes add up quickly: three degrees is over 13 bar.' },
      { q: 'Why run 11.5 AFR on boost instead of 12.8?', options: ['More power', 'The extra fuel cools the chamber and holds off knock', 'Lower fuel use'], answer: 1, why: 'Peak power is near 12.8, but the margin against knock and heat matters more on boost.' },
      { q: 'More boost on a petrol engine usually needs…', options: ['More fuel and less timing', 'Less fuel and more timing', 'No other changes'], answer: 0, why: 'More air needs more fuel, and higher cylinder pressure brings the knock limit down.' },
    ],
  },
  {
    id: 'master',
    name: 'Master Tuner',
    blurb: 'Big turbos, nitrous, eco tunes and other people\'s mistakes, plus the practical exam.',
    missions: ['halden-stage2', 'halden-eco', 'halden-fix', 'ronin-wideband', 'ronin-bigturbo', 'bravado-shot', 'bravado-timing', 'bravado-dry', 'bravado-bottle', 'bravado-window'],
    exam: true,
    quiz: [
      { q: 'A 100 shot adds about how much power at 3,000 rpm compared with 6,000 rpm?', options: ['Twice as much', 'About the same', 'Half as much'], answer: 1, why: 'Fixed flow per second means fixed extra power. The torque gain is what changes with rpm.' },
      { q: 'Rule of thumb for timing on nitrous?', options: ['Add 2° per 50 hp', 'Take out about 2° per 50 hp', 'No change'], answer: 1, why: 'Nitrous burns faster, so peak pressure comes sooner. Less advance keeps it after top dead centre.' },
      { q: 'A cold bottle at 650 psi on a wet kit makes the shot…', options: ['Lean', 'Rich and weak', 'Unchanged'], answer: 1, why: 'Less nitrous flows, but the fuel side flows the same.' },
      { q: 'Why turn the nitrous off 200 rpm below the rev limiter?', options: ['To save nitrous', 'So the limiter never cuts fuel while nitrous flows', 'Because power falls off anyway'], answer: 1, why: 'Nitrous with no fuel to burn lights in the intake: a backfire.' },
      { q: 'The plug is sooty, EGT is low, power is down, and the wideband reads on target. Best call?', options: ['Add timing', 'The wideband reads lean; the real mixture is rich', 'Raise boost'], answer: 1, why: 'One sensor disagrees with everything else. Check it against a reference.' },
      { q: 'An eco diesel tune keeps power the same but lowers EGT mainly by…', options: ['Adding fuel', 'Adding air (boost) and a touch of advance', 'Retarding injection'], answer: 1, why: 'More air per unit of fuel burns cooler; a little earlier injection burns more of it near the top.' },
      { q: 'A hybrid turbo makes 2 bar but the injectors hit 98% duty. Next step?', options: ['Raise the AFR target', 'Fit bigger injectors (and check the pump)', 'Lower the rev limiter'], answer: 1, why: 'The injectors are out of time. Leaning the target only hides it.' },
      { q: 'You inherit a tune that smokes, slips the clutch and overspeeds the turbo. Where do you start?', options: ['Add more power first', 'Make it safe first, then win back speed', 'Turn knock control off'], answer: 1, why: 'Safety lines first: smoke, clutch, turbo, pressure. Then put power back carefully.' },
    ],
  },
];
