// Goblins (data). Pure; no DOM, no World. sim/goblins.ts runs what is theirs alone, goblinArt.ts draws them, goblinCamp.ts
// pitches their camps, and content/wildSites.ts says where.
//
// THEY ARE NPCS, NOT CREATURES (docs/sim/npcs-and-creatures.md). A goblin is a townsperson's sort of actor (kind "folk", a
// name, a home, a routine, things to say) of another people. So everything here is rows for the tables the townsfolk live by
// (content/folk.ts spreads them in), and the one thing of their own is a TRIBE.
//
// HOSTILE FOR NOW. How a tribe stands towards the golem is its `stance` to begin with, and is always asked through
// sim/goblins.ts: stanceOf, never read off what they are. With any other stance they are neighbours: they sleep, eat,
// quarrel and keep a lookout, and leave the golem be. Winning them round, later, is a change of stance and nothing else.
//
// They are cunning, greedy, easily frightened and not stupid. They keep the night: they sleep through the day, all but a
// lookout or two, eat at dusk and hunt till dawn. So a camp is best come at by daylight, if it is not woken.
import type { ArchetypeDef, CensusRow, PlaceQuery, RoutineBlock, RoutineDef, TraitDef } from "./folk";
import type { ItemId } from "./items";
import { OVERWORLD_ID } from "./places";
import type { SightDef } from "./reactions";
import type { ExchangeDef, TalkLine } from "./talk";
import type { Spot } from "../map";
import { WILD_SITES } from "./wildSites";

export type Stance = "hostile" | "peaceful";

export interface TribeDef {
  id: string;
  name: string;
  /** How they stand towards the golem until something changes it. */
  stance: Stance;
  /** Which rag they fly (art/propsGoblin.ts: RAG). */
  banner: number;
  /** The pick of what they have stolen, lying by the heap. */
  hoard: readonly (readonly [ItemId, number])[];
}
export const TRIBES: Record<string, TribeDef> = {
  mudear: { id: "mudear", name: "MUDEAR", stance: "hostile", banner: 0, hoard: [["planks", 4], ["iron_ingot", 1], ["wood", 6]] },
  redthorn: { id: "redthorn", name: "REDTHORN", stance: "hostile", banner: 1, hoard: [["iron_ingot", 3], ["planks", 8], ["cut_stone", 4], ["watch_spear", 1], ["lantern", 1]] },
};

/** What they are called: a goblin has the one name. (The second half are women's.) */
export const GOBLIN_NAMES = [
  "SNIK", "GRUB", "MOG", "RATCH", "SKAB", "NOK", "BRIZ", "GLUM", "TOK", "VURK", "SPLIT", "DREG", "KRIM", "YAG", "BOGG", "FLINK", "ZIG", "HOBB", "MUCK", "GRISK",
  "NETTLE", "SKREE", "PIKKA", "MIZ", "RASP", "TWITCH", "OOZLE", "BRIAR", "SNAG", "GRETCH", "WISK", "THISTLE", "NIB", "RUNT", "SKIVVY", "MAGGA", "FIZZ", "TICK", "BURR", "SEDGE",
] as const;

