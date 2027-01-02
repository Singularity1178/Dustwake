// The dialogue window (screens/dialogue.ts, ui/dialogueBox.ts) and what is said in it. Answers to pick from: what a page
// offers, where an answer leads and what it does, then picking them in the real host by keys, numbers and the pointer.
// The golem coming up to townsfolk and shopkeepers: they are puzzled by it, in the window and not in a bubble, and its
// silence is all there is to answer with. What they may say to a thing that cannot speak and that they have never seen
// before. And the faces in the window (portraitArt.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { installFakeCanvas } from "./support/fakeCanvas";
installFakeCanvas();
const g0 = globalThis as unknown as Record<string, unknown>;
g0.localStorage ??= { getItem: () => null, setItem: () => {}, removeItem: () => {} };
import { Game } from "../src/game/game";
import { hasFlag, makeNpc, player, setFlag, type World } from "../src/game/world/world";
import { FLAGS } from "../src/game/content/flags";
import { DIALOGUE, END, LEAVE, SILENCE, type DialoguePage, type DialogueSegment } from "../src/game/content/dialogue";
import { NPCS } from "../src/game/content/npcs";
import { ACTORS } from "../src/game/content/actors";
import { ACTIVITY_GOLEM, ARCHETYPES, TRAITS } from "../src/game/content/folk";
import { SHOPS } from "../src/game/content/shops";
import { COMMON_LINES, REACTION_PROFILES } from "../src/game/content/reactions";
import { EXCHANGES, MUTTERS, PUZZLED, golemLines, inTurn } from "../src/game/content/talk";
import { ESTABLISHMENTS } from "../src/game/content/town";
import { dialogueBeat, isAwake, pageAfter, pageOptions, playSegment } from "../src/game/sim/dialogue";
import { faceTo, makePerson } from "../src/game/sim/folk";
import { keeperOf } from "../src/game/sim/shops";
import { bear } from "../src/game/sim/memory";
import { SAMPLE_TALK } from "../src/game/sim/debug";
import { FONT_GLYPHS } from "../src/game/font";
import { DIALOGUE_BOX as B, DIALOGUE_LINES, OPTIONS_SHOWN, OPTION_COLS, answerTop, layoutDialogue, windowH } from "../src/game/ui/dialogueLayout";
import { speakerOf } from "../src/game/ui/speaker";
import { PORTRAIT, paintBust, paintGuardGolem, paintGuardian, portraitOf, type Face } from "../src/game/portraitArt";
import { Sculpt } from "../src/game/art/sculpt";
import { newWorld } from "./helpers";
import { placeInside, stage, type Stage } from "./support/stage";
import { QUESTS } from "../src/game/content/quests";

const P = (text: string, o: Partial<DialoguePage> = {}): DialoguePage => ({ text, ...o });

// ------------------------------------------------------------------ answers: the engine
test("what a page offers the golem to answer with, and where the page and its answers lead", () => {
  const w = newWorld(), pl = player(w);
  const pages = [
    P("A"),
    P("B", { id: "b", options: [{ text: "YES", to: "d" }, { text: "NEED", when: { flags: ["x"] } }, { text: "GO", to: LEAVE }] }),
    P("C", { to: END }), P("D", { id: "d", to: "b" }), P("E", { options: [{ text: "NEVER", when: { flags: ["never"] } }] }),
  ];
  const offered = (i: number) => pageOptions(w, pl, pages, i).map((o) => o.text);
  assert.deepEqual(offered(0), [], "more to come: nothing to pick yet");
  assert.deepEqual(offered(1), ["YES", "GO"], "only what its needs are met for");
  setFlag(w, "x");
  assert.deepEqual(offered(1), ["YES", "NEED", "GO"]);
  assert.deepEqual(pageOptions(w, pl, pages, 2), [SILENCE], "a page that ends the talk");
  assert.deepEqual(pageOptions(w, pl, pages, 4), [SILENCE], "the last page, with none of its own to be had");
  const [yes, need, go] = pages[1].options!;
  assert.deepEqual([pageAfter(pages, 0), pageAfter(pages, 1, yes), pageAfter(pages, 1, need), pageAfter(pages, 1, go)], [1, 3, 2, LEAVE]);
  assert.deepEqual([pageAfter(pages, 2), pageAfter(pages, 3), pageAfter(pages, 4)], [END, 1, END], "over, back to a page before it, over");
  assert.equal(pageAfter(pages, 0, { text: "?", to: "nowhere" }), 1, "a lead to no page is no lead");
});

