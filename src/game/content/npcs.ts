// Dialogue identities (data), keyed by NPC id. Bodies and art are ACTORS rows.
// An NPC in the world is an ordinary
// Actor of kind "npc" whose `npc` field names its row here; everything that
// makes it *this* NPC (name, dialogue, sprite, body) comes from the row, so the
// sim, the interaction path and the renderer never branch on a particular NPC.
//
// Two kinds are planned:
//   "special" — hand-authored identity: own name, dialogue script, sprite and
//               story arc (the Treasury Guardian is the first).
//   "generic" — archers, warriors, mages... with randomized looks, stats and
//               personality. NOT implemented yet: when it is, it adds its own
//               fields (archetype, stats, ...) to the union; nothing here
//               should be stretched to fit it.

/**
 * "special": a row here. "generic": townsfolk (content/folk.ts, sim/folk.ts) carry their identity on the actor
 * (`Actor.person`: archetype, traits, name, look), generated from the world seed, so they have no row here.
 */
export type NpcType = "special" | "generic";

export interface NpcDef {
  /** Display name (dialogue speaker tag). Uppercase: the bitmap font is uppercase only. */
  name: string;
  type: NpcType;
  /** Dialogue script id (content/dialogue.ts). */
  dialogue: string;
  /** Unified actor definition (content/actors.ts). */
  actor: string;
  /** What it calls out, in a bubble, when the golem strikes it, and when it breaks things close by (sim/rebuke.ts). */
  struck?: string[];
  disturbed?: string[];
}

export const NPCS: Record<string, NpcDef> = {
  guardian: {
    name: "TREASURY GUARDIAN", type: "special", dialogue: "guardian", actor: "guardian",
    struck: ["STAY YOUR HAND, MAINTAINER.", "YOU WERE MADE TO MEND, NOT TO BREAK.", "I HAVE STOOD UNDER WORSE THAN YOU."],
    disturbed: ["SOFTLY. THESE WALLS ARE OLDER THAN US.", "LEAVE THE STONE BE. ENOUGH HAS FALLEN."],
  },
};

/**
 * Whose bodies are on the golem's side (by ActorDef id; sim/regard.ts): `always`, or a worker's from the time it is `woken`
 * (a core has been set in it). Everybody else is somebody the golem has yet to win over.
 */
export const ALLIES: Readonly<Record<string, "always" | "woken">> = { guardian: "always", worker_golem: "woken", worker: "woken" };

export const npcDef = (id: string | undefined): NpcDef | undefined => (id ? NPCS[id] : undefined);