// ---------------------------------------------------------------- their days
const Q = (kinds: Spot["kind"][]): PlaceQuery => ({ kinds });
const BED = Q(["bed"]), FIRE = Q(["camp"]), HUNT = Q(["hunt"]), GATHER = Q(["forage"]);
const day = (id: string, ...blocks: RoutineBlock[]): RoutineDef => ({ id, blocks });
export const GOBLIN_ROUTINES: Record<string, RoutineDef> = {
  goblin_night: day("goblin_night",
    { from: 0, to: 4.5, act: "hunt", at: HUNT }, { from: 4.5, to: 7, act: "camp", at: FIRE }, { from: 7, to: 17, act: "sleep", at: BED },
    { from: 17, to: 21, act: "camp", at: FIRE }, { from: 21, to: 24, act: "hunt", at: HUNT }),
  goblin_gather: day("goblin_gather",
    { from: 0, to: 3.5, act: "forage", at: GATHER }, { from: 3.5, to: 6.5, act: "camp", at: FIRE }, { from: 6.5, to: 15.5, act: "sleep", at: BED },
    { from: 15.5, to: 18, act: "forage", at: GATHER }, { from: 18, to: 22, act: "camp", at: FIRE }, { from: 22, to: 24, act: "forage", at: GATHER }),
  // the lookouts: one lot sees the sun, the other never does
  goblin_lookout_day: day("goblin_lookout_day",
    { from: 0, to: 4.5, act: "sleep", at: BED }, { from: 4.5, to: 5.5, act: "camp", at: FIRE }, { from: 5.5, to: 17.5, act: "post" },
    { from: 17.5, to: 21, act: "camp", at: FIRE }, { from: 21, to: 24, act: "sleep", at: BED }),
  goblin_lookout_night: day("goblin_lookout_night",
    { from: 0, to: 5.5, act: "post" }, { from: 5.5, to: 7, act: "camp", at: FIRE }, { from: 7, to: 16, act: "sleep", at: BED },
    { from: 16, to: 17.5, act: "camp", at: FIRE }, { from: 17.5, to: 24, act: "post" }),
  goblin_boss: day("goblin_boss",
    { from: 0, to: 6, act: "camp", at: FIRE }, { from: 6, to: 15, act: "sleep", at: BED }, { from: 15, to: 24, act: "camp", at: FIRE }),
};

// ---------------------------------------------------------------- what they are like
const trait = (id: string, label: string, group: string, o: Partial<TraitDef>): TraitDef => ({ id, label, group, people: "goblin", ...o });
export const GOBLIN_TRAITS: Record<string, TraitDef> = Object.fromEntries([
  trait("gob_greedy", "GREEDY", "gob.want", { linger: 1.2, lines: ["MINE. SAW IT FIRST.", "WHO'S BEEN AT MY SACK?"], golem: ["COULD SELL THE ARMS SEPARATE."] }),
  trait("gob_hungry", "ALWAYS HUNGRY", "gob.want", { extend: { camp: 0.7 }, lines: ["IS THERE MORE? THERE'S NEVER MORE.", "I COULD EAT A BOOT. I HAVE."], golem: ["NO MEAT ON IT. SHAME."] }),
  trait("gob_jumpy", "JUMPY", "gob.nerve", { speed: 1.12, dawdle: 0.5, notice: { range: 72, react: "wary" }, lines: ["WHAT WAS THAT?", "DID YOU HEAR A TWIG?"], golem: ["DON'T LET IT SEE ME."] }),
  trait("gob_bold", "BOLD", "gob.nerve", { chatty: 1.3, lines: ["I'D FIGHT A BEAR. A SMALL ONE.", "LET THEM COME."], golem: ["I BET I COULD KNOCK ITS HEAD OFF."] }),
  trait("gob_lazy", "LAZY", "gob.pace", { speed: 0.88, linger: 1.5, quirk: "stretch", lines: ["YOU DO IT.", "I WENT LAST TIME."], golem: ["LET SOMEBODY ELSE DEAL WITH IT."] }),
  trait("gob_quick", "QUICK", "gob.pace", { speed: 1.15, linger: 0.7, lines: ["KEEP UP!"], golem: ["TOO SLOW TO CATCH ME."] }),
  trait("gob_loud", "LOUD", "gob.voice", { chatty: 1.8, quirk: "wave", lines: ["HA! HA! NO, LISTEN, LISTEN."], golem: ["OI! ROCK MAN!"] }),
  trait("gob_sly", "SLY", "gob.voice", { chatty: 0.6, lines: ["I KNOW A THING. IT'LL COST YOU.", "DON'T TELL THE BOSS."], golem: ["SOMEBODY'S LOOKING FOR THIS. SOMEBODY WITH COIN."] }),
].map((t) => [t.id, t]));