/** A dungeon with one more NPC in it, beside the golem, saying `segments`. */
function withTester(segments: DialogueSegment[], run: (w: World) => void) {
  ACTORS.tester = { ...ACTORS.guardian, body: { box: [10, 6], reach: 18, height: 20 } };
  NPCS.tester = { name: "TEST SUBJECT", type: "special", dialogue: "tester", actor: "tester" };
  DIALOGUE.tester = { idle: "IT IGNORES YOU.", segments };
  try {
    const w = newWorld(41), pl = player(w);
    w.actors.push(makeNpc({ id: "npc.tester", npc: "tester", x: pl.x + 14, y: pl.y }, "dungeon"));
    run(w);
  } finally { delete NPCS.tester; delete DIALOGUE.tester; delete ACTORS.tester; }
}
const ASK: DialogueSegment = {
  id: "ask", done: "npc.tester.asked", pages: [
    P("WILL YOU?", { id: "q", options: [{ text: "YES", to: "yes", beat: "wake" }, { text: "NO", to: "no" }, { text: "...", to: LEAVE }] }),
    P("GOOD.", { id: "yes", to: END }), P("THEN I ASK AGAIN.", { id: "no", to: "q" }),
  ],
};

test("a script branches by what is picked: an answer can do something, lead back, or walk out with nothing done", () => {
  withTester([ASK], (w) => {
    const pl = player(w), T = "npc.tester";
    assert.equal(dialogueBeat(w, pl, T, "ask", "giveCore"), false, "no beat of its own");
    assert.equal(playSegment(w, pl, T, ASK, Infinity, () => 2), null);
    assert.ok(!hasFlag(w, ASK.done!) && !isAwake(w, T), "walked out: it will ask again");
    const seen: string[] = [];
    let asked = 0;
    playSegment(w, pl, T, ASK, Infinity, (_o, p) => { seen.push(p.text); return p.id === "q" && !asked++ ? 1 : 0; });
    assert.deepEqual(seen, ["WILL YOU?", "WILL YOU?", "GOOD."], "no, asked again, yes (and what goes on by itself is not answered)");
    assert.ok(hasFlag(w, ASK.done!) && isAwake(w, T), "done, and the answer's beat was fired");
  });
});

test("scripts resolve: every lead names a page of its segment, every answer is a line the window can show, and the Guardian's question gets silence", () => {
  const talks: [string, DialoguePage[]][] = [["sample", SAMPLE_TALK]];
  for (const [id, s] of Object.entries(DIALOGUE)) for (const seg of s.segments) talks.push([`${id}.${seg.id}`, seg.pages]);
  const longest = QUESTS.map((q) => q.name).sort((a, b) => b.length - a.length)[0];
  for (const [where, pages] of talks) {
    const ids = pages.flatMap((p) => (p.id ? [p.id] : []));
    assert.equal(new Set(ids).size, ids.length, `${where}: page ids are unique`);
    for (const p of pages) {
      for (const to of [p.to, ...(p.options ?? []).map((o) => o.to)]) assert.ok(to === undefined || to === END || to === LEAVE || ids.includes(to), `${where}: no page "${to}"`);
      for (const o of p.options ?? []) {
        // (an answer there is one of for each of several things is as long as the longest of their names makes it)
        const text = o.each ? o.text.replace("{IT}", `: ${longest}`) : o.text;
        assert.ok(text.length > 0 && text.length <= OPTION_COLS, `${where}: "${text}" is ${text.length} long`);
        for (const ch of text) assert.ok(FONT_GLYPHS.has(ch), `${where}: no glyph for ${JSON.stringify(ch)}`);
      }
    }
  }
  const asks = DIALOGUE.guardian.segments[0].pages.filter((p) => p.options);
  assert.equal(asks.length, 1); assert.match(asks[0].text, /WHO ARE YOU\?/); assert.deepEqual(asks[0].options, [SILENCE]);
});

