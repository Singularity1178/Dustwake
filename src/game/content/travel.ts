// Who is on the roads of the Empire, where they are going, with what, and why (data). Pure; no DOM, no World.
//
//   CARGO    what is carried, and what it looks like on a wagon.
//   PARTIES  how people travel: who walks, who rides, what is pulled by what, and how fast all of it goes.
//   TRIPS    the journeys. Every row is one journey made over and over: a party sets out every so many days, goes to each
//            of its stops in turn, and comes home if the last stop is where it began. Each leg says why.
//
// WHO GOES WHERE is the atlas's (docs/world/aligarch-region.md; the trade flows of its second sheet): wool and pelts go
// down the West Road and come back as cloth; grain moves towards the Aure; silver comes over the hills under guard; common
// gems go from Candlestone to the golem works; golems go out to whoever has hired or bought them, on their own feet. Salt,
// gems, the mint and the post are the Throne's. Most bulk goes by river and is not seen here: water is cheap and carts are
// dear, so what is on the roads is small and precious, or starts far from a barge.
//
// HOW FAR. A day on the road is from about six to dusk. A wagon makes some 700 tiles of it, somebody on foot a little more, a
// courier crosses the Empire. So the villages are there and back in a day, Elmsford is a day off, and anything further is
// nights by the road (wayside.ts: halts) or in the towns on the way. `rough` is for those who sleep out whatever there is:
// drovers, soldiers, whoever is walking with golems, and people with more road than money.
//
// Anyone from another country is told by dress and name alone: which peoples live there is not settled, so nothing here says.
// Docs: docs/sim/travel.md.
import { SITE_AT, ZONE } from "./places";
import { TS } from "./tiles";

/** Every seventh day is market day in Westwake, by charter. */
export const MARKET = { every: 7, day: 6 } as const;
/** The travelling day: when people set off after a night on the road, when they stop for noon, and when they look for somewhere to sleep. */
export const ROAD_HOURS = { off: 6.2, noon: 12.3, noonFor: 0.9, stop: 18.6 } as const;

// ---------------------------------------------------------------- what is carried
/** How a load is drawn on a wagon, a cart, a mule or a back (rigArt.ts). */
export type LoadArt = "bales" | "bolts" | "sacks" | "barrels" | "crates" | "reeds" | "hides" | "chest" | "timber" | "hay" | "baskets" | "house";
export interface CargoDef { art: LoadArt; /** "with ..." in the readouts. */ name: string }
export const CARGO = {
  wool: { art: "bales", name: "raw wool" },
  cloth: { art: "bolts", name: "cloth" },
  greycloth: { art: "bolts", name: "unfinished cloth" },
  salt: { art: "sacks", name: "salt" },
  grain: { art: "sacks", name: "grain" },
  flour: { art: "sacks", name: "flour" },
  clay: { art: "crates", name: "slip clay" },
  charcoal: { art: "sacks", name: "charcoal" },
  iron: { art: "crates", name: "bar iron" },
  pelts: { art: "hides", name: "pelts" },
  honey: { art: "baskets", name: "honey and wax" },
  eels: { art: "barrels", name: "smoked eels" },
  fish: { art: "barrels", name: "salt fish" },
  reeds: { art: "reeds", name: "thatching reeds" },
  wine: { art: "barrels", name: "wine and oil" },
  spice: { art: "crates", name: "goods from over the sea" },
  silver: { art: "chest", name: "silver" },
  coin: { art: "chest", name: "the Throne's tolls" },
  gems: { art: "chest", name: "uncut stones" },
  parts: { art: "crates", name: "golem parts" },
  supplies: { art: "crates", name: "supplies" },
  tools: { art: "crates", name: "tools" },
  cheese: { art: "baskets", name: "cheese and greens" },
  timber: { art: "timber", name: "sawn timber" },
  hay: { art: "hay", name: "hay" },
  wares: { art: "baskets", name: "pots, pins and ribbon" },
  willow: { art: "baskets", name: "willow baskets" },
  hurdles: { art: "timber", name: "hurdles and besoms" },
  household: { art: "house", name: "everything they own" },
  barrels: { art: "barrels", name: "empty casks" },
} as const satisfies Record<string, CargoDef>;
export type CargoId = keyof typeof CARGO;

// ---------------------------------------------------------------- how people travel
export type BeastId = "horse" | "mule" | "ox" | "cow" | "ewe";
export type RigId = "wagon" | "cart" | "carriage" | "handcart";
/** From the middle of what goes on wheels to the middle of what pulls it (px): seen from the side, and up or down the screen. */
export const HITCH: Record<RigId, { side: number; end: number }> = {
  wagon: { side: 50, end: 26 }, cart: { side: 47, end: 25 }, carriage: { side: 51, end: 27 }, handcart: { side: 23, end: 14 },
};
/**
 * One of a party. `back`: how far behind its head (px). `side`: how far to the right of its line (px; negative is left).
 *   person  on foot, unless `on` is the beast or the vehicle they ride (its place in the list). `inside`: not seen.
 *   beast   `pulls` a vehicle, alone or `abreast` of another; else led, with a `pack` or a rider, or one of a `herd`.
 *   golem   walking to whoever has hired or bought it.
 */
export type MemberDef =
  | { is: "person"; who: string; back: number; side: number; on?: number; inside?: true }
  | { is: "beast"; kind: BeastId; back: number; side: number; pulls?: number; abreast?: -1 | 1; pack?: true; herd?: true }
  | { is: "rig"; kind: RigId; back: number; side: number }
  | { is: "golem"; back: number; side: number };
export interface PartyDef {
  /** How fast all of it goes (px/s; the golem limps at 48). */
  pace: number;
  members: readonly MemberDef[];
  /** Tents they have with them. Whoever there is no tent for has a blanket. */
  tents: number;
  /** They do not stop for the dark (the post). */
  through?: true;
}

const on = (who: string, mount: number, o: { inside?: true } = {}): MemberDef => ({ is: "person", who, back: 0, side: 0, on: mount, ...o });
const foot = (who: string, back: number, side = 0): MemberDef => ({ is: "person", who, back, side });
const team = (kind: BeastId, pulls: number, back: number, n: 1 | 2): MemberDef[] => (n === 2 ? [-1, 1] as const : [undefined]).map((abreast) => ({ is: "beast", kind, back, side: 0, pulls, ...(abreast && { abreast }) }));
const horse = (back: number, side = 0): MemberDef => ({ is: "beast", kind: "horse", back, side });
const mule = (back: number, side = 0): MemberDef => ({ is: "beast", kind: "mule", back, side, pack: true });
const rig = (kind: RigId, back: number): MemberDef => ({ is: "rig", kind, back, side: 0 });
const golems = (from: number, n: number): MemberDef[] => Array.from({ length: n }, (_, i) => ({ is: "golem", back: from + i * 34, side: i % 2 ? 3 : -3 }));
/** `n` head, loose over the road behind whoever leads. */
const herd = (kind: BeastId, n: number, from: number, gap: number): MemberDef[] => Array.from({ length: n }, (_, i) => ({ is: "beast", kind, back: from + Math.floor(i / 3) * gap + (i * 5) % 9, side: [-15, 1, 15][i % 3] + ((i * 7) % 7) - 3, herd: true }));

