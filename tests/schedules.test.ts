// Schedules: painting, erasing and flipping hours, the schedules' editing and saving, the management screen's SCHEDULE
// list, and the Work menu's Schedule grid worked with the mouse through the real Game.
import { test } from "node:test";
import assert from "node:assert/strict";
import { installFakeCanvas } from "./support/fakeCanvas";
import { ManageUi } from "../src/game/screens/manage";
import { HOURS, type ScheduleOption } from "../src/game/content/schedule";
import { SCHEDULE_TEXT, setWorkerSchedule } from "../src/game/sim/commands";
import { assignJob, autoWorkOrder } from "../src/game/sim/jobs";
import {
  SCHEDULE_NAME_MAX, addSchedule, blockText, dayRuns, deleteSchedule, editHour, erasedBlock, flippedBlock, paintedBlock,
  renameSchedule, scheduleOfActor,
} from "../src/game/sim/schedules";
import { newSchedules, plainBlock, type HourBlock } from "../src/game/world/schedules";
import { MIGRATIONS, deserialize, migrate, serialize } from "../src/game/world/save";
import type { World } from "../src/game/world/world";
import { stepWorld } from "../src/game/sim/step";
import { screenHost, assertTextFits, type ScreenHost } from "./support/screenHost";
import { choose, pick } from "./support/manageNav";
import { DT, fixture } from "./support/workerFixture";
import { newWorld } from "./helpers";
import { slow } from "./support/slow";

const roundTrip = (w: World) => deserialize(JSON.parse(JSON.stringify(serialize(w))));
const block = (first: ScheduleOption, then: ScheduleOption | null = null): HourBlock => ({ first, then });
const last = (a: string[]) => a[a.length - 1];

test("painting: an untouched hour takes the option, then a second; a third replaces the second", () => {
  assert.deepEqual(paintedBlock(plainBlock(), "work"), block("work"));
  assert.deepEqual(paintedBlock(block("work"), "rest"), block("work", "rest"));
  assert.deepEqual(paintedBlock(block("rest"), "work"), block("rest", "work"), "order is the order painted");
  assert.deepEqual(paintedBlock(block("rest"), "anything"), block("rest", "anything"));
  assert.deepEqual(paintedBlock(block("work", "rest"), "anything"), block("work", "anything"));
  for (const b of [plainBlock(), block("work"), block("work", "rest")]) {
    assert.equal(paintedBlock(b, b.first), b, "painting what it holds changes nothing");
    if (b.then) assert.equal(paintedBlock(b, b.then), b);
  }
});

test("erasing takes the second option first, then leaves Anything; flipping swaps two", () => {
  assert.deepEqual(erasedBlock(block("work", "rest")), block("work"));
  assert.deepEqual(erasedBlock(block("work")), plainBlock());
  assert.deepEqual(erasedBlock(block("anything", "rest")), plainBlock());
  assert.deepEqual(erasedBlock(plainBlock()), plainBlock());
  assert.deepEqual(flippedBlock(block("work", "rest")), block("rest", "work"));
  assert.deepEqual(flippedBlock(block("work")), block("work"));
  assert.equal(blockText(block("rest", "work")), "Rest, then Work");
});

