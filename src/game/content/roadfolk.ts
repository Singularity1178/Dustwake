// People of the road (data): carters, drovers, soldiers, the post, whoever is between one town and another, and those from
// other countries. Pure; no DOM, no World. content/travel.ts says who goes where and why; sim/travel.ts takes them there.
//
// THEY ARE NPCS (docs/sim/npcs-and-creatures.md): a townsperson's sort of actor, with a name, a trade and things to say. So
// everything here is rows for the tables the townsfolk live by (content/folk.ts and content/talk.ts spread them in). The one
// thing they have not got is a home with a door: their routine is a single block, `travel`, and sim/travel.ts lives it.
//
// WHICH PEOPLES LIVE IN THE OTHER COUNTRIES IS NOT SETTLED (docs/world/aligarch-region.md). Somebody from one is told by how
// they dress and what they are called, and by nothing else; nothing here says what they are. Their names are stand-ins.
// Docs: docs/sim/travel.md.
import type { ArchetypeDef, ChatIcon, Garb, RoutineDef } from "./folk";
import type { ExchangeDef, TalkContext, TalkLine } from "./talk";

export const ROAD_ROUTINES: Record<string, RoutineDef> = {
  /** Wherever they are on their way to: sim/travel.ts has the hours. */
  road: { id: "road", blocks: [{ from: 0, to: 24, act: "travel" }] },
};

/** Given and family names of people from abroad: the first half of each list men's, the second women's. Stand-ins. */
export const FOREIGN_NAMES = {
  north: { given: ["BRAND", "HAKEN", "ORM", "SKOLD", "TORVE", "ULF", "DAGNE", "EIRA", "RUNA", "SIGNE", "THORA", "YRSA"], family: ["FELLHAND", "HOLM", "PINEWICK", "STRAND", "VARG"] },
  league: { given: ["CESCO", "DARIO", "LUZIO", "NERI", "RENZO", "TADEO", "BIANCA", "FIORA", "LUZIA", "NERINA", "ORSINA", "VELIA"], family: ["CASALE", "DORATI", "MARIN", "SALVIA", "VENTO"] },
  hill: { given: ["EMRYS", "GETHIN", "HUW", "MADOC", "RHYS", "TEGID", "BRANWEN", "CERI", "ELERI", "MAIR", "NESTA", "SIAN"], family: ["CRAGG", "GOFF", "MORGAN", "PENNANT", "TARN"] },
} as const;
export type ForeignId = keyof typeof FOREIGN_NAMES;

const TOPICS: ChatIcon[] = ["sun", "coin", "bread", "mug", "laugh"];
const road = (id: string, title: string, garb: Garb, speed: number, lines: string[], golem: string[], o: Partial<ArchetypeDef> = {}): ArchetypeDef => ({
  id, title, garb, speed, lines, golem, habitat: "road", routines: ["road"], reactions: "traveller", age: "adult", topics: TOPICS, ...o,
});