export const PARTIES = {
  /** A carter with a covered wagon and a pair, and a mate to walk the hills. */
  wagon: { pace: 16, tents: 1, members: [...team("horse", 2, 14, 2), rig("wagon", 50), on("carter", 2), foot("carter", 78, 15)] },
  /** A cart and one horse. */
  cart: { pace: 18, tents: 1, members: [...team("horse", 1, 14, 1), rig("cart", 48), on("carter", 1)] },
  cart2: { pace: 17, tents: 1, members: [...team("horse", 1, 14, 1), rig("cart", 48), on("carter", 1), foot("carter", 76, 4)] },
  /** A cart behind an ox, its driver at the beast's head. */
  oxcart: { pace: 14, tents: 0, members: [...team("ox", 1, 16, 1), rig("cart", 52), foot("carter", 12, -18)] },
  /** Two wagons, whoever owns what is in them, and hired swords. */
  caravan: { pace: 16, tents: 3, members: [horse(0), ...team("horse", 3, 56, 2), rig("wagon", 92), ...team("horse", 6, 146, 2), rig("wagon", 182), on("merchant", 0), on("carter", 3), on("carter", 6), foot("adventurer", 112, 19), foot("adventurer", 212, -6)] },
  /** One wagon that is worth stealing. */
  guarded: { pace: 17, tents: 2, members: [horse(0), ...team("horse", 3, 54, 2), rig("wagon", 90), horse(140), on("soldier", 0), on("carter", 3), on("soldier", 4), foot("soldier", 74, 19), foot("soldier", 100, -19)] },
  pack: { pace: 19, tents: 1, members: [foot("carter", 0, 2), mule(26), mule(60)] },
  pack2: { pace: 19, tents: 1, members: [foot("carter", 0, 2), mule(26), mule(60), foot("carter", 88, 4)] },
  mule: { pace: 19, tents: 1, members: [foot("wayfarer", 0, 2), mule(26)] },
  handcart: { pace: 17, tents: 0, members: [foot("carter", 0), rig("handcart", 21)] },
  one: { pace: 20, tents: 1, members: [foot("wayfarer", 0)] },
  two: { pace: 19, tents: 1, members: [foot("wayfarer", 0, -7), foot("wayfarer", 5, 9)] },
  three: { pace: 18, tents: 2, members: [foot("wayfarer", 0, -6), foot("wayfarer", 6, 10), foot("wayfarer", 26, 1)] },
  rider: { pace: 36, tents: 1, members: [horse(0), on("wayfarer", 0)] },
  riders: { pace: 34, tents: 2, members: [horse(0, -9), horse(10, 11), horse(46, 0), on("wayfarer", 0), on("wayfarer", 1), on("wayfarer", 2)] },
  /** The Throne's post: one rider and a bag, a fresh horse at every stage, and no stopping. */
  courier: { pace: 72, tents: 0, through: true, members: [horse(0), on("courier", 0)] },
  carriage: { pace: 32, tents: 2, members: [horse(0), ...team("horse", 3, 52, 2), rig("carriage", 90), horse(138), on("soldier", 0), on("carter", 3), on("merchant", 3, { inside: true }), on("soldier", 4)] },
  coach: { pace: 30, tents: 1, members: [...team("horse", 2, 14, 2), rig("carriage", 52), on("carter", 2), on("merchant", 2, { inside: true }), on("resident", 2, { inside: true })] },
  /** A file of the Throne's foot, a sergeant on a horse, and the mule with everybody's dinner. */
  patrol: { pace: 20, tents: 2, members: [horse(0), on("soldier", 0), foot("soldier", 34, -8), foot("soldier", 36, 8), foot("soldier", 58, -8), foot("soldier", 60, 8), mule(92)] },
  cattle: { pace: 12, tents: 1, members: [foot("drover", 0, 0), ...herd("cow", 8, 34, 42), foot("drover", 168, -4)] },
  sheep: { pace: 12, tents: 1, members: [foot("drover", 0, 0), ...herd("ewe", 11, 26, 24), foot("drover", 134, 4)] },
  string: { pace: 22, tents: 1, members: [horse(0), on("drover", 0), ...herd("horse", 5, 44, 46), foot("drover", 150, 2)] },
  /** Golems walking to hire or to sale, and the one who signs for them. */
  file: { pace: 15, tents: 1, members: [foot("handler", 0, 0), ...golems(32, 4), mule(176), foot("handler", 204, 2)] },
} as const satisfies Record<string, PartyDef>;
export type PartyId = keyof typeof PARTIES;

// ---------------------------------------------------------------- the journeys
/** Somewhere a journey calls at. What it says holds from here to the next. */
export interface StopDef {
  /** A place on the roads (world/roads.ts). "westwake" is the square, "westwake.yard" and "westwake.stable" where wagons and riders go. */
  at: string;
  /** How long they are there (hours). A night is as long as it takes. */
  hours?: number;
  /** What they carry from here on. */
  load?: CargoId;
  /** What they say to each other on the way to the next stop: why they are going, and how it goes. */
  why?: readonly string[];
}
export interface TripDef {
  id: string;
  party: PartyId;
  /** A party sets out every `every` days, on days `day`, `day + every`...; at `hour`. */
  every: number; day: number; hour: number;
  path: readonly StopDef[];
  /** They sleep out, whatever there is. */
  rough?: true;
  /** What they are about, where it is not what they carry: "on the way to market". */
  purpose?: string;
  /** Who they are, in the order of the party's people (content/folk.ts). Absent: as PARTIES has them. */
  who?: readonly string[];
  /** Different people every time. Absent: the same ones, who make their living by it. */
  strangers?: true;
}

const trip = (id: string, party: PartyId, [every, day, hour]: readonly [number, number, number], path: readonly StopDef[], o: Partial<TripDef> = {}): TripDef => ({ id, party, every, day, hour, path, ...o });
const to = (at: string, o: Omit<StopDef, "at"> = {}): StopDef => ({ at, ...o });
const MARKET_MORNING = [MARKET.every, MARKET.day, 5.6] as const;

