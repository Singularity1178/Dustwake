// What townsfolk say to each other, and what they make of the golem (data). Pure; no DOM, no World.
//
// The golem is a maintainer: it cannot speak to people, and nobody it meets knows that (they come to: sim/renown.ts, and
// then their lines are content/reputation.ts: AWARE). Someone it walks up to (E) is puzzled by it: a line of PUZZLED, or of their own (content/folk.ts: the `golem` lines of archetypes and traits, ACTIVITY_GOLEM), shown in the
// dialogue window with "..." as the only answer. `golemLines` puts them together.
//
// Among themselves people talk in
// EXCHANGES: a few short lines said in turn, each shown in the speaker's speech bubble (sim/folk.ts runs them, the
// host draws them; never the dialogue window). Which exchange two people have depends on where they are (the context:
// passing in the street, at the well, at a shop's shelves, at the guild board, over a counter...) and on who they
// are (archetype and traits of each side). Adding talk is adding rows:
//
//   - an exchange: an EXCHANGES row (contexts, who may say it, the lines).
//   - something a kind of person says to anyone: a PEER_LINES row (their own `lines` are said too: see `peerLines`).
//   - a way of answering: REACTIONS; a word to oneself: MUTTERS.
//
// Lines are short on purpose: at most LINE_MAX characters (two rows of a bubble), in the bitmap font's glyphs
// (tests/shops.test.ts checks every line, with the longest names put in).
import { ACTIVITY_GOLEM, ACTIVITY_LINES, ARCHETYPES, TRAITS, type Activity, type PeopleId } from "./folk";
import { GOBLIN_EXCHANGES, GOBLIN_MUTTERS } from "./goblins";
import { ROAD_EXCHANGES, ROAD_MUTTERS, ROAD_PEER_LINES } from "./roadfolk";
import type { VisitPose } from "./shops";

/** The longest line of ambient talk (a bubble wraps at 22: two rows). */
export const LINE_MAX = 44;

/** The longest of a person's own lines (`lines`: content/folk.ts), as said to a neighbour: three rows. */
export const PEER_MAX = 50;

/** Where a conversation happens. Deals (over a counter, with the keeper) are `deal.<name>` (content/shops.ts: VisitStep.deal). */
export type TalkContext = "meet" | "pass" | "watch" | "well" | "ale" | "camp" | "shop" | "board" | "uproar" | "word" | "wordAsk" | "home" | "road" | "rest" | "fire" | "hail" | `deal.${string}`;

/** Who may take a side: any of these archetypes, any of these traits, none of those. */
export interface Who { arch?: string[]; trait?: string[]; not?: string[] }

/**
 * One line: who says it, the text, and a pose struck while saying it (coin across the counter, a finger at the board).
 * Tokens: {a} {b} the two given names, {you} the name of whoever is spoken to, {hail} the greeting of the hour;
 * a whole line of "@say" is one of the speaker's own lines, "@re" their way of answering, "@gripe" a grumble, "@news" gossip.
 */
export type TalkLine = [who: "a" | "b", text: string, pose?: VisitPose | "pay" | "chat" | "wave"];

export interface ExchangeDef {
  id: string;
  ctx: TalkContext[];
  /** Between two of which people. Absent: humans. */
  people?: PeopleId;
  /** Only while there is still somebody in this camp to talk about (content/wildSites.ts). */
  camp?: string;
  a?: Who; b?: Who;
  /** How readily it is chosen (default 1). */
  weight?: number;
  lines: TalkLine[];
}

const X = (id: string, ctx: TalkContext[], lines: TalkLine[], o: Partial<ExchangeDef> = {}): ExchangeDef => ({ id, ctx, lines, ...o });
const STREET: TalkContext[] = ["meet", "well"];

