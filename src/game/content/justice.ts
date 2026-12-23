// Being arrested, and what comes of it (data): sim/justice.ts plays it, content/dialogue.ts (`arrest`) has the words of
// the questioning. Pure; no DOM, no World.
//
// The watch do not simply fight a golem that has broken the law: they run it down, order it to halt, and take it. What
// it may do about that is ArrestAnswer. A killing is another matter: nobody offers terms for that.

/** `quiet`: it said nothing (to a person it can say nothing), and is taken at that. */
export type ArrestAnswer = "fine" | "jail" | "resist" | "quiet";

/** What it is held for, by what they saw (content/reactions.ts: Stimulus); else by how bad it was. */
export const CHARGES: Record<string, string> = {
  trespass: "TRESPASS", breakin: "HOUSEBREAKING", harvest: "CUTTING WHAT IS NOT YOURS", property: "BREAKING THE TOWN'S PROPERTY",
  livestock: "HARMING THE FLOCK", struck: "ASSAULT", assault: "ASSAULT", disturbance: "DISTURBING THE PEACE",
};
export const chargeOf = (stimulus: string | undefined, level: number) => CHARGES[stimulus ?? ""] ?? (level >= 2 ? "ASSAULT" : "DISTURBING THE PEACE");

export const JUSTICE = {
  /** From this gravity on (sim/memory.ts: gravityOf) they come to kill, not to take. */
  grave: 3,
  /** What a thing as bad as 1 or 2 costs: silver, or hours in the cell. */
  terms: { 1: { fine: 5, hours: 3 }, 2: { fine: 20, hours: 6 } } as Record<number, { fine: number; hours: number }>,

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
  /** What share of the watch must know it cannot speak before one of them thinks to send for a guard golem (or the one who took it knows). */
  sendFor: 0.5,
  /** ...how long that takes on the clock (hours), how far off the golem then comes into view (px), and the beat before the picture goes dark (s). */
  fetch: { hours: 0.25, from: [44, 84] as [number, number], beat: 1.5 },
  /** With no answer (the window was closed): seconds before they ask again, and how many times they ask. */
  again: 1.2, asks: 2,
  /** Once it is settled, seconds before they march it off: the last moment to make a break for it. */
  lead: 1.4,
  /** Hours for which a settlement it has resisted fights it on sight, and offers nothing. */
  resisting: 5,

  // ---- being held
  /** Hours on the road to the cell: from Westwake's own streets, and from anywhere else. */
  road: { near: 0.3, far: 1 },
  /** Blows on the door the jailer puts up with; what the rest cost (hours), and the most that can be added. */
  tolerate: 4, extra: 2, most: 8,
  /** How near the jailer comes to see to the door (px), and the longest they take about it (s). */
  mend: 22, mendBy: 5,
} as const;

/** The one cell there is: in the watch house at Westwake's gate (homeInteriors.ts). Everyone the watch of any settlement takes ends up in it. */
export const JAIL = { area: "home_westwake_watch", zone: "westwake", door: "celldoor", cot: "cellcot", spots: { in: "cell.in", guard: "cell.guard" } } as const;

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
}

/** Lines of the arrest and of the cell that are said in a bubble. {UNIT}: a guard golem; {YOU}: whoever is spoken to. */
export const JUSTICE_LINES = {
  halt: { watch: ["HALT! YOU'RE UNDER ARREST!", "STAND WHERE YOU ARE, GOLEM!"], construct: ["HALT. YOU ARE UNDER ARREST."] },
  seize: { watch: ["GOT YOU. DON'T MOVE.", "THAT'S FAR ENOUGH."], construct: ["SUBJECT HELD."] },
  over: { watch: ["{UNIT}! OVER HERE. TALK TO IT.", "{UNIT}! THIS ONE'S YOURS TO TALK TO."], construct: ["{UNIT}. ATTEND."] },
  fetch: { watch: ["IT CAN'T ANSWER US. SOMEONE GET {UNIT}!", "FETCH {UNIT}. IT ONLY TALKS TO THEM."], construct: ["REQUESTING {UNIT}."] },
  again: { watch: ["WELL? I'M WAITING."], construct: ["ANSWER."] },
  resist: { watch: ["IT'S RESISTING! TAKE IT DOWN!"], construct: ["RESISTANCE. FORCE AUTHORIZED."] },
  march: { watch: ["COME ON. WALK.", "THIS WAY. NICE AND SLOW."], construct: ["PROCEED."] },
  paid: { watch: ["PAID. OFF YOU GO."], construct: ["ACCOUNT SETTLED."] },
  noise: { watch: ["QUIET IN THERE!", "OI! LEAVE THE DOOR ALONE!"], construct: ["CEASE."] },
  noise2: { watch: ["I SAID QUIET!", "DON'T MAKE ME COME OVER THERE.", "THAT'S IRON. YOU'RE ONLY STONE."], construct: ["CEASE. SECOND NOTICE."] },
  stop: { watch: ["RIGHT. THAT'S TWO MORE HOURS."], construct: ["SENTENCE EXTENDED."] },
  enough: { watch: ["KEEP AT IT. YOU'LL WEAR OUT FIRST."], construct: ["FUTILE."] },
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
