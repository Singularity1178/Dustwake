// The adventurers' guild (sim/guild.ts), the quests it hands out (sim/quests.ts), its clerk's script (content/dialogue.ts:
// guild_clerk) and its board (screens/board.ts). A job goes from the board to the golem's hand, over the counter to its
// quest log, and back over the counter for its pay; and nothing in that way knows what the job is about, which the last
// test shows by doing it with a kind of job that is not in the game.
import test from "node:test";
import assert from "node:assert/strict";
import { stage, placeInside } from "./support/stage";
import { screenHost, assertTextFits, UI_SCALES, type TextBox, type UiScale } from "./support/screenHost";
import { FONT_GLYPHS } from "../src/game/font";
import { FLAGS } from "../src/game/content/flags";
import { ITEMS } from "../src/game/content/items";
import { DIALOGUE } from "../src/game/content/dialogue";
import { GUILD_FLAGS, JOBS, PINS } from "../src/game/content/guild";
import { WILD_SITES, wildSite } from "../src/game/content/wildSites";
import { GOAL_KINDS, QUESTS, askText, goalWords, payText, questDef, settledText, type GoalKind, type QuestDef } from "../src/game/content/quests";
import { playSegment, scriptOf, segmentPages, currentSegment as segmentNow } from "../src/game/sim/dialogue";
import { guildAct, isMember, putBack, stockBoard, takeListing } from "../src/game/sim/guild";
import { GOALS, activeQuests, goalProgress, questReady, trackQuests } from "../src/game/sim/quests";
import { addItems, countItem } from "../src/game/sim/inventory";
import { interact, npcInteractables } from "../src/game/sim/interact";
import { keeperOf } from "../src/game/sim/shops";
import { tell } from "../src/game/sim/renown";
import { bear, grudge } from "../src/game/sim/memory";
import { deserialize, migrate, serialize, SAVE_VERSION } from "../src/game/world/save";
import { currentArea, hasFlag, setFlag, type Actor, type SimEvent, type World } from "../src/game/world/world";
import { BoardUi } from "../src/game/screens/board";
import { frames } from "./helpers";

const currentSegment = (w: World, pl: Actor, id: string) => segmentNow(w, pl, scriptOf(w, id)!);

/** The golem in the guild hall, by day, with the clerk behind the counter. */
function hall() {
  const t = stage();
  placeInside(t, "guild");
  const clerk = keeperOf(t.w, "town_guild")!;
  return { w: t.w, pl: t.pl, clerk };
}
type Hall = ReturnType<typeof hall>;
/** How much of something a job asks for. */
const load = (q: QuestDef, item: string) => q.goals.reduce((n, g) => n + (g.kind === "gather" && g.item === item ? g.n : 0), 0);
const drain = (w: World): SimEvent[] => { const e = w.events; w.events = []; return e; };
/** Everything the clerk says, and every answer offered, in one talk; `picks` are the answers given, in turn (then "..."). */
function talk({ w, pl, clerk }: Hall, ...picks: string[]) {
  const seg = currentSegment(w, pl, clerk.id)!, said: string[] = [], offered: string[][] = [];
  playSegment(w, pl, clerk.id, seg, undefined, (options, page) => {
    if (!page.options) return 0;
    offered.push(options.map((o) => o.text));
    const want = picks.shift() ?? "...", i = options.findIndex((o) => o.text === want);
    assert.ok(i >= 0, `"${want}" is not among ${options.map((o) => o.text).join(" / ")}`);
    return i;
  }, (page) => { said.push(page.text); });
  return { seg: seg.id, said, offered, left: picks };
}
const SIGN = "*SIGN UP AS AN ADVENTURER*", HAND = "*HAND OVER JOB LISTING*", NOD = "*NOD*", SHAKE = "*SHAKE YOUR HEAD*";
const member = (h: Hall) => { setFlag(h.w, GUILD_FLAGS.welcomed); setFlag(h.w, GUILD_FLAGS.member); };
/** Take the paper for `quest` (or whatever hangs first) off the board. */
function take(h: Hall, quest?: string) {
  stockBoard(h.w);
  const l = quest ? h.w.guild.board.find((x) => x.quest === quest) ?? Object.assign(h.w.guild.board[0], { quest }) : h.w.guild.board[0];
  assert.ok(takeListing(h.w, h.pl, l.id).ok);
  return l;
}