export const EXCHANGES: ExchangeDef[] = [
  X("swarm", STREET, [["a", "FOUND THE SWARM?"], ["b", "IN THE BURNER'S HAT."], ["a", "WAS HE IN IT?", "shake"]], { a: { arch: ["apiarist", "coaler"] }, weight: 10 }),
  X("fleece", STREET, [["a", "DID THE WOOL CART LEAVE?"], ["b", "NO. LOST A WHEEL."], ["a", "SAME ONE AS LAST WEEK?"]], { a: { arch: ["shepherd", "wool", "mutton"] }, weight: 10 }),
  X("brook", STREET, [["a", "BROOK'S UP A HAND."], ["b", "MOVE THE POTS, THEN."], ["a", "AND THE HOUSE?", "shake"]], { a: { arch: ["eeler", "reed"] }, weight: 10 }),
  X("rubies", STREET, [["a", "THE HILL KINGS SELL US RUBIES."], ["b", "AND WE SELL THEM GOLEMS."], ["a", "THEY'VE THE BETTER END OF IT."]], { a: { arch: ["coaler"] }, weight: 6 }),
  X("the_coat", STREET, [["a", "THAT FLEECE WENT TO THE COAST AND BACK."], ["b", "TO BE A COAT IN WESTWAKE?"], ["a", "AT WESTWAKE PRICES."]], { a: { arch: ["wool"] }, weight: 6 }),
  X("the_planks", STREET, [["a", "IF THE PLANKS CREAK, KEEP TO THE MIDDLE."], ["b", "AND IF THEY STOP CREAKING?"], ["a", "SWIM."]], { a: { arch: ["eeler"] }, weight: 6 }),
  X("the_bridge", STREET, [["a", "WE HAD TO LAY THAT BRIDGE TWICE."], ["b", "WHERE'S THE FIRST ONE?"], ["a", "IN THE SEL. SOMEWHERE."]], { a: { arch: ["reed"] }, weight: 6 }),
  // ---- goblins in the woods, until they are not
  X("hives", STREET, [["a", "TWO MORE HIVES GONE."], ["b", "BEARS?"], ["a", "BEARS DON'T TAKE THE LADDER.", "shake"]], { a: { arch: ["apiarist"] }, weight: 10, camp: "camp_mudear" }),
  X("east_smoke", STREET, [["a", "SMOKE IN THE EAST WOOD AGAIN."], ["b", "ONE OF YOUR BURNS?"], ["a", "WE DON'T ROAST RATS ON OURS."]], { a: { arch: ["coaler"] }, weight: 8, camp: "camp_mudear" }),
  X("the_count", ["meet", "watch"], [["a", "WE'RE TO COUNT THE REDTHORN GOBLINS."], ["b", "HOW FAR DID THE LAST MAN GET?"], ["a", "FIFTEEN. THEN HE RAN."]], { a: { arch: ["watch"] }, weight: 4, camp: "camp_redthorn" }),
  X("bone_string", ["meet", "camp"], [["a", "BONES ON A STRING, FAR SOUTH-EAST."], ["b", "GOBLINS. GO ROUND, NOT THROUGH."]], { a: { arch: ["hunter"] }, weight: 4, camp: "camp_redthorn" }),
  // ---- meeting in the street, the square, on a bench
  X("hello", STREET, [["a", "{hail}, {b}."], ["b", "{hail}. KEEPING WELL?"], ["a", "@say"], ["b", "@re"]], { weight: 2 }),
  X("own", [...STREET, "ale", "camp"], [["a", "@say"], ["b", "@re"]], { weight: 2 }),
  X("own2", [...STREET, "ale", "camp"], [["a", "@say"], ["b", "@say"], ["a", "@re"]], { weight: 1.5 }),
  X("rain", STREET, [["a", "LOOKS LIKE RAIN."], ["b", "IT ALWAYS LOOKS LIKE RAIN."]]),
  X("stone_one", [...STREET, "ale"], [["a", "SEEN THE STONE ONE ABOUT?"], ["b", "WALKS LIKE A THREE-WHEELED CART."], ["a", "NO TROUBLE, THOUGH. NOT A WORD OUT OF IT."]]),
  X("stone_two", STREET, [["a", "THAT GOLEM. WHOSE IS IT?"], ["b", "NOBODY'S. THAT'S THE ODD PART."]]),
  X("stone_three", STREET, [["a", "THAT GOLEM CAME RIGHT UP TO ME."], ["b", "WHAT DID IT WANT?"], ["a", "NOTHING. IT JUST STOOD THERE."]]),
  X("supper", STREET, [["a", "{b}! JUST WHO I WANTED."], ["b", "WHAT HAVE I DONE NOW?"], ["a", "NOTHING YET. COME TO SUPPER."]], { a: { trait: ["sociable", "cheerful"] } }),
  X("fine_day", STREET, [["a", "FINE DAY FOR IT!"], ["b", "FOR WHAT?"], ["a", "FOR ANYTHING!"]], { a: { trait: ["cheerful"] } }),
  X("gripe", [...STREET, "ale", "shop"], [["a", "@gripe"], ["b", "@re"]], { a: { trait: ["grumpy"] }, weight: 3 }),
  X("gripe2", STREET, [["a", "@gripe"], ["b", "YOU SAID THAT YESTERDAY."], ["a", "IT WAS TRUE YESTERDAY."]], { a: { trait: ["grumpy"] }, weight: 2 }),
  X("quiet", [...STREET, "pass"], [["a", "{hail}, {b}."], ["b", "MM."]], { b: { trait: ["reserved"] }, weight: 3 }),
  X("in_my_day", STREET, [["a", "IN MY DAY THE WELL WAS DEEPER."], ["b", "IT'S THE SAME WELL, {a}."], ["a", "SO THEY'D HAVE US THINK."]], { a: { arch: ["elder"] }, weight: 2 }),
  X("hammer", STREET, [["a", "MASTER THREW A HAMMER AT ME."], ["b", "DID IT HIT?"], ["a", "ONLY THE ONCE."]], { a: { arch: ["apprentice"] }, weight: 2 }),
  X("back", STREET, [["a", "MY BACK'S IN TWO PIECES."], ["b", "GET A GOLEM TO CARRY IT."], ["a", "THE STONE? OR MY BACK?"]], { a: { arch: ["labourer"] }, weight: 2 }),
  X("work_going", STREET, [["a", "ANY WORK GOING?"], ["b", "RATS. IT'S ALWAYS RATS."]], { b: { arch: ["adventurer"] } }),
  X("hurry", STREET, [["a", "WHERE'S THE FIRE, {b}?"], ["b", "CAN'T STOP!"]], { b: { trait: ["brisk"] }, weight: 2 }),
  X("homebody", STREET, [["a", "EVER THINK OF LEAVING WESTWAKE?"], ["b", "WHATEVER FOR?"]], { a: { trait: ["restless"] } }),
  X("in_the_walls", STREET, [["a", "THE SANCTUM'S STONE IS IN EVERY WALL HERE."], ["b", "WHO TOLD YOU THAT?"], ["a", "MY GRANDMOTHER."]], { a: { arch: ["resident"] } }),
  X("under_the_hill", STREET, [["a", "THERE ARE HALLS UNDER THE HILL, THEY SAY."], ["b", "THEY SAY ALL SORTS."]], { a: { arch: ["elder"] } }),
  X("the_statue", STREET, [["a", "THAT STATUE CAME UP FROM THE OLD STONES."], ["b", "AND NOBODY KNOWS WHO IT IS."]], { a: { arch: ["elder"] } }),
  // ---- the golem has been up to something, and one of them at least knows of it (sim/memory.ts, sim/folk.ts: stirred)
  // ---- word of the golem: `a` has heard that it cannot speak and `b` has not (`word`), or the other way about (`wordAsk`)
  X("wd_mute", ["word"], [["a", "THAT GOLEM CAN'T SPEAK, YOU KNOW."], ["b", "I TOLD IT GOOD MORNING FOR A WEEK."], ["a", "IT HEARD YOU."]]),
  X("wd_mender", ["word"], [["a", "IT MENDS GOLEMS. THAT'S ALL IT IS."], ["b", "THEN WHAT'S IT WANT WITH ME?"], ["a", "NOBODY KNOWS. IT CAN'T SAY."]]),
  X("wd_watch", ["word"], [["a", "THE WATCH SAY IT UNDERSTANDS US."], ["b", "ALL OF IT? EVEN WHAT I SAID?"], ["a", "ESPECIALLY THAT."]]),
  X("wd_ask", ["wordAsk"], [["a", "THAT GOLEM JUST STARED AT ME."], ["b", "IT CAN'T TALK. ONLY TO OTHER GOLEMS."], ["a", "IT COULD HAVE NODDED."]]),
  X("wd_lost", ["wordAsk"], [["a", "WHOSE IS THAT GOLEM? IS IT LOST?"], ["b", "IT'S A MENDER. IT JUST CAN'T SAY SO."], ["a", "OH. WELL. NOW I FEEL BAD."]]),
  X("up_seen", ["uproar"], [["a", "DID YOU SEE IT? THE GOLEM?"], ["b", "THE WHOLE STREET SAW IT."]], { weight: 2 }),
  X("up_never", ["uproar"], [["a", "IT WENT FOR SOMEONE. I SAW IT."], ["b", "NEVER!"], ["a", "ON MY LIFE."]], { weight: 2 }),
  X("up_watch", ["uproar"], [["a", "THE WATCH ARE OUT AFTER IT."], ["b", "ABOUT TIME, TOO."]], { weight: 2, a: { not: ["watch"] }, b: { not: ["watch"] } }),
  X("up_bolt", ["uproar"], [["a", "BOLT YOUR DOOR TONIGHT, {b}."], ["b", "I'LL BOLT IT TWICE."]], { weight: 2 }),
  X("up_said", ["uproar"], [["a", "I SAID IT WAS TROUBLE."], ["b", "YOU SAID IT HAD KIND EYES."], ["a", "EYE. IT'S ONLY GOT THE ONE."]]),
  X("up_stay", ["uproar"], [["a", "IF YOU SEE THAT GOLEM, RUN."], ["b", "WITH MY KNEES?"]], { b: { arch: ["elder"] }, weight: 3 }),
  X("up_brave", ["uproar"], [["a", "I'D HAVE STOPPED IT."], ["b", "YOU HID BEHIND THE WELL."], ["a", "I WAS STOPPING IT FROM THERE."]], { a: { arch: ["apprentice", "labourer", "adventurer"] }, weight: 2 }),
  X("up_bounty", ["uproar"], [["a", "THERE'LL BE A BOUNTY ON IT."], ["b", "WHAT DOES IT BLEED? GRAVEL?"]], { a: { arch: ["adventurer"] }, weight: 3 }),
  X("up_report", ["uproar"], [["a", "ANY SIGN OF IT, WATCH?"], ["b", "KEEP YOUR EYES OPEN. AND SHOUT."]], { b: { arch: ["watch"] }, weight: 4 }),
  X("up_guards", ["uproar"], [["a", "WHICH WAY DID IT GO, YOU THINK?"], ["b", "WHICHEVER WAY WE WEREN'T."]], { a: { arch: ["watch"] }, b: { arch: ["watch"] }, weight: 4 }),
  X("up_kind", ["uproar"], [["a", "MAYBE SOMEONE HURT IT FIRST."], ["b", "TELL THAT TO WHOEVER IT HIT."]], { a: { trait: ["curious", "cheerful"] } }),
  X("up_kitchen", ["uproar"], [["a", "IT WALKED INTO SOMEONE'S KITCHEN."], ["b", "WHAT DID IT WANT?"], ["a", "IT JUST STOOD THERE."]]),
  X("up_bolts", ["uproar"], [["a", "I'VE PUT ON A SECOND BOLT."], ["b", "IT'S A GOLEM, {a}."], ["a", "...A THIRD, THEN."]]),
  // ---- at home, over supper or across the fire (content/homes.ts)
  X("home_supper", ["home"], [["a", "SUPPER'S NEARLY DONE."], ["b", "WHAT IS IT?"], ["a", "SUPPER."]], { weight: 2 }),
  X("home_salt", ["home"], [["a", "PASS THE SALT."], ["b", "YOU'VE NOT TASTED IT YET."], ["a", "I'VE TASTED IT BEFORE."]], { weight: 2 }),
  X("home_bolt", ["home"], [["a", "DID YOU BOLT THE DOOR?"], ["b", "DID YOU?"]]),
  X("home_candle", ["home"], [["a", "YOU'VE TWO CANDLES BURNING."], ["b", "I'VE TWO EYES."]]),
  X("home_roof", ["home"], [["a", "ROOF'S DRIPPING AGAIN."], ["b", "MOVE THE BUCKET."], ["a", "WE'RE OUT OF BUCKETS."]]),
  X("home_early", ["home"], [["a", "EARLY START TOMORROW."], ["b", "YOU SAY THAT EVERY NIGHT."]]),
  X("home_snore", ["home"], [["a", "YOU SNORE, YOU KNOW."], ["b", "I'VE NEVER HEARD IT."]], { weight: 2 }),
  X("home_quiet", ["home"], [["a", "LISTEN."], ["b", "TO WHAT?"], ["a", "NOTHING. ISN'T IT LOVELY."]]),
  X("home_keys", ["home"], [["a", "WHO'S GOT THE KEYS?"], ["b", "THEY'RE ON THE HOOK."], ["a", "THEY ARE NOT ON THE HOOK."]], { a: { arch: ["watch"] }, b: { arch: ["watch"] }, weight: 5 }),
  // ---- a nod to the watch
  X("watch_quiet", ["watch"], [["a", "ALL QUIET, WATCH?"], ["b", "ALL QUIET. KEEP IT SO."]], { b: { arch: ["watch"] }, weight: 2 }),
  X("watch_hail", ["watch", "pass"], [["a", "{hail}, WATCH."], ["b", "CITIZEN."]], { b: { arch: ["watch"] }, weight: 2 }),
  X("watch_goat", ["watch"], [["a", "ANYTHING TO REPORT?"], ["b", "A GOAT. LOOSE AGAIN."], ["a", "THAT GOAT."]], { a: { arch: ["watch"] } }),
  X("watch_golem", ["watch"], [["a", "IS THAT GOLEM ALLOWED IN?"], ["b", "NOBODY'S COME TO ASK FOR IT BACK."]], { b: { arch: ["watch"] } }),
  X("watch_charter", ["watch"], [["a", "THE CHARTER STONE NEVER SLEEPS."], ["b", "NOR DO WE. MOSTLY."]], { a: { arch: ["watch"] }, b: { arch: ["watch"] } }),
  X("watch_both", ["watch"], [["a", "QUIET NIGHT?"], ["b", "TOO QUIET."], ["a", "YOU ALWAYS SAY THAT."]], { a: { arch: ["watch"] }, b: { arch: ["watch"] }, weight: 3 }),
  // ---- gossip at the well
  X("baker", ["well"], [["a", "HEARD ABOUT THE BAKER?"], ["b", "NO. GO ON."], ["a", "FLOUR'S HALF CHALK, THEY SAY."], ["b", "@re"]], { weight: 2 }),
  X("news", ["well", "meet"], [["a", "@news"], ["b", "NEVER!"], ["a", "ON MY LIFE."]], { weight: 2 }),
  X("news2", ["well", "ale"], [["a", "@news"], ["b", "@re"]], { weight: 2 }),
  X("guild_lot", ["well"], [["a", "WHO'S AT THE GUILD THIS WEEK?"], ["b", "SELLSWORDS. LOUD ONES."]]),
  // ---- passing by: a word without stopping long
  X("pass_hail", ["pass"], [["a", "{hail}, {b}."], ["b", "{hail}."]], { weight: 3 }),
  X("pass_names", ["pass"], [["a", "{b}."], ["b", "{a}."]], { weight: 2 }),
  X("pass_cheer", ["pass"], [["a", "LOVELY DAY, {b}!"], ["b", "@re"]], { a: { trait: ["cheerful", "sociable"] }, weight: 2 }),
  // ---- at the tavern, in it or at its door
  X("another", ["ale"], [["a", "ANOTHER?"], ["b", "TWIST MY ARM."]], { weight: 2 }),
  X("crown", ["ale"], [["a", "TO THE CROWN!"], ["b", "SUNK AS IT IS."]]),
  X("round", ["ale"], [["a", "WHOSE ROUND IS IT?"], ["b", "YOURS. IT'S ALWAYS YOURS."], ["a", "FUNNY, THAT."]]),
  X("stew", ["ale"], [["a", "WHAT'S IN THE STEW TONIGHT?"], ["b", "BEST NOT TO ASK."]]),
  // ---- the hunters' camp
  X("wind", ["camp"], [["a", "WIND'S TURNED NORTH."], ["b", "DEER WILL MOVE AT DUSK, THEN."]], { weight: 2 }),
  X("hum", ["camp"], [["a", "HEAR THE CIRCLE HUM LAST NIGHT?"], ["b", "I HEARD NOTHING. NOR DID YOU."]], { weight: 2 }),
  X("pelts", ["camp"], [["a", "PELTS TO WESTWAKE THIS WEEK?"], ["b", "IF THE ROAD'S DRY."]]),
  X("red_ones", ["camp"], [["a", "FOUND MUSHROOMS BY THE STONES."], ["b", "NOT THE RED ONES."], ["a", "...SOME RED ONES."]]),
  // ---- two customers at a shop's shelves
  X("price", ["shop"], [["a", "LOOK AT THE PRICE OF THAT.", "point"], ["b", "DAYLIGHT ROBBERY."]], { weight: 2 }),
  X("suit", ["shop"], [["a", "WOULD IT SUIT ME?"], ["b", "@re"]]),
  X("coast", ["shop"], [["a", "THEY SAY IT'S FROM THE COAST."], ["b", "THEY SAY THAT OF EVERYTHING."]]),
  // ---- two people at the guild board (or the notice board in the square)
  X("rats", ["board"], [["a", "RATS IN A CELLAR. AGAIN.", "point"], ["b", "PAYS FOUR SILVER, THOUGH."], ["a", "PER RAT?"], ["b", "PER CELLAR.", "shake"]], { weight: 2 }),
  X("halls", ["board"], [["a", "SEE THIS ONE? THE BURIED HALLS.", "point"], ["b", "NOBODY COMES BACK FROM THAT.", "shake"]], { weight: 2 }),
  X("wolves", ["board"], [["a", "WOLF BOUNTY'S STILL UP.", "point"], ["b", "SO ARE THE WOLVES."]]),
  X("goat", ["board"], [["a", "LOST: ONE GOAT.", "point"], ["b", "IT'S IN MY GARDEN. AGAIN.", "nod"]]),
  X("escort", ["board"], [["a", "ESCORT TO THE COAST. TEN DAYS.", "point"], ["b", "TEN DAYS OF YOUR SINGING? NO.", "shake"]], { a: { arch: ["adventurer"] }, weight: 2 }),
  // ---- over a counter: `a` is the customer, `b` the keeper
  X("haggle", ["deal.buy"], [["a", "HOW MUCH FOR THIS?", "point"], ["b", "THREE SILVER."], ["a", "TWO."], ["b", "TWO AND A HALF."], ["a", "DONE.", "pay"], ["b", "A PLEASURE."]], { weight: 2 }),
  X("take_it", ["deal.buy"], [["a", "I'LL TAKE IT.", "pay"], ["b", "A FINE CHOICE."], ["a", "IT HAD BETTER BE.", "nod"]], { weight: 2 }),
  X("last_time", ["deal.buy"], [["a", "SAME AS LAST TIME, {b}.", "pay"], ["b", "WRAPPED AND READY."]], { weight: 2 }),
  X("half", ["deal.buy"], [["a", "THAT'S NOT WORTH HALF."], ["b", "THEN PAY HALF. TAKE HALF."], ["a", "HMPH. FINE.", "pay"]], { a: { trait: ["grumpy"] }, weight: 4 }),
  X("quick", ["deal.buy"], [["a", "THIS. QUICKLY.", "pay"], ["b", "ALWAYS IN A RUSH, {a}."]], { a: { trait: ["brisk"] }, weight: 4 }),
  X("chatty_buy", ["deal.buy"], [["a", "AND HOW'S THE FAMILY, {b}?"], ["b", "WELL. ARE YOU BUYING?"], ["a", "OH! YES.", "pay"]], { a: { trait: ["sociable"] }, weight: 4 }),
  X("looking", ["deal.looking"], [["a", "JUST LOOKING."], ["b", "LOOK ALL YOU LIKE."]], { weight: 2 }),
  X("too_dear", ["deal.looking"], [["a", "HOW MUCH? NO. NO.", "shake"], ["b", "QUALITY COSTS."]], { weight: 2 }),
  X("next_week", ["deal.looking"], [["a", "PUT IT BY FOR ME?"], ["b", "UNTIL MARKET DAY. NO LONGER."], ["a", "BLESS YOU.", "nod"]]),
  X("nails", ["deal.fetch"], [["a", "MASTER SENT ME FOR NAILS."], ["b", "TELL HIM HE STILL OWES ME."], ["a", "I'LL... TELL HIM.", "nod"]], { weight: 2 }),
  X("tongs", ["deal.fetch"], [["a", "TONGS. THE BIG ONES."], ["b", "BRING THEM BACK THIS TIME."]], { weight: 2 }),
  X("quench", ["deal.fetch"], [["a", "I CRACKED ANOTHER BLADE."], ["b", "QUENCH SLOWER. COUNT TO FIVE."], ["a", "ONE... TWO...", "nod"]]),
  X("pint", ["deal.order"], [["a", "A PINT, {b}.", "pay"], ["b", "COMING UP."]], { weight: 2 }),
  X("usual", ["deal.order"], [["a", "THE USUAL."], ["b", "IT'S ALWAYS THE USUAL."], ["a", "THAT'S WHY IT'S USUAL.", "pay"]], { weight: 2 }),
  X("slate", ["deal.order"], [["a", "PUT IT ON THE SLATE?"], ["b", "THE SLATE'S FULL, {a}."], ["a", "HMPH.", "pay"]], { a: { trait: ["thirsty", "grumpy"] }, weight: 3 }),
  X("trouble", ["deal.rounds"], [["a", "ANY TROUBLE?"], ["b", "NONE. QUIET AS STONE."], ["a", "KEEP IT SO.", "nod"]], { weight: 2 }),
  X("locks", ["deal.rounds"], [["a", "LOCK UP WELL TONIGHT."], ["b", "I ALWAYS DO."]]),
  X("new_work", ["deal.desk"], [["a", "ANYTHING NEW ON THE BOARD?"], ["b", "RATS. AND THE OLD HALLS SURVEY."], ["a", "NOBODY'S TAKING THAT.", "shake"]], { weight: 2 }),
  X("caravan", ["deal.desk"], [["a", "WHEN'S THE NEXT CARAVAN?"], ["b", "WHEN IT GETS HERE."]]),
  X("dues", ["deal.desk"], [["a", "ABOUT MY DUES..."], ["b", "THREE MONTHS BEHIND, {a}."], ["a", "IS IT THREE? MY.", "nod"]], { a: { arch: ["adventurer"] }, weight: 3 }),
  X("notice", ["deal.desk"], [["a", "CAN I PIN UP A NOTICE?"], ["b", "MEMBERS ONLY. ASK AGAIN SOON."]], { a: { arch: ["resident", "elder", "apprentice"] }, weight: 3 }),
  ...GOBLIN_EXCHANGES,
  ...ROAD_EXCHANGES,
];

