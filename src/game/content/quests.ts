// Quests (data). Pure; no DOM, no World. sim/quests.ts keeps the golem's own list of them and says how each is going.
//
// A quest is who wants it, what they want done (its goals) and what they pay. It is general on purpose: a goal has a
// `kind`, and everything that depends on the kind is in two tables, what it is called here (GOAL_KINDS) and how it is
// measured and handed in there (sim/quests.ts: GOALS). Adding to the game is adding rows:
//
//   - another job of a kind there is: a QUESTS row. If it is `from: "guild"` it turns up on the guild's board by itself
//     (content/guild.ts), and the clerk takes it on and pays it out with nothing more to write.
//   - a new kind of goal (slay so many, go and look at a place, see somebody safely home): a member of QuestGoal, a
//     GOAL_KINDS row for its words and its mark, and a GOALS row for its rules. A goal that is a tally of things that
//     happen (kills, places reached) says which events count; it needs no hook of its own anywhere.
//   - another giver of quests: a `from`, and somebody to call sim/quests.ts: takeQuest and finishQuest.
//
// So far people want wood and stone, and goblins gone from where they have camped (content/wildSites.ts). Pay is by
// content/money.ts: a labourer's day is 5 silver.
//
// Text is written in capitals like the rest of the content (the interface cases it; the clerk says some of it aloud).
import { ITEMS, type ItemId } from "./items";
import { SILVER, moneyText } from "./money";
import { siteCrew, wildSite } from "./wildSites";

export type QuestGoal =
  /** So many of an item, brought back and handed over. */
  | { kind: "gather"; item: ItemId; n: number }
  /** A camp in the wild (content/wildSites.ts) with nobody left in it: dead or driven off, it is all the same. */
  | { kind: "clear"; site: string };
export type GoalKind = QuestGoal["kind"];

export interface QuestReward {
  /** In copper. */
  coins: number;
  items?: { item: ItemId; n: number }[];
}

/** Who gives a quest out, and takes it back when it is done. */
export type QuestSource = "guild";

export interface QuestDef {
  id: string;
  /** What the paper is headed. */
  name: string;
  from: QuestSource;
  /** Who wants it done. */
  client: string;
  /** In their own words: one paragraph, a few lines of a paper. */
  desc: string;
  goals: QuestGoal[];
  reward: QuestReward;
  /** It goes up before anything that can wait. */
  urgent?: true;
}

/** What a kind of goal is called and how one is put into words. */
export interface GoalWords<G> {
  /** The sort of work it is, for the head of a paper. */
  label: string;
  /** What to do, from the verb on ("BRING 10 WOOD"). */
  ask(g: G): string;
  /** What the clerk finds when it is handed in, a sentence. */
  settled(g: G): string;
  /** The thing that shows at a glance what it is about; and how many of it are to be brought, if that is the job. */
  mark(g: G): { item: ItemId; n?: number };
}
export const GOAL_KINDS: { [K in GoalKind]: GoalWords<Extract<QuestGoal, { kind: K }>> } = {
  gather: {
    label: "GATHERING",
    ask: (g) => `BRING ${g.n} ${ITEMS[g.item].name}`,
    settled: (g) => `${g.n} ${ITEMS[g.item].name}, ALL THERE.`,
    mark: (g) => ({ item: g.item, n: g.n }),
  },
  clear: {
    label: "CLEARING OUT",
    ask: (g) => `CLEAR THE GOBLIN CAMP ${wildSite(g.site)!.whereabouts}`,
    settled: (g) => `${siteCrew(wildSite(g.site)!)} GOBLINS, AND NOT ONE OF THEM LEFT.`,
    mark: () => ({ item: "goblin_club" }),
  },
};
export const goalWords = (g: QuestGoal): GoalWords<QuestGoal> => GOAL_KINDS[g.kind];

const wood = (n: number): QuestGoal => ({ kind: "gather", item: "wood", n });
const stone = (n: number): QuestGoal => ({ kind: "gather", item: "stone", n });
const clear = (site: string): QuestGoal => ({ kind: "clear", site });
const pays = (copper: number): QuestReward => ({ coins: copper });
const job = (id: string, name: string, client: string, desc: string, goals: QuestGoal[], reward: QuestReward): QuestDef => ({ id, name, from: "guild", client, desc, goals, reward });