// ------------------------------------------------------------------ answers: the window, in the real host
const canvas = () => (globalThis as unknown as { document: { createElement(t: string): HTMLCanvasElement } }).document.createElement("canvas");
function host(t: Stage) { const g = new Game(canvas(), canvas()); g.resume(t.w); return g; }
const tick = (g: Game, n = 1) => { for (let i = 0; i < n; i++) g.update(1 / 60); };
const press = (g: Game, k: string) => { g.keyDown(k); tick(g); g.keyUp(k); tick(g); };
/** Wait until all of the page has been said (and its answers can be given), then draw it. */
function hear(g: Game) {
  for (let i = 0; i < 1500; i++) { tick(g); if (g.dialogueUi.dlg && g.dialogueUi.dlg.ready > 0.3) { g.render(); return; } }
  assert.fail("still talking");
}
const saying = (g: Game) => g.dialogueUi.dlg?.pages[g.dialogueUi.dlg.page].lines.join(" ") ?? "";
type Listed = { id: string; r: { x: number; y: number; w: number; h: number } };
const listed = (g: Game) => (g.dialogueUi as unknown as { spots: { list: Listed[] } }).spots.list;
const middle = (g: Game, id: string) => { const s = listed(g).find((x) => x.id === id); assert.ok(s, `no spot ${id}`); return { x: s.r.x + s.r.w / 2, y: s.r.y + s.r.h / 2 }; };
function clickAt(g: Game, x: number, y: number) {
  g.pointerMove(x, y); tick(g); g.render();
  g.pointerDown(0, x, y); tick(g); g.render();
  g.pointerUp(0, x, y); tick(g); g.render();
}

test("answers are picked with E, the numbers or the pointer; a press that hurries the words gives none; Esc leaves", () => {
  const t = stage(), a = t.add("resident", 14, 0, "left"), g = host(t), ui = g.dialogueUi;
  const pages = [P("WHICH OF THESE WILL IT BE, THEN? TAKE YOUR TIME ABOUT IT.", { id: "q", options: ["ONE", "TWO", "THREE"].map((text) => ({ text, to: text })) }), P("FIRST.", { id: "ONE", to: "q" }), P("SECOND.", { id: "TWO", to: "q" }), P("THIRD.", { id: "THREE", to: "q" })];
  ui.say(a.id, pages);
  assert.ok(g.screens.is("dialogue"));
  tick(g, 20);
  assert.ok(ui.dlg!.chars < 40, "still typing"); press(g, "e");
  assert.ok(ui.dlg!.chars >= 50 && /^WHICH/.test(saying(g)), "hurried, and nothing answered by it");
  hear(g);
  assert.deepEqual(ui.options.map((o) => o.text), ["ONE", "TWO", "THREE"]);
  const sel = () => ui.dlg!.sel;
  press(g, "s"); press(g, "arrowdown"); assert.equal(sel(), 2);
  press(g, "s"); assert.equal(sel(), 0, "a press goes round the end"); press(g, "w"); assert.equal(sel(), 2); press(g, "arrowup"); press(g, "w"); assert.equal(sel(), 0);
  g.keyDown("s"); tick(g, 150); g.keyUp("s"); tick(g); assert.equal(sel(), 2, "a held key stops at it");
  press(g, "e"); assert.equal(saying(g), "THIRD.");
  hear(g); assert.deepEqual(ui.options, [], "this page leads on by itself"); press(g, " "); assert.match(saying(g), /^WHICH/); assert.equal(sel(), 0, "a fresh page, the cursor at its first answer");
  hear(g); press(g, "2"); assert.equal(saying(g), "SECOND.");
  hear(g); press(g, "enter"); hear(g);
  // the pointer: over an answer it takes the cursor, on it a click gives it, and beside them a click makes no choice
  const on = middle(g, "option:2");
  g.pointerMove(on.x, on.y); tick(g, 2); assert.equal(sel(), 2);
  press(g, "w"); assert.equal(sel(), 1, "a pointer lying still does not hold the keys back");
  clickAt(g, 160, 30); assert.match(saying(g), /^WHICH/, "a click elsewhere is no answer where there is a choice");
  const one = middle(g, "option:0"); clickAt(g, one.x, one.y); assert.equal(saying(g), "FIRST.");
  press(g, "escape"); assert.ok(!ui.dlg && g.screens.is("play"));
  // (with one answer there is nothing to choose, and a click anywhere gives it)
  ui.say(a.id, [P("WHAT?")]); hear(g); clickAt(g, 160, 30); assert.ok(!ui.dlg && g.screens.is("play"));
});