export const EXCHANGE_BY_ID: Record<string, ExchangeDef> = Object.fromEntries(EXCHANGES.map((e) => [e.id, e]));

/** Things a kind of person says to anyone (by archetype id or trait id), besides their own lines that fit (see peerLines). */
export const PEER_LINES: Record<string, string[]> = {
  watch: ["THE GATE HINGE WANTS OIL.", "NIGHT SHIFT GETS THE GOOD STEW.", "SOMEBODY'S GOAT IS LOOSE AGAIN."],
  labourer: ["THE YARD'S SHORT A HAULER.", "NEW STONE'S IN FROM THE QUARRY.", "MY BOOTS ARE MORE HOLE THAN BOOT."],
  apprentice: ["I BURNT MY THUMB. LOOK.", "MASTER SAYS I'M NEARLY USEFUL.", "ONE DAY I'LL HAVE MY OWN FORGE."],
  adventurer: ["THE ARMOURER WANTS NINE GOLD. NINE!", "I FOUGHT A BEAR ONCE. NEARLY.", "THERE ARE HALLS UNDER THAT HILL. I KNOW IT."],
  resident: ["THE WASHING WON'T DRY IN THIS.", "MARKET'S ON THE SEVENTH DAY.", "THE TAILOR HAS NEW CLOTH IN."],
  elder: ["MY KNEES SAY FROST.", "THE OLD WELL NEVER RAN DRY. NOT ONCE.", "NOBODY BOWS TO THE STATUE ANY MORE."],
  hunter: ["TRACKS BY THE STREAM. FRESH.", "THE DEER ARE THIN THIS YEAR.", "MY BOWSTRING'S FRAYED AGAIN."],
  forager: ["SORREL'S UP BY THE OLD STONES.", "NEVER THE RED ONES.", "THE BRAMBLES ARE EARLY."],
  curious: ["WHAT'S UNDER THE HILL, DO YOU THINK?"],
  thirsty: ["IS IT TOO EARLY FOR A PINT?"],
  sociable: ["WE SHOULD ALL HAVE SUPPER."],
  wary: ["I DON'T LIKE THE LOOK OF THOSE CLOUDS."],
  ...ROAD_PEER_LINES,
};