test("schedules: a world starts with Standard, all Anything; add, rename, edit, delete", () => {
  const { w, worker: wk } = fixture();
  assert.deepEqual(w.schedules, newSchedules());
  const standard = w.schedules.list[0];
  assert.equal(standard.name, "Standard");
  assert.equal(standard.hours.length, HOURS);
  assert.ok(!deleteSchedule(w, standard.id), "the last one stays");
  const b = addSchedule(w), c = addSchedule(w);
  assert.deepEqual([b.name, c.name], ["Schedule 2", "Schedule 3"]);
  assert.ok(!renameSchedule(w, b.id, "   "));
  renameSchedule(w, c.id, "x".repeat(40)); assert.equal(c.name.length, SCHEDULE_NAME_MAX);
  assert.ok(editHour(w, b.id, 3, { op: "paint", option: "rest" }));
  assert.ok(!editHour(w, b.id, 24, { op: "paint", option: "rest" }));
  assert.deepEqual(standard.hours[3], plainBlock(), "each schedule has its own day");
  editHour(w, b.id, 4, { op: "paint", option: "rest" });
  editHour(w, b.id, 9, { op: "paint", option: "work" }); editHour(w, b.id, 9, { op: "paint", option: "rest" });
  assert.deepEqual(dayRuns(b), ["03-05 Rest", "09-10 Work/Rest"]);
  assert.ok(setWorkerSchedule(w, w.actors[0], wk.id, b.id).ok);
  assert.ok(deleteSchedule(w, b.id));
  assert.equal(wk.schedule, standard.id);
  assert.ok(deleteSchedule(w, standard.id), "Standard itself can go while another is left");
  assert.equal(scheduleOfActor(w, wk).id, c.id);
  assert.notEqual(addSchedule(w).id, b.id, "ids are not reused");
});

test("a schedule changes no behaviour yet: an all-Rest day leaves the order running", () => {
  const run = (rest: boolean) => {
    const { w, worker: wk } = fixture();
    if (rest) for (let h = 0; h < HOURS; h++) editHour(w, w.schedules.list[0].id, h, { op: "paint", option: "rest" });
    assignJob(w, wk, autoWorkOrder(w.work.lists[0].id));
    for (let t = 0; t < 20; t += DT) stepWorld(w, DT);
    return JSON.stringify([wk.x, wk.y, wk.inventory, wk.job]);
  };
  assert.equal(run(true), run(false));
});

test("schedules and who is on which are saved; a v29 save gains Standard", () => {
  const { w, pl, worker: wk } = fixture();
  const s = addSchedule(w);
  renameSchedule(w, s.id, "Night shift");
  editHour(w, s.id, 22, { op: "paint", option: "work" }); editHour(w, s.id, 22, { op: "paint", option: "rest" });
  setWorkerSchedule(w, pl, wk.id, s.id);
  const back = roundTrip(w);
  assert.deepEqual(back.schedules, w.schedules);
  assert.equal(scheduleOfActor(back, back.actors.find((a) => a.id === wk.id)!).name, "Night shift");

  const old: any = serialize(newWorld());
  delete old.schedules; old.version = 29;
  assert.deepEqual((migrate(old, MIGRATIONS) as any).schedules, newSchedules());
  assert.deepEqual(deserialize(old).schedules, newSchedules());
});

test("assigning keeps the order, and has the reach of any order", () => {
  const { w, pl, worker: wk } = fixture();
  const s = addSchedule(w);
  assignJob(w, wk, autoWorkOrder(w.work.lists[0].id));
  const job = wk.job;
  assert.ok(setWorkerSchedule(w, pl, wk.id, s.id).ok);
  assert.equal(wk.job, job);
  assert.equal(setWorkerSchedule(w, pl, wk.id, 999).text, SCHEDULE_TEXT.gone);
  pl.x += 200;
  assert.ok(!setWorkerSchedule(w, pl, wk.id, w.schedules.list[0].id).ok);
  assert.equal(wk.schedule, s.id);
});

// ------------------------------------------------------------------ the NPC menu
function open() {
  const f = fixture(), sh = screenHost(f.w), ui = new ManageUi(sh.host);
  ui.open(f.worker.id);
  return { ...f, sh, ui };
}
const shot = (sh: ScreenHost, name: string) => { const b = sh.draw(); assertTextFits(name, b); sh.save(`.test-out/shots/${name}.png`); };

