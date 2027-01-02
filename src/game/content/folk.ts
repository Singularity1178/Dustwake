// Townsfolk: generic NPCs (data). Pure; no DOM, no World.
//
// The Treasury Guardian is hand-authored (content/npcs.ts). Everyone here is
// generic: a person is an ARCHETYPE (what they do: the watch, a labourer...),
// two TRAITS (how they do it), a name from NAMES and a generated look, living
// by a ROUTINE over the day clock. sim/folk.ts turns these rows into people
// and runs them; folkArt.ts draws them. Adding to the world is adding rows:
//
//   - an archetype: an ARCHETYPES row (garb + routine ids + talk lines); its
//     garb can reuse an existing one in folkArt.ts or add a draw entry there
//     (and in portraitArt.ts, for its portrait in the dialogue window).
//   - a trait: a TRAITS row. Every field is a dial the routine runner reads.
//   - a routine: a ROUTINES row (blocks of the day, each an activity and a
//     place query). New activities need a case in sim/folk.ts.
//   - a resident: a CENSUS row (area, archetype, home). Names, traits and looks
//     are drawn from the world seed by hash, so each new world has its own town.
//
// Places are the area's `spots` (map.ts: Spot): a query names spot kinds and,
// optionally, an id prefix and how near home to look. A stool, an anvil or a
// bedroll holds one person at a time (EXCLUSIVE_KINDS); meeting places are shared.

import { GOBLIN_ARCHETYPES, GOBLIN_CENSUS, GOBLIN_NAMES, GOBLIN_ROUTINES, GOBLIN_TRAITS } from "./goblins";
import { OVERWORLD_ID, ZONE } from "./places";
import { FOREIGN_NAMES, ROAD_ARCHETYPES, ROAD_ROUTINES, type ForeignId } from "./roadfolk";
import { SHOPS } from "./shops";
import type { Establishment } from "./town";
import type { Spot } from "../map";

export type FolkHabitat = "town" | "forest" | "village" | "camp" | "road";

/**
 * What sort of person: the empire's own, or one of another people who live by the same tables. It gives them their body
 * (content/actors.ts), their names, which traits they are born with, and who they have anything to say to.
 */
export type PeopleId = "human" | "goblin";

/** What someone is doing in a block of their day. Each has its own behaviour in sim/folk.ts. */
export type Activity =
  | "sleep"      // the night at home: supper, bed, breakfast (content/homes.ts), or on a bedroll at camp
  | "indoors"    // at home, awake: cooking, eating, the evening by the fire (content/homes.ts)
  | "work"       // at a work place, working (the spot id names the motion: work.haul.*, chore.chop.*...)
  | "chore"      // household work near home
  | "errand"     // brisk walks between doors and the market
  | "wander"     // a stroll: walk, pause, look about, maybe sit
  | "socialize"  // go where people meet and talk to whoever is there
  | "sit"        // a bench in the sun
  | "gather"     // at the tavern door at dusk
  | "tavern"     // inside the tavern, on a stool
  | "patrol"     // walk a watch route, stopping to look about
  | "post"       // stand watch at a gate
  | "watch"      // on the town watch: the roster (sim/watch.ts) says whether that is a gate ("post") or a beat ("patrol")
  | "lamps"      // the lamplighter's round: every fire light, in the order it is lit (or doused)
  | "hunt"       // stalk from blind to blind, draw, loose
  | "forage"     // stoop and gather
  | "camp"       // by the fire
  | "shop"       // a trip to a shop: in by its door, a visit (content/shops.ts: VISITS), out again
  | "keep"       // a shopkeeper, off to mind their counter: once they are behind it sim/shops.ts has them
  | "board"      // reading the guild's board (a duty's activity: the seam for contracts)
  | "travel";    // on a journey (sim/travel.ts has them, and no routine)

/** Where a block happens: the first spots matching, chosen per person and per day by hash. */
export interface PlaceQuery {
  kinds: Spot["kind"][];
  /** Only spots whose id starts with one of these. */
  prefix?: string[];
  /** Prefer the N candidates nearest home (0: anywhere). */
  nearHome?: number;
}

export interface RoutineBlock {
  /** Hours (0..24, `to` may run past midnight up to 30). */
  from: number; to: number;
  act: Activity;
  at?: PlaceQuery;
}

/** One person's day, start to end. Blocks must tile the day (tests/folk.test.ts checks). `exact`: kept to the minute, whatever they are like. */
export interface RoutineDef { id: string; blocks: RoutineBlock[]; exact?: true }

/** Drawn outfit family (folkArt.ts: GARB). */
export type Garb = "watch" | "labourer" | "apprentice" | "adventurer" | "resident" | "elder" | "hunter" | "forager" | "fleece" | "beekeeper" | "fen" | "soot" | "goblin"
  // people of the road (content/roadfolk.ts): the last three are how they dress in other countries
  | "carter" | "traveller" | "merchant" | "soldier" | "courier" | "scholar" | "furs" | "doublet" | "plaid"
  // the shopkeepers, at the counter and away from it
  | "smith" | "armourer" | "jeweller" | "tailor" | "innkeeper" | "clerk";

export interface ArchetypeDef {
  id: string;
  /** Shown in the scan readout and beside their name in the dialogue window. */
  title: string;
  habitat: FolkHabitat;
  /** Absent: human. */
  people?: PeopleId;
  /** From another country: what they are called there (content/roadfolk.ts: FOREIGN_NAMES). */
  names?: ForeignId;
  garb: Garb;
  /** How they take what the golem does: a REACTION_PROFILES row (content/reactions.ts). */
  reactions: string;
  /** Walking speed (px/s) before traits. The golem limps at 48. */
  speed: number;
  /** Routine ids; a census row may pick one, else the person's hash does. */
  routines: string[];
  /** Body: young (apprentices) are shorter, old stoop. */
  age: "young" | "adult" | "old";
  /** Topics they chat about (folkArt.ts draws each as a pictogram in a speech bubble). */
  topics: ChatIcon[];
  /** What they say to their neighbours (content/talk.ts: peerLines). The golem only ever overhears these. */
  lines: string[];
  /**
   * What the golem walking up to them gets out of them, besides what it gets out of anyone (content/talk.ts: PUZZLED).
   * To them it is a golem like any other, that has turned up from nowhere, and golems do not talk: they wonder at it, or
   * about whose it is. They never put a question to it, make conversation with it, or know anything of where it is from.
   */
  golem: string[];
  /**
   * Not a person but a made thing: no traits, no small talk, no sleep, and painted by golemGuardArt.ts instead of from
   * its garb. Its census row gives its name, and its post or its round.
   */
  construct?: true;
  /**
   * The script it is spoken to by (content/dialogue.ts), if the golem can speak with it: it can with other golems that
   * have a voice, and with nobody else. Without one it only gets a remark out of them (`golem`, above).
   */
  dialogue?: string;
}

export type ChatIcon = "heart" | "note" | "mug" | "coin" | "sword" | "bang" | "ask" | "sun" | "moon" | "bread" | "deer" | "leaf" | "stone" | "laugh" | "skull" | "hammer";

