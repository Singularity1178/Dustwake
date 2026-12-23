// Who is speaking, as the dialogue window shows them (presentation, no DOM): their name and trade for the plate, a
// colour of their own for its trim, and the pitch their words are typed at. The portrait is portraitArt.ts.
import { npcDef } from "../content/npcs";
import { SHOPS } from "../content/shops";
import type { Establishment } from "../content/town";
import { colours } from "../folkArt";
import { keeperDress } from "../keeperArt";
import { archetypeOf } from "../sim/folk";
import { hash01 } from "../content/daycycle";
import type { Actor } from "../world/world";

/** The typewriter's blips (audio.ts: blip): how high, and how hard an edge. */
export interface Voice { pitch: number; wave: "triangle" | "square" }
export interface Speaker {
  name: string;
  /** What they are ("TOWN WATCH", "SMITH"). The hand-authored have their name alone. */
  trade?: string;
  /** Their colour: what they wear. */
  accent: string;
  voice: Voice;
}

const GILT = "#a87a2c", BLUED = "#3f63ac";
const person = (id: string, fem: number, age: "young" | "adult" | "old"): Voice => ({
  pitch: (age === "young" ? 2 : fem ? 1.75 : 1.2) * (age === "old" ? 0.88 : 1) * (0.9 + 0.2 * hash01(id, 33)), wave: "triangle",
});

export function speakerOf(a: Actor | undefined): Speaker {
  if (a?.person) {
    const arch = archetypeOf(a);
    if (arch.construct) return { name: a.person.name, trade: arch.title, accent: BLUED, voice: { pitch: 0.75, wave: "square" } };
    return { name: a.person.name, trade: arch.title, accent: colours(arch.garb, a.person.look).body, voice: person(a.id, a.person.look.fem, arch.age) };
  }
  if (a?.keeper) {
    const d = keeperDress(a.keeper.shop, a.keeper.name);
    return { name: a.keeper.name, trade: SHOPS[a.keeper.shop as Establishment]?.keeper.title, accent: colours(d.outfit, d.look).body, voice: person(a.id, d.look.fem, "adult") };
  }
  return { name: npcDef(a?.npc)?.name ?? "", accent: GILT, voice: { pitch: 1, wave: "triangle" } };
}