export const ROAD_ARCHETYPES: Record<string, ArchetypeDef> = {
  carter: road("carter", "CARTER", "carter", 18,
    ["TWO HORSES, FOUR WHEELS, NO HURRY.", "GREASE THE AXLE AND SAY NOTHING.", "I'VE WORN OUT THREE CARTS AND ONE MARRIAGE."],
    ["THE MARE'S SEEN IT. THE MARE'S NOT HAPPY.", "WHOSE GOLEM IS THIS, IN THE ROAD?", "IF IT WANTS A LIFT, IT CAN FORGET IT. LOOK AT THE SIZE OF IT."]),
  wayfarer: road("wayfarer", "TRAVELLER", "traveller", 20,
    ["I LIKE TO SEE WHAT'S OVER THE NEXT ONE.", "SLEPT IN A HAYLOFT. THE HAY SLEPT IN ME.", "A GOOD STICK IS HALF THE JOURNEY."],
    ["IT'S A LONG WAY FROM ANYWHERE.", "IS IT WALKING TO SOMEBODY, OR JUST WALKING?", "WELL. THE ROAD'S FOR EVERYONE."]),
  merchant: road("merchant", "MERCHANT", "merchant", 17,
    ["BUY NEAR, SELL FAR.", "EVERY MILE ADDS A PENNY. I COUNT THE MILES.", "WESTWAKE PAYS LATE, BUT IT PAYS."],
    ["WHAT WOULD ONE OF THOSE FETCH AT ARGENT?", "NO PAPERS ON IT. NO SEAL. HM.", "DON'T LET IT LEAN ON THE GOODS."], { topics: ["coin", "mug", "ask", "laugh", "sun"] }),
  soldier: road("soldier", "SOLDIER", "soldier", 20,
    ["THREE POSTS IN A YEAR. NONE OF THEM WARM.", "POLISH IT, MARCH IN IT, POLISH IT AGAIN.", "THE THRONE PAYS ON TIME. I'LL SAY THAT."],
    ["A GOLEM ON THE ROAD. NO HANDLER. ODD.", "IS IT ONE OF OURS?", "NOT IN MY ORDERS. NOT MY GOLEM."], { reactions: "soldier", topics: ["sword", "mug", "moon", "laugh", "bang"] }),
  courier: road("courier", "POST RIDER", "courier", 22,
    ["THE POST DOESN'T STOP. NOR DOES MY BACK.", "I'VE SEEN EVERY ROAD AND NONE OF THE TOWNS.", "IF IT'S IN A HURRY, IT'S NEVER GOOD NEWS."],
    ["NO TIME. NO TIME.", "COME ON, GIRL. IT'S ONLY A GOLEM.", "IT'S NOT FOR ME. IT'S NOT A LETTER."]),
  drover: road("drover", "DROVER", "fleece", 18,
    ["COWS GO WHERE THE FIRST COW GOES.", "THERE'S ALWAYS ONE THAT WANTS THE DITCH.", "SLOW IS FAT. FAT IS MONEY."],
    ["KEEP IT OFF THE BEASTS.", "THEY THINK IT'S A GATEPOST. GOOD.", "IF THEY BOLT, THAT'S MY WINTER GONE."], { topics: ["sun", "leaf", "bread", "coin", "laugh"] }),
  handler: road("handler", "GOLEM HANDLER", "labourer", 18,
    ["SIGNED FOR FOUR. DELIVERING FOUR.", "THEY WALK ALL DAY AND NEVER ASK WHERE.", "KILNHOLM MAKES THEM. I WEAR OUT THE BOOTS."],
    ["ONE, TWO, THREE, FOUR. NO. NOT MINE.", "IT'S GOT NO TAG. THEY ALL HAVE A TAG.", "NOT A MAKE I KNOW. AND I KNOW THEM ALL."], { topics: ["stone", "hammer", "mug", "ask", "coin"] }),
  tinker: road("tinker", "TINKER", "forager", 18,
    ["POTS MENDED. PANS ARGUED WITH.", "EVERYTHING GETS A HOLE IN IT. I CAN WAIT.", "SOLD A BELL TO A DEAF MAN. HE LOVED IT."],
    ["COULD USE A NEW RIVET, THAT ONE.", "I DON'T DO GOLEMS. WRONG SORT OF TIN.", "THERE'S A DENT IN IT. I COULD JUST... NO."], { topics: ["hammer", "coin", "laugh", "ask", "bread"] }),
  minstrel: road("minstrel", "MINSTREL", "doublet", 19,
    ["NOTHING RHYMES WITH SELHAVEN. I'VE TRIED.", "THEY THREW A CABBAGE. IT WAS A GOOD CABBAGE.", "I KNOW FORTY SONGS AND SIX GOOD ONES."],
    ["A TOUGH CROWD, THAT ONE.", "THERE'S A SONG IN THIS. A SLOW ONE.", "NOT A SMILE. I'VE PLAYED TO WORSE."], { topics: ["note", "heart", "laugh", "mug", "moon"] }),
  scholar: road("scholar", "SCHOLAR", "scholar", 18,
    ["THE RUNE COLLEGE PAYS IN CANDLES.", "I CAN WALK AND READ. UNTIL THERE'S A POND.", "NINE WORDS FOR MUD, AND I'VE NEEDED THEM ALL."],
    ["FASCINATING. IT'S LOOKING BACK.", "THAT'S NOT COLLEGE WORK. NOT OUR COLLEGE'S.", "WHERE ARE ITS RUNES? IT MUST HAVE RUNES."], { topics: ["ask", "note", "moon", "stone", "sun"] }),
  bargeman: road("bargeman", "BARGE HAND", "fen", 19,
    ["THE RIVER DOES THE WORK. THEN WE WALK HOME.", "MUD, REEDS, MUD, AMBREL.", "SHE FLOATS LIKE A DUCK. AN UNWELL DUCK."],
    ["THAT'D SINK US. STRAIGHT DOWN.", "KEEP IT OFF THE GANGPLANK.", "WHAT DOES IT WEIGH? NO. DON'T TELL ME."], { topics: ["mug", "sun", "laugh", "coin", "moon"] }),
  northerner: road("northerner", "NORTHERN TRADER", "furs", 20,
    ["THEY CALL THIS COLD, HERE.", "THE PINES ARE TALLER AT HOME.", "PELTS GO SOUTH. WINE COMES NORTH. FAIR."],
    ["THEY LET THEM WANDER ABOUT, HERE?", "AT HOME IT WOULD BE HOLDING UP A BRIDGE.", "BIG. QUIET. I LIKE IT."], { names: "north", topics: ["leaf", "mug", "coin", "moon", "laugh"] }),
  leaguer: road("leaguer", "LEAGUE TRADER", "doublet", 19,
    ["DAYS INLAND, AND NO SIGN OF A HARBOUR.", "I WAS BORN ON A BOAT. THE ROAD'S TOO STILL.", "EVERYTHING HERE SMELLS OF SHEEP."],
    ["HOW MUCH FOR THE GOLEM? ...WHO DO I ASK?", "IT DOESN'T SWIM, I SUPPOSE.", "IN MERROW THEY'D PUT A HAT ON IT."], { names: "league", topics: ["coin", "mug", "sun", "laugh", "ask"] }),
  hillfolk: road("hillfolk", "HILL TRADER", "plaid", 21,
    ["FLAT. ALL OF IT. HOW DO THEY SLEEP?", "SILVER IN THE HILLS AND GOATS ON TOP.", "THAT'S NOT A HILL. THAT'S A BUMP."],
    ["THE KING BOUGHT TWENTY. NOT THAT SORT.", "IT'S COME DOWN OFF NO HILL OF OURS.", "STONE THAT WALKS. THE GOATS WOULD HATE IT."], { names: "hill", topics: ["stone", "coin", "mug", "sun", "laugh"] }),
};