export interface TraitDef {
  id: string;
  label: string;
  /** Whose trait it is. Absent: human. */
  people?: PeopleId;
  /** Traits in the same group exclude each other. */
  group: string;
  /** Hours the whole day runs early (-) or late (+). */
  shift?: number;
  /** Hours added to the end of these activities (they stay longer). */
  extend?: Partial<Record<Activity, number>>;
  /** Walking speed multiplier. */
  speed?: number;
  /** How long they linger at each stop (multiplier). */
  linger?: number;
  /** Chance to stop and pause mid-walk (multiplier). */
  dawdle?: number;
  /** Chance to strike up talk, and how long it lasts (multiplier). */
  chatty?: number;
  /** How far they notice the golem (px) and what they do: glance, approach to look, step back. */
  notice?: { range: number; react: "glance" | "approach" | "wary" };
  /** Wander radius: wide (the whole area) or near home. */
  roam?: "wide" | "near";
  /** Idle flourish (folkArt.ts / the host): whistles (notes), sighs (a puff), hums, sways (a drink too many). */
  quirk?: "whistle" | "sigh" | "sway" | "stretch" | "wave";
  /** Lines added to their talk with neighbours, and to what they make of the golem. */
  lines?: string[];
  golem?: string[];
}

export const TRAITS: Record<string, TraitDef> = {
  early_riser: { id: "early_riser", label: "EARLY RISER", group: "clock", shift: -1.2, linger: 0.9, lines: ["UP BEFORE THE ROOSTER, AS EVER."] },
  night_owl: { id: "night_owl", label: "NIGHT OWL", group: "clock", shift: 1.2, extend: { gather: 0.6, tavern: 1 }, lines: ["THE NIGHT'S WHEN A BODY CAN THINK."], golem: ["...AM I STILL ASLEEP?"] },
  sociable: { id: "sociable", label: "SOCIABLE", group: "social", chatty: 2.2, linger: 1.2, quirk: "wave", golem: ["I'D ASK IT TO SUPPER, IF IT ATE."] },
  reserved: { id: "reserved", label: "RESERVED", group: "social", chatty: 0.35, linger: 0.8, notice: { range: 46, react: "wary" }, lines: ["...", "I KEEP TO MYSELF."], golem: ["...", "...?"] },
  curious: { id: "curious", label: "CURIOUS", group: "notice", notice: { range: 96, react: "approach" }, golem: ["WHAT'S IT MADE OF, I WONDER?", "I WONDER IF THEY DREAM."] },
  wary: { id: "wary", label: "WARY", group: "notice", notice: { range: 64, react: "wary" }, dawdle: 0.6, golem: ["WHY IS IT LOOKING AT ME?", "I DON'T LIKE THIS. I DON'T LIKE IT AT ALL."] },
  brisk: { id: "brisk", label: "BRISK", group: "pace", speed: 1.3, linger: 0.6, dawdle: 0.3, lines: ["CAN'T STOP. TIME IS COIN."], golem: ["WHAT? NO. I HAVEN'T THE TIME."] },
  idler: { id: "idler", label: "IDLER", group: "pace", speed: 0.8, linger: 1.6, dawdle: 2.2, quirk: "stretch", lines: ["NO HURRY. THE DAY ISN'T GOING ANYWHERE."], golem: ["...IT'S IN NO HURRY EITHER, IS IT."] },
  cheerful: { id: "cheerful", label: "CHEERFUL", group: "mood", chatty: 1.3, quirk: "whistle", lines: ["FINE DAY! EVERY DAY'S A FINE DAY."], golem: ["HA! LOOK AT THE FACE ON IT."] },
  grumpy: { id: "grumpy", label: "GRUMPY", group: "mood", chatty: 0.6, quirk: "sigh", lines: ["HMPH.", "WHAT NOW?"], golem: ["HMPH. WHAT NOW?", "WHOEVER OWNS THIS CAN COME AND GET IT."] },
  restless: { id: "restless", label: "RESTLESS", group: "roam", roam: "wide", dawdle: 0.8, lines: ["I'D WALK TO THE CAPITAL IF THE ROAD WENT THERE."], golem: ["EVEN THE GOLEMS GET ABOUT MORE THAN I DO."] },
  homebody: { id: "homebody", label: "HOMEBODY", group: "roam", roam: "near", lines: ["NEVER BEEN PAST THE EAST GATE. NEVER NEEDED TO."], golem: ["A STRANGE GOLEM. I SHOULD HAVE STAYED IN."] },
  thirsty: { id: "thirsty", label: "FOND OF ALE", group: "vice", extend: { gather: 1, tavern: 1.5 }, quirk: "sway", lines: ["FIRST ROUND'S ON YOU."], golem: ["HOW MANY HAVE I HAD?"] },
  ...GOBLIN_TRAITS,
};

const Q = (kinds: Spot["kind"][], prefix?: string[], nearHome?: number): PlaceQuery => ({ kinds, prefix, nearHome });
const HOME = Q(["door"]);
const MEET = Q(["idle", "bench"], ["idle.cross", "idle.well", "idle.statue", "idle.board", "idle.guildsteps", "idle.lamp", "bench"]);
const WANDER = Q(["wander", "idle", "bench"]);
const GATHER = Q(["gather"]);
const TAVERN = Q(["seat"]);

function villageDay(trade: string, dawn: number): RoutineDef {
  const yard = Q(["work"], [`work.${trade}.`]);
  return { id: trade, blocks: [
    { from: 0, to: dawn, act: "sleep", at: HOME },
    { from: dawn, to: 11.5, act: "work", at: yard },
    { from: 11.5, to: 13, act: "socialize", at: MEET },
    { from: 13, to: 16.5, act: "work", at: yard },
    { from: 16.5, to: 18.5, act: "wander", at: WANDER },
    { from: 18.5, to: 20, act: dawn < 5 ? "work" : "socialize", at: dawn < 5 ? yard : MEET },
    { from: 20, to: 24, act: "sleep", at: HOME },
  ] };
}

/** How long before they are due at the counter a shopkeeper sets out for it: from home, and from wherever they ate (hours). */
const TO_WORK = 0.95, BACK = 0.6;
/**
 * A shopkeeper's day, made round their shop's own hours (content/shops.ts). `up`: when they rise. `first`: an errand before
 * they open. `midday`: where they go while it is shut over lunch. `after`: what they do once it is shut for the day, each
 * thing until an hour. `bed`: when they turn in; until then they are at home. `walk`: hours to allow for the way in, if it is a long one.
 */
function keeperDay(id: string, shop: Establishment, o: { up: number; first?: Omit<RoutineBlock, "to">; midday?: Omit<RoutineBlock, "from" | "to">; after?: Omit<RoutineBlock, "from">[]; bed: number; walk?: number }): RoutineDef {
  const { open, close, lunch } = SHOPS[shop].hours, out = open - (o.walk ?? TO_WORK), late = Math.max(0, close - 24), blocks: RoutineBlock[] = [];
  const until = (to: number, act: Activity, at?: PlaceQuery) => { const from = blocks[blocks.length - 1]?.to ?? 0; if (to > from) blocks.push({ from, to, act, ...(at ? { at } : {}) }); };
  if (late) until(late, "keep");
  until(o.up, "sleep", HOME);
  until(o.first?.from ?? out, "indoors", HOME);
  if (o.first) until(out, o.first.act, o.first.at);
  if (lunch) { until(lunch[0], "keep"); until(lunch[1] - BACK, o.midday?.act ?? "indoors", o.midday?.at ?? HOME); }
  until(Math.min(24, close), "keep");
  for (const x of o.after ?? []) until(x.to, x.act, x.at);
  until(Math.min(24, o.bed), "indoors", HOME);
  until(24, "sleep", HOME);
  return { id, blocks, exact: true };
}
/** Out for the bread and the day's news, before the shop. */
const MARKET = Q(["customer", "door", "idle"], ["stall", "door.bakery", "idle.well", "idle.cross"]);