export const TRIPS: readonly TripDef[] = [
  // ================================================================ Westwake and its villages: there and back in a day
  trip("dale_wool", "cart2", [3, 1, 6.4], [
    to("dale", { load: "wool", why: ["THE HALL'S SEAL IS ON EVERY BALE.", "THREE HOURS TO THE YARD, IF THE MARE'S WILLING.", "ELMSFORD'S CARRIER PAYS BY WEIGHT. KEEP IT DRY."] }),
    to("westwake.yard", { hours: 3, load: "supplies", why: ["TWO PENCE UP ON LAST WEEK.", "NAILS, LAMP OIL AND A HAT. HOME.", "WE'LL BE IN BEFORE THE LAMPS."] }),
    to("dale"),
  ], { who: ["shepherd", "wool"] }),
  trip("bracken_coal", "cart", [3, 2, 6.1], [
    to("bracken", { load: "charcoal", why: ["THE BLACK ANVIL TAKES ALL WE CAN BURN.", "IF IT SMOKES, GET OFF THE CART."] }),
    to("westwake.yard", { hours: 2.5, load: "supplies", why: ["SHE COUNTED EVERY SACK. TWICE.", "EMPTY SACKS WEIGH NOTHING. THE MARE AGREES."] }),
    to("bracken"),
  ], { who: ["coaler"] }),
  trip("bracken_honey", "mule", [4, 1, 7], [
    to("bracken", { load: "honey", why: ["SMILE AT THE MULE. SHE'S CARRYING THE RENT.", "THE INNKEEPER WANTS THE DARK. THE TAILOR, WAX."] }),
    to("westwake", { hours: 4, load: "wares", why: ["SOLD OUT BY NOON. EXCEPT THE WASPS.", "HOME, BEFORE THE HIVES NOTICE."] }),
    to("bracken"),
  ], { who: ["apiarist"] }),
  trip("marsh_eels", "handcart", [2, 1, 5.3], [
    to("marshend", { load: "eels", why: ["THEY'RE BEST BEFORE THE SUN GETS AT THEM.", "MIND THE PLANKS. I'M NOT CHASING BARRELS AGAIN."] }),
    to("westwake", { hours: 3, load: "cheese", why: ["DALE CHEESE. WORTH EVERY EEL.", "LIGHTER GOING HOME. MY ARMS SAY THANK YOU."] }),
    to("marshend"),
  ], { who: ["eeler"] }),
  trip("marsh_reeds", "oxcart", [4, 3, 6], [
    to("marshend", { load: "reeds", why: ["THE RIDGE ON THE STABLE WON'T MEND ITSELF.", "HE WALKS AS FAST AS HE WALKS."] }),
    to("westwake.yard", { hours: 2.5, load: "hay", why: ["THE OX KNOWS THE WAY. I JUST COME FOR THE AIR.", "PAID IN HAY. HE THINKS IT'S HIS."] }),
    to("marshend"),
  ], { who: ["reed"] }),
  trip("market_bracken", "three", MARKET_MORNING, [
    to("bracken", { why: ["MARKET DAY. I WANT A GOOD PAN AND A LOOK ROUND.", "IF I SEE THAT BUTTON WOMAN, WE'RE LEAVING."] }),
    to("westwake", { hours: 4.5, why: ["I BOUGHT A PAN. AND A SECOND PAN.", "MY FEET ARE STILL AT THE MARKET."] }),
    to("bracken"),
  ], { purpose: "market day", who: ["apiarist", "resident", "elder"] }),
  trip("market_dale", "three", MARKET_MORNING, [
    to("dale", { why: ["GET THERE BEFORE THE GOOD RIBBON'S GONE.", "MARKET BREAD. I DREAM ABOUT IT ALL WEEK."] }),
    to("westwake", { hours: 4.5, why: ["WE WENT IN FOR SALT. WE CAME OUT WITH A GOOSE.", "WHO'S GOT THE SALT?"] }),
    to("dale"),
  ], { purpose: "market day", who: ["shepherd", "resident", "wool"] }),
  trip("market_marsh", "three", MARKET_MORNING, [
    to("marshend", { why: ["DRY GROUND ALL DAY. WHAT A TREAT.", "STAND UPWIND OF THE EEL STALL AND SAY NOTHING."] }),
    to("westwake", { hours: 4.5, why: ["NEW BOOTS. THEY'LL LAST A WEEK IN THE FEN.", "HOME BEFORE THE FOG."] }),
    to("marshend"),
  ], { purpose: "market day", who: ["eeler", "resident", "reed"] }),
  trip("market_cheese", "cart2", [MARKET.every, MARKET.day, 5.2], [
    to("dale", { load: "cheese", why: ["MARKET DAY. BY THE CROSS, OR NOT AT ALL.", "LAST WEEK A GOAT GOT IN AMONG THE CHEESES.", "THEY SNIFF IT, THEN BUY THE ONE BEHIND IT."] }),
    to("westwake", { hours: 5, load: "supplies", why: ["NOT A RIND LEFT. I COULD SING.", "SHE BEAT ME DOWN, THEN GAVE ME A BUN."] }),
    to("dale"),
  ], { who: ["mutton", "shepherd"] }),
  trip("market_hurdles", "cart2", [MARKET.every, MARKET.day, 5.4], [
    to("bracken", { load: "hurdles", why: ["LAST ONE IN GETS THE SPOT BY THE DRAIN.", "TEN HURDLES, FORTY BESOMS AND A SORE BACK."] }),
    to("westwake", { hours: 4.5, load: "wares", why: ["THIRTY BESOMS. IT MUST BE THE LEAVES.", "THREE HURDLES LEFT. THEY LIKE IT WITH US."] }),
    to("bracken"),
  ], { who: ["coaler", "resident"] }),
  trip("market_fen", "handcart", [MARKET.every, MARKET.day, 4.9], [
    to("marshend", { load: "willow", why: ["BASKETS. THEY WEIGH NOTHING AND CATCH WIND.", "IF ONE BLOWS OFF, LET IT. I'VE RUN ENOUGH."] }),
    to("westwake", { hours: 4, load: "flour", why: ["FLOUR. DRY FLOUR. HOLD IT UP OVER THE FEN.", "SOLD THE LOT TO A WOMAN WITH ONE HEN."] }),
    to("marshend"),
  ], { who: ["reed"] }),
  // (from further off they come the night before, and have a bed at the inn)
  trip("market_elms", "cart2", [MARKET.every, MARKET.day - 1, 8], [
    to("elmsford", { load: "cloth", why: ["BE THERE THE NIGHT BEFORE OR DON'T BOTHER.", "END OF BOLT. SAY IT LIKE THAT'S A GOOD THING."] }),
    to("westwake", { hours: 26, load: "honey", why: ["EVERY END OF BOLT GONE. ALMOST NO LIES TOLD.", "HONEY FOR HOME. IF THERE'S ANY LEFT BY THEN."] }),
    to("elmsford"),
  ], { who: ["merchant", "carter"] }),
  trip("kin_dale", "two", [3, 2, 8.2], [
    to("westwake", { why: ["SHE'LL HAVE BAKED. SHE ALWAYS BAKES.", "DON'T MENTION THE WEDDING.", "A DAY OUT OF THE TOWN. LISTEN TO THAT. NOTHING."] }),
    to("dale", { hours: 3.5, why: ["I SAID DON'T MENTION THE WEDDING.", "HALF A CHEESE EACH. CAN'T SAY NO TO THE WOMAN."] }),
    to("westwake"),
  ], { purpose: "a visit to kin", who: ["resident", "resident"], strangers: true }),
  trip("kin_marsh", "two", [4, 0, 9], [
    to("marshend", { why: ["MY SISTER'S GOT A DRY CELLAR. IMAGINE.", "I'M NOT TELLING HER ABOUT THE ROOF."] }),
    to("westwake", { hours: 3, why: ["SHE ASKED ABOUT THE ROOF.", "WE'LL BE HOME WHILE THERE'S LIGHT ON THE PLANKS."] }),
    to("marshend"),
  ], { purpose: "a visit to kin", who: ["resident", "elder"], strangers: true }),
  trip("fitting", "one", [3, 0, 8], [
    to("bracken", { why: ["THE TAILOR SAID TUESDAY. WHICH TUESDAY?", "A TOOTH. WESTWAKE HAS A MAN FOR IT. SO THEY SAY."] }),
    to("westwake", { hours: 2.5, why: ["WELL, THAT'S DONE, AND I'M POORER.", "NEXT TIME I'LL SEND MY BROTHER."] }),
    to("bracken"),
  ], { purpose: "an errand in town", who: ["resident"], strangers: true }),
  trip("new_hives", "mule", [6, 4, 7.4], [
    to("bracken", { load: "honey", why: ["TWO SKEPS FOR DALE. WALK EVENLY.", "CLOVER HONEY. THE EWES WON'T MIND SHARING."] }),
    to("dale", { hours: 2.5, load: "cheese", why: ["THEY'VE TAKEN TO IT. THE BEES, I MEAN.", "PAID IN CHEESE. I'LL NOT COMPLAIN."] }),
    to("bracken"),
  ], { who: ["apiarist"] }),

  trip("dale_cheese", "cart", [2, 0, 11], [
    to("dale", { load: "cheese", why: ["THE CROWN TAKES TEN. THE CROWN ALWAYS RUNS OUT.", "IF THE CART SMELLS, THAT'S THE GOOD ONES."] }),
    to("westwake.yard", { hours: 3, load: "supplies", why: ["EIGHT SOLD AND TWO EATEN. BY ME.", "SALT, NEEDLES, A BELL FOR THE GREY EWE."] }),
    to("dale"),
  ], { who: ["mutton"] }),
  trip("bracken_wood", "oxcart", [3, 0, 10.5], [
    to("bracken", { load: "timber", why: ["ROOF BEAMS. SEASONED. UNLIKE THE OX.", "DON'T RUSH HIM. HE'S CARRYING HALF A HOUSE."] }),
    to("westwake.yard", { hours: 3, load: "hay", why: ["HE PULLS FASTER GOING HOME. THEY ALL DO."] }),
    to("bracken"),
  ], { who: ["coaler"] }),
  trip("midwife", "one", [3, 1, 13], [
    to("westwake", { why: ["SHE SAID IT WAS COMING. SHE SAYS THAT WEEKLY.", "BABIES NEVER COME ON A DRY DAY."] }),
    to("marshend", { hours: 14, why: ["A GIRL. EIGHT POUNDS, AND LOUD ABOUT IT.", "THEY PAID IN EELS. THEY ALWAYS PAY IN EELS."] }),
    to("westwake"),
  ], { purpose: "a birth in the fen", who: ["elder"] }),
  trip("guild_wolves", "two", [3, 2, 13.5], [
    to("westwake", { why: ["WOLVES ON THE NORTH ROAD. THEY PAY BY THE TAIL.", "I COUNTED FOUR HOWLS. YOU OWE ME A PIE."] }),
    to("northbar", { hours: 16, why: ["ONE TAIL. ONE. AND IT MIGHT BE A DOG'S.", "BACK TO WESTWAKE. SAY THEY WERE HUGE."] }),
    to("westwake.stable"),
  ], { purpose: "a bounty on wolves", rough: true, who: ["adventurer", "adventurer"] }),
  trip("wedding", "three", [8, 4, 9.5], [
    to("dale", { why: ["WHO HAS THE RING? WHO HAD THE RING?", "MY SISTER, MARRYING A BEEKEEPER. HONESTLY."] }),
    to("bracken", { hours: 20, why: ["I DANCED WITH A COALMAN. LOOK AT THIS DRESS.", "SHE CRIED, HE CRIED, THE BEES WERE ASTONISHED."] }),
    to("dale"),
  ], { purpose: "a wedding in Bracken", who: ["wool", "resident", "elder"] }),
  trip("crown_ale", "cart2", [4, 3, 12], [
    to("elmsford", { load: "wine", why: ["THE CROWN'S NEARLY DRY. THIS IS AN EMERGENCY.", "SLOW OVER THE RUTS. IT'S NOT MILK."] }),
    to("westwake.yard", { hours: 17, load: "barrels", why: ["EMPTIES. THEY RATTLE ALL THE WAY HOME."] }),
    to("elmsford"),
  ], { rough: true }),
  trip("stable_remounts", "string", [6, 1, 12], [
    to("westwake.stable", { why: ["HIRED OUT AND RIDDEN HARD. LOOK AT THEIR KNEES.", "NORTHBAR WANTS FRESH ONES. NORTHBAR ALWAYS DOES."] }),
    to("northbar"),
  ], { purpose: "fresh horses for the post", rough: true }),

  // ================================================================ through Westwake: the West Road
  trip("elms_carrier", "wagon", [2, 1, 6.2], [
    to("elmsford", { load: "salt", why: ["SALT AND CLOTH UP, WOOL DOWN. TWENTY YEARS OF IT.", "ONE DAY TO WESTWAKE. SUPPER AT THE CROWN.", "THE OFF HORSE PULLS LIKE HE'S PAID BY THE HOUR."] }),
    to("westwake.yard", { hours: 15, load: "wool", why: ["THE BARGES TAKE IT ON FROM ELMSFORD.", "BLUE THREAD GOES TO SELHAVEN. DON'T MIX THEM.", "DRY ROAD AND A FULL BED. CAN'T ASK MORE."] }),
    to("elmsford"),
  ]),
  trip("coast_cloth", "caravan", [5, 1, 6.5], [
    to("selhaven", { load: "cloth", why: ["TEN DAYS TO A TOWN WITH ONE GOOD INN.", "THAT'S SELHAVEN RED. DON'T LET THE SUN AT IT.", "GUARDS EAT MORE THAN HORSES."] }),
    to("westwake.yard", { hours: 17, load: "pelts", why: ["PELTS FOR THE PORT. MIND THE SMELL.", "THREE MORE NIGHTS AND I SEE THE SEA.", "COUNT THE BALES. THEN COUNT THE GUARDS."] }),
    to("selhaven"),
  ], { rough: true }),
  trip("tolls", "carriage", [5, 3, 7], [
    to("elmsford", { why: ["EMPTY CHEST UP. FULL CHEST DOWN. LOOK BORED.", "THE LEGATE WANTS IT BEFORE THE QUARTER'S OUT."] }),
    to("westwake.stable", { hours: 15, load: "coin", why: ["KEEP MOVING. NOBODY ROBS A MOVING CHEST.", "WESTWAKE PAID IN FULL. WRITE THAT DOWN."] }),
    to("elmsford"),
  ], { purpose: "the Legate's business" }),
  trip("seekers", "three", [4, 2, 7.4], [
    to("elmsford", { why: ["THEY SAY THERE'S WORK AT THE STONE YARD.", "THEY SAY. THEY SAID THAT ABOUT ELMSFORD.", "ONE MORE HILL. YOU SAID THAT THREE HILLS AGO."] }),
    to("westwake"),
  ], { purpose: "looking for work", rough: true, strangers: true, who: ["labourer", "wayfarer", "labourer"] }),
  trip("move_house", "cart2", [6, 3, 8], [
    to("maddern", { load: "household", why: ["MIND THE CLOCK. IT WAS MY MOTHER'S.", "A SHOP OF OUR OWN. WITH A DOOR AND EVERYTHING.", "DID ANYBODY BRING THE CAT?"] }),
    to("elmsford"),
  ], { purpose: "moving house", rough: true, strangers: true, who: ["resident", "resident"] }),
  trip("post_supply", "guarded", [6, 0, 6.3], [
    to("elmsford", { load: "supplies", why: ["FLOUR AND BOOTS FOR NORTHBAR.", "IF THE BOOTS FIT ANYONE IT'LL BE THE FIRST TIME."] }),
    to("northbar", { hours: 14, load: "pelts", why: ["PELTS BACK, SO THE LEGATE CAN SAY IT PAID.", "QUIET UP THERE. TOO COLD FOR TROUBLE."] }),
    to("elmsford"),
  ], { rough: true }),
  trip("minstrel", "one", [4, 1, 10], [
    to("elmsford", { why: ["EVERY TOWN THINKS IT HAS THE ONLY GOOD ALE.", "THE ONE ABOUT THE GOOSE. IT'S ALWAYS THE GOOSE."] }),
    to("westwake.stable", { hours: 20, why: ["THEY SANG ALONG. THAT'S NOT ALWAYS GOOD.", "NORTH. THEY TIP IN FURS UP THERE."] }),
    to("abroad.north"),
  ], { purpose: "from inn to inn", rough: true, strangers: true, who: ["minstrel"] }),
  trip("tinker", "mule", [5, 2, 8], [
    to("elmsford", { load: "wares", why: ["POTS MENDED, KNIVES GROUND, GOSSIP FREE.", "THE MULE'S CALLED DUCHESS. DON'T ASK HER FAVOURS."] }),
    to("westwake", { hours: 4, load: "wares", why: ["DALE NEXT. THEY'RE HARD ON KETTLES, SHEPHERDS."] }),
    to("dale", { hours: 15, load: "wares", why: ["FOUR KETTLES AND A PROPOSAL. I TOOK THE KETTLES."] }),
    to("bracken", { hours: 15, load: "wares", why: ["SOMEBODY'S BEEN BOILING WAX IN THE GOOD PAN.", "MADDERN BY THE END OF THE WEEK."] }),
    to("maddern"),
  ], { purpose: "mending pots", rough: true, who: ["tinker"] }),
  trip("core_mender", "coach", [7, 2, 7], [
    to("solmere", { load: "parts", why: ["EVERY GUARD GOLEM ON THE WEST ROAD. BY HAND.", "THE COLLEGE SAYS A WEEK. THE COLLEGE NEVER WALKS."] }),
    to("elmsford", { hours: 14, load: "parts", why: ["ELMSFORD'S WERE FINE. WESTWAKE'S WON'T BE."] }),
    to("westwake.stable", { hours: 22, load: "parts", why: ["FOUR GOLEMS, FOUR STICKING KNEES.", "HOME, AND A BATH THE SIZE OF A POND."] }),
    to("solmere"),
  ], { purpose: "looking over the guard golems", who: ["carter", "scholar", "scholar"] }),
  trip("scholars", "riders", [8, 3, 7.5], [
    to("solmere", { why: ["A CIRCLE IN THE WOODS THAT HUMS. WE MUST HEAR IT.", "I'VE READ ABOUT COWS. THEY'RE LARGER THAN THAT.", "THE COLLEGE PAYS THE INNS. ORDER THE PIE."] }),
    to("westwake.stable", { hours: 30, why: ["IT DID HUM. I HAVE WRITTEN 'HUM'.", "NOBODY WILL BELIEVE THE PIE."] }),
    to("solmere"),
  ], { purpose: "a question for the rune college", who: ["scholar", "scholar", "adventurer"] }),

  // ================================================================ through Westwake: the Throne Road
  trip("north_iron", "caravan", [3, 1, 11], [
    to("abroad.north", { load: "iron", why: ["WARM COUNTRY. I COULD SLEEP WITHOUT MY HAT.", "THEY PAY WELL FOR IRON AND BADLY FOR JOKES.", "CRAY BRIDGE IS BEHIND US. SO ARE THE GOOD PIES."] }),
    to("westwake.yard", { hours: 20, load: "cloth", why: ["CLOTH THIS THIN. WHO IS IT KEEPING WARM?", "NORTH. I CAN SMELL THE SNOW FROM HERE."] }),
    to("abroad.north"),
  ], { rough: true, who: ["northerner", "northerner", "northerner", "northerner", "northerner"] }),
  trip("north_pelts", "pack2", [4, 2, 12], [
    to("abroad.north", { load: "pelts", why: ["FOX, WOLF, AND ONE THAT MIGHT BE A DOG.", "THREE BORDERS, THREE TOLLS, ONE PELT LEFT TO SELL."] }),
    to("elmsford"),
  ], { rough: true, strangers: true, who: ["northerner", "northerner"] }),
  trip("north_south", "three", [4, 0, 11.5], [
    to("abroad.north", { why: ["A WHOLE COUNTRY, AND ALL OF IT FENCES.", "WE'RE ONLY PASSING THROUGH. SAY IT SLOWLY.", "I WANT TO SEE A SEA THAT ISN'T FROZEN."] }),
    to("abroad.south"),
  ], { purpose: "passing through", rough: true, strangers: true, who: ["northerner", "northerner", "northerner"] }),
  trip("south_north", "riders", [6, 5, 10], [
    to("abroad.south", { why: ["THE GUIDEBOOK SAID 'ROLLING'. IT MEANT 'WET'.", "AT HOME WE'D HAVE HAD THREE MEALS BY NOW.", "DO THEY PUT GOLEMS IN THE SOUP AS WELL?"] }),
    to("abroad.north"),
  ], { purpose: "seeing the world", rough: true, strangers: true, who: ["leaguer", "leaguer", "leaguer"] }),
  trip("league_wine", "caravan", [5, 0, 8], [
    to("abroad.south", { load: "wine", why: ["IF THEY ASK, IT'S ALL VINEGAR.", "MERROW TO THE WOLDS. MY COUSIN SAID IT WAS PRETTY.", "MIND THE RUTS. THAT'S THE GOOD OIL."] }),
    to("westwake.yard", { hours: 19, load: "wool", why: ["THEY DRANK THE SAMPLES. ALL OF THE SAMPLES.", "WOOL. FOR MERROW. MY COUSIN HAS IDEAS."] }),
    to("abroad.south"),
  ], { rough: true, who: ["leaguer", "leaguer", "leaguer", "leaguer", "leaguer"] }),
  trip("post_north", "courier", [1, 0, 5], [
    to("solmere", { why: ["NO TIME. NO TIME."] }), to("westwake.stable", { hours: 0.7, why: ["NORTHBAR BY DARK."] }), to("northbar"),
  ], { purpose: "the Throne's post" }),
  trip("post_south", "courier", [1, 0, 6.5], [
    to("northbar", { why: ["CAN'T STOP."] }), to("westwake.stable", { hours: 0.7, why: ["SOLMERE BY NIGHTFALL."] }), to("solmere"),
  ], { purpose: "the Throne's post" }),
  trip("north_cattle", "cattle", [4, 1, 8], [
    to("northbar", { why: ["WALK THEM SLOW. FAT'S WORTH MORE THAN TIME.", "THE RED ONE LEADS. WE ALL FOLLOW THE RED ONE.", "CORBEL CROSS PAYS BY THE HEAD. MIND THEIR FEET."] }),
    to("corbelcross"),
  ], { purpose: "droving to the Beast Fair", rough: true }),
  trip("dale_ewes", "sheep", [7, 2, 6.8], [
    to("dale", { why: ["DALE EWES. THEY'LL FETCH A NAME AT THE FAIR.", "ONE GOES LEFT, THEY ALL GO LEFT. KEEP RIGHT.", "FORTY MILES AT THE SPEED OF A MOUTHFUL."] }),
    to("corbelcross"),
  ], { purpose: "droving to the Beast Fair", rough: true, who: ["shepherd", "shepherd"] }),
  trip("north_patrol", "patrol", [5, 0, 7], [
    to("maddern", { why: ["LEFT, RIGHT, AND NO SINGING THROUGH WESTWAKE.", "NORTHBAR. FOUR MONTHS. BRING A BOOK, THEY SAID."] }),
    to("northbar", { hours: 40, why: ["FOUR MONTHS OF SNOW AND ONE BOOK.", "MADDERN. WARM BREAD. KEEP WALKING."] }),
    to("maddern"),
  ], { purpose: "relieving the north post", rough: true }),
  trip("golems_north", "file", [4, 0, 6.5], [
    to("kilnholm", { why: ["SIGNED FOR FOUR. THERE HAD BETTER BE FOUR.", "THEY DON'T TIRE. I DO. THAT'S WHY THERE'S A MULE.", "CRAY BRIDGE BOUGHT THEM. GOOD LUCK TO CRAY BRIDGE."] }),
    to("abroad.north"),
  ], { purpose: "walking golems to their buyer", rough: true }),
  trip("road_gang", "file", [6, 2, 7], [
    to("maddern", { why: ["EVERY RUT FROM HERE TO WESTWAKE IS MY RUT.", "THEY'LL LAY COBBLES TILL YOU TELL THEM TO STOP."] }),
    to("westwake.stable", { hours: 14, why: ["BEST ROAD FOR FOUR DAYS. I SHOULD KNOW."] }),
    to("maddern"),
  ], { purpose: "mending the Throne's roads", rough: true }),
  trip("pedlar", "handcart", [5, 4, 7], [
    to("maddern", { load: "wares", why: ["RIBBON. EVERYBODY WANTS RIBBON AND NOBODY SAYS SO.", "THIS WHEEL HAS BEEN ABOUT TO GO SINCE SPRING."] }),
    to("marshend", { hours: 14, load: "wares", why: ["SOLD THEM A MIRROR. THEY'RE STILL LOOKING AT IT."] }),
    to("westwake", { hours: 5, load: "wares", why: ["WESTWAKE HAS SHOPS. I DON'T CARE FOR SHOPS."] }),
    to("bracken", { hours: 14, load: "wares", why: ["NORTH. THE SOLDIERS ARE BORED. BORED PEOPLE BUY."] }),
    to("northbar"),
  ], { purpose: "selling door to door", rough: true, who: ["tinker"] }),
  trip("sellswords", "two", [3, 1, 12], [
    to("maddern", { why: ["WESTWAKE'S GUILD PAYS FOR WOLVES AND OLD STONES.", "WOLVES I KNOW. WHAT DO YOU DO TO A STONE?", "WE SPLIT IT EVEN. LESS THE PIE."] }),
    to("westwake"),
  ], { purpose: "work at the guild", rough: true, strangers: true, who: ["adventurer", "adventurer"] }),
  trip("homeward", "two", [3, 2, 9], [
    to("westwake.stable", { why: ["MY MOTHER THINKS I'M AN OFFICER. SAY NOTHING.", "SIX YEARS. THE DOG WON'T KNOW ME.", "MADDERN BRIDGE. YOU CAN SEE OUR ROOF FROM IT."] }),
    to("maddern"),
  ], { purpose: "going home", rough: true, strangers: true, who: ["wayfarer", "wayfarer"] }),

  // ================================================================ the West Road beyond Elmsford, and the coast
  trip("selhaven_cloth", "wagon", [2, 0, 6.3], [
    to("selhaven", { load: "cloth", why: ["ELMSFORD BUYS, WESTWAKE WEARS.", "SIX DYES AND NOT ONE OF THEM FAST IN THE RAIN."] }),
    to("elmsford", { hours: 14, load: "wool", why: ["WHAT THE BARGES WON'T WAIT FOR, WE CARRY.", "WOOL DOWN, CLOTH UP. SOMEBODY'S GETTING RICH."] }),
    to("selhaven"),
  ]),
  trip("fulling", "cart", [1, 0, 7], [
    to("selhaven", { load: "greycloth", why: ["IT GOES IN LIKE SACKING AND COMES OUT LIKE CLOTH.", "THE MILLS STINK. IT'S THE CLAY. SO THEY SAY."] }),
    to("fullersreach", { hours: 13, load: "cloth", why: ["CLEAN AS A WHISTLE. DON'T TOUCH IT."] }),
    to("selhaven"),
  ]),
  trip("selhaven_fish", "pack2", [2, 1, 5], [
    to("selhaven", { load: "fish", why: ["YOU STOP SMELLING IT ON THE SECOND DAY.", "THE LEGATE LIKES HIS FRIDAY HERRING."] }),
    to("elmsford"),
  ], { rough: true }),
  trip("coast_solmere", "wagon", [3, 1, 6.5], [
    to("selhaven", { load: "cloth", why: ["THE THRONE WANTS CURTAINS. YARDS OF CURTAINS.", "SEA ON THE RIGHT ALL THE WAY. CAN'T GET LOST."] }),
    to("solmere", { hours: 20, load: "spice", why: ["PEPPER. HOLD YOUR BREATH ON THE BUMPS.", "HOME BY THE COAST. SEA ON THE LEFT THIS TIME."] }),
    to("selhaven"),
  ], { rough: true }),
  trip("coast_walk", "two", [1, 0, 8], [
    to("solmere", { why: ["I WAS TOLD THERE'D BE A VIEW. IT'S ALL VIEW.", "A JOB ON THE BOATS. IF I DON'T MIND BOATS."] }),
    to("selhaven"),
  ], { purpose: "a berth on a ship", rough: true, strangers: true }),
  trip("coast_riders", "riders", [4, 2, 8], [
    to("selhaven", { why: ["THE CAPITAL! I'VE ONLY SEEN IT ON A COIN.", "HER LADYSHIP TOOK THE BARGE. WE GET THE HORSES."] }),
    to("solmere"),
  ], { purpose: "a season at the capital", strangers: true, who: ["resident", "merchant", "adventurer"] }),
  trip("post_coast", "courier", [1, 0, 5.5], [to("solmere", { why: ["MIND YOUR BACKS!"] }), to("selhaven")], { purpose: "the Throne's post" }),
  trip("selhaven_kin", "coach", [5, 1, 9], [
    to("selhaven", { why: ["AUNT HAS THE GOUT AND A GOOD CELLAR.", "WHO PACKED THE HAMPER? IT'S ALL CHEESE."] }),
    to("elmsford", { hours: 44, why: ["THE GOUT'S NO BETTER. THE CELLAR IS WORSE."] }),
    to("selhaven"),
  ], { purpose: "a visit to an aunt", who: ["carter", "resident", "resident"] }),

  trip("barge_west", "three", [2, 0, 7.5], [
    to("selhaven", { why: ["FLOAT DOWN, WALK BACK. THAT'S THE TRADE.", "THE RIVER NEVER ONCE CARRIED ME HOME.", "FOUR DAYS DOWN ASLEEP. THREE DAYS UP AWAKE."] }),
    to("elmsford"),
  ], { purpose: "walking home from the barges", rough: true, who: ["bargeman", "bargeman", "bargeman"] }),
  trip("coast_wine", "cart2", [3, 2, 7], [
    to("solmere", { load: "wine", why: ["THE WEAVERS DRINK IT WARM. I SAY NOTHING.", "ONE CASK'S FOR THE ROAD. WE AGREED."] }),
    to("selhaven", { hours: 15, load: "fish", why: ["HERRING FOR THE CAPITAL. DOWNWIND, PLEASE."] }),
    to("solmere"),
  ], { rough: true }),
  trip("coast_patrol", "patrol", [5, 1, 7.4], [
    to("solmere", { why: ["COAST ROAD. NICE. SEND US IN WINTER NEXT TIME.", "LOOK AT THE SEA ON YOUR OWN TIME."] }),
    to("selhaven", { hours: 30, why: ["NOBODY INVADED. AGAIN."] }),
    to("solmere"),
  ], { purpose: "the watch on the coast", rough: true }),
  trip("net_menders", "two", [2, 1, 7], [
    to("selhaven", { why: ["NETS FOR THE BRACKWATER BOATS. MILES OF NET.", "MY HANDS SMELL OF TAR. MY SANDWICH DOES TOO."] }),
    to("solmere"),
  ], { purpose: "work on the boats", rough: true, strangers: true, who: ["bargeman", "labourer"] }),
  trip("dye_pedlar", "mule", [3, 0, 8.5], [
    to("selhaven", { load: "wares", why: ["BLUE, RED, AND A GREEN WE DON'T TALK ABOUT.", "TWENTY RIBBONS TO THE MILE, ON A GOOD MILE."] }),
    to("fullersreach", { hours: 15, load: "wares", why: ["THEY'D BUY SOAP. NEXT TIME, SOAP."] }),
    to("elmsford"),
  ], { purpose: "selling ribbon and dye", rough: true, who: ["tinker"] }),

  // ================================================================ the Sun Road and the capital
  trip("millrace_flour", "cart2", [2, 0, 6.4], [
    to("millrace", { load: "flour", why: ["ELMSFORD EATS IT FASTER THAN WE GRIND IT.", "SNEEZE AND IT'S COMING OUT OF YOUR WAGES."] }),
    to("elmsford", { hours: 13, load: "supplies", why: ["NEW TEETH FOR THE BIG WHEEL. MIND THEM."] }),
    to("millrace"),
  ]),
  trip("sheafton_grain", "wagon", [2, 1, 6.2], [
    to("millrace", { load: "grain", why: ["THE EXCHANGE SHUTS AT SIX. SO DO THEIR EARS.", "IF IT RAINS, IT'S PORRIDGE."] }),
    to("ambrel", { hours: 14, load: "tools", why: ["GRAIN'S DOWN. IT'S ALWAYS DOWN WHEN WE SELL."] }),
    to("millrace"),
  ]),
  trip("kiln_food", "cart", [2, 0, 7], [
    to("ambrel", { load: "supplies", why: ["NINE THOUSAND PEOPLE AND NOT ONE OF THEM FARMS.", "CLAY FOR DINNER IF WE'RE LATE."] }),
    to("kilnholm", { hours: 13, load: "clay", why: ["THE GOOD SLIP. IT GOES TO THE COLLEGE."] }),
    to("ambrel"),
  ]),
  trip("golem_parts", "guarded", [3, 2, 6.5], [
    to("kilnholm", { load: "parts", why: ["ARMS IN ONE CRATE, LEGS IN THE OTHER. NO MIXING.", "ONE OF THE CRATES KNOCKED. KEEP DRIVING."] }),
    to("solmere", { hours: 16, load: "coin", why: ["PAID BY THE MINT. STILL WARM."] }),
    to("kilnholm"),
  ]),
  trip("golems_sun", "file", [3, 1, 7], [
    to("kilnholm", { why: ["FOUR FOR THE DOCKS. THEY'VE NEVER SEEN A SHIP.", "HALF SPEED ON THE HILLS OR THE ANKLES GO."] }),
    to("solmere"),
  ], { purpose: "walking golems to their buyer", rough: true }),
  trip("golems_merrow", "file", [6, 4, 6.5], [
    to("kilnholm", { why: ["MERROW WANTS LIFTERS. THEY GET A BOAT AFTER THIS.", "BRACKWATER TOMORROW. KEEP THEM OFF THE SALT."] }),
    to("brackwater"),
  ], { purpose: "walking golems to their buyer", rough: true }),
  trip("sun_pilgrims", "three", [1, 0, 7.2], [
    to("ambrel", { why: ["THE SUN FAIR! MY GRANDMOTHER WENT ONCE.", "THE BRIDGES ARE BIGGER THAN OUR VILLAGE.", "KEEP YOUR PURSE WHERE YOU CAN FEEL IT."] }),
    to("solmere"),
  ], { purpose: "seeing the capital", strangers: true, who: ["resident", "wayfarer", "elder"] }),
  trip("sun_noble", "carriage", [2, 1, 9], [
    to("solmere", { why: ["SHE WANTS COUNTRY AIR. THERE'S PLENTY OF IT.", "WIPE THE HORSES. NO, WITH A CLEAN ONE."] }),
    to("ambrel", { hours: 40, why: ["SHE'S HAD COUNTRY AIR. HOME."] }),
    to("solmere"),
  ], { purpose: "taking the air" }),
  trip("sun_family", "two", [2, 1, 8], [
    to("elmsford", { why: ["MY COUSIN HAS A MILL. WELL, A SHARE OF A MILL.", "IF IT'S PORRIDGE AGAIN I'M TURNING ROUND."] }),
    to("millrace", { hours: 20, why: ["IT WAS PORRIDGE."] }),
    to("elmsford"),
  ], { purpose: "a visit to kin", strangers: true, who: ["resident", "resident"] }),
  trip("sun_players", "three", [5, 2, 9], [
    to("solmere", { why: ["ONE OF US PLAYS THE KING. WE DRAW STRAWS.", "ELMSFORD THREW TURNIPS. FRESH ONES. A GOOD SIGN."] }),
    to("millrace", { hours: 20, why: ["THEY LAUGHED AT THE SAD PART."] }),
    to("elmsford"),
  ], { purpose: "a play for anyone who will pay", rough: true, strangers: true, who: ["minstrel", "minstrel", "minstrel"] }),

  // ================================================================ the Aure and the Throne Road south
  trip("grain_maddern", "wagon", [2, 0, 6.3], [
    to("longacre", { load: "grain", why: ["DOWN TO THE BARGES. IT CAN FLOAT FROM THERE.", "TWO HARVESTS A YEAR AND ONE PAIR OF BOOTS."] }),
    to("maddern", { hours: 14, load: "tools", why: ["NEW PLOUGHSHARES. SHARP END AWAY FROM THE MULE."] }),
    to("longacre"),
  ]),
  trip("salt_maddern", "guarded", [4, 1, 6.4], [
    to("brackwater", { load: "salt", why: ["EVERY SACK HAS A SEAL AND EVERY SEAL HAS A NUMBER.", "STEAL SALT AND IT'S THE THRONE YOU'VE ROBBED."] }),
    to("maddern"),
  ], { rough: true }),
  trip("silver_west", "guarded", [5, 2, 7], [
    to("abroad.east", { load: "silver", why: ["EYES ON THE HEDGES. THERE ARE A LOT OF HEDGES.", "WHAT'S IN THE CHEST? TURNIPS. IT'S TURNIPS."] }),
    to("solmere"),
  ], { rough: true }),
  trip("gems_west", "guarded", [5, 0, 7], [
    to("candlestone", { load: "gems", why: ["QUARTZ AND GARNET. A THOUSAND GOLEMS' WORTH.", "IF IT RATTLES, WE WALK. IF IT DOESN'T, WE RUN."] }),
    to("kilnholm"),
  ], { rough: true }),
  trip("ambrel_maddern", "cart2", [3, 1, 7.2], [
    to("ambrel", { load: "tools", why: ["BARGE WAS FULL. SO HERE WE ARE, IN THE RAIN.", "FLAT, ISN'T IT. FLAT AND THEN MORE FLAT."] }),
    to("maddern", { hours: 15, load: "timber", why: ["GOOD OAK FOR A BAD ROOF."] }),
    to("ambrel"),
  ], { rough: true }),
  trip("silver_walkers", "two", [2, 1, 7.6], [
    to("maddern", { why: ["AMBREL'S HIRING PORTERS. YOU'VE THE BACK FOR IT.", "FOLLOW THE RIVER. EVEN YOU CAN'T LOSE A RIVER."] }),
    to("ambrel"),
  ], { purpose: "looking for work", rough: true, strangers: true, who: ["labourer", "wayfarer"] }),
  trip("south_traders", "pack2", [3, 1, 9], [
    to("abroad.south", { load: "spice", why: ["SAFFRON. WORTH MORE THAN THE MULE. TELL HER.", "THE GATE MAN LIKES FIGS. ALWAYS BRING FIGS."] }),
    to("maddern", { hours: 15, load: "cloth", why: ["GOOD GREY CLOTH. SAD, BUT GOOD."] }),
    to("abroad.south"),
  ], { rough: true, who: ["leaguer", "leaguer"] }),
  trip("south_patrol", "patrol", [4, 2, 7.5], [
    to("maddern", { why: ["SOUTHBAR. SUN, FIGS AND NOTHING TO DO.", "EYES FRONT. THE FIGS WILL STILL BE THERE."] }),
    to("southbar", { hours: 36, why: ["I HAVE EATEN SO MANY FIGS."] }),
    to("maddern"),
  ], { purpose: "relieving the south post", rough: true }),
  trip("south_wayfarers", "three", [1, 0, 8.4], [
    to("maddern", { why: ["MERROW! THEY SAY THE STREETS ARE WATER.", "THEY SAY THE WATER IS STREETS. WHO KNOWS."] }),
    to("abroad.south"),
  ], { purpose: "seeing the world", rough: true, strangers: true }),

  trip("barge_silver", "three", [2, 0, 7.3], [
    to("ambrel", { why: ["DOWNSTREAM YOU'RE A CAPTAIN. UPSTREAM, BOOTS.", "THERE GOES OUR BARGE. WITHOUT US. AGAIN."] }),
    to("maddern"),
  ], { purpose: "walking home from the barges", rough: true, who: ["bargeman", "bargeman", "bargeman"] }),
  trip("silver_riders", "riders", [3, 0, 8.3], [
    to("ambrel", { why: ["THE EXCHANGE WANTS WORD FROM THE HILLS BY MONDAY.", "GRAIN UP A PENNY. RIDE FASTER."] }),
    to("maddern", { hours: 15, why: ["GRAIN DOWN TWOPENCE. RIDE FASTER STILL."] }),
    to("ambrel"),
  ], { purpose: "the price of grain", who: ["merchant", "scholar", "adventurer"] }),

  // ================================================================ the hills, the pits and the east gate
  trip("grain_hills", "wagon", [2, 0, 6.5], [
    to("longacre", { load: "grain", why: ["NOTHING GROWS UP THERE BUT KINGS.", "FIRST SWITCHBACK, EVERYBODY WALKS."] }),
    to("abroad.east"),
  ], { rough: true }),
  trip("grain_pits", "cart2", [2, 1, 6.6], [
    to("longacre", { load: "supplies", why: ["THEY'LL PAY IN STONES IF YOU LET THEM. DON'T.", "BREAD UP THE HILL, DUST DOWN IT."] }),
    to("candlestone", { hours: 14, load: "tools", why: ["BLUNT PICKS. A WHOLE CARTFUL OF BLUNT PICKS."] }),
    to("longacre"),
  ]),
  trip("golems_hill", "file", [5, 1, 6.5], [
    to("maddern", { why: ["THE HILL KINGS PAY IN RUBIES. I PAY IN BLISTERS.", "COUNT THEM AT EVERY HALT. AND AFTER EVERY HALT."] }),
    to("abroad.east"),
  ], { purpose: "walking golems to their buyer", rough: true }),
  trip("hill_envoy", "carriage", [6, 2, 9], [
    to("abroad.east", { why: ["HE WILL NOT SPEAK TILL WE REACH THE THRONE. BLISS.", "THE FLAT MAKES HIM SICK. ALL THIS SKY."] }),
    to("solmere", { hours: 30, why: ["HE SPOKE. IT WAS ABOUT THE FOOD."] }),
    to("abroad.east"),
  ], { purpose: "an embassy to the Throne", who: ["hillfolk", "hillfolk", "hillfolk", "hillfolk"] }),
  trip("hill_traders", "pack2", [2, 0, 10], [
    to("abroad.east", { load: "iron", why: ["DOWN, DOWN, DOWN. MY KNEES WERE MADE FOR UP.", "THEY SELL GRASS HERE. IN BUNDLES."] }),
    to("longacre", { hours: 14, load: "flour", why: ["FLOUR. WHITE. FROM GRASS. I HAVE SEEN IT DONE."] }),
    to("abroad.east"),
  ], { rough: true, who: ["hillfolk", "hillfolk"] }),
  trip("pit_walkers", "two", [2, 0, 7.8], [
    to("longacre", { why: ["GOOD MONEY IN THE PITS. GOOD COUGH AS WELL.", "I'LL FIND A RUBY. YOU'LL FIND A SHOVEL."] }),
    to("candlestone"),
  ], { purpose: "work in the gem pits", rough: true, strangers: true, who: ["labourer", "labourer"] }),
  trip("harvest_hands", "three", [2, 1, 7.2], [
    to("maddern", { why: ["LONGACRE PAYS BY THE SHEAF AND FEEDS BY THE TUB.", "LAST YEAR I GREW A BEARD BEFORE THE CORN WAS IN."] }),
    to("longacre"),
  ], { purpose: "the harvest at Longacre", rough: true, strangers: true, who: ["labourer", "wayfarer", "labourer"] }),
  trip("hill_patrol", "patrol", [4, 1, 7.2], [
    to("maddern", { why: ["EASTBAR. ALL UP. THEN A BIT MORE UP.", "THE HILL KINGS WAVE. WE WAVE. THAT'S DIPLOMACY."] }),
    to("eastbar", { hours: 30, why: ["DOWN IS WORSE. NOBODY TELLS RECRUITS THAT."] }),
    to("maddern"),
  ], { purpose: "relieving the east post", rough: true }),
  trip("pit_home", "two", [2, 1, 8], [
    to("candlestone", { why: ["SIX MONTHS IN THE DARK. LOOK AT ALL THIS LIGHT.", "I FOUND ONE GARNET AND LOST ONE THUMBNAIL."] }),
    to("longacre"),
  ], { purpose: "going home from the pits", strangers: true, who: ["labourer", "labourer"] }),
  trip("hill_wares", "mule", [4, 3, 9], [
    to("longacre", { load: "wares", why: ["POTS UP THE HILL. THE HILL BREAKS HALF OF THEM.", "THEY PAY IN TIN AND BAD JOKES."] }),
    to("eastbar"),
  ], { purpose: "selling to the east post", rough: true, who: ["tinker"] }),
  trip("post_east", "courier", [1, 0, 5.2], [to("solmere", { why: ["ROAD! ROAD!"] }), to("maddern", { hours: 0.6, why: ["EASTBAR BEFORE THE MOON."] }), to("eastbar")], { purpose: "the Throne's post" }),

  // ================================================================ the Fair Road
  trip("fair_horses", "string", [4, 0, 7], [
    to("corbelcross", { why: ["FIVE THAT LEAD AND ONE THAT BITES. GUESS.", "THE THRONE'S STABLES WANT GREYS. WE HAVE BROWNS."] }),
    to("solmere"),
  ], { purpose: "horses for the capital", rough: true }),
  trip("fair_cattle", "cattle", [3, 2, 7], [
    to("corbelcross", { why: ["AMBREL'S BUTCHERS. DON'T TELL THEM. THE COWS.", "WATER THEM AT EVERY HALT OR CARRY THEM."] }),
    to("ambrel"),
  ], { purpose: "droving to the butchers of Ambrel", rough: true }),
  trip("fair_maddern", "cart2", [2, 1, 7], [
    to("maddern", { load: "supplies", why: ["BEER FOR THE FAIR. IT NEVER LASTS THE ROAD."] }),
    to("corbelcross", { hours: 14, load: "pelts", why: ["HIDES. THE COWS HAVE NO FURTHER USE FOR THEM."] }),
    to("maddern"),
  ]),
  trip("fair_goers", "three", [2, 0, 7.6], [
    to("millrace", { why: ["ONE PIG. WE ARE BUYING ONE PIG.", "THE BEAST FAIR! MIND WHERE YOU TREAD."] }),
    to("corbelcross", { hours: 18, why: ["THAT'S NOT ONE PIG'S WORTH OF MONEY GONE.", "WE DID NOT BUY A PIG."] }),
    to("millrace"),
  ], { purpose: "the Beast Fair", strangers: true, who: ["resident", "labourer", "resident"] }),

  trip("fair_home", "two", [2, 1, 8.2], [
    to("corbelcross", { why: ["SOLD THE LOT. MY LEGS DON'T KNOW WHAT TO DO.", "TWELVE COWS LIGHTER AND ONE HAT BETTER."] }),
    to("maddern"),
  ], { purpose: "going home from the fair", rough: true, who: ["drover", "drover"] }),
  trip("fair_mules", "string", [5, 3, 8], [
    to("corbelcross", { why: ["KILNHOLM WANTS MULES. MULES DON'T WANT KILNHOLM.", "STAND IN FRONT. NEVER BEHIND. GOOD LAD."] }),
    to("ambrel"),
  ], { purpose: "beasts for the clay carts", rough: true }),
  trip("fair_dealer", "coach", [4, 1, 9], [
    to("ambrel", { why: ["HE BUYS HORSES. HE CAN'T RIDE ONE. WATCH.", "TEETH FIRST, THEN LEGS, THEN PRICE."] }),
    to("corbelcross", { hours: 22, why: ["NINE HORSES. HE'S NAMED THEM ALL AFTER HIMSELF."] }),
    to("ambrel"),
  ], { purpose: "buying horses", who: ["carter", "merchant", "merchant"] }),

  // ================================================================ the Cape Road
  trip("salt_solmere", "wagon", [2, 1, 6.4], [
    to("brackwater", { load: "salt", why: ["LICK YOUR LIPS. THAT'S A DAY'S WAGES.", "A CITY EATS SALT LIKE YOU WOULDN'T CREDIT."] }),
    to("solmere", { hours: 14, load: "supplies", why: ["FRESH WATER. A WHOLE WAGON OF IT, TO A SALT PAN."] }),
    to("brackwater"),
  ]),
  trip("cape_supply", "guarded", [4, 1, 6.5], [
    to("solmere", { load: "supplies", why: ["LAMP OIL FOR THE LIGHT. NO PIPES NEAR THE WAGON.", "END OF THE WORLD, AND THEN A BIT FURTHER."] }),
    to("sunwatch", { hours: 20, load: "supplies", why: ["NOTHING BUT WIND. THE WIND SAYS HELLO."] }),
    to("solmere"),
  ], { rough: true }),
  trip("cape_relief", "patrol", [7, 3, 7], [
    to("solmere", { why: ["THE CAPE. ASK WHO YOU ANNOYED.", "YOU CAN SEE THREE COUNTRIES AND NOT ONE PERSON."] }),
    to("sunwatch", { hours: 30, why: ["THREE COUNTRIES. NO PEOPLE. IT'S TRUE."] }),
    to("solmere"),
  ], { purpose: "relieving the fort", rough: true }),
  trip("salters", "three", [2, 0, 7.4], [
    to("solmere", { why: ["A SEASON AT THE PANS. BRING A HAT AND NO HOPES.", "YOU SWEAT, IT DRIES, THEY SELL IT. SALT."] }),
    to("brackwater"),
  ], { purpose: "a season at the salt pans", rough: true, strangers: true, who: ["labourer", "labourer", "wayfarer"] }),
  trip("sailors", "three", [3, 1, 8.4], [
    to("brackwater", { why: ["PAID OFF AND ROLLING. OR THE ROAD IS.", "THE GROUND DOESN'T MOVE. IT'S UNNATURAL."] }),
    to("solmere"),
  ], { purpose: "shore leave", strangers: true, who: ["leaguer", "bargeman", "bargeman"] }),
  trip("light_keeper", "cart", [6, 2, 7.5], [
    to("sunwatch", { load: "barrels", why: ["EMPTY OIL CASKS. THE LIGHT DRINKS MORE THAN I DO.", "I HAVEN'T SPOKEN TO ANYONE SINCE SPRING. HELLO."] }),
    to("brackwater", { hours: 20, load: "supplies", why: ["BEANS. OIL. BEANS. A BOOK ABOUT BEANS."] }),
    to("sunwatch"),
  ], { rough: true, who: ["elder"] }),
  trip("cape_shells", "pack", [4, 0, 8], [
    to("sunwatch", { load: "fish", why: ["DRIED COD. YOU COULD SHOE A HORSE WITH IT."] }),
    to("brackwater", { hours: 15, load: "supplies", why: ["ONIONS. THEY'LL CRY WHEN THEY SEE THESE."] }),
    to("sunwatch"),
  ], { rough: true, who: ["bargeman"] }),
  trip("cape_walkers", "two", [3, 0, 8], [
    to("brackwater", { why: ["TO THE END OF THE LAND. BECAUSE IT HAS ONE.", "MY FATHER KEPT THE LIGHT. I WANT TO SEE IT LIT."] }),
    to("sunwatch", { hours: 20, why: ["THREE HUNDRED STAIRS. HE NEVER SAID."] }),
    to("brackwater"),
  ], { purpose: "the lighthouse", rough: true, strangers: true }),
];