// ---------------------------------------------------------------- who there is
const goblin = (id: string, title: string, speed: number, routines: string[], lines: string[], golem: string[]): ArchetypeDef => ({
  id, title, speed, routines, lines, golem, people: "goblin", habitat: "camp", garb: "goblin", reactions: "goblin", age: "adult", topics: ["bread", "coin", "skull", "moon", "laugh"],
});
export const GOBLIN_ARCHETYPES: Record<string, ArchetypeDef> = {
  goblin_raider: goblin("goblin_raider", "GOBLIN RAIDER", 24, ["goblin_night", "goblin_lookout_day", "goblin_lookout_night"],
    ["GOT A SHEEP ONCE. WHOLE SHEEP.", "TALL FOLK SLEEP ALL NIGHT. STUPID.", "MY CLUB'S GOT A NAIL IN IT NOW."],
    ["WHAT'S IT WANT?", "IT'S ONE OF THOSE WALKING ROCKS.", "DOES IT BREAK, IF IT IS HIT?"]),
  goblin_slinger: goblin("goblin_slinger", "GOBLIN SLINGER", 23, ["goblin_night", "goblin_lookout_day", "goblin_lookout_night"],
    ["HIT A CROW AT FORTY PACES. NEARLY.", "ROUND ONES FLY BEST.", "NEVER GET CLOSE. THAT'S THE TRICK OF IT."],
    ["BIG. HARD TO MISS.", "STONES WON'T HURT STONE. WILL THEY?", "STAY BACK FROM IT."]),
  goblin_gatherer: goblin("goblin_gatherer", "GOBLIN GATHERER", 21, ["goblin_gather"],
    ["THE RED ONES MAKE YOUR TONGUE GO NUMB.", "WHO WASHED THE POT? NOBODY WASHES THE POT.", "THE BOSS GETS THE GOOD ROOTS."],
    ["IT'S STANDING ON SUPPER.", "I ONLY PICK THE MUSHROOMS.", "DON'T LOOK AT IT."]),
  goblin_boss: goblin("goblin_boss", "GOBLIN BOSS", 19, ["goblin_boss"],
    ["I GET FIRST PICK. THAT'S WHAT BOSS MEANS.", "WHOEVER TOOK MY SPOON, I WILL FIND YOU.", "WE GO WHERE THE LIGHTS ARE FEW."],
    ["HM. WORTH SOMETHING, THAT.", "NOBODY TOUCH IT TILL I SAY.", "WHOSE IS IT? WILL THEY MISS IT?"]),
};

/** Who lives in each camp: rows for the census (content/folk.ts), one bed each, and the lookouts' posts shared by a day and a night one. */
export const GOBLIN_CENSUS: CensusRow[] = WILD_SITES.filter((s) => s.kind === "goblin_camp").flatMap((s) => {
  const rows: CensusRow[] = [];
  for (const [archetype, n] of Object.entries(s.crew)) for (let k = 1; k <= n; k++) {
    rows.push({ id: `gob.${s.tribe}.${archetype.slice("goblin_".length)}.${k}`, area: OVERWORLD_ID, zone: s.id, archetype, home: `bed.${rows.length + 1}`, tribe: s.tribe, routine: GOBLIN_ARCHETYPES[archetype].routines[0] });
  }
  // the first slinger and the first raider by day, the last of each by night
  const watchers = [rows.find((r) => r.archetype === "goblin_slinger")!, rows.filter((r) => r.archetype === "goblin_slinger").at(-1)!, rows.find((r) => r.archetype === "goblin_raider")!, rows.filter((r) => r.archetype === "goblin_raider").at(-1)!];
  watchers.forEach((r, i) => { r.routine = i % 2 ? "goblin_lookout_night" : "goblin_lookout_day"; r.post = `post.${1 + (i >> 1)}`; });
  return rows;
});