/** Grumbles (the grumpy), and gossip (anyone at the well). */
export const GRIPES = ["PRICES. HAVE YOU SEEN THE PRICES?", "MY FEET HURT.", "TOO MANY PEOPLE ABOUT.", "THE BELL RANG LATE AGAIN.", "NOBODY SWEEPS THIS STREET.", "IT'LL RAIN. MARK ME."];
export const NEWS = ["THE SMITH'S BOY BURNT HIS BROWS OFF.", "THE JEWELLER SLEEPS ON HIS STRONGBOX.", "THE GUILD LOST ANOTHER PARTY EAST.", "SOMEONE SAW LIGHTS UNDER THE HILL.", "THE INNKEEPER WATERS THE ALE.", "THE TAILOR'S SWEET ON THE CLERK."];

/** How someone answers, by trait (the first of their traits that has a row), else DEFAULT. */
export const REACTIONS: Record<string, string[]> = {
  cheerful: ["HA! TRUE ENOUGH.", "WONDERFUL!", "ISN'T IT JUST."],
  grumpy: ["HMPH.", "IF YOU SAY SO.", "WHAT OF IT?"],
  reserved: ["MM.", "...", "PERHAPS."],
  sociable: ["YOU DON'T SAY! GO ON.", "OH, I KNOW. I KNOW.", "TELL ME EVERYTHING."],
  curious: ["REALLY? HOW SO?", "NOW THAT'S INTERESTING."],
  wary: ["KEEP YOUR VOICE DOWN.", "I'D NOT SAY THAT ALOUD."],
  brisk: ["RIGHT. MUST GET ON.", "QUITE. GOOD DAY."],
  idler: ["NO RUSH ABOUT IT.", "AYE... AYE."],
  DEFAULT: ["AYE.", "TRUE ENOUGH.", "YOU DON'T SAY.", "WELL, THERE IT IS.", "HA!"],
};