/** Said to whoever they are with (content/talk.ts: PEER_LINES). */
export const ROAD_PEER_LINES: Record<string, string[]> = {
  carter: ["THE LEFT ONE PULLS. THE RIGHT ONE THINKS.", "EVERY HILL'S STEEPER WITH SALT ON.", "I CAN SLEEP SITTING UP. SO CAN THE HORSE."],
  wayfarer: ["NEVER ASK HOW FAR. JUST WALK.", "MY OTHER BOOTS ARE WORSE.", "I HAD A MAP. THEN A GOAT HAD IT."],
  merchant: ["ON PAPER WE'RE RICH. THE PURSE DISAGREES.", "NEVER TRUST A MAN WHO LIKES THE PRICE.", "SALT KEEPS. FISH DOESN'T. I LEARNED THAT."],
  soldier: ["THE SERGEANT CAN HEAR A YAWN.", "THE BOOTS WERE ISSUED. SO WERE THE BLISTERS.", "NORTHBAR'S COLD. EASTBAR'S COLD AND UPHILL."],
  courier: ["A FRESH HORSE EVERY STAGE. NEVER A FRESH ME.", "I'VE EATEN EVERY MEAL OF MY LIFE SITTING UP."],
  drover: ["THE BROWN ONE'S PLANNING SOMETHING.", "I KNOW THEM ALL BY NAME. THEY'RE ALL DAISY.", "WHO SAYS SHEEP ARE STUPID NEVER LOST ONE."],
  handler: ["THE SECOND ONE HUMS. I DON'T ASK.", "THE THRONE'S SEAL ON EVERY HEAD. I CHECKED.", "THEY DON'T NEED A FIRE. I LIGHT ONE ANYWAY."],
  tinker: ["A GOOD PAN OUTLIVES ITS COOK.", "I'VE MENDED THIS KETTLE ELEVEN TIMES.", "THE MULE'S GOT BETTER PRICES THAN ME."],
  minstrel: ["THE LUTE'S OUT OF TUNE. OR THE ROAD IS.", "I'M BIG IN ELMSFORD. WELL. I'M KNOWN.", "THE THIRD VERSE IS WHERE THEY CRY."],
  scholar: ["I LEFT MY SPECTACLES IN A BOOK.", "THE COLLEGE WANTS IT COPIED. TWICE. BY MAY.", "SOMEBODY SPELT SOLMERE WITH TWO LS. A SIGN!"],
  bargeman: ["DRY LAND. OVERRATED.", "LAST BARGE I HAD, WE STEERED WITH A DOOR.", "MADDERN BRIDGE TOOK MY HAT. TWICE."],
  northerner: ["THE WOLVES HERE ARE SMALL. SWEET, EVEN.", "ONE MORE RIVER AND I'LL START TO LIKE IT.", "THEY SALT EVERYTHING. I DON'T MIND."],
  leaguer: ["IN MERROW THE STREETS HAVE FISH IN THEM.", "THEY DRINK IT WARM. WARM!", "I SOLD A MAN SAND ONCE. VERY GOOD SAND."],
  hillfolk: ["I CAN SEE TOMORROW'S WEATHER FROM HOME.", "MY GOAT'S CLEANER THAN THIS INN.", "ALL THIS GRASS, AND NOT ONE GOAT ON IT."],
};