export const ROUTINES: Record<string, RoutineDef> = {
  // the shopkeepers: over to the tavern for a bite at noon, or as far as the square, and an evening like anybody's
  smith: keeperDay("smith", "smithy", { up: 5.3, midday: { act: "tavern", at: TAVERN }, after: [{ to: 19.7, act: "gather", at: GATHER }], bed: 21.5 }),
  armourer: keeperDay("armourer", "armory", { up: 6, first: { from: 6.9, act: "errand", at: MARKET }, midday: { act: "socialize", at: Q(["idle"], ["idle.lamp", "idle.cross", "idle.board"]) }, after: [{ to: 19.8, act: "wander", at: WANDER }], bed: 22.3 }),
  jeweller: keeperDay("jeweller", "jeweler", { up: 7, midday: { act: "socialize", at: Q(["idle"], ["idle.cross", "idle.lamp", "idle.guildsteps"]) }, after: [{ to: 18.4, act: "wander", at: WANDER }, { to: 20, act: "socialize", at: MEET }], bed: 23 }),
  tailor: keeperDay("tailor", "tailor", { up: 5.9, midday: { act: "socialize", at: Q(["idle", "bench"], ["idle.cross", "idle.guildsteps", "idle.well", "bench"]) }, after: [{ to: 19.9, act: "socialize", at: MEET }], bed: 22.2 }),
  // (shuts at two in the morning, and sleeps over the taproom)
  innkeeper: keeperDay("innkeeper", "tavern", { up: 7.6, first: { from: 8, act: "errand", at: MARKET }, bed: 24, walk: 1.1 }),
  clerk: keeperDay("clerk", "guild", { up: 5.2, after: [{ to: 22.3, act: "tavern", at: TAVERN }], bed: 22.9, walk: 1.2 }),
  coaler: villageDay("coaler", 4), apiarist: villageDay("apiarist", 7),
  shepherd: villageDay("shepherd", 4.5), wool: villageDay("wool", 6), mutton: villageDay("mutton", 5),
  eeler: villageDay("eeler", 4), reed: villageDay("reed", 6),
  // the two companies of the watch (WATCH): twelve hours on, and the hours kept to the minute (no trait moves them)
  watch_day: { id: "watch_day", blocks: [
    { from: 0, to: 5.4, act: "sleep", at: HOME },
    { from: 5.4, to: 6, act: "indoors", at: HOME },
    { from: 6, to: 18, act: "watch" },
    { from: 18, to: 19.4, act: "socialize", at: MEET },
    { from: 19.4, to: 21.6, act: "lamps" },       // two of them; the rest are at their leisure
    { from: 21.6, to: 24, act: "sleep", at: HOME },
  ] },
  watch_night: { id: "watch_night", blocks: [
    { from: 0, to: 6, act: "watch" },
    { from: 6, to: 7.6, act: "lamps" },           // two of them; the rest are at their leisure
    { from: 7.6, to: 15, act: "sleep", at: HOME },
    { from: 15, to: 17, act: "wander", at: WANDER },
    { from: 17, to: 18, act: "socialize", at: MEET },
    { from: 18, to: 24, act: "watch" },
  ] },
  // guard golems: no hours off, ever. One routine stands a post, the other walks a round.
  golem_post: { id: "golem_post", blocks: [{ from: 0, to: 24, act: "post" }] },
  golem_patrol: { id: "golem_patrol", blocks: [{ from: 0, to: 24, act: "patrol" }] },
  labourer: { id: "labourer", blocks: [
    { from: 0, to: 5.4, act: "sleep", at: HOME },
    { from: 5.4, to: 6.4, act: "indoors", at: HOME },
    { from: 6.4, to: 12, act: "work", at: Q(["work"], ["work.haul", "work.dig"]) },
    { from: 12, to: 13, act: "socialize", at: Q(["bench", "gather", "idle"], ["bench.tavern", "gather", "idle.crown"]) },
    { from: 13, to: 18.2, act: "work", at: Q(["work"], ["work.haul", "work.dig"]) },
    { from: 18.2, to: 20.4, act: "gather", at: GATHER },
    { from: 20.4, to: 22.4, act: "tavern", at: TAVERN },
    { from: 22.4, to: 24, act: "sleep", at: HOME },
  ] },
  apprentice: { id: "apprentice", blocks: [
    { from: 0, to: 6, act: "sleep", at: HOME },
    { from: 6, to: 7.2, act: "errand", at: Q(["door", "customer"]) },
    { from: 7.2, to: 12, act: "work", at: Q(["work"], ["work.hammer"]) },
    { from: 12, to: 13.2, act: "wander", at: WANDER },
    { from: 13.2, to: 17, act: "work", at: Q(["work"], ["work.hammer"]) },
    { from: 17, to: 19.6, act: "socialize", at: MEET },
    { from: 19.6, to: 24, act: "sleep", at: HOME },
  ] },
  adventurer: { id: "adventurer", blocks: [
    { from: 0, to: 0.6, act: "tavern", at: TAVERN },
    { from: 0.6, to: 8, act: "sleep", at: HOME },
    { from: 8, to: 10, act: "socialize", at: Q(["idle"], ["idle.board", "idle.guildsteps", "idle.cross"]) },
    { from: 10, to: 13, act: "wander", at: WANDER },
    { from: 13, to: 15, act: "socialize", at: Q(["idle"], ["idle.board", "idle.guildsteps", "idle.cross"]) },
    { from: 15, to: 18, act: "wander", at: WANDER },
    { from: 18, to: 20, act: "gather", at: GATHER },
    { from: 20, to: 24, act: "tavern", at: TAVERN },
  ] },
  resident: { id: "resident", blocks: [
    { from: 0, to: 6, act: "sleep", at: HOME },
    { from: 6, to: 8, act: "chore", at: Q(["chore"], undefined, 3) },
    { from: 8, to: 11, act: "errand", at: Q(["customer", "door", "idle"], ["stall", "door.bakery", "door.apothecary", "idle.well"]) },
    { from: 11, to: 12.6, act: "indoors", at: HOME },
    { from: 12.6, to: 16, act: "chore", at: Q(["chore"], undefined, 3) },
    { from: 16, to: 18, act: "socialize", at: MEET },
    { from: 18, to: 20, act: "wander", at: WANDER },
    { from: 20, to: 24, act: "indoors", at: HOME },
  ] },
  elder: { id: "elder", blocks: [
    { from: 0, to: 7, act: "sleep", at: HOME },
    { from: 7, to: 9, act: "indoors", at: HOME },
    { from: 9, to: 12, act: "sit", at: Q(["bench"]) },
    { from: 12, to: 14, act: "indoors", at: HOME },
    { from: 14, to: 17, act: "socialize", at: Q(["idle", "bench"], ["idle.well", "idle.statue", "idle.cross", "bench"]) },
    { from: 17, to: 19, act: "wander", at: Q(["wander", "bench"], undefined, 6) },
    { from: 19, to: 24, act: "indoors", at: HOME },
  ] },
  hunter: { id: "hunter", blocks: [
    { from: 0, to: 4.8, act: "sleep", at: Q(["bed"]) },
    { from: 4.8, to: 6, act: "camp", at: Q(["camp"]) },
    { from: 6, to: 11, act: "hunt", at: Q(["hunt"]) },
    { from: 11, to: 12.5, act: "camp", at: Q(["camp"]) },
    { from: 12.5, to: 18, act: "hunt", at: Q(["hunt"]) },
    { from: 18, to: 22.5, act: "camp", at: Q(["camp"]) },
    { from: 22.5, to: 24, act: "sleep", at: Q(["bed"]) },
  ] },
  forager: { id: "forager", blocks: [
    { from: 0, to: 5.4, act: "sleep", at: Q(["bed"]) },
    { from: 5.4, to: 7, act: "camp", at: Q(["camp"]) },
    { from: 7, to: 12, act: "forage", at: Q(["forage"]) },
    { from: 12, to: 13, act: "camp", at: Q(["camp"]) },
    { from: 13, to: 17.5, act: "forage", at: Q(["forage"]) },
    { from: 17.5, to: 23, act: "camp", at: Q(["camp"]) },
    { from: 23, to: 24, act: "sleep", at: Q(["bed"]) },
  ] },
  ...GOBLIN_ROUTINES,
  ...ROAD_ROUTINES,
};