test("the window grows upward for more answers, never into what is said, and a long list scrolls", () => {
  for (let lines = 1; lines <= DIALOGUE_LINES; lines++) for (let n = 0; n <= 9; n++) {
    const h = windowH(lines, n), rows = Math.max(1, Math.min(n, OPTIONS_SHOWN));
    assert.ok(h >= B.h && B.foot - h + B.portrait.y > 24, `${lines} lines, ${n} answers: ${h} px, on the screen and under the health bar`);
    assert.ok(answerTop(h, 0, rows) - 2 >= B.textY + (lines - 1) * B.lineH + 6, `${lines} lines, ${n} answers: the rule is under the last line`);
    assert.equal(answerTop(h, rows - 1, rows), h - (B.h - B.answerY), "the last of them on the bottom row");
  }
  assert.equal(windowH(DIALOGUE_LINES, 1), B.h, "one answer always fits as it is");
  const t = stage(), a = t.add("resident", 14, 0, "left"), g = host(t);
  g.dialogueUi.say(a.id, [P("SEVEN OF THEM.", { options: ["A", "B", "C", "D", "E", "F", "G"].map((text) => ({ text })) })]);
  hear(g);
  const shown = () => { g.render(); return listed(g).filter((s) => s.id.startsWith("option:")).map((s) => Number(s.id.slice(7))); };
  assert.deepEqual(shown(), [0, 1, 2, 3, 4]);
  for (let i = 1; i < 7; i++) { press(g, "s"); assert.ok(shown().includes(i), `answer ${i} is in view as the cursor comes to it`); }
  assert.deepEqual(shown(), [2, 3, 4, 5, 6]);
});

// ------------------------------------------------------------------ the golem comes up to people
/** The golem presses E on whoever is in front of it, and waits for the window. */
function comeUpTo(g: Game) { press(g, "e"); for (let i = 0; i < 90 && !g.dialogueUi.dlg; i++) tick(g); assert.ok(g.dialogueUi.dlg && g.screens.is("dialogue"), "the dialogue window"); return g.dialogueUi.dlg; }