/**
 * To a golem that comes up to them, about the journey they are on: {to} is where they are going, {load} what they have with them.
 * It cannot answer and they know it, as everybody does (content/talk.ts).
 */
export const ROAD_GOLEM_LINES = {
  to: ["{to}. THAT'S WHERE. WHY AM I TELLING A GOLEM?", "STRAIGHT ON FOR {to}, AND NO STOPPING FOR GOLEMS.", "IS IT GOING TO {to} AS WELL? NO. IT'S JUST STANDING THERE."],
  home: ["{to}. HOME. IT'S GOT NOTHING TO DO WITH GOLEMS.", "NEARLY HOME. DON'T FOLLOW US TO {to}."],
  load: ["IT'S LOOKING AT MY {load}.", "THAT'S {load}, THAT IS. COUNTED. EVERY BIT OF IT.", "HANDS OFF THE {load}. IF THOSE ARE HANDS."],
  noon: ["CAN'T A PERSON SIT DOWN FOR FIVE MINUTES?", "IT DOESN'T WANT MY BREAD, DOES IT?"],
  night: ["EVERYBODY HAS TO SLEEP SOMEWHERE. NOT GOLEMS, I SUPPOSE.", "IT CAN SHARE THE FIRE. IT CAN'T SHARE THE BEANS.", "DON'T LOOM. THERE'S A LOG FOR SITTING ON."],
} as const;
/** To themselves, and at the top of their voice (content/talk.ts: MUTTERS). */
export const ROAD_MUTTERS: Record<string, string[]> = {
  // alone on the road; over a fire of one's own; awake while the rest sleep
  road: ["ONE MORE HILL.", "LEFT FOOT. RIGHT FOOT.", "I SHOULD HAVE BROUGHT A HAT.", "HM HM HMM...", "WAS THAT THE TURNING?", "NOT FAR NOW. PROBABLY."],
  road_night: ["SHOULD HAVE STOPPED AT THE LAST FIRE.", "IT'S ONLY DARK. IT'S ONLY DARK.", "WHO'S THERE? ...A TREE."],
  road_fire: ["COME ON, CATCH.", "THERE SHE GOES.", "SUPPER FOR ONE.", "NOT BAD. NOT BAD AT ALL."],
  road_watch: ["JUST AN OWL.", "MY TURN. OF COURSE IT IS.", "STILL DARK.", "NO WOLVES. GOOD. GOOD."],
  road_noon: ["AH. OFF MY FEET.", "FIVE MINUTES. TEN.", "WHO PACKED THIS? OH. ME."],
  // to their beasts
  road_beast: ["WHOA THERE. EASY.", "GOOD GIRL. NEARLY THERE.", "STAND STILL, WILL YOU."],
  // somebody, or something, in the way of the horses
  road_way: ["WHOA! WHOA THERE!", "THERE'S A GOLEM IN THE ROAD.", "OI! MIND THE HORSES!", "SOMEBODY SHIFT THAT THING."],
  road_post: ["THE POST! MAKE WAY!", "CLEAR THE ROAD! THE POST!"],
  // the horses have had a fright, or the cart a knock
  road_shy: ["WHOA! EASY! EASY!", "HOLD HER! HOLD HER!"],
  road_knock: ["OI! THAT'S NOT PAID FOR!", "MY CART! MY POOR CART!"],
  // packing it in, packing it up
  road_halt: ["THIS'LL DO.", "WHOA. HERE'S FAR ENOUGH."],
  road_up: ["UP! UP, THE LOT OF YOU.", "DAYLIGHT. WE'RE BURNING IT."],
  road_off: ["WALK ON!", "RIGHT. OFF WE GO."],
};