export const QUESTS: readonly QuestDef[] = [
  // ---- wood
  job("firewood", "FIREWOOD WANTED", "THE SUNKEN CROWN",
    "OUR HEARTH EATS WOOD FASTER THAN WE CAN CARRY IT IN. ANY SORT WILL DO, SO LONG AS IT BURNS.",
    [wood(8)], pays(SILVER)),
  job("roof_beams", "TIMBER FOR A ROOF", "A FAMILY ON THE HIGH STREET",
    "THE RAIN IS COMING IN OVER THE BEDS. WE HAVE A CARPENTER. WHAT WE DO NOT HAVE IS ANYTHING FOR HIM TO CARPENT.",
    [wood(16)], pays(2 * SILVER + 20)),
  job("fence_posts", "FENCE POSTS", "A SHEPHERD OF DALE",
    "WOLVES KEEP COMING THROUGH THE GAPS. MORE POSTS, FEWER GAPS. THE SHEEP WOULD THANK YOU, IF THEY NOTICED THINGS.",
    [wood(12)], pays(SILVER + 60)),
  job("charcoal", "WOOD FOR CHARCOAL", "THE BURNERS OF BRACKEN",
    "ONE BIG STACK, TO BURN SLOW UNDER TURF FOR A WEEK. IT TAKES A LOT OF WOOD TO MAKE A LITTLE CHARCOAL.",
    [wood(20)], pays(2 * SILVER + 80)),
  job("boardwalk", "MEND THE BOARDWALK", "THE EEL HOUSE, MARSH END",
    "THREE PLANKS HAVE GONE SOFT AND ONE HAS GONE ALTOGETHER. SO HAS ONE OF MY BOOTS.",
    [wood(14)], pays(SILVER + 90)),
  // ---- stone
  job("town_wall", "STONE FOR THE WALL", "THE TOWN WATCH",
    "FROST HAS BEEN AT THE TOWN WALL AGAIN. WE NEED ROUGH STONE TO PACK THE HOLES BEFORE SOMETHING FINDS THEM.",
    [stone(20)], pays(3 * SILVER)),
  job("well_ring", "A RING FOR THE WELL", "THE NEIGHBOURS AT THE WELL",
    "THE OLD RING HAS CRUMBLED AND SOMEBODY'S HAT IS ALREADY DOWN THERE. WE WOULD LIKE IT TO STAY AT A HAT.",
    [stone(12)], pays(SILVER + 80)),
  job("hearth", "A NEW HEARTH", "A NEWLYWED COUPLE",
    "OUR FIRST WINTER IN OUR OWN HOUSE, AND NOWHERE IN IT TO LIGHT A FIRE. STONE, PLEASE, AND SOON.",
    [stone(10)], pays(SILVER + 50)),
  job("potholes", "HOLES IN THE ROAD", "A CARTER, TWICE STUCK",
    "FILL THEM. I WILL SHOW YOU WHICH ONES. I KNOW EVERY ONE OF THEM BY NAME.",
    [stone(16)], pays(2 * SILVER + 40)),
  job("marker", "A SMALL MARKER", "SOMEBODY WHO MISSES HIM",
    "A FEW GOOD STONES FOR A GRAVE. HE WAS ONLY A DOG, BUT HE WAS A VERY GOOD ONE.",
    [stone(4)], pays(60)),
  // ---- both
  job("sheepfold", "RAISE A SHEEPFOLD", "THE WOOL HALL, DALE",
    "STONE FOR THE FOOT OF IT AND WOOD FOR THE REST. WE WILL DO THE RAISING. WE ONLY WANT THE STUFF TO RAISE.",
    [wood(10), stone(10)], pays(3 * SILVER)),
  job("bakehouse", "REPAIRS AT THE OVEN", "A BAKER, UP SINCE THREE",
    "STONE TO PATCH THE OVEN, WOOD TO FEED IT. NO OVEN, NO BREAD. I CANNOT PUT IT MORE PLAINLY.",
    [wood(6), stone(6)], pays(SILVER + 70)),
  // ---- goblins: a job for each camp there is, as near or as far as it is (once it is empty nobody asks again)
  { ...job("camp_mudear", "GOBLINS IN THE WOOD", "THE BEEKEEPERS, BRACKEN",
    "NINE HIVES AND A GOOD LADDER, GONE. THEIR CAMP IS IN THE TREES EAST OF THE VILLAGE. GO QUIETLY: THEY HANG UP BONES.",
    [clear("camp_mudear")], pays(8 * SILVER)), urgent: true },
  { ...job("camp_redthorn", "THE REDTHORN CAMP", "THE TOWN WATCH",
    "A BIG ONE, FAR SOUTH-EAST OF THE RUINS. WHOEVER WE SENT TO COUNT THEM GOT TO FIFTEEN AND RAN. NOT A FIRST JOB.",
    [clear("camp_redthorn")], pays(22 * SILVER)), urgent: true },
];

/** The quest of this id. (Undefined: one an older game had, that is no longer written.) */
export const questDef = (id: string): QuestDef | undefined => QUESTS.find((q) => q.id === id);

/** "BRING 10 WOOD AND BRING 6 STONE" is nobody's idea of a sentence: the verb once, while it is the same one. */
export function askText(q: QuestDef): string {
  const asks = q.goals.map((g) => goalWords(g).ask(g));
  return asks.map((a, i) => { const verb = a.split(" ")[0]; return i && asks[i - 1].startsWith(`${verb} `) ? a.slice(verb.length + 1) : a; }).join(" AND ");
}
/** What the clerk finds: a sentence for each goal. */
export const settledText = (q: QuestDef): string => q.goals.map((g) => goalWords(g).settled(g)).join(" ");
/** What it pays, as people say it. */
export const payText = (r: QuestReward): string =>
  [...(r.coins ? [moneyText(r.coins)] : []), ...(r.items ?? []).map((x) => `${x.n > 1 ? `${x.n} ` : ""}${ITEMS[x.item].name}`)].join(" AND ") || "NOTHING";