// ---------------------------------------------------------------- fighting
export interface GoblinFight {
  /** Hits with what is in its hand, slings stones from a way off, or will not fight at all. */
  how: "club" | "sling" | "none";
  /** px/s, after something or away from it. The golem walks at 48 and runs at 110. */
  pace: number;
  /** Seconds: raising the arm (which is the warning), the whole blow, and the wait until the next. */
  windup: number; swing: number; cooldown: number;
  /** px between feet: it starts a blow within `start`, and the blow lands within `reach`. */
  start: number; reach: number;
}
export const GOBLIN_FIGHTS: Record<string, GoblinFight> = {
  goblin_raider: { how: "club", pace: 64, windup: 0.42, swing: 0.72, cooldown: 1.3, start: 17, reach: 18 },
  goblin_boss: { how: "club", pace: 54, windup: 0.62, swing: 1, cooldown: 1.1, start: 20, reach: 23 },
  goblin_slinger: { how: "sling", pace: 60, windup: 0.75, swing: 1.05, cooldown: 2, start: 136, reach: 8 },
  goblin_gatherer: { how: "none", pace: 66, windup: 0, swing: 0, cooldown: 0, start: 0, reach: 0 },
};

export const GOBLIN = {
  /** Better eyes than people have, in any light, and ears to match. */
  sight: { range: 176, fov: 150, near: 30 } satisfies SightDef,
  hearing: 1.15,
  /** Seconds between looks round. */
  look: 0.2,
  /** Whoever keeps further than this from the camp's ground (px) is no business of theirs, unless they all but walk into one. */
  mind: 150,
  /** A yell on seeing it carries this far (px); every one it reaches comes, and it wakes the sleepers. */
  yell: 250,
  /** Seconds a sleeper takes to be up and know what is going on, least and most. */
  rise: [0.8, 2.6],
  /** How far past the camp's ground they will chase it (px), before they shout after it and go home. */
  leash: 400,
  /** Seconds out of sight before they are only looking for it; and how long they look. */
  grip: 2.5, searchS: 4,
  /** How many crowd in at once: in a small camp, and in one of `many` or more. The rest wait their turn round it. */
  press: 2, pressMany: 4, many: 12,
  /** How far off those keep (px), least and most, and how fast they circle (radians a second). */
  ring: [40, 58], circle: 0.5,
  /** A slinger likes to be this far off (px), and backs away from anything nearer than the first. */
  range: [66, 112],
  /** A stone's pace (px/s), and how high it goes for each px it travels. */
  stone: { speed: 168, arc: 0.16 },
  /** Seconds it is knocked out of what it was doing by a blow, and how far back (px). */
  stagger: 0.38, knock: 5,
  /** Running: how far from the golem is far enough (px), and how long they lie low before they creep back (s). */
  clear: 210, lie: 9,
  /** They give it up for good when no more than this share of those who fight are left; or this, once the boss is down. */
  broken: 0.34, leaderless: 0.5,
  /** Running for good: gone once this far off (px), or this many seconds later if out of view. */
  gone: 430, goneS: 16,
  /** How far off they look for somewhere to run to, best first (px). */
  bolt: [480, 320],
  /** Bones on a string: how near the golem's feet set them off (px across, px deep), how far they are heard, and how long they take to settle (s). */
  rattle: { rx: 17, ry: 6, loud: 280, rest: 4 },
  /** px of ground to one stride of a run. */
  stride: 15,
} as const;