/** Words to oneself, by what one is at (content/shops.ts: VisitStep.mutter), and for the grumpy in a queue. */
export const MUTTERS: Record<string, string[]> = {
  browse: ["HM.", "NICE WORK, THAT.", "NOT TODAY.", "NOW THAT'S FINE.", "HM. MAYBE."],
  dear: ["TOO DEAR.", "FOR THAT? NO.", "I'LL THINK ON IT."],
  queue: ["ANY DAY NOW.", "...", "COME ON."],
  warm: ["AH. THAT'S BETTER.", "BLESS THIS FIRE."],
  // the sentries at the gates
  sentry_day: ["ROAD'S CLEAR.", "NOTHING BUT CARTS.", "MY FEET ACHE.", "STAND UP STRAIGHT. RIGHT."],
  sentry_night: ["COLD ONE.", "WHAT WAS THAT? ...FOX.", "STAY AWAKE.", "HOW LONG TILL RELIEF?"],
  sentry_golem: ["HOLD... OH. ONLY A GOLEM.", "WHOSE GOLEM IS THAT?", "THERE IT GOES. ALL BY ITSELF."],
  // the changing of the guard
  relief_off: ["ALL YOURS. NOTHING TO REPORT.", "ABOUT TIME. MY LEGS ARE DONE.", "QUIET ROAD. IT'S YOURS."],
  relief_on: ["I RELIEVE YOU.", "GO STRETCH YOUR LEGS.", "I HAVE THE GATE."],
  // at home, to nobody (content/homes.ts: HOME_DEEDS); and asleep, turning over
  home_wash: ["BRR. COLD.", "THAT'S BETTER."],
  home_cook: ["WANTS SALT.", "NEARLY.", "DON'T YOU DARE BOIL OVER."],
  home_eat: ["MM.", "COULD BE WORSE.", "GOOD BREAD, THIS."],
  home_boots: ["WHERE'S THE OTHER ONE?", "RIGHT. OFF WE GO."],
  home_mend: ["WHO TIES A KNOT LIKE THAT?", "THAT'LL HOLD."],
  home_read: ["HM. WELL, I NEVER.", "NOBODY TALKS LIKE THAT."],
  home_sweep: ["WHERE DOES IT ALL COME FROM?", "CLEAN ENOUGH."],
  home_window: ["QUIET OUT.", "WHOSE CAT IS THAT?"],
  home_stir: ["MMF...", "...FIVE MORE MINUTES...", "...NOT THE BEES...", "HM? ...ZZ."],
  board: ["RATS. AGAIN.", "HM. FOUR SILVER.", "NOT FOR ME.", "WHO PINNED THIS?", "STILL NO TAKERS."],
  ...GOBLIN_MUTTERS,
  ...ROAD_MUTTERS,
};