test("townsfolk and shopkeepers answer it in the dialogue window, not in a bubble; silence is all it can say, bar pointing at what is for sale, and that is the end of it", () => {
  for (const who of ["resident", "watch", "keeper"]) {
    const t = stage();
    let a = who === "keeper" ? null : t.add(who, 14, 0, "right");
    if (!a) { // (the stage is set at noon, when most of the other shops are shut for lunch)
      const room = placeInside(t, "jeweler");
      a = keeperOf(t.w, room.id)!; t.put(a.x, a.y + 28, "up");
    }
    const g = host(t), name = (a.person ?? a.keeper!).name;
    g.bubbles.set(a.id, { text: "...AND THEN HE SAID", t: 0, dur: 9 });
    const d = comeUpTo(g);
    assert.equal(d.npc, a.id); assert.equal(d.who.name, name, `${who}: their name is on it`); assert.ok(d.who.trade, "and what they are");
    assert.ok(!g.bubbles.has(a.id), `${who}: nothing over their head`); assert.ok(!g.note?.text.includes(name), "nor a notice of who it is");
    assert.equal(a.facing, faceTo(t.pl.x - a.x, t.pl.y - a.y), `${who}: turned to the golem`); assert.ok(!a.moving);
    const now = t.w.time;
    hear(g);
    assert.equal(t.w.time, now, "the world waits");
    assert.deepEqual(g.dialogueUi.options.map((o) => o.text), who === "keeper" ? ["*BROWSE WARES*", "..."] : ["..."], `${who}: "...", and a shop's shelves to point at`);
    if (who === "keeper") press(g, "s"); // (past the shelves, to the silence)
    else assert.deepEqual(listed(g).map((s) => s.id), ["next", "option:0"], "with no other way out offered");
    press(g, "e");
    assert.ok(!g.dialogueUi.dlg && g.screens.is("play"), `${who}: and it is over`);
    if (!a.life) continue;
    const heed = () => (who === "keeper" ? a!.keeper!.attend : a!.life!.attend);
    assert.ok(heed() > 0, `${who} looks after it for a moment`);
    tick(g, 60 * 3); assert.ok(heed() <= 0 && g.screens.is("play"), "then goes on with the day");
  }
});

test("coming up to someone in vision mode switches it off, as talking to the Guardian does", () => {
  for (const who of ["resident", "keeper"]) {
    const t = stage();
    if (who === "keeper") { const a = keeperOf(t.w, placeInside(t, "jeweler").id)!; t.put(a.x, a.y + 28, "up"); } else t.add(who, 14, 0, "right");
    const g = host(t);
    setFlag(t.w, FLAGS.golemEye);
    press(g, "z"); assert.equal(t.pl.mode, "scan");
    comeUpTo(g);
    assert.equal(t.pl.mode, "normal", who);
  }
});

test("the first anyone has for it is plain bewilderment; whoever it has hurt wants it gone, and looks it", () => {
  const t = stage(), a = t.add("resident", 14, 0, "right"), g = host(t);
  const first = comeUpTo(g);
  assert.ok((PUZZLED.first as readonly string[]).includes(saying(g)) && first.mood === "puzzled", saying(g));
  hear(g); press(g, "e");
  Object.assign(a.life!, { attend: 0 });
  bear(t.w, a, "assault"); a.recall = { ...a.recall, level: 9, until: t.w.time + 60 }; // (too close to run just yet)
  const cold = comeUpTo(g);
  assert.ok(COMMON_LINES.refuse!.includes(saying(g)) && cold.mood === "afraid", saying(g));
});

test("the view goes down, if it must, so that neither of them is hidden behind the window", () => {
  const t = stage(), a = t.add("resident", 0, 16, "up"), g = host(t);
  g.setZoom(1);
  tick(g, 120);
  const feet = () => ((a.y - g.cam.y) * 180) / g.vh, before = feet();
  assert.ok(before > B.y, `they would be behind it (${before.toFixed(1)})`);
  g.dialogueUi.say(a.id, [P("WHAT?")]); tick(g, 150);
  assert.ok(feet() < B.y - 2, `clear of it (${feet().toFixed(1)}, the window from ${B.y})`);
  g.dialogueUi.close(); tick(g, 200);
  assert.ok(Math.abs(feet() - before) < 1, "and back up after");
});