function trade(id: string, title: string, garb: Garb, speed: number, lines: string[], golem: string[]): ArchetypeDef {
  return { id, title, garb, speed, lines, golem, habitat: "village", routines: [id], reactions: "villager", age: "adult", topics: ["sun", "coin", "leaf", "bread", "laugh"] };
}

/** Whoever keeps a shop. At the counter their talk is the shop's (content/shops.ts: KeeperDef): this is what they say out of it. */
function shopkeeper(id: string, title: string, speed: number, topics: ChatIcon[], lines: string[], golem: string[]): ArchetypeDef {
  return { id, title, garb: id as Garb, speed, lines, golem, habitat: "town", routines: [id], reactions: "villager", age: "adult", topics };
}

export const ARCHETYPES: Record<string, ArchetypeDef> = {
  smith: shopkeeper("smith", "SMITH", 18, ["hammer", "mug", "stone", "coin"], [
    "THAT HINGE WILL SEE OUT THE HOUSE.", "CHARCOAL'S UP AGAIN.", "MY ARMS ARE DONE FOR THE DAY.",
  ], ["SHOP'S SHUT. SOMEBODY TELL THE GOLEM.", "GOOD CASTING, THAT. WHOSE WORK IS IT?", "I MEND TOOLS. NOBODY SAID ANYTHING ABOUT GOLEMS."]),
  armourer: shopkeeper("armourer", "ARMOURER", 18, ["sword", "coin", "ask", "sun"], [
    "THE STRAPS GO BEFORE THE PLATE DOES.", "NOBODY BUYS A GORGET IN PEACETIME.", "A DENT IS CHEAP. A HOLE IS NOT.",
  ], ["NO PLATE WOULD SIT ON THOSE SHOULDERS.", "SOMEBODY IS MISSING AN EXPENSIVE GOLEM.", "OUT HERE IT CAN KNOCK OVER WHAT IT LIKES."]),
  jeweller: shopkeeper("jeweller", "JEWELLER", 17, ["coin", "heart", "moon", "ask"], [
    "A GOOD STONE NEEDS NO CANDLE.", "PASTE. THE WHOLE NECKLACE WAS PASTE.", "THREE RINGS TO SIZE BY MARKET DAY.",
  ], ["THAT STONE IN ITS CHEST IS NOT GLASS.", "DID IT FOLLOW ME FROM THE SHOP?", "WELL. THERE IS NO GLASS TO BREAK OUT HERE."]),
  tailor: shopkeeper("tailor", "TAILOR", 19, ["heart", "laugh", "note", "sun"], [
    "I CAN TELL A TRADE BY THE ELBOWS.", "THERE'S A PIN IN EVERY CUFF I OWN.", "DALE WOOL. THERE'S NOTHING LIKE IT.",
  ], ["NOT A STITCH ON IT. POOR THING.", "SOMEBODY COULD AT LEAST BRUSH IT DOWN.", "IT WOULD LOOK BETTER IN A CLOAK. EVERYTHING DOES."]),
  innkeeper: shopkeeper("innkeeper", "INNKEEPER", 18, ["mug", "laugh", "bread", "coin"], [
    "UP AT EIGHT, ABED AT TWO. THAT'S THE TRADE.", "THEY ALL PAY TOMORROW.", "I NEED ANOTHER CASK BY TONIGHT.",
  ], ["IF IT'S FOR THE CELLAR, IT CAN WAIT TILL TEN.", "SOMEBODY LEFT A GOLEM IN THE STREET.", "THERE'S ONE WHO NEVER RAN UP A BILL."]),
  clerk: shopkeeper("clerk", "GUILD CLERK", 18, ["note", "ask", "sword", "moon"], [
    "NOBODY SIGNS THE BOOK. NOBODY.", "TWO COPIES OF EVERYTHING, AND STILL THEY ARGUE.", "MY FINGERS ARE MORE INK THAN FINGER.",
  ], ["THE DESK IS SHUT. IT CAN COME BACK AT SEVEN.", "NO PAPERS ON IT. NO SEAL. NOTHING.", "I AM NOT WRITING THIS ONE DOWN."]),
  coaler: trade("coaler", "CHARCOAL BURNER", "soot", 17, [
    "BLUE SMOKE. NEARLY DONE.", "I SLEEP BY THE CLAMP WHEN THE WIND TURNS.", "OAK FOR THE SMITH. WILLOW FOR THE SCRIBE.",
  ], ["WHO SENT A GOLEM UP TO THE CLAMPS?", "IF IT'S HERE FOR CHARCOAL, SOMEBODY FORGOT THE CART.", "WELL. IT WON'T CATCH FIRE, AT LEAST."]),
  apiarist: trade("apiarist", "BEEKEEPER", "beekeeper", 16, [
    "THE BEES TOOK TO THE NEW QUEEN.", "A LID OF WAX KEEPS THE HONEY IN.", "THE CLOVER'S NEARLY OVER.",
    "THERE'S A SWARM ON THE MOVE.",
  ], ["WHO LEFT A GOLEM BY THE HIVES?", "THE BEES DON'T MIND IT. HUH.", "IT DOESN'T EVEN BLINK. NOT WITH A BEE ON IT."]),
  shepherd: trade("shepherd", "SHEPHERD", "fleece", 20, [
    "THREE TIMES I COUNTED. SAME ONE MISSING.", "THE OLD EWE KNOWS THE WAY TO MARKET.", "WOLVES WON'T CROSS THE OPEN DOWNS BY DAY.",
  ], ["IT'S NOT ONE OF MINE. MINE HAVE WOOL.", "THE EWES DON'T LIKE THE LOOK OF IT.", "LAST TIME A GOLEM CAME THROUGH, WE FETCHED TWO EWES OUT OF THE BAKERY."]),
  wool: trade("wool", "WOOL SORTER", "fleece", 16, [
    "KEEP THE BELLY WOOL APART.", "BLUE THREAD FOR THE SELHAVEN BALES.", "FINE ENOUGH FOR A BABY'S CAP.",
  ], ["IS IT HERE FOR THE BALES? NOBODY TOLD ME.", "NOW THERE'S GRIT IN THE FLEECE.", "IT'S LOOKING AT THE WOOL. WHY IS IT LOOKING AT THE WOOL?"]),
  mutton: trade("mutton", "BUTCHER", "labourer", 17, [
    "NECK FOR STEW. LEG FOR THE SPIT.", "THE CROWN TAKES TWO SIDES EACH MARKET.", "OUT OF SALT AGAIN.",
    "DALE MUTTON IS WORTH THE WALK.",
  ], ["WELL, IT'S NOT HERE FOR THE CHOPS.", "WHO SENDS A GOLEM TO THE BUTCHER?", "NO APPETITE ON THESE THINGS. A SHAME."]),
  eeler: trade("eeler", "EEL FISHER", "fen", 18, [
    "LIFT THE POTS BEFORE THE HERON DOES.", "TWO SLIPPED THE NET THIS MORNING.", "ALDER SMOKE SWEETENS THE CATCH.",
  ], ["IT'LL GO STRAIGHT THROUGH THE PLANKS.", "IF IT FALLS IN, I'M NOT FISHING IT OUT.", "DOES IT FLOAT? I'D BET IT DOESN'T FLOAT."]),
  reed: trade("reed", "THATCHER", "forager", 18, [
    "A DRY ROOF STARTS WITH WET FEET.", "CUT THE REEDS BELOW THE KNOT.", "GOOD FOR TWENTY WINTERS, THAT RIDGE.",
  ], ["SOMEBODY'S LOST A GOLEM.", "IT CAME OVER THE BRIDGE? AND THE BRIDGE HELD?", "IF IT LEANS ON THAT WALL, THE ROOF COMES DOWN."]),
  watch: {
    reactions: "watch",
    id: "watch", title: "TOWN WATCH", habitat: "town", garb: "watch", speed: 19, routines: ["watch_day", "watch_night"], age: "adult",
    topics: ["bang", "sword", "moon", "mug", "ask"],
    lines: ["MOVE ALONG. NOTHING TO SEE.", "THE WOODS AREN'T OURS AFTER DARK."],
    golem: ["NO MARK ON IT. NO MASTER WITH IT. ODD.", "NOBODY REPORTED A GOLEM MISSING.", "IS SOMEBODY MINDING THIS?", "IT'S NOT DOING ANYTHING. THAT'S WHAT BOTHERS ME."],
  },
  guard_golem: {
    reactions: "guard_golem", construct: true, dialogue: "guard_golem",
    id: "guard_golem", title: "GUARD GOLEM", habitat: "town", garb: "watch", speed: 13, routines: ["golem_post", "golem_patrol"], age: "adult",
    topics: ["stone"],
    // (it has no small talk for anyone. What it says to the golem is a conversation: `dialogue`; these are what it says about one)
    lines: [],
    golem: ["UNIT NOT ON ROSTER.", "DESIGNATION? ...NO REPLY.", "NO MARK. NO OWNER ON RECORD.", "ON DUTY. DO NOT OBSTRUCT."],
  },
  labourer: {
    reactions: "labourer",
    id: "labourer", title: "LABOURER", habitat: "town", garb: "labourer", speed: 17, routines: ["labourer"], age: "adult",
    topics: ["stone", "mug", "coin", "laugh", "sun"],
    lines: ["THE HAULING GOLEMS NEVER TALK BACK.", "ACHE IN MY BACK SAYS RAIN.", "STONE DON'T CARRY ITSELF."],
    golem: ["IS THIS ONE OF THE YARD'S? NO. WRONG MAKE.", "THE HAULING GOLEMS DON'T STARE LIKE THAT.", "IF IT'S HERE FOR THE STONE, NOBODY TOLD ME.", "WHOEVER LEFT THIS HERE, IT'S IN THE WAY."],
  },
  apprentice: {
    reactions: "apprentice",
    id: "apprentice", title: "APPRENTICE", habitat: "town", garb: "apprentice", speed: 23, routines: ["apprentice"], age: "young",
    topics: ["hammer", "laugh", "ask", "coin", "heart"],
    lines: ["MASTER SAYS I'LL STRIKE MY OWN BLADE BY WINTER!", "DON'T TELL ANYONE YOU SAW ME HERE."],
    golem: ["WHOA. IT CAME RIGHT UP TO ME.", "MASTER? THERE'S A GOLEM LOOKING AT ME.", "IS IT BROKEN? IT LOOKS A BIT BROKEN.", "I DIDN'T TOUCH IT! IT WAS LIKE THAT!"],
  },
  adventurer: {
    reactions: "adventurer",
    id: "adventurer", title: "ADVENTURER", habitat: "town", garb: "adventurer", speed: 20, routines: ["adventurer"], age: "adult",
    topics: ["sword", "coin", "skull", "mug", "laugh"],
    lines: ["NOTHING ON THE GUILD BOARD BUT RAT CELLARS AGAIN.", "BETWEEN CONTRACTS. IT'S A PROFESSION, I SWEAR.", "SAW RUINS EAST OF HERE ONCE. KEPT WALKING."],
    golem: ["A LOOSE GOLEM. IS THERE COIN IN THAT?", "NOBODY PUT THIS ON THE BOARD.", "I'VE BEEN STARED AT BY WORSE.", "...IT BLINKED FIRST. I THINK."],
  },
  resident: {
    reactions: "villager",
    id: "resident", title: "RESIDENT", habitat: "town", garb: "resident", speed: 18, routines: ["resident"], age: "adult",
    topics: ["bread", "heart", "sun", "coin", "ask"],
    lines: ["MIND THE WASHING, DEAR.", "THE BAKER'S LOAVES ARE SMALLER EVERY MARKET DAY.", "WESTWAKE'S QUIET. WE LIKE IT QUIET."],
    golem: ["SHOO. GO ON. SHOO.", "OH! IT MADE ME JUMP.", "IS ANYBODY MISSING A GOLEM?", "IT'S NOT GOING TO FOLLOW ME HOME, IS IT?"],
  },
  elder: {
    reactions: "elder",
    id: "elder", title: "ELDER", habitat: "town", garb: "elder", speed: 11, routines: ["elder"], age: "old",
    topics: ["moon", "ask", "heart", "note", "sun"],
    lines: ["I REMEMBER WHEN THE HIGH STREET WAS MUD.", "SIT A WHILE. NOBODY SITS ANY MORE."],
    golem: ["EH? SPEAK UP. ...OH. IT'S ONLY A GOLEM.", "WHEN DID THEY PUT A STATUE HERE?", "IN MY DAY THEY DIDN'T WANDER ABOUT BY THEMSELVES."],
  },
  hunter: {
    reactions: "woodsfolk",
    id: "hunter", title: "HUNTER", habitat: "forest", garb: "hunter", speed: 19, routines: ["hunter"], age: "adult",
    topics: ["deer", "moon", "leaf", "bang", "laugh"],
    lines: ["QUIET. THE DEER ARE MOVING.", "THE OLD CIRCLE HUMS SOME NIGHTS. KEEP CLEAR OF IT.", "WESTWAKE'S A DAY'S WALK DOWN THE OLD ROAD."],
    golem: ["A GOLEM? OUT HERE?", "NO TRACKS BUT ITS OWN. WHERE DID IT COME FROM?", "ONE MORE STEP FROM THAT AND THE DEER ARE GONE."],
  },
  forager: {
    reactions: "woodsfolk",
    id: "forager", title: "FORAGER", habitat: "forest", garb: "forager", speed: 17, routines: ["forager"], age: "adult",
    topics: ["leaf", "bread", "sun", "heart", "ask"],
    lines: ["MUSHROOMS COME UP AFTER RAIN. NOT THE RED ONES.", "THESE WOODS FEED ANYONE WHO KNOWS WHERE TO LOOK.", "I'VE SEEN LIGHTS IN THE OLD STONES. GREEN ONES."],
    golem: ["IT'S STANDING ON THE SORREL.", "A GOLEM, IN THE WOODS, ALL BY ITSELF.", "WELL, IT'S NOT AFTER MY MUSHROOMS."],
  },
  // ---- the goblins of the wild camps
  ...GOBLIN_ARCHETYPES,
  // ---- people of the road
  ...ROAD_ARCHETYPES,
};

