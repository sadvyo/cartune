export interface Page {
  id: string;
  title: string;
  summary: string;
  body: string[];
  diagram?: 'chain' | 'afr' | 'spark' | 'turbo' | 'shot' | 'bottle' | 'sheet';
}
export interface Book {
  id: string;
  title: string;
  blurb: string;
  pages: Page[];
}

export const BOOKS: Book[] = [
  {
    id: 'handbook',
    title: 'Handbook',
    blurb: 'How a pull works, how to read it, and what each map does.',
    pages: [
      {
        id: 'dyno',
        title: 'How a dyno pull works',
        summary: 'Rollers, gears and why we pull in 4th.',
        diagram: 'sheet',
        body: [
          'The car sits with its driven wheels on heavy rollers. In a high gear at full pedal, the engine sweeps from low rpm to the redline while the rollers soak up the power. The dyno measures how fast the rollers speed up and works backwards to torque and power.',
          'We pull in 4th: low enough to finish the sweep in a few seconds, high enough that the rollers load the engine properly. A pull that is too short hides problems that only show with heat.',
          '**Power is torque × rpm.** That is why a diesel with a flat torque curve still makes its peak power near the top: the same torque, turned faster. Power in hp = torque in Nm × rpm ÷ 7,121.',
          'Every pull here is the same recipe, so if you change one thing and pull again, the difference on the sheet is your change. Change one thing at a time.',
        ],
      },
      {
        id: 'reading',
        title: 'Reading the sheet and the log',
        summary: 'Curves, peaks, and the channels that explain them.',
        body: [
          'The **dyno sheet** shows what the engine made. The dashed lines are stock; the faint lines are your previous pull. Look at the whole curve, not just the peak: a tune that adds 10 hp at the top and loses 30 Nm in the middle is slower on the road.',
          'The **log** shows why. Each channel has its own scale, so read the shape and where things happen. Drag across it to read every channel at one instant.',
          'Good habits: check AFR against its target, then knock or cylinder pressure, then EGT, then boost against its target. If one of them is wrong, the power figure does not matter yet.',
          'When two pulls differ, find the first rpm where the logs part ways. That is usually where the cause is.',
        ],
      },
      {
        id: 'diesel-chain',
        title: 'Diesel: the fuel chain',
        summary: "Driver's wish, torque limiter, smoke limiter: the lowest wins.",
        diagram: 'chain',
        body: [
          "A diesel has no throttle: the amount of fuel injected sets the power. The ECU works out several fuel limits every few milliseconds and **always uses the lowest one**.",
          "The **driver's wish** turns pedal position into a fuel request. The **torque limiter** is a ceiling for each rpm, there to protect the clutch, gearbox and engine. The **smoke limiter** caps fuel to the air in the cylinder so it can all burn. **Protection** cuts in for limp mode and the rev limiter.",
          'At full pedal on a stock car, the torque limiter usually decides from about 2,000 rpm up, and the smoke limiter decides below that, while the turbo is still building boost.',
          'A Stage 1 remap is mostly about moving these limits up together, in the right order: air first, then fuel.',
        ],
      },
      {
        id: 'diesel-smoke',
        title: 'Diesel: air, smoke and heat',
        summary: 'Why a diesel smokes, and why more boost cools it.',
        diagram: 'afr',
        body: [
          'Diesels run lean: 20 to 25 parts of air to one of fuel at full load is normal. Below about **AFR 17** some fuel cannot find oxygen in time and leaves as **black smoke**: soot, wasted fuel and heat.',
          'Each row of the smoke limiter is an amount of air in mg per stroke. Divide the row by the cell and you get the AFR that cell allows. 900 mg of air and 48 mg of fuel is AFR 18.75: clean.',
          'Exhaust temperature follows the same logic. More fuel for the same air burns hotter and later. More air for the same fuel burns cooler. That is why an eco tune adds boost, not fuel.',
          'Want more fuel? Give it more air first: raise the boost target, then the smoke limiter rows that the new air uses.',
        ],
      },
      {
        id: 'diesel-timing',
        title: 'Diesel: injection timing and cylinder pressure',
        summary: 'Earlier injection: a bit more power, a lot more pressure.',
        body: [
          'Diesel fuel takes a moment to light after it is injected. **Injection timing** is how many degrees before the piston reaches the top the injector opens.',
          'Earlier injection burns more of the fuel near the top, where it pushes hardest: a little more power and cooler exhaust. But it also raises peak **cylinder pressure**, about 4 to 5 bar for every degree.',
          'Go too early and the fuel burns while the piston is still rising. The pressure has nowhere to go: you hear a hard knock, and rods bend and head gaskets lift.',
          'Half a degree to two degrees over stock is plenty. Keep peak cylinder pressure under about 160 bar on this engine.',
        ],
      },
      {
        id: 'petrol-afr',
        title: 'Petrol: air-fuel ratio',
        summary: '14.7, 12.5, 11.5: what each mixture is for.',
        diagram: 'afr',
        body: [
          'Petrol burns completely at **14.7** kg of air for each kg of fuel. That is where an engine cruises, for economy and a clean catalyst.',
          'At full load you run richer. Peak power is around 12.5 to 13.0. On boost you go richer still, 11.5 to 12.0, because the extra fuel cools the chamber and holds back knock.',
          'Leaner than target on boost is the dangerous direction: hotter pistons and valves, higher EGT, and knock. Richer than 11 just washes power away.',
          'The wideband sensor measures the real AFR in the exhaust. Trust it, but check it agrees with the other evidence: EGT, power and the colour of the plugs.',
        ],
      },
      {
        id: 'petrol-ve',
        title: 'Petrol: the VE table',
        summary: "The ECU's model of the engine, and how to correct it.",
        body: [
          'A speed-density ECU works out how much air is in each cylinder from manifold pressure, air temperature and a table of **volumetric efficiency**: how well the engine fills at each rpm and load.',
          'It then divides that air by the AFR target to get the fuel. So if the VE table guesses low, the engine gets more air than the ECU thinks and runs **lean**. If it guesses high, it runs rich.',
          '**Correction rule:** new VE = old VE × measured AFR ÷ target AFR. Lean by 10% means VE up by 10%. Apply correction does this for every cell the pull used, weighted by how long it sat in each.',
          'If a cell stays lean after a correction and the injector duty went up, the table is not the problem. The fuel is being asked for and not arriving: look at the pump and injectors.',
        ],
      },
      {
        id: 'petrol-spark',
        title: 'Petrol: spark, MBT and knock',
        summary: 'Find the torque, find the edge, step back.',
        diagram: 'spark',
        body: [
          'The flame takes time to cross the cylinder, so the spark fires before the piston reaches the top. More advance moves peak pressure earlier. The best point is **MBT**: the least advance that gives the most torque.',
          'Past MBT, more advance makes no extra torque, just heat. And before you get there, a boosted engine on pump fuel usually hits **knock** first: the end of the mixture explodes on its own.',
          'Knock control listens with a sensor and pulls timing when it hears knock. It shows in the log as **KR**. It saves the engine, but costs power, so the map should not rely on it.',
          'Add timing 1° at a time. Stop at the first KR or when torque stops rising, then take 1 to 2° back out. More boost, hotter air and leaner mixtures all need less timing.',
        ],
      },
      {
        id: 'rev-limiter',
        title: 'Limiters and safe lines',
        summary: 'Rev limiters, boost limiters and the lines not to cross.',
        body: [
          'A **rev limiter** stops the engine spinning past what its valvetrain can follow. A soft cut takes fuel away gradually; a hard cut chops it all at once and bangs as unburnt fuel lights in the exhaust.',
          'A **boost limiter** (overboost cut) is the ECU watching for boost it never asked for, like a stuck wastegate. Real boost always overshoots a little as the turbo spools, so it needs room above the target.',
          'The safe lines in this sim: diesel EGT under about 780 °C, cylinder pressure under about 160 bar, turbo under 2,700 mbar; petrol EGT under about 920 °C, no knock, AFR within 0.3 of target on boost.',
          'Every star in the Garage is one of these lines. Power is easy; power that the customer can drive home every day is the job.',
        ],
      },
    ],
  },
  {
    id: 'turbos',
    title: 'Turbos',
    blurb: 'Boost, spool, control, leaks and heat.',
    pages: [
      {
        id: 'turbo-basics',
        title: 'How a turbo makes boost',
        summary: 'Exhaust spins a turbine, the turbine spins a compressor.',
        diagram: 'turbo',
        body: [
          'Exhaust gas leaving the engine spins a **turbine**. On the same shaft, a **compressor** wheel pushes intake air into the engine above atmospheric pressure. That extra pressure is **boost**.',
          'More air in the cylinder means room for more fuel, and fuel is power. On a diesel, boost is what lets the smoke limiter allow more fuel without smoke.',
          'Boost is shown two ways. A boost gauge reads pressure **above** the air around it (gauge). ECUs often use **absolute** pressure: 1,013 mbar absolute is no boost at all; 2,350 mbar absolute is 1.34 bar on a gauge.',
          'Every turbo has a range where it works well. Past it, the wheels spin too fast, the air gets hot for little gain, and the bearings wear.',
        ],
      },
      {
        id: 'spool',
        title: 'Spool, lag and the VGT',
        summary: 'Why boost takes a moment to arrive.',
        body: [
          'At low rpm there is little exhaust energy, so the turbo cannot make much boost: it has to **spool** up. The delay you feel is lag.',
          'Diesels use a **variable geometry turbo** (VGT): vanes around the turbine close at low rpm to speed up the exhaust and spool it early, then open to let it breathe at the top.',
          'A bigger turbo flows more air at the top but spools later. On the dyno you see it as a curve that starts later and keeps climbing longer.',
          'This is why diesels are smoke-limited at the bottom of a pull: boost has not arrived yet, so there is not enough air for the fuel the other maps would allow.',
        ],
      },
      {
        id: 'turbo-control',
        title: 'Boost control, limiters and limp mode',
        summary: 'The target, the controller and the panic line.',
        diagram: 'turbo',
        body: [
          'The ECU has a **boost target** and a controller that chases it, with a wastegate (petrol) or VGT vanes (diesel). **WGDC** in the log shows how hard the controller is working: 100% means it has nothing left.',
          'Controllers overshoot a little when boost first arrives. That is normal, and it is why the **boost limiter** needs room above the target.',
          'If real boost passes the limiter, the ECU assumes something is broken and drops into **limp mode**: fuel and boost cut until the key goes off. On the dyno you see a pull that falls flat halfway.',
          'Raise the target in small steps (50 to 100 mbar, or 0.1 bar), raise the limiter to match, and check AFR, knock and EGT every time.',
        ],
      },
      {
        id: 'leaks',
        title: 'Boost leaks',
        summary: 'When the turbo works flat out and boost still falls short.',
        body: [
          'A split hose or loose clamp after the compressor lets pressurised air escape. The controller sees boost below target and works the turbo harder: **WGDC goes to 100%** and boost still falls short.',
          'The turbo spinning harder heats the air more, so a leak can also bring knock with it.',
          'A **smoke test** finds it: smoke is pumped into the intake under light pressure and you watch where it comes out.',
          'Rule: if the target did not change and boost did, look for a leak before you touch a map.',
        ],
      },
      {
        id: 'heat',
        title: 'Heat: intercoolers and IAT',
        summary: 'Compressing air heats it. Cool air is dense air.',
        body: [
          'Squeezing air heats it. At 1.5 bar the air leaving a compressor can be well over 100 °C. Hot air is thin and it makes petrol engines knock.',
          'An **intercooler** is a radiator for the charge air. A bigger one brings intake air temperature (**IAT**) closer to the outside air.',
          'On a diesel, cooler denser air means more air mass at the same boost: more fuel can burn without smoke, and EGT drops.',
          'IAT also creeps up over a run as everything heat-soaks. A tune that is right on the first pull can knock on the third.',
        ],
      },
      {
        id: 'fuelsys',
        title: 'Feeding it: injectors and pumps',
        summary: 'Duty cycle, fuel pressure and when each runs out.',
        body: [
          'Injectors are only open for part of each engine cycle. **Injector duty** is that part, as a percentage. At high rpm a cycle lasts a few milliseconds; past about 90% the injector is nearly always open and cannot give more.',
          'The **fuel pump** keeps the rail at pressure. If demand passes what it can flow, rail pressure falls, the injectors deliver less than the ECU thinks, and the mixture goes lean, usually at the top of the pull.',
          'How to tell them apart in the log: injector limit shows duty near 100%. Pump limit shows duty normal or rising, and **fuel pressure falling**.',
          'Bigger injectors need the ECU to know their size. In this sim the shop sets it for you, so the fuel maths still adds up.',
        ],
      },
    ],
  },
  {
    id: 'nitrous',
    title: 'Nitrous',
    blurb: 'Where the power comes from, and what kills a motor on the bottle.',
    pages: [
      {
        id: 'n2o-what',
        title: 'What nitrous is and where the power comes from',
        summary: 'Extra oxygen, so extra fuel can burn.',
        diagram: 'shot',
        body: [
          'Nitrous oxide is stored as a liquid under pressure. In the heat of combustion it breaks apart and releases oxygen: about a third of its mass, against a fifth for air.',
          'More oxygen lets more fuel burn, and more fuel burned is more power. The nitrous itself is not a fuel.',
          'It also cools the intake charge as it turns from liquid to gas, which helps density a little.',
          'A "100 shot" is a jet pair sized to add about 100 hp at the crank, with the bottle at the right pressure.',
        ],
      },
      {
        id: 'n2o-parts',
        title: 'The parts of a kit',
        summary: 'Bottle, solenoids, jets, nozzle, switches.',
        body: [
          'The **bottle** holds liquid nitrous. A **heater** warms it to the right pressure.',
          'Feed lines run to **solenoids**: electric valves that open when the kit sprays. A wet kit has two, one for nitrous and one for fuel.',
          '**Jets** are small brass restrictors that meter the flow. The jet sizes set the shot.',
          'A **nozzle** sprays into the intake. Switches decide when it sprays: arming switch, full-throttle switch and window switch.',
        ],
      },
      {
        id: 'n2o-wetdry',
        title: 'Dry, wet and direct port',
        summary: 'Who brings the fuel.',
        body: [
          'A **wet** kit sprays fuel together with the nitrous through its own nozzle. The fuel side is metered by its own jet and runs off the fuel pump, so the engine ECU does not need to know.',
          'A **dry** kit sprays only nitrous. The ECU has to add the fuel through the injectors, so the injectors and pump carry the extra load. If the ECU adds too little, it goes lean on the shot.',
          'A **direct port** kit has a nozzle in each runner, so every cylinder gets the same share. That is how big shots stay safe.',
          'In the sim the dry kit has a "fuel added" setting: 100% means the ECU adds the fuel the shot needs.',
        ],
      },
      {
        id: 'n2o-jets',
        title: 'Jets and the fixed-flow rule',
        summary: 'Why a shot adds the same hp everywhere.',
        diagram: 'shot',
        body: [
          'A jet passes a fixed flow of nitrous **per second**, set by its size and the bottle pressure. It does not care about rpm.',
          'A fixed flow per second gives a fixed amount of extra energy per second, and energy per second is horsepower. So a 75 shot adds about 75 hp from where it comes on to the top.',
          'Torque is the other way round: the same extra power at low rpm is a huge torque hit, and much less at high rpm. That is the punch you feel, and the shock the drivetrain feels.',
          'The nitrous jet and the fuel jet are a pair, sized together for one bottle pressure.',
        ],
      },
      {
        id: 'n2o-bottle',
        title: 'Bottle pressure is the tune',
        summary: '900 to 950 psi, every pass.',
        diagram: 'bottle',
        body: [
          'Nitrous flow through the jet depends on **bottle pressure**, and bottle pressure depends on temperature. A cold bottle can sit at 650 psi; a warm one at 950.',
          'The fuel side of a wet kit does not change with bottle pressure. So a cold bottle sprays less nitrous with the same fuel: **rich** and soft. A hot one sprays more: **lean**, with knock close behind.',
          'Most kits are jetted for **900 to 950 psi**. A bottle heater holds it there.',
          'Pressure also drops during a pass as the bottle cools, so a long pass ends richer than it started.',
        ],
      },
      {
        id: 'n2o-timing',
        title: 'Timing, octane and plugs',
        summary: 'About 2° less per 50 hp.',
        body: [
          'Extra oxygen makes the mixture burn faster and hotter, so peak pressure arrives sooner. The same spark timing is now too early: that is knock.',
          'Rule of thumb: take out about **2° for every 50 hp** of shot. A 150 shot wants about 6° less than the engine runs without it.',
          'Higher octane fuel gives more margin. Colder spark plugs with a smaller gap help too: a hot plug tip can light the mixture on its own.',
          'Read the plugs after a nitrous pass. Specks on the insulator mean detonation: more retard, or a smaller shot.',
        ],
      },
      {
        id: 'n2o-window',
        title: 'When it sprays: window switches',
        summary: 'On late enough, off before the limiter.',
        body: [
          'A **window switch** only lets the kit spray between two rpm points.',
          'Come on too low and there is not enough airflow to carry the nitrous and fuel into the cylinders. It pools in the intake and can light there: a **backfire** that splits manifolds. 3,000 rpm is a common on-point.',
          'Turn it off about **200 rpm below the rev limiter**. If the limiter cuts fuel while nitrous still flows, the cylinders get oxygen with nothing to burn and the intake bangs.',
          'Progressive controllers ramp the shot in over a second or two, so the tyres and the drivetrain are not hit all at once.',
        ],
      },
      {
        id: 'n2o-killers',
        title: 'What kills a motor on nitrous',
        summary: 'Lean, early, hot, and late at the limiter.',
        body: [
          '**Lean on the shot:** a hot bottle, a dry kit not adding enough fuel, a fuel pump that cannot keep up. Melted pistons follow.',
          '**Too much timing:** detonation, cracked ring lands, broken pistons.',
          '**Spraying too low or into the limiter:** backfires.',
          'Make the first pass small, read the log and the plugs, and step up one jet size at a time.',
        ],
      },
    ],
  },
];

export const bookById = (id: string) => BOOKS.find((b) => b.id === id) ?? BOOKS[0];

export function pageIndex(topic: string): { book: string; page: number } | undefined {
  for (const b of BOOKS) {
    const i = b.pages.findIndex((p) => p.id === topic);
    if (i >= 0) return { book: b.id, page: i };
  }
  return undefined;
}