/** The greeting of the hour. */
export const hail = (hour: number) => (hour < 12 ? "MORNING" : hour < 17.5 ? "AFTERNOON" : "EVENING");

/**
 * What someone says to their neighbours: their archetype's and traits' own lines, what they are doing, and PEER_LINES.
 * The same people, the same voices, whoever is listening. None of it is ever said to the golem.
 */
export function peerLines(archetype: string, traits: string[], act?: Activity): string[] {
  const own = [...(ARCHETYPES[archetype]?.lines ?? []), ...traits.flatMap((t) => TRAITS[t]?.lines ?? []), ...(act ? ACTIVITY_LINES[act] ?? [] : [])];
  return [...own, ...(PEER_LINES[archetype] ?? []), ...traits.flatMap((t) => PEER_LINES[t] ?? [])];
}

// ---------------------------------------------------------------- the golem comes up to them
/** How they take it: the face in the portrait (portraitArt.ts). Stern: the watch keeping an eye on it. Afraid: it has done them harm. */
export type FolkMood = "puzzled" | "easy" | "stern" | "afraid";

/**
 * What anybody makes of a golem that walks up and stands there. It cannot speak, it is nobody's that they know of, and
 * it has come from nowhere: they are at a loss, and they say so to themselves or whoever is by. Written about it, not to it.
 */