test("nobody talks to the golem as if it could answer, or knows where it is from: they wonder at it, each in their own words", () => {
  const pools: [string, readonly string[]][] = [
    ["first", PUZZLED.first], ["any", PUZZLED.any], ["again", PUZZLED.again],
    ...Object.values(ARCHETYPES).map((a): [string, string[]] => [a.id, a.golem]),
    ...Object.values(TRAITS).flatMap((t): [string, string[]][] => (t.golem ? [[t.id, t.golem]] : [])),
    ...Object.entries(ACTIVITY_GOLEM),
    // (one with a script knows what it wants of them: the guild's clerk, tests/guild.test.ts)
    ...ESTABLISHMENTS.filter((e) => !SHOPS[e].keeper.dialogue).map((e): [string, string[]] => [e, SHOPS[e].keeper.greet]), ...ESTABLISHMENTS.map((e): [string, string[]] => [`${e} welcome`, SHOPS[e].keeper.welcome]),
    ["refuse", COMMON_LINES.refuse!], ["keeper refuse", REACTION_PROFILES.keeper.lines!.refuse!], ["question", COMMON_LINES.question!], ["sentry", MUTTERS.sentry_golem],
  ];
  const addressed = /\b(YOU|YOUR|YOURS|YOURSELF)\b/, history = /\b(THE|OLD|SUNKEN) KEEP\b|\bRUINS?\b|\bHALLS?\b|\bOLD ONES?\b|\bANCIENT\b|\bMAINTAINER\b|UNDER THE HILL/;
  for (const [who, lines] of pools) {
    assert.ok(lines.length > 0, who);
    for (const l of lines) {
      assert.ok(!addressed.test(l), `${who} says to it: "${l}"`);
      assert.ok(!history.test(l), `${who} knows of it: "${l}"`);
      for (const ch of l) assert.ok(FONT_GLYPHS.has(ch), `${who}: no glyph for ${JSON.stringify(ch)} in "${l}"`);
      assert.equal(layoutDialogue([P(l)]).length, 1, `${who}: "${l}" is said in one go`);
    }
  }
  for (const l of ["..?", "WHAT?", "WHAT IS IT?"]) assert.ok((PUZZLED.first as readonly string[]).includes(l), l);
  for (const a of Object.values(ARCHETYPES)) assert.ok(a.golem.length >= 3, `${a.id} has something of their own to say about it`);
  assert.deepEqual([...golemLines("guard_golem", [], "post", 0)], ARCHETYPES.guard_golem.golem, "a guard golem has its own few words from the start");
  assert.ok(golemLines("resident", [], "wander", 9).includes(PUZZLED.again[0]) && !golemLines("resident", [], "wander", 1).includes(PUZZLED.again[0]), "it is remarked on once it makes a habit of it");
  // and nobody credits it with a word
  for (const l of [...EXCHANGES.flatMap((e) => e.lines.map((x) => x[1])), ...Object.values(COMMON_LINES).flat()]) assert.ok(!/\bIT SAYS\b|TALKING TO ME/.test(l!), l);
  // everything there is to say is said before any of it comes round again
  for (let len = 1; len <= 14; len++) for (const order of [0, 0.31, 0.5, 0.77, 0.999]) assert.equal(new Set(Array.from({ length: len }, (_, n) => inTurn(len, order, n))).size, len, `${len} lines, ${order}`);
});

