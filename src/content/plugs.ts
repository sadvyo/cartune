import type { PlugCondition } from '../sim/plugs';

export interface PlugPage {
  id: PlugCondition;
  name: string;
  title: string;
  body: string;
  fix: string;
  /** degrees of timing this look usually means, relative to right */
  timing: number;
}

export const PLUG_PAGES: PlugPage[] = [
  {
    id: 'healthy',
    name: 'Healthy',
    title: 'The reference: a healthy plug',
    body: 'The insulator nose is light tan to grey, dry and clean. The electrodes have crisp, square edges. The colour change on the ground strap sits right at the bend: the timing is where this plug wants it.',
    fix: 'Nothing to fix. Change timing a degree at a time from here, if at all.',
    timing: 0,
  },
  {
    id: 'soot',
    name: 'Soot',
    title: 'Carbon fouled',
    body: 'Dry, velvety black soot over the nose and the electrodes. The engine has been running rich, the spark is weak, or the plug is too cold for the way the car is used.',
    fix: 'Check the real mixture. If the wideband says it is fine and the plug says rich, suspect the wideband.',
    timing: -1,
  },
  {
    id: 'wet',
    name: 'Wet fuel',
    title: 'Wet with fuel',
    body: 'Wet, shiny and smelling of petrol. The mixture went in and never lit: a dead coil, flooding, or a mixture so rich it misfired.',
    fix: 'Find the misfire first: coil, plug gap, then mixture.',
    timing: -1,
  },
  {
    id: 'oil',
    name: 'Oil',
    title: 'Oil fouled',
    body: 'Wet, black and oily, sometimes with crusty deposits. Oil is getting past the piston rings or the valve guides.',
    fix: 'Not something a map can fix. Compression and leak-down test, then the engine comes apart.',
    timing: 0,
  },
  {
    id: 'lean',
    name: 'Lean / hot',
    title: 'Lean or too hot',
    body: 'A chalk-white, blistered insulator. The electrode edges look glazed or rounded by heat. Too lean, too much timing, or too hot a heat range.',
    fix: 'Richen the load areas, take a little timing out, or fit a colder plug.',
    timing: 1.5,
  },
  {
    id: 'detonation',
    name: 'Detonation',
    title: 'Detonation damage',
    body: 'Black or shiny silver specks peppered over the nose: bits of aluminium from the piston. Sometimes a chipped insulator or a ground strap closed up or bent. The colour change runs down past the bend.',
    fix: 'Take timing out where it knocked, turn knock control on, and check the fuel. Then read a fresh plug.',
    timing: 3,
  },
  {
    id: 'worn',
    name: 'Worn',
    title: 'Worn out',
    body: 'A rounded centre electrode and a gap worn wide open. It takes more voltage to fire and starts to misfire under boost first.',
    fix: 'Replace and gap it correctly. Boosted engines want a tighter gap than stock.',
    timing: 0,
  },
];