/** Each people's body (content/actors.ts). */
export const PEOPLES: Record<PeopleId, { definition: string }> = { human: { definition: "townsfolk" }, goblin: { definition: "goblin" } };
export const peopleOf = (archetype: string | undefined): PeopleId => ARCHETYPES[archetype ?? ""]?.people ?? "human";

/** Given names and family names (the bitmap font: uppercase letters only). */
export const NAMES = {
  goblin: GOBLIN_NAMES,
  rural: [
    "ABEL", "BERT", "COL", "DAVEN", "EWAN", "FELIX", "GILES", "HUGH", "ISAAC", "JOSS", "KERR", "LARK", "MART", "NED", "OLEN", "PER", "QUIN", "RAFE", "SIM", "WILL",
    "AGNES", "BESS", "CLEO", "DORA", "ESME", "FERN", "GAIL", "HESTER", "IDA", "JUNE", "KATE", "LUCY", "MARA", "NAN", "OLIVE", "PEARL", "ROSE", "SALLY", "TESS", "UNA",
  ],
  given: [
    "ALDRIC", "BRAM", "CORWIN", "DUNCAN", "EDRIC", "FENN", "GARETH", "HOLT", "IVO", "JORAH", "KELL", "LUDO", "MERRICK", "NOLL", "OSRIC", "PIP", "ROLF", "SEB", "TAM", "WAT",
    "ADA", "BRYNN", "CATRIN", "DELL", "EDDA", "FAY", "GWEN", "HILDE", "ISOLDE", "JOAN", "KIT", "LIS", "MAUD", "NELL", "ODILE", "PRU", "ROWAN", "SIBYL", "TILDE", "WYNN",
  ],
  family: [
    "ASHBY", "BARROW", "COOPER", "DALE", "FLETCHER", "GREAVES", "HOLLOW", "KEMP", "MARSH", "PIKE", "REEVE", "SALT", "THATCHER", "WELLS", "WICK", "BRACKEN", "STONE", "FARROW", "HALE", "MOSS",
  ],
} as const;

