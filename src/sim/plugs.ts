import type { Hardware, PullResult } from './types';

export type PlugCondition = 'healthy' | 'soot' | 'wet' | 'oil' | 'lean' | 'detonation' | 'worn';

/** What a spark plug would look like after the last pull. Plugs see the real mixture, not the wideband's opinion. */
export function plugCondition(r: PullResult | undefined, hw: Hardware): PlugCondition {
  if (hw.faults.wornPlugs) return 'worn';
  if (!r) return 'healthy';
  if (r.maxKnock > 0.8 || r.maxKr > 3) return 'detonation';
  const wot = r.samples.filter((s) => s.pedal > 0.9 && s.afrReal !== undefined && s.rpm > 3000 && !s.n2o);
  if (!wot.length) return 'healthy';
  const avg = wot.reduce((a, s) => a + (s.afrReal ?? 12.5), 0) / wot.length;
  if (avg < 9.8) return 'wet';
  if (avg < 10.9) return 'soot';
  if (avg > 12.9 || r.peakEgt > 960) return 'lean';
  return 'healthy';
}