const X = (id: string, ctx: TalkContext[], lines: TalkLine[], o: Partial<ExchangeDef> = {}): ExchangeDef => ({ id, ctx, lines, ...o });
const FOREIGN = ["northerner", "leaguer", "hillfolk"];
const WHEELS = ["carter"], HERD = ["drover"];
/** What they say to each other: `road` on the way, `rest` at noon, `fire` at night, `hail` to people coming the other way. */
export const ROAD_EXCHANGES: ExchangeDef[] = [
  // ---- on the way
  X("rd.own", ["road", "fire", "rest"], [["a", "@say"], ["b", "@re"]], { weight: 2 }),
  X("rd.own2", ["road", "fire"], [["a", "@say"], ["b", "@say"], ["a", "@re"]], { weight: 1.5 }),
  X("rd.far", ["road"], [["a", "HOW FAR NOW?"], ["b", "SAME AS LAST TIME YOU ASKED."]], { weight: 1.5 }),
  X("rd.less", ["road"], [["a", "ARE WE NEARLY THERE?"], ["b", "WE'RE NEARER THAN WE WERE."]]),
  X("rd.stone", ["road"], [["a", "THERE'S A STONE IN MY BOOT."], ["b", "TAKE IT OUT, THEN."], ["a", "IT'S COME THIS FAR."]]),
  X("rd.four", ["road"], [["a", "THAT MILESTONE SAID FOUR.", "point"], ["b", "SO DID THE LAST ONE."], ["a", "THEN WE'RE NOT MOVING."]]),
  X("rd.sing", ["road"], [["a", "SHALL I SING?"], ["b", "PLEASE DON'T.", "shake"], ["a", "IT'S A LONG ROAD, {b}."], ["b", "NOT LONG ENOUGH FOR THAT."]]),
  X("rd.cloud", ["road"], [["a", "SEE THAT CLOUD?", "point"], ["b", "WHICH ONE?"], ["a", "THE ONE FOLLOWING US."]]),
  X("rd.fork", ["road"], [["a", "LEFT OR RIGHT AT THE FORK?"], ["b", "WHAT DOES THE SIGN SAY?"], ["a", "IT'S FALLEN OVER."]]),
  X("rd.bread", ["road", "rest"], [["a", "WHO HAS THE BREAD?"], ["b", "YOU HAVE THE BREAD."], ["a", "I HAD THE BREAD."]]),
  X("rd.mends", ["road"], [["a", "WHO MENDS THESE ROADS?"], ["b", "GOLEMS. AT NIGHT."], ["a", "POLITE OF THEM."]]),
  X("rd.toll", ["road"], [["a", "THEY'LL WANT A TOLL AT THE GATE."], ["b", "THEY WANTED ONE LAST TIME."], ["a", "DID YOU PAY?"], ["b", "I LOOKED POOR AT THEM."]]),
  X("rd.feet", ["road"], [["a", "MY FEET HAVE GONE TO SLEEP."], ["b", "LUCKY THEM."]]),
  X("rd.inn", ["road"], [["a", "THERE'S AN INN OVER THIS RISE."], ["b", "YOU SAID THAT AT THE LAST RISE."]]),
  X("rd.up", ["road"], [["a", "WHY IS IT ALWAYS UP?"], ["b", "IT'LL BE DOWN ON THE WAY BACK."]]),
  X("rd.hens", ["road"], [["a", "DID YOU SHUT THE HENS IN?"], ["b", "I THOUGHT YOU DID."], ["a", "WELL. THEY'LL SEE THE WORLD."]], { a: { arch: ["resident", "elder", "shepherd", "apiarist", "eeler", "reed"] }, weight: 3 }),
  X("rd.squeak", ["road"], [["a", "HEAR THAT SQUEAK?"], ["b", "WHICH SQUEAK?"], ["a", "NOW IT'S TWO SQUEAKS."]], { a: { arch: WHEELS }, weight: 2.5 }),
  X("rd.talks", ["road"], [["a", "IF THAT HORSE COULD TALK..."], ["b", "IT'D ASK FOR ANOTHER DRIVER."]], { b: { arch: WHEELS }, weight: 2.5 }),
  X("rd.rut", ["road"], [["a", "MIND THE RUT."], ["b", "WHAT RUT?"], ["a", "THE ONE WE'RE IN."]], { a: { arch: WHEELS }, weight: 2.5 }),
  X("rd.five", ["road"], [["a", "HOW MANY OF US SET OUT?"], ["b", "FIVE, SERGEANT."], ["a", "GOOD. STILL FIVE."]], { a: { arch: ["soldier"] }, b: { arch: ["soldier"] }, weight: 3 }),
  X("rd.front", ["road"], [["a", "EYES FRONT."], ["b", "THERE'S NOTHING AT THE FRONT."], ["a", "THEN LOOK AT IT."]], { a: { arch: ["soldier"] }, b: { arch: ["soldier"] }, weight: 3 }),
  X("rd.danger", ["road"], [["a", "YOU'RE PAID TO LOOK DANGEROUS."], ["b", "THIS IS ME LOOKING DANGEROUS."], ["a", "...CARRY ON."]], { a: { arch: ["merchant", "carter"] }, b: { arch: ["adventurer", "soldier"] }, weight: 4 }),
  X("rd.turnips", ["road", "fire"], [["a", "IF ANYONE ASKS, IT'S TURNIPS."], ["b", "WHO GUARDS TURNIPS?"], ["a", "VERY GOOD TURNIPS."]], { a: { arch: ["merchant", "carter"] }, b: { arch: ["adventurer", "soldier"] }, weight: 4 }),
  X("rd.cow", ["road"], [["a", "THAT ONE'S LOOKING AT ME AGAIN."], ["b", "IT'S A COW."], ["a", "IT KNOWS SOMETHING."]], { a: { arch: HERD }, b: { arch: HERD }, weight: 3 }),
  X("rd.count", ["road", "fire"], [["a", "COUNT THEM AGAIN."], ["b", "I FELL ASLEEP LAST TIME."]], { a: { arch: HERD }, b: { arch: HERD }, weight: 3 }),
  X("rd.grumble", ["road", "fire"], [["a", "THEY DON'T EAT. THEY DON'T GRUMBLE."], ["b", "SOMEBODY HAS TO. I'LL DO IT."]], { a: { arch: ["handler"] }, weight: 4 }),
  X("rd.limp", ["road"], [["a", "IS THE THIRD ONE LIMPING?"], ["b", "IT'S WALKED FROM KILNHOLM."], ["a", "SO HAVE I. NOBODY ASKS ME."]], { a: { arch: ["handler"] }, weight: 4 }),
  X("rd.rhyme", ["road", "fire"], [["a", "WHAT RHYMES WITH WESTWAKE?"], ["b", "MISTAKE."], ["a", "...THAT'S VERY GOOD."]], { a: { arch: ["minstrel"] }, weight: 5 }),
  X("rd.bog", ["road"], [["a", "THE OLD ROAD RAN STRAIGHTER."], ["b", "THE OLD ROAD'S IN A BOG."]], { a: { arch: ["scholar"] }, weight: 4 }),
  X("rd.carry", ["road", "fire"], [["a", "HERE THE GOLEMS CARRY THE STONE."], ["b", "WHO CARRIES IT AT HOME?"], ["a", "YOU DO."]], { a: { arch: FOREIGN }, b: { arch: FOREIGN }, weight: 3 }),
  X("rd.abroad", ["road", "fire", "rest"], [["a", "THEY ASKED WHERE I WAS FROM."], ["b", "WHAT DID YOU SAY?"], ["a", "FURTHER."]], { a: { arch: FOREIGN }, weight: 3 }),
  X("rd.walkback", ["road"], [["a", "FLOAT DOWN, WALK BACK."], ["b", "ONE DAY WE'LL FLOAT BACK."], ["a", "THAT'S NOT HOW RIVERS GO."]], { a: { arch: ["bargeman"] }, weight: 4 }),
  // ---- at noon
  X("rs.five", ["rest"], [["a", "FIVE MORE MINUTES."], ["b", "YOU SAID THAT FIVE MINUTES AGO."]], { weight: 2 }),
  X("rs.horse", ["rest"], [["a", "THE BEASTS AREN'T EVEN TIRED."], ["b", "I'M NOT A BEAST."]], { a: { arch: [...WHEELS, ...HERD, "merchant", "soldier"] } }),
  X("rs.cheese", ["rest"], [["a", "IS THAT CHEESE?"], ["b", "IT WAS."]], { weight: 1.5 }),
  X("rs.shade", ["rest"], [["a", "A BIT OF SHADE. THAT'S ALL I ASK."], ["b", "STAND BEHIND THE CART."]], { b: { arch: WHEELS }, weight: 2 }),
  X("rs.water", ["rest"], [["a", "PASS THE WATER."], ["b", "THE HORSES HAD IT."], ["a", "ALL OF IT?"]]),
  // ---- by the fire
  X("fr.pot", ["fire"], [["a", "WHAT'S IN THE POT?"], ["b", "EVERYTHING WE HAD LEFT."], ["a", "WHAT DID WE HAVE LEFT?"], ["b", "BEANS."]], { weight: 2 }),
  X("fr.stars", ["fire"], [["a", "LOOK AT ALL THOSE.", "point"], ["b", "THE STARS?"], ["a", "THE MIDGES."]]),
  X("fr.watch", ["fire"], [["a", "WHO HAS FIRST WATCH?"], ["b", "YOU DO."], ["a", "I HAD IT LAST NIGHT."], ["b", "AND YOU WERE SO GOOD AT IT."]], { weight: 1.5 }),
  X("fr.owl", ["fire"], [["a", "WHAT WAS THAT?"], ["b", "AN OWL."], ["a", "OWLS DON'T SNEEZE."]]),
  X("fr.boots", ["fire"], [["a", "DON'T DRY THOSE SO CLOSE."], ["b", "WHY NOT?"], ["a", "THEY'RE SMOKING."]]),
  X("fr.roots", ["fire"], [["a", "MY SIDE'S ALL ROOTS."], ["b", "MINE'S LOVELY."], ["a", "SWAP?"], ["b", "NO.", "shake"]]),
  X("fr.goat", ["fire"], [["a", "TELL US A STORY."], ["b", "ONCE THERE WAS A CARTER..."], ["a", "NOT THE ONE WITH THE GOAT."], ["b", "...GOOD NIGHT, THEN."]]),
  X("fr.wolf", ["fire"], [["a", "DID YOU HEAR A WOLF?"], ["b", "FAR OFF."], ["a", "HOW FAR?"], ["b", "STOP ASKING."]]),
  X("fr.sun", ["fire"], [["a", "UP BEFORE THE SUN TOMORROW."], ["b", "TELL THE SUN TO WAIT."]], { weight: 1.5 }),
  X("fr.wood", ["fire"], [["a", "IS THAT ALL THE WOOD?"], ["b", "IT'S DARK IN THERE."]]),
  X("fr.home", ["fire"], [["a", "THEY'LL BE AT SUPPER, BACK HOME."], ["b", "SO ARE WE."], ["a", "THIS ISN'T SUPPER."]]),
  X("fr.snore", ["fire"], [["a", "SLEEP ON YOUR SIDE TONIGHT."], ["b", "DO I SNORE?"], ["a", "THE HORSES MOVED."]], { weight: 1.5 }),
  X("fr.request", ["fire"], [["a", "ANY REQUESTS?"], ["b", "QUIET."], ["a", "I DON'T KNOW THAT ONE."]], { a: { arch: ["minstrel"] }, weight: 6 }),
  X("fr.face", ["fire"], [["a", "DO THEY WATCH US SLEEP?"], ["b", "THEY WATCH THE ROAD."], ["a", "THEY'RE FACING US."]], { b: { arch: ["handler"] }, weight: 4 }),
  X("fr.step", ["fire"], [["a", "THE SERGEANT SNORES IN STEP."], ["b", "THAT'S DISCIPLINE, THAT IS."]], { a: { arch: ["soldier"] }, b: { arch: ["soldier"] }, weight: 3 }),
  X("fr.box", ["fire"], [["a", "SLEEP ON THE STRONGBOX, {b}."], ["b", "IT'S GOT CORNERS."], ["a", "THAT'S HOW I KNOW YOU'RE AWAKE."]], { a: { arch: ["merchant", "soldier"] }, b: { arch: ["carter", "soldier", "adventurer"] }, weight: 3 }),
  // ---- to somebody coming the other way
  X("hl.good", ["hail"], [["a", "{hail}!", "wave"], ["b", "{hail}! GOOD ROAD?", "wave"], ["a", "DRY ALL THE WAY."]], { weight: 2 }),
  X("hl.hail", ["hail"], [["a", "{hail}!", "wave"], ["b", "{hail}!", "wave"]], { weight: 3 }),
  X("hl.behind", ["hail"], [["a", "HOW'S THE ROAD BEHIND YOU?"], ["b", "STILL THERE, LAST I LOOKED."]]),
  X("hl.goose", ["hail"], [["a", "ANY TROUBLE AHEAD?"], ["b", "ONE GOOSE. GIVE IT ROOM."]]),
  X("hl.bridge", ["hail"], [["a", "BRIDGE HOLDING?"], ["b", "IT WAS WHEN WE LEFT IT."]]),
  X("hl.fire", ["hail"], [["a", "HOW FAR TO THE NEXT FIRE?"], ["b", "FURTHER THAN YOU'D LIKE."]]),
  X("hl.news", ["hail"], [["a", "WHAT NEWS FROM YOUR WAY?"], ["b", "CORN'S UP. SO ARE TEMPERS."]]),
  X("hl.ditch", ["hail"], [["a", "{hail}, SERGEANT.", "wave"], ["b", "MOVE ALONG. MIND THE DITCH."]], { a: { not: ["soldier"] }, b: { arch: ["soldier"] }, weight: 4 }),
  X("hl.wheel", ["hail"], [["a", "YOUR WHEEL'S COMING OFF.", "point"], ["b", "IT'S BEEN COMING OFF FOR YEARS."]], { b: { arch: WHEELS }, weight: 2.5 }),
  X("hl.cows", ["hail"], [["a", "THAT'S A LOT OF COWS."], ["b", "WHAT COWS?"]], { b: { arch: HERD }, weight: 3 }),
];
