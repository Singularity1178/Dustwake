// What inspecting a mana part says about it (view/hudHi.ts: inspectPanel), read off the works (sim/mana.ts). A stand-in
// until mana has a panel of its own: any thing with a row in content/mana.ts gets its lines here by itself. Pure text.
import { isManaLine } from "../content/mana";
import { manaReading } from "../sim/mana";
import type { Area } from "../world/area";

const n1 = (n: number) => String(Math.round(n * 100) / 100);
const signed = (n: number) => (n > 0 ? "+" : "") + n1(n);
/** Mana stored, in whole units: never "full" before it is. */
const units = (held: number, holds: number) => `${Math.floor(held + 1e-6)} / ${Math.round(holds)}`;

/** The lines for one prop. None: it has nothing to do with mana. */
export function manaLines(area: Area, propId: string): string[] {
  const r = manaReading(area, propId), p = area.prop(propId);
  if (!r || !p) return [];
  const out: string[] = [];
  if (r.makes) out.push(`Makes: ${n1(r.makes)} mana/s`);
  if (r.draws) out.push(`Draws: ${n1(r.draws)} mana/s (gets ${n1(r.gets)})`);
  if (r.holds) out.push(`Stored: ${units(r.held, r.holds)} mana (${signed(r.gain)}/s)`);
  if (!r.net) out.push(isManaLine(p.kind) ? "Line: carries nothing" : "Line: not connected");
  else {
    const { made, wanted, held, holds, gain } = r.net;
    out.push(`Line: ${n1(made)}/s made, ${n1(wanted)}/s wanted`);
    if (holds) out.push(`Line stores: ${units(held, holds)} (${signed(gain)}/s)`);
  }
  return out;
}
