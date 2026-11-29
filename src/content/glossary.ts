/** Plain-language definitions shown when you hover or tap an underlined word. */
export const GLOSSARY: Record<string, string> = {
  ecu: 'Engine control unit: the computer that decides fuel, boost and spark from its maps.',
  rpm: 'Revolutions per minute: how fast the crankshaft is turning.',
  boost: 'Pressure the turbo pushes into the engine, above the air around it.',
  'limp mode': 'A safe mode the ECU drops into when it thinks something has broken: little boost, little fuel.',
  afr: 'Air-fuel ratio: kilograms of air for each kilogram of fuel. 14.7 burns petrol completely.',
  egt: 'Exhaust gas temperature, measured before the turbo.',
  ve: 'Volumetric efficiency: how full the cylinder gets compared with its size. The ECU works out fuel from it.',
  mbt: 'Minimum advance for best torque: the spark timing where torque stops rising.',
  knock: 'Fuel that explodes on its own instead of burning smoothly. A pressure spike that hammers the piston.',
  knocking: 'Fuel that explodes on its own instead of burning smoothly. A pressure spike that hammers the piston.',
  kr: 'Knock retard: timing the ECU took out because it heard knock.',
  'knock retard': 'Timing the ECU took out because it heard knock.',
  'injector duty': 'How much of each engine cycle the injector is open. Near 100% it has no time left.',
  'cylinder pressure': 'The peak pressure inside the cylinder as the fuel burns. Too much bends rods and lifts head gaskets.',
  'black smoke': 'Soot from fuel that had no air to burn with.',
  'smoke limiter': 'The diesel map that caps fuel to the air in the cylinder, so it cannot smoke.',
  'torque limiter': "The diesel map that caps fuel at each rpm, whatever the pedal asks for.",
  "driver's wish": 'The map that turns pedal position into a fuel request.',
  timing: 'When the spark fires (petrol) or the injector opens (diesel), in degrees before the piston reaches the top.',
  wastegate: 'A valve that lets exhaust bypass the turbine, to stop boost rising further.',
  wgdc: 'Wastegate duty cycle: how hard the controller holds the wastegate shut. 100% means the turbo is giving everything.',
  wideband: 'An oxygen sensor in the exhaust that measures the real AFR.',
  intercooler: 'A radiator for the charge air. Cooler air is denser and less likely to knock.',
  'fuel pressure': 'Pressure in the fuel rail. If it drops, the injectors deliver less than the ECU thinks.',
  overboost: 'Boost above what the ECU allows. It cuts fuel to protect the engine.',
  nitrous: 'Nitrous oxide. It breaks down in the heat of combustion and releases extra oxygen to burn extra fuel.',
  'window switch': 'A switch that only lets the nitrous spray between two rpm points.',
  'bottle pressure': 'Pressure in the nitrous bottle. It sets how much nitrous flows through the jet.',
  'spark plug': 'The plug that lights the mixture. Its colour records how the engine has been running.',
  'fuel chain': 'The ECU works out several fuel limits and always uses the lowest one.',
  dyno: 'A rolling road that measures the power the car puts down.',
};

const TERMS = Object.keys(GLOSSARY).sort((a, b) => b.length - a.length);
const RE = new RegExp(`\\b(${TERMS.map((t) => t.replace(/[.*+?^${}()|[\]\\']/g, '\\$&')).join('|')})\\b`, 'gi');

export type Piece = { t: 'text' | 'bold' | 'term'; v: string; def?: string };

/** Split text into plain, **bold** and glossary-term pieces. Each term is marked only once per block. */
export function parseRich(text: string, used = new Set<string>()): Piece[] {
  const out: Piece[] = [];
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  for (const part of parts) {
    if (!part) continue;
    if (part.startsWith('**') && part.endsWith('**')) {
      out.push({ t: 'bold', v: part.slice(2, -2) });
      continue;
    }
    let last = 0;
    part.replace(RE, (m, _g, idx: number) => {
      const key = m.toLowerCase();
      if (used.has(key) || (key === 'knock' && used.has('knocking'))) return m;
      used.add(key);
      if (idx > last) out.push({ t: 'text', v: part.slice(last, idx) });
      out.push({ t: 'term', v: m, def: GLOSSARY[key] });
      last = idx + m.length;
      return m;
    });
    if (last < part.length) out.push({ t: 'text', v: part.slice(last) });
  }
  return out;
}