// ------------------------------------------------------------------ faces
test("everyone who can be talked to has a portrait: a face for each mood, that blinks and speaks; made things have theirs", () => {
  const w = newWorld(), still: Face = { mood: "puzzled", mouth: 0, blink: false };
  for (const arch of Object.values(ARCHETYPES)) {
    if (arch.construct) continue;
    for (let k = 0; k < 4; k++) {
      const { look } = makePerson(w, { id: `face.${arch.id}.${k}`, area: "town", archetype: arch.id, home: "door.watch" });
      const paint = (f: Partial<Face>) => { const s = new Sculpt(PORTRAIT.w, PORTRAIT.h, PORTRAIT.w >> 1, PORTRAIT.h); paintBust(s, arch.garb, look, arch.age, { ...still, ...f }); return JSON.stringify(s.runs()); };
      const faces = [paint({}), paint({ mood: "easy" }), paint({ mood: "stern" }), paint({ mood: "afraid" }), paint({ mouth: 1 }), paint({ mouth: 2 }), paint({ blink: true })];
      assert.equal(new Set(faces).size, faces.length, `${arch.id} ${k}: every face is its own`);
      assert.equal(paint({}), faces[0], "and the same each time");
    }
  }
  const t = stage(), people = Object.keys(ARCHETYPES).map((id) => ({ id, a: { id, person: makePerson(t.w, { id: `s.${id}`, area: "town", archetype: id, home: "door.watch", ...(id === "guard_golem" ? { name: "WW-09" } : {}) }) } }));
  for (const { id, a } of people) { assert.ok(portraitOf(a as never, still), id); const s = speakerOf(a as never); assert.ok(s.name && s.trade && s.voice.pitch > 0.5 && /^#[0-9a-f]{6}$/.test(s.accent), id); }
  for (const e of ESTABLISHMENTS) { const k = keeperOf(t.w, placeInside(t, e).id)!; assert.ok(portraitOf(k, still), e); assert.equal(speakerOf(k).trade, SHOPS[e].keeper.title); }
  const guardian = w.actors.find((a) => a.npc === "guardian")!;
  assert.ok(portraitOf(guardian, still)); assert.deepEqual([speakerOf(guardian).name, speakerOf(guardian).trade], [NPCS.guardian.name, undefined]);
});

test("the made things' portraits are painted at the window's own pixel, not their sprites enlarged; light, voice and bow show", () => {
  const paint = (f: Partial<Face>, painter = paintGuardian) => { const s = new Sculpt(PORTRAIT.w, PORTRAIT.h, PORTRAIT.w >> 1, PORTRAIT.h); painter(s, { mood: "puzzled", mouth: 0, blink: false, ...f }); return s; };
  const faces = [paint({ light: 0 }), paint({ light: 1 }), paint({ light: 2 }), paint({ light: 1, bow: true }), paint({ light: 2, bow: true }), paint({}, paintGuardGolem), paint({ mouth: 1 }, paintGuardGolem)];
  assert.equal(new Set(faces.map((s) => JSON.stringify(s.runs()))).size, faces.length, "every one is its own");
  for (const s of faces) {
    // an enlarged sprite is all but made of 2 x 2 blocks of one colour, wherever its grid starts
    for (const [ox, oy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      let flat = 0, blocks = 0;
      for (let y = oy; y + 1 < s.h; y += 2) for (let x = ox; x + 1 < s.w; x += 2) {
        const i = y * s.w + x, four = [s.c[i], s.c[i + 1], s.c[i + s.w], s.c[i + s.w + 1]];
        if (four.every((c) => c === null)) continue;
        blocks++; if (new Set(four).size === 1) flat++;
      }
      assert.ok(flat / blocks < 0.6, `${flat} of ${blocks} blocks are one colour`);
    }
  }
});

test("the made things keep their sprite's build: the helm sits down between the shoulders, which reach up to its visor", () => {
  for (const [name, painter] of [["guardian", paintGuardian], ["guard golem", paintGuardGolem]] as const) {
    const s = new Sculpt(PORTRAIT.w, PORTRAIT.h, PORTRAIT.w >> 1, PORTRAIT.h);
    painter(s, { mood: "puzzled", mouth: 0, blink: false, light: 1 });
    const col = (x: number) => Array.from({ length: s.h }, (_, y) => s.c[y * s.w + x]).findIndex((c) => c !== null);
    // the slit or visor: the first row with its light in it, down the middle
    const lit = Array.from({ length: s.h }, (_, y) => s.c[y * s.w + (s.w >> 1)]).findIndex((c) => c === "#c4f4ff" || c === "#ff7a48");
    assert.ok(lit > 0, name);
    for (const x of [1, s.w - 2]) assert.ok(col(x) > lit && col(x) - lit <= 6, `${name}: shoulder top ${col(x)}, visor ${lit}`);
  }
});