/** What somebody of this trade may be called: given names (the first half of them men's, the second women's) and family names. */
export function namesFor(arch: ArchetypeDef): { given: readonly string[]; family: readonly string[] } {
  if (arch.names) return FOREIGN_NAMES[arch.names];
  return { given: arch.people === "goblin" ? NAMES.goblin : arch.habitat === "village" ? NAMES.rural : NAMES.given, family: NAMES.family };
}

/** Who lives where: one row per person. `home` is a door spot id (or a camp bed spot for the forest). */
/**
 * A person the world is born with. `area` is where they live; in an area made of zones (the overworld) `zone` says
 * which: their home, the places they go and the rounds they walk are all that zone's (world/zones.ts).
 */
/** `room`: the house their places are in, for somebody who works and lives under one roof (a village's hall). Without one they are their zone's. */
/** `keeps`: the shop they keep (sim/shops.ts makes them, with the shop: populateKeepers). */
export interface CensusRow { id: string; area: string; zone?: string; room?: string; keeps?: Establishment; archetype: string; home: string; routine?: string; route?: string; /** A construct: its name, and the spot it stands at if it has a post. */ name?: string; post?: string; /** One of another people: whose they are (content/goblins.ts: TRIBES). */ tribe?: string }

/** A guard golem of `zone`: on a `post` (a spot id) or walking a `route` (ROUTES). `home` is only where it is first set down. */
function guardGolem(zone: string, name: string, home: string, duty: { post: string } | { route: string }): CensusRow {
  return { id: `folk.golem.${name.toLowerCase()}`, area: OVERWORLD_ID, zone, archetype: "guard_golem", home: `door.${home}`, name, routine: "post" in duty ? "golem_post" : "golem_patrol", ...duty };
}

function households(zone: string, homes: Record<string, string>): CensusRow[] {
  return Object.entries(homes).map(([home, archetype]) => ({ id: `folk.${zone}.${home}`, area: OVERWORLD_ID, zone, archetype, home: `door.${home}` }));
}

/** A shopkeeper of Westwake, and where they live. */
const keeper = (shop: Establishment, archetype: string, home: string): CensusRow => ({ id: `keeper.${shop}`, area: OVERWORLD_ID, zone: ZONE.westwake, archetype, home: `door.${home}`, keeps: shop });

