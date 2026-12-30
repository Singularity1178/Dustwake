// Being arrested, and what comes of it (data): sim/justice.ts plays it, content/dialogue.ts (`arrest`) has the words of
// the questioning. Pure; no DOM, no World.
//
// The watch do not simply fight a golem that has broken the law: they run it down, order it to halt, and take it. What
// it may do about that is ArrestAnswer. A killing is another matter: nobody offers terms for that.

import { SILVER } from "./money";
import { OVERWORLD_ID } from "./places";

/** `quiet`: it said nothing (to a person it can say nothing), and is taken at that. */
export type ArrestAnswer = "fine" | "jail" | "resist" | "quiet";

/** What it is held for, by what they saw (content/reactions.ts: Stimulus); else by how bad it was. */
export const CHARGES: Record<string, string> = {
  trespass: "TRESPASS", breakin: "HOUSEBREAKING", wreck: "HOUSEBREAKING", harvest: "CUTTING WHAT IS NOT YOURS", property: "BREAKING THE TOWN'S PROPERTY",
  livestock: "HARMING THE FLOCK", struck: "ASSAULT", assault: "ASSAULT", disturbance: "DISTURBING THE PEACE",
};
export const chargeOf = (stimulus: string | undefined, level: number) => CHARGES[stimulus ?? ""] ?? (level >= 2 ? "ASSAULT" : "DISTURBING THE PEACE");

export const JUSTICE = {
  /** From this gravity on (sim/memory.ts: gravityOf) they come to kill, not to take. */
  grave: 3,
  /** What a thing as bad as 1 or 2 costs: copper (content/money.ts: three days of a labourer's wages, or twelve), or hours in the cell. */
  terms: { 1: { fine: 15 * SILVER, hours: 3 }, 2: { fine: 60 * SILVER, hours: 6 } } as Record<number, { fine: number; hours: number }>,

  // ---- being taken
  /** How near one of them must be to order it to halt; how near they stay while it walks on (px). */
  reach: 36, close: 22,
  /** Slower than this (px/s) for this long (s) is giving itself up; walking on for `patience` s with one of them at its shoulder is not. */
  still: 8, stillFor: 0.3, patience: 4,
  /** Held: how far it may shift about before it is making off (px). */
  leash: 32,
  /** How near whoever does the talking comes, and how near the rest close in (px). */
  speak: 25, ring: 42,
  /** A guard golem within this (px) comes over to do the talking. */
  near: 170,
  /** Seconds whoever is to talk may take to get there. */
  coming: 7,
  /** Sending for a guard golem: how long that takes on the clock (hours), how far off the golem then comes into view (px), and the beat before the picture goes dark (s). */
  fetch: { hours: 0.25, from: [44, 84] as [number, number], beat: 1.5 },
  /** With no answer (the window was closed): seconds before they ask again, and how many times they ask. */
  again: 1.2, asks: 2,
  /** Once it is settled, seconds before they march it off: the last moment to make a break for it. */
  lead: 1.4,
  /** Hours for which whoever of the watch knows that it resisted fights it on sight, and offers nothing. */
  resisting: 5,

  // ---- being held
  /** Hours on the road to the cell: from Westwake's own streets, and from anywhere else. */
  road: { near: 0.3, far: 1 },
  /** Blows on the door the jailer puts up with before they mend it, what that costs (hours), and how many times they do it. */
  tolerate: 4, extra: 2, mends: 2,
  /** ...and the blows they put up with after the last of those, before they open the door and come in to put a stop to it. */
  last: 2,
  /** How near the jailer comes to see to the door (px), and the longest they take about it (s). */
  mend: 22, mendBy: 5,
  /** Hours on the clock one of them sits there before somebody takes over; and before anybody comes to see why nobody is there. */
  turn: 1, missing: 0.6,
  /** Whoever takes over waits this far to the side of the chair (px), and is there once within `there` of that. */
  beside: 18, there: 6,
} as const;

/** The one cell there is: in the watch house at Westwake's gate (homeInteriors.ts). Everyone the watch of any settlement takes ends up in it. */
export const JAIL = { area: OVERWORLD_ID, room: "home_westwake_watch", zone: "westwake", door: "celldoor", rail: "cellrail", cot: "cellcot", spots: { in: "cell.in", guard: "cell.guard" } } as const;

/** Being held (saved: World.custody). Days are World.day. */
export interface Custody {
  /** Whose watch took it. */
  zone: string;
  area: string;
  charge: string;
  since: number; until: number;
  /** Time served: the door stands open, and nobody minds it until it has left the building. */
  free: boolean;
  /** Blows on the door since somebody last put a stop to it, and hours added to the sentence for them. */
  blows: number; added: number;
  jailer: string | null;
  /** World.time the jailer started over to put a stop to it. */
  stepped?: number;
  /** Times the door has been mended (JUSTICE.mends), and whether they are past that: the next to reach the door comes in fighting. */
  mended: number; storming?: boolean;
  /** It has hit somebody through the bars: how bad that was (sim/memory.ts: gravityOf). */
  blood?: number;
  /** Who is on the way to take over from the jailer, and the day (World.day) somebody is due to set out. */
  next: string | null; shift: number;
}

/** The golem held while somebody puts it to it what it is held for. */
export interface Stop {
  zone: string; area: string; level: number; charge: string;
  /** Where it stood when it was taken. */
  at: { x: number; y: number };
  /** Who took it, and who does the talking. */
  captor: string; speaker: string;
  /** `over`: whoever is to talk is on the way. `fetch`: somebody is about to go for one. `ask`: it has been put to it. `lead`: settled, and about to be marched off. */
  phase: "over" | "fetch" | "ask" | "lead";
  t: number; asks: number;
  /** A guard golem has been called to talk to it: there is nobody else to try. */
  called?: boolean;
}
/** Ordered to halt, and not yet stopped. */
export interface Halt { zone: string; t: number; still: number; at: number }
/** Being arrested (saved: World.arrest). */
export interface Arrest { stop: Stop | null; halt: Halt | null }