test("NPC menu: SCHEDULE lists the schedules, even when there is only one", () => {
  const { w, worker: wk, sh, ui } = open();
  shot(sh, "manage-schedule-row");
  choose(sh, ui, "SCHEDULE...");
  assert.deepEqual(ui.picker!.items.map((x) => [x.label, x.current]), [["Standard", true]]);
  shot(sh, "manage-schedule-one");
  pick(sh, ui, "Standard");
  assert.ok(!ui.picker);
  assert.equal(wk.schedule, w.schedules.list[0].id);
  assert.equal(last(sh.notes), "SCHEDULE: STANDARD");

  const s = addSchedule(w);
  renameSchedule(w, s.id, "WWWWWWWWWWWWWWWW");
  // a day with many runs still fits the note
  for (let h = 0; h < HOURS; h++) editHour(w, s.id, h, { op: "paint", option: h % 2 ? "work" : "rest" });
  choose(sh, ui, "SCHEDULE...");
  assert.deepEqual(ui.picker!.items.map((x) => x.current), [true, false]);
  sh.press("s");
  shot(sh, "manage-schedule-long");
  sh.press("e");
  assert.equal(wk.schedule, s.id);
  shot(sh, "manage-schedule-long-row");
  choose(sh, ui, "SCHEDULE...");
  assert.deepEqual(ui.picker!.items.map((x) => x.current), [false, true]);
});

// ------------------------------------------------------------------ the Work menu, through the real Game
installFakeCanvas();
const g0 = globalThis as unknown as { localStorage?: unknown };
g0.localStorage ??= { getItem: () => null, setItem: () => {}, removeItem: () => {} };