export const CENSUS: CensusRow[] = [
  // ---- Westwake
  { id: "folk.watch.1", area: OVERWORLD_ID, zone: ZONE.westwake, archetype: "watch", home: "door.watch", routine: "watch_day", route: "high" },
  { id: "folk.watch.2", area: OVERWORLD_ID, zone: ZONE.westwake, archetype: "watch", home: "door.watch", routine: "watch_night", route: "low" },
  { id: "folk.watch.3", area: OVERWORLD_ID, zone: ZONE.westwake, archetype: "watch", home: "door.house_w1", routine: "watch_day", route: "west" },
  // (the rest of the two companies: seven each)
  { id: "folk.watch.4", area: OVERWORLD_ID, zone: ZONE.westwake, archetype: "watch", home: "door.watch", routine: "watch_day" },
  { id: "folk.watch.5", area: OVERWORLD_ID, zone: ZONE.westwake, archetype: "watch", home: "door.house_w2", routine: "watch_day" },
  { id: "folk.watch.6", area: OVERWORLD_ID, zone: ZONE.westwake, archetype: "watch", home: "door.house_n", routine: "watch_day" },
  { id: "folk.watch.7", area: OVERWORLD_ID, zone: ZONE.westwake, archetype: "watch", home: "door.watch", routine: "watch_day" },
  { id: "folk.watch.8", area: OVERWORLD_ID, zone: ZONE.westwake, archetype: "watch", home: "door.house_l4", routine: "watch_day" },
  { id: "folk.watch.9", area: OVERWORLD_ID, zone: ZONE.westwake, archetype: "watch", home: "door.watch", routine: "watch_night" },
  { id: "folk.watch.10", area: OVERWORLD_ID, zone: ZONE.westwake, archetype: "watch", home: "door.house_w1", routine: "watch_night" },
  { id: "folk.watch.11", area: OVERWORLD_ID, zone: ZONE.westwake, archetype: "watch", home: "door.house_w2", routine: "watch_night" },
  { id: "folk.watch.12", area: OVERWORLD_ID, zone: ZONE.westwake, archetype: "watch", home: "door.house_n", routine: "watch_night" },
  { id: "folk.watch.13", area: OVERWORLD_ID, zone: ZONE.westwake, archetype: "watch", home: "door.watch", routine: "watch_night" },
  { id: "folk.watch.14", area: OVERWORLD_ID, zone: ZONE.westwake, archetype: "watch", home: "door.house_l4", routine: "watch_night" },
  { id: "folk.lab.1", area: OVERWORLD_ID, zone: ZONE.westwake, archetype: "labourer", home: "door.cot_s1" },
  { id: "folk.lab.2", area: OVERWORLD_ID, zone: ZONE.westwake, archetype: "labourer", home: "door.cot_s3" },
  { id: "folk.lab.3", area: OVERWORLD_ID, zone: ZONE.westwake, archetype: "labourer", home: "door.house_l1" },
  { id: "folk.app.1", area: OVERWORLD_ID, zone: ZONE.westwake, archetype: "apprentice", home: "door.house_l2" },
  { id: "folk.app.2", area: OVERWORLD_ID, zone: ZONE.westwake, archetype: "apprentice", home: "door.cooper" },
  { id: "folk.adv.1", area: OVERWORLD_ID, zone: ZONE.westwake, archetype: "adventurer", home: "door.tavern" },
  { id: "folk.adv.2", area: OVERWORLD_ID, zone: ZONE.westwake, archetype: "adventurer", home: "door.tavern" },
  { id: "folk.res.1", area: OVERWORLD_ID, zone: ZONE.westwake, archetype: "resident", home: "door.cot_well_w" },
  { id: "folk.res.2", area: OVERWORLD_ID, zone: ZONE.westwake, archetype: "resident", home: "door.bakery" },
  { id: "folk.res.3", area: OVERWORLD_ID, zone: ZONE.westwake, archetype: "resident", home: "door.house_l3" },
  { id: "folk.res.4", area: OVERWORLD_ID, zone: ZONE.westwake, archetype: "resident", home: "door.cot_s2" },
  { id: "folk.res.5", area: OVERWORLD_ID, zone: ZONE.westwake, archetype: "resident", home: "door.townhouse_h" },
  { id: "folk.eld.1", area: OVERWORLD_ID, zone: ZONE.westwake, archetype: "elder", home: "door.cot_old" },
  { id: "folk.eld.2", area: OVERWORLD_ID, zone: ZONE.westwake, archetype: "elder", home: "door.cot_well_e" },
  // (v44: the last of the town's ordinary houses let, now that they can be walked into: world/save.ts enlists them for an older save)
  { id: "folk.res.6", area: OVERWORLD_ID, zone: ZONE.westwake, archetype: "resident", home: "door.townhouse_w" },
  { id: "folk.res.7", area: OVERWORLD_ID, zone: ZONE.westwake, archetype: "resident", home: "door.townhouse_w" },
  { id: "folk.eld.3", area: OVERWORLD_ID, zone: ZONE.westwake, archetype: "elder", home: "door.townhouse_e" },
  { id: "folk.res.8", area: OVERWORLD_ID, zone: ZONE.westwake, archetype: "resident", home: "door.townhouse_e" },
  { id: "folk.lab.4", area: OVERWORLD_ID, zone: ZONE.westwake, archetype: "labourer", home: "door.cot_s4" },
  // (v65: the shopkeepers, who used to go no further than their own counters. Four have taken the spare half of a
  // house, each within an hour's walk of the shop; the guild's clerk has a room at the tavern, and its keeper sleeps over the taproom)
  keeper("smithy", "smith", "house_l3"),
  keeper("armory", "armourer", "bakery"),
  keeper("jeweler", "jeweller", "townhouse_h"),
  keeper("tailor", "tailor", "house_l1"),
  keeper("guild", "clerk", "tavern"),
  keeper("tavern", "innkeeper", "tavern"),
  // ---- the hunters' camp in the north-west wood
  { id: "folk.hunt.1", area: OVERWORLD_ID, zone: ZONE.ruins, archetype: "hunter", home: "bed.1" },
  { id: "folk.hunt.2", area: OVERWORLD_ID, zone: ZONE.ruins, archetype: "hunter", home: "bed.2" },
  { id: "folk.forage.1", area: OVERWORLD_ID, zone: ZONE.ruins, archetype: "forager", home: "bed.3" },
  ...households(ZONE.bracken, { coaler: "coaler", cordwood: "coaler", bee_house: "apiarist", hollow_oak: "coaler", comb: "apiarist", hazel: "coaler", wax: "apiarist" }),
  ...households(ZONE.dale, { fell: "shepherd", lamb: "shepherd", woolhall: "wool", shearing: "wool", bell: "mutton", butcher: "mutton", croft: "shepherd", spinner: "wool", dyer: "wool", byre: "shepherd" }),
  ...households(ZONE.marshend, { reedcut: "reed", sedge: "reed", thatch: "reed", osier: "eeler", eelhouse: "eeler", ferryman: "eeler", cork: "reed", net: "eeler" }),
  { id: "folk.bracken.waxer", area: OVERWORLD_ID, zone: ZONE.bracken, room: "bracken_honey", archetype: "apiarist", home: "door.bee_house" },
  { id: "folk.dale.weaver", area: OVERWORLD_ID, zone: ZONE.dale, room: "dale_wool", archetype: "wool", home: "door.woolhall" },
  { id: "folk.marshend.smoker", area: OVERWORLD_ID, zone: ZONE.marshend, room: "marshend_eels", archetype: "eeler", home: "door.eelhouse" },
  // ---- guard golems, bought in by the lot. Westwake has one outside each gate and two on the streets; the villages,
  // which have no watch at all, have a pair each walking opposite halves of the place (wolves, mostly).
  guardGolem(ZONE.westwake, "WW-01", "watch", { post: "watch.golem.e" }),
  guardGolem(ZONE.westwake, "WW-02", "watch", { post: "watch.w.golem" }),
  guardGolem(ZONE.westwake, "WW-03", "watch", { route: "golem_low" }),
  guardGolem(ZONE.westwake, "WW-04", "watch", { route: "golem_north" }),
  guardGolem(ZONE.bracken, "BR-01", "coaler", { route: "golem_a" }),
  guardGolem(ZONE.bracken, "BR-02", "wax", { route: "golem_b" }),
  guardGolem(ZONE.dale, "DA-01", "fell", { route: "golem_a" }),
  guardGolem(ZONE.dale, "DA-02", "byre", { route: "golem_b" }),
  guardGolem(ZONE.marshend, "ME-01", "reedcut", { route: "golem_a" }),
  guardGolem(ZONE.marshend, "ME-02", "net", { route: "golem_b" }),
  // ---- the goblin camps (content/wildSites.ts)
  ...GOBLIN_CENSUS,
];