export const PUZZLED = {
  /** The first time it comes up to them. */
  first: ["..?", "WHAT?", "WHAT IS IT?", "HM?"],
  /** After that. */
  any: [
    "...WHAT DOES IT WANT?", "WHY IS IT STARING AT ME?", "WHOSE GOLEM IS THIS?", "IS IT LOST?", "DID SOMEBODY SEND IT?",
    "IT JUST STANDS THERE.", "WHERE DID THIS ONE COME FROM?", "WHAT? ...WHAT IS IT?",
  ],
  /** Once it has made a habit of it (`habit` times). */
  again: ["THIS ONE AGAIN.", "IT KEEPS COMING BACK.", "WHAT IS IT NOW?"],
  habit: 3,
} as const;

/** What the golem may get out of someone it has already come up to `talks` times. A guard golem it can speak with (content/dialogue.ts). */
export function golemLines(archetype: string, traits: string[], act: Activity, talks: number): readonly string[] {
  const arch = ARCHETYPES[archetype];
  if (arch?.construct) return arch.golem;
  if (!talks) return PUZZLED.first;
  return [...PUZZLED.any, ...(arch?.golem ?? []), ...traits.flatMap((t) => TRAITS[t]?.golem ?? []), ...(ACTIVITY_GOLEM[act] ?? []), ...(talks >= PUZZLED.habit ? PUZZLED.again : [])];
}

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
/**
 * Which of `len` lines comes `n`th: all of them, in an order that `order` (0..1, the speaker's own) settles, before any is
 * said again. Nothing to remember but the count.
 */
export function inTurn(len: number, order: number, n: number): number {
  // a stride that shares no factor with the length lands on every place before it comes round
  let stride = 1 + Math.floor(order * Math.max(0, len - 1));
  while (gcd(stride, len) !== 1) stride = (stride % len) + 1;
  return (Math.floor(order * 997) + n * stride) % len;
}