// ---------------------------------------------------------------- content
test("the jobs: they ask for wood and stone, a load the golem can carry, or for a camp to be cleared, and pay; all of it in the font", () => {
  assert.ok(JOBS.length > PINS.length, "more jobs than pins, so the board changes");
  assert.equal(new Set(QUESTS.map((q) => q.id)).size, QUESTS.length);
  const wanted = new Set<string>();
  for (const q of JOBS) {
    assert.ok(q.goals.length > 0 && q.reward.coins > 0, q.id);
    for (const g of q.goals) {
      if (g.kind === "clear") { assert.ok(wildSite(g.site), q.id); continue; }
      assert.ok(["wood", "stone"].includes(g.item) && g.n > 0 && g.n <= 20, q.id); wanted.add(g.item);
    }
    for (const s of [q.name, q.client, q.desc, askText(q), settledText(q), payText(q.reward)]) for (const ch of s) assert.ok(FONT_GLYPHS.has(ch), `${q.id}: ${JSON.stringify(ch)} in "${s}"`);
  }
  assert.deepEqual([...wanted].sort(), ["stone", "wood"]);
  // a job for every camp, and what cannot wait is up from the first morning
  assert.deepEqual(JOBS.flatMap((q) => q.goals.flatMap((g) => (g.kind === "clear" ? [g.site] : []))).sort(), WILD_SITES.map((s) => s.id).sort());
  const h = hall(); stockBoard(h.w);
  for (const q of JOBS.filter((j) => j.urgent)) assert.ok(h.w.guild.board.some((l) => l.quest === q.id), q.id);
});

// ---------------------------------------------------------------- signing up
test("the clerk, who has never heard of it, is at a loss, says what the guild is, and has a form", () => {
  const h = hall();
  assert.ok(!h.w.guild.board.length && !isMember(h.w));
  const a = talk(h, "...");
  assert.equal(a.seg, "guild.welcome");
  assert.deepEqual(a.said.slice(0, 2), ["..?", "AHEM. WELCOME TO THE ADVENTURER'S GUILD."]);
  assert.ok(a.said.includes("UH.. IF YOU'D LIKE TO SIGN UP AS AN ADVENTURER, YOU CAN FILL OUT THIS FORM."));
  assert.deepEqual(a.offered, [["...", SIGN]]);
  assert.ok(!isMember(h.w) && hasFlag(h.w, GUILD_FLAGS.welcomed), "it said nothing, and signed nothing");
  // the form is still there, without the whole welcome over again
  const b = talk(h, SIGN);
  assert.equal(b.seg, "guild.form"); assert.ok(!b.said.includes("..?")); assert.deepEqual(b.offered, [["...", SIGN]]);
  assert.ok(isMember(h.w)); assert.ok(drain(h.w).some((e) => e.t === "joinedGuild"));
  assert.equal(currentSegment(h.w, h.pl, h.clerk.id)!.id, "guild.desk");
  // and straight away does as well
  const h2 = hall(); talk(h2, SIGN); assert.ok(isMember(h2.w));
});