/** What they yell, and when. */
export const GOBLIN_CRIES = {
  spot: ["OI! ROCK MAN!", "GOLEM! GOLEM!", "UP! UP! GET UP!", "IT'S FOUND US!"],
  lost: ["WHERE'D IT GO?", "COME OUT, ROCK MAN.", "IT WAS JUST HERE."],
  noise: ["WHAT WAS THAT?", "WHO'S THERE?", "THAT WASN'T ME."],
  off: ["AND STAY OUT!", "YEAH, RUN!", "NOT WORTH IT. BACK TO THE FIRE."],
  scared: ["DON'T HIT ME!", "NOT ME! NOT ME!", "HIDE! HIDE!"],
  broken: ["RUN FOR IT!", "TAKE IT! TAKE IT ALL!", "I'M OFF!", "EVERYONE FOR THEMSELVES!"],
} as const;
export type GoblinCry = keyof typeof GOBLIN_CRIES;

// ---------------------------------------------------------------- talk
/** To themselves, in place of the town's own of the same name (content/talk.ts: MUTTERS). */
export const GOBLIN_MUTTERS: Record<string, string[]> = {
  "goblin.sentry_day": ["TOO BRIGHT.", "NOTHING. NOTHING. CROW. NOTHING.", "MY EYES HURT.", "WHY'S IT ALWAYS ME?"],
  "goblin.sentry_night": ["SMELLS LIKE RAIN.", "OWL. ...YES. OWL.", "I CAN SEE EVERYTHING FROM HERE.", "THEY'D BETTER SAVE ME SOME."],
  "goblin.relief_on": ["GO ON, THEN. SHOVE OFF.", "MY TURN. BUDGE UP."],
  "goblin.relief_off": ["ABOUT TIME.", "SEAT'S WARM. DON'T THANK ME."],
  "goblin.warm": ["AHH. TOES.", "SHOVE UP. THAT'S MY LOG."],
  "goblin.sentry_golem": ["..."],
};
const X = (id: string, ctx: ExchangeDef["ctx"], lines: TalkLine[]): ExchangeDef => ({ id, ctx, lines, people: "goblin" });
export const GOBLIN_EXCHANGES: ExchangeDef[] = [
  X("gob.spoon", ["camp", "meet"], [["a", "BOSS IS LOOKING FOR HIS SPOON."], ["b", "WHAT SPOON?"], ["a", "THE ONE UP YOUR SLEEVE."], ["b", "...WHAT SLEEVE?"]]),
  X("gob.stew", ["camp"], [["a", "WHAT'S IN IT?"], ["b", "STEW."], ["a", "WHAT'S IN THE STEW?"], ["b", "YOU WANT SOME OR NOT?"]]),
  X("gob.lights", ["camp", "watch"], [["a", "COUNTED THE LIGHTS IN THE VILLAGE."], ["b", "HOW MANY?"], ["a", "LOTS."], ["b", "YOU CAN'T COUNT."], ["a", "THERE WERE LOTS."]]),
  X("gob.sheep", ["camp", "pass", "meet"], [["a", "SHEEP TONIGHT?"], ["b", "THEY'VE A STONE MAN WALKING ROUND THEM."], ["a", "ROOTS TONIGHT."]]),
  X("gob.wheel", ["camp", "meet"], [["a", "WHY DID WE TAKE A WHEEL?"], ["b", "IT ROLLED."], ["a", "WHAT'S IT FOR?"], ["b", "ROLLING."]]),
  X("gob.share", ["camp"], [["a", "THAT'S THE BIG HALF."], ["b", "I CUT IT. I PICK."], ["a", "THAT'S NOT HOW IT GOES."], ["b", "WHO'S GOT THE KNIFE?"]]),
  X("gob.walk", ["pass", "watch", "meet"], [["a", "SEE ANYTHING?"], ["b", "A HEDGEHOG."], ["a", "WHERE IS IT?"], ["b", "...GONE NOW."]]),
  X("gob.tall", ["camp", "watch"], [["a", "WHY DO TALL FOLK PUT LAMPS OUT ALL NIGHT?"], ["b", "SO WE CAN FIND THEM."], ["a", "THAT'S NICE OF THEM."]]),
];