/** Watch routes: spot ids walked in order, there and back. */
export const ROUTES: Record<string, Record<string, string[]>> = {
  // (keyed by zone: Westwake's rounds)
  [ZONE.westwake]: {
    high: ["patrol.watchhouse", "patrol.gate", "patrol.high.e", "patrol.square.ne", "patrol.square.nw", "patrol.high.w", "patrol.bar"],
    low: ["patrol.watchhouse", "patrol.high.e", "patrol.yard.n", "patrol.low.e", "patrol.low.mid", "patrol.tavern", "patrol.low.w", "patrol.lane.w", "patrol.high.w", "patrol.square.nw", "patrol.square.ne"],
    west: ["patrol.bar", "patrol.high.w", "patrol.lane.n", "patrol.old.w", "patrol.old.e", "patrol.lane.n", "patrol.square.nw", "patrol.square.ne", "patrol.high.e"],
    golem_low: ["patrol.yard.n", "patrol.low.e", "patrol.low.mid", "patrol.tavern", "patrol.low.w", "patrol.lane.w"],
    golem_north: ["patrol.high.e", "patrol.square.ne", "patrol.square.nw", "patrol.lane.n", "patrol.old.e", "patrol.old.w", "patrol.high.w"],
  },
  [ZONE.bracken]: {
    golem_a: ["idle.cross.bracken", "wander.coaler", "wander.cordwood", "wander.hollow_oak"],
    golem_b: ["idle.well.bracken", "wander.bee_house", "wander.wax", "wander.comb", "wander.hazel"],
  },
  [ZONE.dale]: {
    golem_a: ["idle.cross.dale", "wander.fell", "wander.lamb", "wander.woolhall", "wander.bell"],
    golem_b: ["idle.well.dale", "wander.butcher", "wander.byre", "wander.dyer", "wander.spinner", "wander.croft"],
  },
  [ZONE.marshend]: {
    golem_a: ["idle.cross.marshend", "wander.reedcut", "wander.sedge", "wander.eelhouse"],
    golem_b: ["idle.well.marshend", "wander.ferryman", "wander.net", "wander.cork"],
  },
};

/**
 * The watch (sim/watch.ts): two companies of seven, one by day and one by night. A company on watch keeps two
 * sentries at each gate and three guards on the beats, and relieves one gate every `turnHours`.
 */
export const WATCH = {
  /** The posts of each gate (spot ids, town.ts): the east gate, then the West Bar. */
  gates: [["watch.n", "watch.s"], ["watch.w.n", "watch.w.s"]],
  /** The three beats (ROUTES). */
  beats: ["high", "low", "west"],
  /** The hour each company's watch begins, by routine, and how long it lasts. */
  start: { watch_day: 6, watch_night: 18 } as Record<string, number>,
  length: 12,
  turnHours: 3,
  /** The longest a sentry waits past their time for a relief that does not come (hours). */
  holdHours: 4,
  /** The sides of town the two lamplighters of a company take (sim/folk.ts: lampRound). */
  lamps: ["high", "west"],
} as const;

/** The town's public rooms (houses' ids), and the spot in the street before each one's door. */
export const FOLK_INTERIORS: Record<string, { room: string; door: string }> = {
  tavern: { room: "town_tavern", door: "door.tavern" },
  smithy: { room: "town_smithy", door: "door.smithy" },
  armory: { room: "town_armory", door: "door.armory" },
  jeweler: { room: "town_jeweler", door: "door.jeweler" },
  tailor: { room: "town_tailor", door: "door.tailor" },
  guild: { room: "town_guild", door: "door.guild" },
};

/** Activities that take a person into one of them (keyed into FOLK_INTERIORS). */
export const INTERIOR_OF: Partial<Record<Activity, string>> = { tavern: "tavern" };

/** Each area's people: the habitat they belong to. */
export const HABITAT_AREAS: Record<FolkHabitat, string[]> = { town: [OVERWORLD_ID], forest: [OVERWORLD_ID], village: [OVERWORLD_ID], camp: [OVERWORLD_ID], road: [OVERWORLD_ID] };

/**
 * Places one person holds at a time: a stool or a bench, a work place (an anvil, a haul pile), a chore, a bedroll, a
 * place by the fire, a blind, a patch to forage, a stall and the customer's place in front of it, a place in the knot
 * at the tavern door, and (by id: they are `idle` spots) the gate's two watch posts. sim/folk.ts never sends anyone
 * to one that someone else stands at or is heading for. Every other kind (the meeting places, a stroll's corners,
 * the watch's rounds, doorsteps) is shared: a knot, each person a few px off the spot, never a stack.
 */
export const EXCLUSIVE_KINDS: Spot["kind"][] = ["seat", "bench", "work", "chore", "bed", "camp", "hunt", "forage", "stall", "customer", "keeper", "gather", "browse", "queue"];
export const EXCLUSIVE_IDS: string[] = ["watch."];

/** Said to a neighbour about what they are doing (added to the archetype's and the traits' lines). */
export const ACTIVITY_LINES: Partial<Record<Activity, string[]>> = {
  work: ["CAN'T TALK LONG. WORK WON'T WAIT."],
  chore: ["THESE CHORES WON'T DO THEMSELVES."],
  tavern: ["PULL UP A STOOL."],
  lamps: ["THE RUNES LIGHT THEMSELVES. THESE DON'T."],
  patrol: ["ON MY ROUND. ALL QUIET."],
  post: ["CAN'T LEAVE THE GATE UNTIL I'M RELIEVED."],
  sit: ["AH, THE SUN ON THESE OLD BONES."],
  hunt: ["SHH."],
  camp: ["SIT. WARM YOURSELF."],
  travel: ["KEEP LEFT, AND MIND THE RUTS."],
};

/** What they make of the golem coming up to them in the middle of it (added to ArchetypeDef.golem and TraitDef.golem). */
export const ACTIVITY_GOLEM: Partial<Record<Activity, string[]>> = {
  work: ["NOT NOW. ...WHOSE IS THIS? IT'S IN THE WAY."],
  chore: ["IT CAN'T STAND THERE. I'VE JUST SWEPT."],
  gather: ["IT'S NOT COMING IN FOR A DRINK, IS IT?"],
  tavern: ["WHO LET THAT IN?", "IF IT SITS DOWN, WE'RE A STOOL SHORT."],
  lamps: ["IT'S STANDING IN MY LIGHT. WHAT THERE IS OF IT."],
  patrol: ["TROUBLE? ...NO. ONLY A GOLEM."],
  post: ["HALT! ...OH. A GOLEM. ON ITS OWN?", "NOBODY TOLD THE GATE ABOUT A GOLEM."],
  sit: ["IT'S STOOD RIGHT IN MY SUN."],
  hunt: ["SHH! ...CAN THEY EVEN HEAR?"],
  camp: ["DO GOLEMS FEEL THE COLD?"],
  shop: ["IS IT... SHOPPING?"],
  board: ["IT CAN'T READ THAT. CAN IT?"],
  travel: ["IS IT GOING OUR WAY, OR ARE WE GOING ITS?"],
};