// ---------------------------------------------------------------- where the built places take them in
/** What there is for travellers at a place that is built. */
export interface StayDef {
  /** The zone it is in: whose doors and standing places these are. */
  zone: string;
  /** Where the load comes off and goes on (px). Absent: at their own door. */
  goods?: readonly [number, number];
  /** Where their beasts are tied (px). None left: by the wagon they came with. */
  ties: readonly (readonly [number, number])[];
  /** The doorstep that beasts come out at which are not kept in the open: a place's id. */
  byre?: string;
  /** Standing places (by the start of their ids) to spend the day at. */
  haunts: readonly string[];
  /** The house they eat and sleep at. None: they are taken in at somebody's door. */
  inn?: string;
}
const ww = (x: number, y: number) => [(SITE_AT.westwake.x + x) * TS, (SITE_AT.westwake.y + y) * TS] as const;
const INN = "town_tavern", GREEN = ["idle.cross.", "idle.well.", "wander."];
export const STAYS: Record<string, StayDef> = {
  "westwake.yard": { zone: ZONE.westwake, goods: ww(84.5, 80.4), ties: [ww(97, 81.2), ww(99.4, 81.2), ww(101.8, 81.2), ww(104.2, 81.2)], haunts: ["idle.crown", "idle.lowwest", "stall.", "idle.board", "idle.guildsteps"], inn: INN },
  "westwake.stable": { zone: ZONE.westwake, ties: [ww(9.5, 65.4), ww(11.9, 65.4), ww(17.6, 65.4), ww(20, 65.4)], byre: "door.stable", haunts: ["idle.crown", "idle.lowwest", "idle.board", "stall.", "idle.statue"], inn: INN },
  westwake: { zone: ZONE.westwake, ties: [ww(44, 46.4), ww(46.4, 46.4)], haunts: ["stall.", "idle.board", "idle.cross", "idle.guildsteps", "idle.statue", "idle.well"], inn: INN },
  bracken: { zone: ZONE.bracken, ties: [], haunts: GREEN },
  dale: { zone: ZONE.dale, ties: [], byre: "door.byre", haunts: GREEN },
  marshend: { zone: ZONE.marshend, ties: [], haunts: GREEN },
};
/** What the places outside the Empire are called, where its roads go on to. */
export const BEYOND: Record<string, string> = { "abroad.north": "CRAY BRIDGE", "abroad.east": "ARGENT", "abroad.south": "MERROW" };