test("a clerk who has heard that it cannot speak is not at a loss at all, from the first word to the first job", () => {
  const h = hall();
  tell(h.w, h.clerk, "voiceless");
  const a = talk(h, SIGN);
  assert.ok(!a.said.includes("..?") && !a.said.some((s) => s.startsWith("UH..") || s.startsWith("AHEM")), a.said.join(" / "));
  assert.ok(a.said.includes("WELCOME TO THE ADVENTURER'S GUILD.")); assert.deepEqual(a.offered, [["...", SIGN]]);
  take(h);
  const b = talk(h, HAND, NOD);
  assert.ok(!b.said.some((s) => /YOU NODDED|YOU CAN'T SPEAK|\.\.\?/.test(s)), b.said.join(" / "));
  assert.equal(activeQuests(h.w).length, 1);
});

test("talking to the clerk is the way to it: they turn to the golem and the talk opens, unless they will have none of it", () => {
  const h = hall();
  drain(h.w);
  const area = currentArea(h.w), it = () => npcInteractables(h.w, area).find((i) => i.actorId === h.clerk.id)!;
  interact(h.w, h.pl, area, it()); frames(h.w, 40);
  const e = drain(h.w);
  assert.ok(e.some((x) => x.t === "dialogue" && x.segment === "guild.welcome"), e.map((x) => x.t).join(" "));
  assert.ok(!e.some((x) => x.t === "folkSpoke"), "and that is all they say");
  // hurt, they have nothing to say to it but no
  bear(h.w, h.clerk, "assault");
  assert.ok(grudge(h.w, h.clerk) >= 2);
  interact(h.w, h.pl, area, it()); frames(h.w, 40);
  const cold = drain(h.w);
  assert.ok(cold.some((x) => x.t === "folkSpoke") && !cold.some((x) => x.t === "dialogue"), cold.map((x) => x.t).join(" "));
});

// ---------------------------------------------------------------- the board
test("the board is stocked of a morning: a job to every pin, none twice, the same for the same seed; only members may take one", () => {
  const h = hall(), G = h.w.guild;
  stockBoard(h.w);
  assert.deepEqual(G.board.map((l) => l.pin).sort((a, b) => a - b), PINS.map((_, i) => i));
  assert.equal(new Set(G.board.map((l) => l.quest)).size, PINS.length); assert.equal(new Set(G.board.map((l) => l.id)).size, PINS.length);
  const first = JSON.stringify(G.board);
  stockBoard(h.w); assert.equal(JSON.stringify(G.board), first, "once a day");
  const r = takeListing(h.w, h.pl, G.board[0].id);
  assert.ok(!r.ok && /MEMBERS/.test(r.text)); assert.equal(G.held.length, 0);
  member(h);
  const l = G.board[3];
  assert.ok(takeListing(h.w, h.pl, l.id).ok && !takeListing(h.w, h.pl, l.id).ok);
  assert.deepEqual([G.held, G.board.length, h.w.quests.length], [[l], PINS.length - 1, 0], "in hand, and nothing agreed");
  // its pin is kept for it, whatever the day
  h.w.day += 1; stockBoard(h.w); assert.ok(!G.board.some((x) => x.pin === l.pin));
  assert.ok(putBack(h.w, h.pl, l.id).ok); assert.deepEqual([G.held.length, G.board.length], [0, PINS.length]);
});

test("a job under way is not on the board; its pin has another the next morning; one that is done comes round again, last of all", () => {
  const h = hall(); member(h);
  const l = take(h, "firewood");
  talk(h, HAND, NOD);
  h.w.day += 1; stockBoard(h.w);
  assert.equal(h.w.guild.board.length, PINS.length); assert.ok(!h.w.guild.board.some((x) => x.quest === "firewood"));
  assert.notEqual(h.w.guild.board.find((x) => x.pin === l.pin)!.id, l.id);
  // a job a day, and there is never a bare pin of a morning
  const again: number[] = [];
  for (let d = 0; d < 2 * JOBS.length; d++) {
    for (const item of ["wood", "stone"] as const) addItems(h.w, h.pl, item, 20 - countItem(h.pl, item));
    for (const q of activeQuests(h.w)) guildAct(h.w, h.pl, "turnIn", q.id);
    assert.equal(activeQuests(h.w).length, 0);
    h.w.day += 1; stockBoard(h.w); assert.equal(h.w.guild.board.length, PINS.length);
    if (h.w.guild.board.some((x) => x.quest === "firewood")) again.push(d);
    const next = h.w.guild.board.find((x) => !questDef(x.quest)!.urgent)!; takeListing(h.w, h.pl, next.id); guildAct(h.w, h.pl, "show", next.id); guildAct(h.w, h.pl, "accept");
  }
  assert.ok(again.length && again[0] > 0, `not the very next day, but it does: ${again}`);
});

// ---------------------------------------------------------------- over the counter
test("handing it over: the clerk reads it out and asks; a shake of the head gets it back and a question, a nod makes it a quest", () => {
  const h = hall(); member(h);
  assert.deepEqual(talk(h).offered, [["..."]], "nothing in hand, nothing to hand over");
  const l = take(h, "sheepfold"), def = questDef("sheepfold")!;
  const no = talk(h, HAND, SHAKE);
  assert.deepEqual(no.offered[1], [NOD, SHAKE]);
  assert.ok(no.said.some((s) => s.includes(def.name) && s.includes(def.client) && s.includes(askText(def)) && s.includes(payText(def.reward))), no.said.join(" / "));
  assert.ok(no.said.some((s) => /WHY DID YOU GIVE IT TO ME/.test(s)));
  assert.deepEqual([h.w.guild.held.map((x) => x.id), h.w.quests.length], [[l.id], 0], "it has the paper back, and no quest");
  assert.ok(!hasFlag(h.w, GUILD_FLAGS.understood), "they are none the wiser");
  drain(h.w);
  const yes = talk(h, HAND, NOD);
  assert.ok(yes.said.some((s) => s.includes("YOU CAN'T SPEAK")), "and now they are");
  assert.deepEqual([h.w.guild.held.length, activeQuests(h.w).map((q) => q.quest)], [0, ["sheepfold"]]);
  assert.ok(drain(h.w).some((e) => e.t === "questTaken" && e.quest === "sheepfold"));
  // from then on they know
  take(h);
  const next = talk(h, HAND, NOD);
  assert.ok(!next.said.some((s) => /YOU CAN'T SPEAK|YOU NODDED|\.\.\?/.test(s)), next.said.join(" / "));
  assert.equal(activeQuests(h.w).length, 2);
});

test("with more than one in hand each is an answer of its own, and it is that one they ask about", () => {
  const h = hall(); member(h); setFlag(h.w, GUILD_FLAGS.understood);
  take(h, "firewood"); take(h, "hearth");
  const name = (id: string) => `*HAND OVER JOB LISTING: ${questDef(id)!.name}*`;
  const r = talk(h, name("hearth"), NOD, HAND, SHAKE);
  assert.deepEqual(r.offered[0], [name("firewood"), name("hearth"), "..."]);
  assert.ok(r.said.some((s) => s.includes(questDef("hearth")!.name)));
  assert.deepEqual([activeQuests(h.w).map((q) => q.quest), h.w.guild.held.map((l) => l.quest)], [["hearth"], ["firewood"]]);
});

test("handing it in: offered only when all of it is there; the clerk takes just what was asked for, and pays, once", () => {
  const h = hall(); member(h);
  take(h, "sheepfold"); talk(h, HAND, NOD);
  const def = questDef("sheepfold")!, q = h.w.quests[0], done = `*COMPLETE QUEST: ${def.name}*`, coins = h.pl.coins ?? 0;
  const [wood, stone] = [load(def, "wood"), load(def, "stone")];
  addItems(h.w, h.pl, "wood", wood + 3);
  assert.deepEqual(goalProgress(h.w, h.pl, q, def.goals.findIndex((g) => g.kind === "gather" && g.item === "wood")), { have: wood, need: wood, met: true });
  assert.ok(!questReady(h.w, h.pl, q)); assert.deepEqual(talk(h).offered, [["..."]]);
  guildAct(h.w, h.pl, "turnIn", q.id); assert.equal(q.done, null, "nor by asking for it out of turn");
  drain(h.w);
  addItems(h.w, h.pl, "stone", stone + 1); trackQuests(h.w); trackQuests(h.w);
  assert.equal(drain(h.w).filter((e) => e.t === "questReady").length, 1, "said once");
  const r = talk(h, done);
  assert.deepEqual(r.offered[0], [done, "..."]); assert.ok(r.said.some((s) => s.includes(payText(def.reward))));
  assert.deepEqual([countItem(h.pl, "wood"), countItem(h.pl, "stone"), (h.pl.coins ?? 0) - coins], [3, 1, def.reward.coins]);
  assert.ok(q.done !== null && !activeQuests(h.w).length);
  assert.ok(drain(h.w).some((e) => e.t === "questDone"));
  guildAct(h.w, h.pl, "turnIn", q.id); assert.equal((h.pl.coins ?? 0) - coins, def.reward.coins, "paid once");
});

test("losing what was gathered: it is not ready any more, and says so again when it is", () => {
  const h = hall(); member(h); take(h, "firewood"); talk(h, HAND, NOD);
  const n = load(questDef("firewood")!, "wood"), q = h.w.quests[0];
  addItems(h.w, h.pl, "wood", n); trackQuests(h.w); assert.ok(questReady(h.w, h.pl, q));
  h.pl.inventory = h.pl.inventory.map(() => null); trackQuests(h.w); assert.ok(!questReady(h.w, h.pl, q));
  drain(h.w); addItems(h.w, h.pl, "wood", n); trackQuests(h.w); assert.equal(drain(h.w).filter((e) => e.t === "questReady").length, 1);
});

test("the script: every way through it ends, no answer leads nowhere, and all it says is in the font", () => {
  const h = hall(); member(h); take(h, "charcoal"); h.w.guild.counter = h.w.guild.held[0].id;
  for (const seg of DIALOGUE.guild_clerk.segments) {
    const ids = new Set(seg.pages.map((p) => p.id).filter(Boolean));
    for (const p of seg.pages) {
      for (const ch of p.text.replace(/\{[A-Z]+\}/g, "")) assert.ok(FONT_GLYPHS.has(ch), `${JSON.stringify(ch)} in "${p.text}"`);
      for (const to of [p.to, ...(p.options ?? []).map((o) => o.to)]) if (typeof to === "string" && /^[a-z]/.test(to) && to !== "end" && to !== "leave") assert.ok(ids.has(to), `${seg.id}: "${to}"`);
    }
  }
  assert.ok(segmentPages(h.w, h.pl, currentSegment(h.w, h.pl, h.clerk.id)!, h.clerk).every((p) => !/[{}]/.test(p.text)), "every word is filled in");
});

// ---------------------------------------------------------------- saving
test("a save keeps the board, the papers in hand and the quests; one from before v50 has none of them", () => {
  const h = hall(); member(h); take(h, "firewood"); talk(h, HAND, NOD); take(h);
  const s = JSON.parse(JSON.stringify(serialize(h.w))), w = deserialize(s);
  assert.equal(SAVE_VERSION, 51);
  assert.deepEqual([w.guild, w.quests], [h.w.guild, h.w.quests]); assert.ok(hasFlag(w, FLAGS.guildMember));
  const { quests: _q, guild: _g, ...old } = s, m = migrate({ ...old, version: 49 }) as typeof s;
  assert.deepEqual([m.version, m.quests, m.guild.board, m.guild.held], [51, [], [], []]);
  const w2 = deserialize(m); w2.day = Math.floor(w2.day) + 1.4; stockBoard(w2); assert.equal(w2.guild.board.length, PINS.length);
});

// ---------------------------------------------------------------- the screen
const SCREEN = { x: 0, y: 0, w: 320, h: 180 };
const covers = (p: { x: number; y: number; w: number; h: number }, b: TextBox) => b.x0 < p.x + p.w && b.x1 > p.x && b.y0 < p.y + p.h && b.y1 > p.y;

for (const scale of Object.keys(UI_SCALES) as UiScale[]) {
  test(`the board at the ${scale} UI scale: whatever job hangs on whatever pin, what it is about is on its own paper and no other hangs over it`, () => {
    const h = hall(); member(h);
    for (let turn = 0; turn < JOBS.length; turn++) {
      h.w.guild = { day: 9999, made: 10, held: [], counter: null, board: PINS.map((_, pin) => ({ id: `job.${pin}`, quest: JOBS[(pin + turn) % JOBS.length].id, pin })) };
      const sh = screenHost(h.w, scale), ui = new BoardUi(sh.host);
      ui.open(); ui.at = null;
      const boxes = sh.draw();
      assertTextFits(`${scale} board ${turn}`, boxes, SCREEN);
      PINS.forEach((pin, i) => {
        const def = JOBS[(i + turn) % JOBS.length];
        // (its own writing: what lies wholly on it, less what is on a paper over it)
        const pay = String(def.reward.coins % 100 || Math.floor(def.reward.coins / 100)), over = PINS.slice(i + 1);
        const mine = boxes.filter((b) => b.x0 >= pin.x && b.x1 <= pin.x + pin.w && b.y0 >= pin.y && b.y1 <= pin.y + pin.h && !over.some((p) => covers(p, b)));
        const words = mine.map((b) => b.text).join(" ");
        for (const word of def.name.split(" ")) assert.ok(words.includes(word), `${def.id} on pin ${i}: "${word}" of its title; got ${words}`);
        for (const g of def.goals) if (g.kind === "gather" && g.n > 1) assert.ok(mine.some((b) => b.text === `X${g.n}`), `${def.id} on pin ${i}: x${g.n} ${ITEMS[g.item].name}; got ${words}`);
        assert.ok(mine.some((b) => b.text === pay), `${def.id} on pin ${i}: pays ${pay}; got ${words}`);
      });
    }
  });
  test(`a paper brought up at the ${scale} UI scale has all of its job on it, and it fits`, () => {
    const h = hall(); member(h);
    for (const def of JOBS) for (const held of [false, true]) {
      const l = { id: "job.1", quest: def.id, pin: 4 }; // (one that hangs clear of the middle)
      h.w.guild = { day: 9999, made: 10, held: held ? [l] : [], counter: null, board: held ? [] : [l] };
      const sh = screenHost(h.w, scale), ui = new BoardUi(sh.host);
      ui.open(); ui.bringUp(l.id); ui.reading!.t = 1;
      const boxes = sh.draw(), words = boxes.map((b) => b.text);
      assertTextFits(`${scale} ${def.id}`, boxes, SCREEN);
      for (const s of [def.name, held ? "PIN IT BACK UP" : "ACCEPT", "BACK", ...def.goals.map((g) => goalWords(g).ask(g))]) assert.ok(words.includes(s), `${def.id}: "${s}" in ${words.join(" | ")}`);
      const said = words.join(" ").replace(/\s+/g, " ");
      assert.ok(said.includes(def.desc) && !said.includes("..."), `${def.id}: the whole of what is said about it`);
      assert.ok(said.includes(def.client), `${def.id}: who wants it`);
    }
  });
}

test("the board's keys: move, read, let be, take one down, put it back; a stranger may only read", () => {
  const h = hall(); stockBoard(h.w);
  const sh = screenHost(h.w), ui = new BoardUi(sh.host);
  ui.open();
  const first = ui.at!;
  assert.equal(h.w.guild.board.find((l) => l.id === first)!.pin, PINS.length - 1, "the topmost paper, so that none is hidden by the cursor's being there");
  sh.press("a"); assert.notEqual(ui.at, first);
  // every paper can be reached from the first, a key at a time
  const reach = new Set([first]), queue = [first];
  while (queue.length) { const from = queue.shift()!; for (const k of ["w", "a", "s", "d"]) { ui.at = from; sh.press(k); if (!reach.has(ui.at!)) { reach.add(ui.at!); queue.push(ui.at!); } } }
  assert.equal(reach.size, PINS.length);
  ui.at = first;
  sh.press("e"); assert.equal(ui.reading?.id, first);
  sh.press("e"); assert.ok(ui.reading && !h.w.guild.held.length, "not a member: it stays where it is");
  sh.press("escape"); assert.ok(!ui.reading && sh.host.screens.is("board"), "back to the board, not away from it");
  member(h);
  sh.press("e"); sh.press("e"); assert.deepEqual([ui.reading, h.w.guild.held.map((l) => l.id), h.w.quests.length], [null, [first], 0]);
  ui.at = first; sh.press("e"); sh.press("e"); assert.equal(h.w.guild.held.length, 0, "pinned up again");
  sh.press("escape"); assert.ok(sh.host.screens.is("play"));
});

// ---------------------------------------------------------------- more to come
test("a kind of job that is not in the game yet goes the same way: two registrations, a row, and nothing else", () => {
  const kind = "slay" as GoalKind, goal = { kind, prey: "slime", n: 2 } as never;
  (GOAL_KINDS as Record<string, unknown>)[kind] = { label: "MONSTER SLAYING", ask: () => "SLAY 2 SLIMES", settled: () => "TWO FEWER SLIMES.", mark: () => ({ item: "slime_gel", n: 2 }) };
  // (told of every event, it counts them; there is nothing to hand over)
  (GOALS as Record<string, unknown>)[kind] = { need: () => 2, have: (_w: World, _a: Actor, _g: unknown, tally: number) => tally, count: (_w: World, _a: Actor, _g: unknown, e: SimEvent) => (e.t === "message" && e.text === "SLAIN" ? 1 : 0) };
  const def: QuestDef = { id: "test.slay", name: "A PAIR OF SLIMES", from: "guild", client: "THE MILLER", desc: "THEY ARE IN THE MILL RACE AGAIN.", goals: [goal], reward: { coins: 250 } };
  (QUESTS as QuestDef[]).push(def);
  try {
    const h = hall(); member(h); setFlag(h.w, GUILD_FLAGS.understood);
    take(h, "test.slay");
    const r = talk(h, HAND, NOD);
    assert.ok(r.said.some((s) => s.includes("SLAY 2 SLIMES")));
    const q = activeQuests(h.w)[0];
    drain(h.w);
    for (const have of [1, 2]) {
      h.w.events.push({ t: "message", actor: h.pl.id, text: "SLAIN" }); trackQuests(h.w); drain(h.w);
      assert.equal(goalProgress(h.w, h.pl, q, 0).have, have);
    }
    assert.ok(questReady(h.w, h.pl, q));
    const sh = screenHost(h.w), ui = new BoardUi(sh.host);
    h.w.guild.board = [{ id: "x", quest: def.id, pin: 6 }]; ui.open(); assertTextFits("slay", sh.draw(), SCREEN);
    const coins = h.pl.coins ?? 0;
    talk(h, "*COMPLETE QUEST: A PAIR OF SLIMES*");
    assert.deepEqual([(h.pl.coins ?? 0) - coins, activeQuests(h.w).length], [250, 0]);
  } finally {
    (QUESTS as QuestDef[]).splice(QUESTS.indexOf(def), 1);
    delete (GOAL_KINDS as Record<string, unknown>)[kind]; delete (GOALS as Record<string, unknown>)[kind];
  }
});