/** Lines of the arrest and of the cell that are said in a bubble. {UNIT}: a guard golem; {YOU}: whoever is spoken to. */
export const JUSTICE_LINES = {
  halt: { watch: ["HALT! YOU'RE UNDER ARREST!", "STAND WHERE YOU ARE, GOLEM!"], construct: ["HALT. YOU ARE UNDER ARREST."] },
  seize: { watch: ["GOT YOU. DON'T MOVE.", "THAT'S FAR ENOUGH."], construct: ["SUBJECT HELD."] },
  over: { watch: ["{UNIT}! OVER HERE. TALK TO IT.", "{UNIT}! THIS ONE'S YOURS TO TALK TO."], construct: ["{UNIT}. ATTEND."] },
  fetch: { watch: ["IT CAN'T ANSWER US. SOMEONE GET {UNIT}!", "FETCH {UNIT}. IT ONLY TALKS TO THEM."], construct: ["REQUESTING {UNIT}."] },
  // (it said nothing, and it has come to them that a golem might talk to a golem)
  kin: { watch: ["{UNIT}! YOU'RE BOTH GOLEMS. YOU TRY.", "MAYBE IT TALKS TO ITS OWN KIND. {UNIT}!"], construct: ["{UNIT}. ATTEND."] },
  kinFetch: { watch: ["IT'S A GOLEM. SO GET A GOLEM! FIND {UNIT}!", "SOMEONE GET {UNIT}. THEY'RE THE SAME KIND."], construct: ["REQUESTING {UNIT}."] },
  again: { watch: ["WELL? I'M WAITING."], construct: ["ANSWER."] },
  resist: { watch: ["IT'S RESISTING! TAKE IT DOWN!"], construct: ["RESISTANCE. FORCE AUTHORIZED."] },
  march: { watch: ["COME ON. WALK.", "THIS WAY. NICE AND SLOW."], construct: ["PROCEED."] },
  paid: { watch: ["PAID. OFF YOU GO."], construct: ["ACCOUNT SETTLED."] },
  noise: { watch: ["QUIET IN THERE!", "OI! LEAVE THAT ALONE!"], construct: ["CEASE."] },
  noise2: { watch: ["I SAID QUIET!", "DON'T MAKE ME COME OVER THERE.", "THAT'S IRON. YOU'RE ONLY STONE."], construct: ["CEASE. SECOND NOTICE."] },
  stop: { watch: ["RIGHT. THAT'S TWO MORE HOURS."], construct: ["SENTENCE EXTENDED."] },
  last: { watch: ["TWO MORE. AND I WON'T SAY IT AGAIN.", "LAST WARNING. NEXT TIME I COME IN."], construct: ["SENTENCE EXTENDED. FINAL NOTICE."] },
  storm: { watch: ["THAT'S IT! I'M COMING IN THERE!", "RIGHT! YOU ASKED FOR IT!"], construct: ["NOTICE EXPIRED. ENTERING."] },
  struck: { watch: ["IT HIT ME! GET IN THERE!", "THROUGH THE BARS, IS IT? RIGHT!"], construct: ["ASSAULT LOGGED. ENTERING."] },
  found: { watch: ["WHAT... WHAT HAVE YOU DONE?!", "IT'S KILLED THEM! IT'S KILLED THEM!"], construct: ["CASUALTY FOUND. ENTERING."] },
  off: { watch: ["ABOUT TIME. IT'S ALL YOURS.", "YOUR TURN. WATCH ITS HANDS."], construct: ["POST YIELDED."] },
  on: { watch: ["GO ON, GET SOME AIR. I'VE GOT IT.", "I'LL SIT WITH IT. OFF YOU GO."], construct: ["POST TAKEN."] },
  out: { watch: ["TIME'S UP. OUT YOU GO.", "THAT'S YOU DONE. MIND THE STEP."], construct: ["SENTENCE SERVED."] },
  broke: { watch: ["IT'S OUT! THE GOLEM'S OUT!"], construct: ["BREACH."] },
} as const;
export type JusticeLine = keyof typeof JUSTICE_LINES;

/** What the jailer says when the golem comes up to the bars. */
export const JAILER_TALK = [
  "DON'T LOOK AT ME LIKE THAT. YOU DID IT, NOT ME.", "THERE'S A COT. LIE ON IT. THE TIME GOES QUICKER.", "HUNGRY? ...NO. SUPPOSE NOT.",
  "MOST OF THEM SING. YOU'RE THE BEST WE'VE HAD.", "IT'S WARM, IT'S DRY, AND THERE'S NO RENT.",
] as const;

/** Said over the dark while time goes by (sim/interlude.ts). {UNIT}, {PLACE}, {HOURS} are filled in. */
export const CAPTIONS = {
  fetch: ["SOMEBODY RUNS FOR {UNIT}.", "A FEW MINUTES LATER."],
  march: ["THEY WALK YOU TO THE GATE WATCH.", "THE CELL DOOR SHUTS BEHIND YOU."],
  road: ["IT IS A LONG WALK FROM {PLACE} TO WESTWAKE.", "NOBODY SAYS MUCH.", "THE CELL DOOR SHUTS BEHIND YOU."],
  serve: ["YOU LIE STILL. IT IS SOMETHING YOU ARE GOOD AT.", "THE HOURS GO BY."],
} as const;
