# CarTune

A remap simulator and tuning school that runs in the browser. Strap a car to the dyno, change the ECU maps, make a pull and see what happened, and why.

Every car, engine and number in CarTune is made up for training. The physics are simplified so cause and effect are easy to see. Nothing here is advice for tuning a real car.

## What's in it

**The dyno**
- A pixel-art dyno bay: wheels and rollers spin, the exhaust smokes (black when a diesel is over-fuelled), hard cuts spit flames, a broken engine steams.
- Warning lights: LIMP, TURBO, EGT, SMOKE / LEAN, KNOCK, CLUTCH, N2O.
- Gauges for rpm, boost (or nitrous bottle pressure) and wideband AFR / cylinder pressure, plus a live strip (gear, speed, power, timing, knock, motor health).
- **Run pull**, **Hold** at any rpm, **Lift**, **Key off**, pedal at 50, 80 or 100%.
- Dyno sheet with the stock curve and your last pull. Drag across it to replay any moment.
- Datalog with switchable channels (boost, AFR and target, timing, knock retard, injector duty, fuel pressure, EGT, smoke, cylinder pressure and more).
- **Fuel chain** for the diesel ("the ECU uses the lowest") and an **ECU at this moment** view for the petrol cars.
- Synthesised engine sound: firing note, diesel clatter, turbo whistle, blow-off, knock pings and pops.

**ECU maps**
- Diesel: driver's wish, torque limiter, smoke limiter, boost target, boost limiter, injection timing, rev limiter.
- Petrol: fuel VE, AFR target, ignition timing, boost target, overboost cut, rev limiter (soft or hard cut).
- Heat-map tables with drag-to-select, −/+ steps, ±%, Set, Smooth, Undo and Reset. Cells show what changed from stock, what the last pull used, and what is past the safe line. A 3D view you can turn.
- **Apply correction** on the VE table: new VE = old VE × measured AFR ÷ target AFR.
- Parts & shop: intercooler, clutch, hybrid turbo, injectors, fuel pump, octane, knock control, smoke test, wideband check, spark plugs, and a wet/dry nitrous kit with shot size, timing retard, window switch, dry fuel and bottle heater.

**After every pull**
- A safety badge (Safe, Risky, Engine killer), a score out of 100 and up to three stars.
- **Do this next**: the exact move, which map it is in, which cells and how many taps. One button opens the map with those cells selected.
- **What changed since the last pull** and the result in hp and Nm.
- **Why it happened**: plain-language explanations of smoke, limp mode, knock, lean mixtures, clutch slip, cylinder pressure and the rest, each linked to the map that caused it.

**Garage and school**
- Four cars: a 2.0 common-rail diesel saloon, a 2.0 turbo coupé, a 3.0 turbo six and a 5.7 V8 with nitrous.
- 19 jobs: stage tunes (Stage 1, Stage 2, Eco, fix someone else's tune, big turbo), step-by-step lessons with make-the-call questions, customer cars with real faults (a weak fuel pump, a boost leak, a wideband that lies), five nitrous lessons, and a hard-cut just for fun. Plus free play on every car.
- Handbook, Turbos and Nitrous books (23 pages with diagrams).
- A spark plug reader in 3D: seven conditions, firing end or whole plug, and the ground-strap timing line.
- Certification: Fundamentals, Advanced Tuner and Master Tuner, with quizzes, a practical exam (a new broken map every day) and a downloadable certificate.

Progress, stars and your tunes are saved in the browser.

## Run it

You need Node 20 or newer.

```bash
npm install
npm run dev
```

Then open the address it prints (usually http://localhost:5173).

```bash
npm run build     # type-check and build to dist/
npm run preview   # serve the build locally
```

The build uses relative paths, so `dist/` works from any folder or static host.

## Publish it on GitHub Pages

This repo includes `.github/workflows/deploy.yml`. In the repo on GitHub go to **Settings → Pages** and set **Source** to **GitHub Actions**. Every push to `main` then builds the app and publishes it at `https://<your-user>.github.io/cartune/`.

## How the simulation works

Everything lives in `src/sim/` and has no UI code in it.

- `cars.ts`: the four cars, their map definitions (axes, units, steps, safe lines, rules of thumb) and their stock maps.
- `physics.ts`: air density, charge temperature, turbo spool and choke, volumetric efficiency, MBT and the knock limit.
- `engine.ts`: one simulation step.
  - Diesel: the fuel chain picks the lowest of driver's wish, torque limiter, smoke limiter and protection; boost follows the boost target with a little overshoot; torque comes from fuel, injection timing and AFR; smoke, EGT, cylinder pressure, clutch slip and limp mode follow from that.
  - Petrol: speed-density fuelling from the VE table and AFR target, injector duty and a fuel pump that can run out, a wastegate controller with leaks and overboost cut, spark against MBT and a knock limit that moves with boost, air temperature, AFR, octane and nitrous; knock control pulls timing.
  - Nitrous: a jet meters a fixed flow per second, scaled by bottle pressure; wet kits bring their own fuel, dry kits ask the ECU.
- `runner.ts`: the dyno itself: key on and off, pulls, holds, coast-down, logging and the pull summary.
- `analysis.ts`: causes ("why it happened"), the safety badge, star goals, the score, the "do this next" advice and the change summary.
- `tuneOps.ts`: map edits and the VE correction.

Content (jobs, lessons, handbook, quizzes, plug pages, glossary) is in `src/content/`, and the interface in `src/ui/`.

Two scripts help when you change the physics or add a job:

```bash
npm run calibrate        # stock and modified pulls for every car, printed as tables
npm run check:missions   # runs each job's setup and a sample solution through the goals and the coach
```

## Adding a job

Add an entry to `MISSIONS` in `src/content/missions.ts`: pick a car, write the intro, optionally change the starting tune or hardware in `setup`, list what the shop may sell, then give it either `goals` (stars, with the coach working out advice on its own) or `steps` (a scripted lesson, with checks and questions), or both.

## Tech

React 19, TypeScript, Vite, Zustand and three.js (only for the spark plug viewer, loaded when you open it). Fonts: Barlow, Barlow Condensed and Silkscreen via Fontsource.

## License

MIT. See `LICENSE`.
