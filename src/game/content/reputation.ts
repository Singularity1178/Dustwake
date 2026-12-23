// What a settlement knows of the golem, and how it comes to know it (data). Pure; no DOM, no World.
//
// Nobody knows anything of it to begin with. A FACT is one thing that can be told of it; each settlement (a zone of
// content/places.ts) learns it for itself, from somebody told there, and it goes round by word of mouth
// (sim/renown.ts): the golem tells a guard golem, that tells the guards and the other guard golems, and they tell the
// people. Whoever knows a fact takes the golem differently for it.
//
// Adding to it: something new to be known is a FACTS row (and something that tells it: a dialogue effect `tell`); a new
// way of taking the golem for knowing it is a use of sim/renown.ts: knows.

export type FactId = "voiceless";
/** Who hears of things in what order: the made ones that keep the watch, the watch, everybody else. */
export type Circle = "construct" | "watch" | "folk";

export interface FactDef {
  /** For a note to the player when a settlement first learns it. {PLACE}: the settlement. */
  told: string;
  /**
   * Hours after it is first told before it has reached somebody of each circle who has not had it face to face: somewhere
   * between the two, their own by hash. This is how it gets about while nobody is looking.
   */
  spread: Record<Circle, [number, number]>;
  /** Told to somebody's face, in a bubble; {TO}: their given name. */
  tell: Record<Circle, string[]>;
  /** ...and what they say to it. */
  hear: Record<Circle, string[]>;
}

export const FACTS: Record<FactId, FactDef> = {
  /** It is a maintainer: it minds golems, and it cannot speak to people. (It understands them.) */
  voiceless: {
    told: "WORD OF YOU WILL SPREAD THROUGH {PLACE}",
    spread: { construct: [0.1, 0.6], watch: [0.5, 2.5], folk: [3, 30] },
    tell: {
      construct: ["REPORT: THE MAINTAINER CANNOT SPEAK.", "ADVISORY. IT HEARS YOU. IT CANNOT ANSWER."],
      watch: ["THAT GOLEM CAN'T TALK TO US.", "IT UNDERSTANDS YOU. IT JUST CAN'T SAY.", "IT MENDS GOLEMS. CAN'T SPEAK. IT'S FINE."],
      folk: ["THAT GOLEM? IT CAN'T SPEAK.", "IT HEARS EVERY WORD, THEY SAY.", "IT'S A MENDER. IT ISN'T LOST."],
    },
    hear: {
      construct: ["ACKNOWLEDGED. ROSTER AMENDED."],
      watch: ["THAT EXPLAINS A LOT.", "SO THAT'S WHY IT STARES.", "RIGHT. I'LL PASS IT ON."],
      folk: ["OH! THE POOR THING.", "SO IT'S NOT BROKEN?", "WELL, THAT'S SOMETHING."],
    },
  },
};

export const RENOWN = {
  /** Seconds between looks round for somebody to tell; how near they stand (px); how long before the same person tells another (s). */
  every: 0.5, near: 40, again: 9,
  /** Seconds before whoever was told answers. */
  reply: 2.6,
  /** Share of a settlement's people who must know a thing before it is taken as common knowledge there. */
  common: 0.5,
} as const;

/** What the golem gets out of somebody who knows it cannot speak: they understand what it is. Not why it has come up to them. */
export const AWARE = {
  folk: [
    "WHAT? ...RIGHT. IT CAN'T SAY.", "WHAT? ...OH. YOU'RE THE QUIET ONE.", "HM? WHAT DOES IT WANT WITH ME?", "YES? ...NO, OF COURSE. CARRY ON.",
    "WHAT IS IT? NOD, OR SOMETHING.", "YOU HEAR ME, DON'T YOU? SO WHAT IS IT?", "THE MENDER. I'VE NOTHING TO MEND.", "WHAT? DO I HAVE SOMETHING ON MY FACE?",
  ],
  watch: [
    "WHAT? ...YOU CAN'T TELL ME. RIGHT.", "YES, MAINTAINER? ...I'LL NEVER GET USED TO THAT.", "IF IT'S TROUBLE, TELL ONE OF THE GOLEMS.", "WHAT IS IT? POINT, IF YOU LIKE.",
    "ALL IN ORDER HERE. ...WHAT?",
  ],
  keeper: ["WHAT? ...RIGHT, YOU CAN'T SAY.", "YES? POINT AT IT, IF YOU WANT IT.", "THE QUIET ONE. BROWSE ALL YOU LIKE.", "WHAT CAN I... NO. WELL. LOOK ROUND."],
} as const;

/** How a guard golem answers the maintainer, which it can hear, core to core: the first time, and after that in turn ({GREET}). */
export const HAILS = ["UNIT NOT ON ROSTER. ...YOUR CORE IS AUDIBLE. YOU ARE A MAINTAINER. SPEAK.", "MAINTAINER. STATE YOUR BUSINESS.", "ON DUTY. YOU MAY SPEAK.", "MAINTAINER. NOTHING TO REPAIR. SPEAK."] as const;

/** What a guard golem can tell of the place it guards. Each is a page of its own in the dialogue window. */
export interface Account { name: string; where: string; beyond: string }
export const ACCOUNTS: Record<string, Account> = {
  westwake: {
    name: "WESTWAKE",
    where: "WESTWAKE. MARKET TOWN. TWO GATES, ONE WATCH, SIX ESTABLISHMENTS. IT WAS BUILT OUT OF THE STONE OF AN OLDER PLACE.",
    beyond: "EAST GATE: THE THRONE ROAD, THEN THE OLD ROAD TO THE HUNTERS' CAMP AND THE RUINS. BRACKEN LIES NORTH-EAST. MARSH END, SOUTH. DALE, NORTH BY THE WEST BAR.",
  },
  bracken: {
    name: "BRACKEN",
    where: "BRACKEN. A VILLAGE. CHARCOAL AND HONEY. THE SMOKE IS NORMAL. THE BEES ARE NOT UNDER MY COMMAND.",
    beyond: "FOREST. WOLVES HAVE BEEN LOGGED IN IT. THE LANE RUNS BACK TO THE THRONE ROAD, AND WESTWAKE IS SOUTH-WEST OF HERE.",
  },
  dale: {
    name: "DALE",
    where: "DALE. A VILLAGE. WOOL AND MUTTON. THE FLOCK IS PROTECTED. ALL OF IT.",
    beyond: "OPEN DOWNS. GRASS, THEN MORE GRASS. THE LANE GOES SOUTH TO THE WEST BAR OF WESTWAKE.",
  },
  marshend: {
    name: "MARSH END",
    where: "MARSH END. A VILLAGE. REEDS, EELS AND THATCH. KEEP TO THE PLANKS. YOU WOULD NOT FLOAT.",
    beyond: "MARSH. IT DOES NOT END, WHATEVER THE NAME SAYS. THE LANE GOES NORTH TO WESTWAKE.",
  },
};