slow("Work menu, Schedule: paint, drag, swap, erase; schedules are added, renamed and deleted", async () => {
  const { Game, W, H } = await import("../src/game/game");
  const { UI_SCALE_IDS } = await import("../src/game/ui/scale");
  const canvas = () => { installFakeCanvas(); return (globalThis as any).document.createElement("canvas"); };
  type R = { x: number; y: number; w: number; h: number };
  for (const scale of UI_SCALE_IDS) {
    const g = new Game(canvas(), canvas());
    g.settings.set("uiScale", scale);
    g.resume(newWorld(61));
    const w = g.world;
    const step = (n = 1) => { for (let i = 0; i < n; i++) { g.update(1 / 60); g.render(); } };
    const base = (r: R): [number, number] => { const L = g.hiLayout(); return [((r.x + r.w / 2) * W) / L.lw, ((r.y + r.h / 2) * H) / L.lh]; };
    const move = (r: R) => { g.pointerMove(...base(r)); step(); };
    const click = (r: R, button = 0) => { move(r); g.pointerDown(button, ...base(r)); step(); g.pointerUp(button, ...base(r)); step(); };
    /** Press on the first, pass over the rest, let go on the last. */
    const drag = (rs: R[], button = 0) => {
      move(rs[0]); g.pointerDown(button, ...base(rs[0])); step();
      for (const r of rs.slice(1)) move(r);
      g.pointerUp(button, ...base(rs[rs.length - 1])); step();
    };
    const press = (k: string) => { g.keyDown(k); step(); g.keyUp(k); };
    step();
    const rail = g.hud.rail, ui = g.hud.schedule;
    click(rail.buttons().find((b) => b.def.id === "work")!.r);
    // the second tab: it stays under the pointer as the window widens
    const win0 = rail.windowRect();
    const tab = { x: win0.x + 4 + (win0.w - 8) * 0.75, y: win0.y + 22, w: 0, h: 0 };
    click(tab);
    assert.equal(rail.tab("work"), 1);
    click(tab);
    assert.equal(rail.tab("work"), 1);
    const win = rail.windowRect(), L = g.hiLayout();
    assert.ok(win.x + win.w <= L.lw && win.y + win.h <= L.lh, `${scale}: on screen`);
    const layout = () => ui.layout(rail.bodyRect());
    const body = rail.bodyRect();
    assert.equal(layout().heads.length, HOURS);
    assert.ok(layout().heads[23].x + layout().heads[23].w <= body.x + body.w, `${scale}: the whole day is in the window`);
    assert.ok(layout().options.every((o) => o.r.y + o.r.h <= body.y + body.h && o.r.y >= layout().rows[0].cells[0].y + 15));
    const cell = (row: number, h: number) => layout().rows[row].cells[h];
    const hour = (h: number, row = 0) => w.schedules.list[row].hours[h];
    const option = (id: ScheduleOption) => layout().options.find((o) => o.id === id)!.r;

    // nothing up: a click on a one-option box does nothing
    click(cell(0, 2));
    assert.deepEqual(hour(2), plainBlock());
    click(option("rest"));
    assert.equal(ui.brush, "rest");
    // one quick sweep from 0 to 7 fills every hour between
    drag([cell(0, 0), cell(0, 7)]);
    for (let h = 0; h < 8; h++) assert.deepEqual(hour(h), block("rest"), `${scale}: hour ${h}`);
    assert.deepEqual(hour(8), plainBlock());
    // letting go ends the drag
    move(cell(0, 12));
    assert.deepEqual(hour(12), plainBlock());
    click(option("work"));
    drag([cell(0, 6), cell(0, 9)]);
    assert.deepEqual([hour(6), hour(7), hour(8), hour(9)], [block("rest", "work"), block("rest", "work"), block("work"), block("work")]);
    // put it down; now a drag swaps, once per box however often it is crossed
    click(option("work"));
    assert.equal(ui.brush, null);
    drag([cell(0, 6), cell(0, 7), cell(0, 6), cell(0, 7)]);
    assert.deepEqual([hour(6), hour(7)], [block("work", "rest"), block("work", "rest")]);
    click(cell(0, 6));
    assert.deepEqual(hour(6), block("rest", "work"));
    // right drag: the second option first, then Anything
    drag([cell(0, 6), cell(0, 9)], 2);
    assert.deepEqual([hour(6), hour(7), hour(8), hour(9)], [block("rest"), block("work"), plainBlock(), plainBlock()]);
    click(cell(0, 6), 2);
    assert.deepEqual(hour(6), plainBlock());
    assert.equal(rail.current, "work", "right clicks leave the window open");
    // right erases with an option up too
    click(option("rest"));
    click(cell(0, 0), 2);
    assert.deepEqual(hour(0), plainBlock());
    // a drag begun off the boxes paints nothing
    drag([layout().heads[12], cell(0, 12)]);
    assert.deepEqual(hour(12), plainBlock());

    // a new schedule, renamed: the keys are the field's while it is typed in
    click(layout().newButton);
    assert.equal(w.schedules.list.length, 2);
    const at = [g.pl.x, g.pl.y], speed = g.speed;
    click(layout().rows[1].name);
    assert.ok(ui.typing);
    for (let i = 0; i < SCHEDULE_NAME_MAX; i++) press("Backspace");
    for (const ch of "Night 2") press(ch);
    press("Enter");
    assert.ok(!ui.typing);
    assert.equal(w.schedules.list[1].name, "Night 2");
    assert.deepEqual([[g.pl.x, g.pl.y], g.speed], [at, speed], "typing moved nothing and set no speed");
    // each row paints its own schedule
    click(cell(1, 3));
    assert.deepEqual([hour(3, 0), hour(3, 1)], [block("rest"), block("rest")]);
    click(cell(1, 20));
    assert.deepEqual([hour(20, 0), hour(20, 1)], [plainBlock(), block("rest")]);
    // more than fit: the wheel scrolls them
    for (let i = 0; i < 10; i++) click(layout().newButton);
    assert.ok(layout().bar && layout().rows.length < w.schedules.list.length);
    const bottom = ui.scroll;
    move(layout().rows[0].name); g.wheel(-100); step();
    assert.equal(ui.scroll, bottom - 1);
    for (let i = 0; i < 20; i++) { g.wheel(-100); step(); }
    assert.equal(ui.scroll, 0);
    while (w.schedules.list.length > 1) click(layout().rows[0].del);
    assert.equal(w.schedules.list.length, 1);
    // closing the window puts the option down
    click({ x: win.x + 20, y: win.y + 4, w: 4, h: 4 }, 2);
    assert.equal(rail.current, null);
    assert.equal(ui.brush, null);
  }
});
