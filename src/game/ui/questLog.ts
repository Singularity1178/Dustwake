// The golem menu's QUESTS tab: a filterable, sortable list at the left and the chosen quest's pages at the right.
// What is listed is what the golem has really taken on (sim/quests.ts: World.quests); a job still on the guild's board, or
// only in the golem's hand, is not here until the clerk has accepted it. Presentation only: nothing here changes the world.
import { type UiHost, UI, frame, nav, selEdge, hintButtons } from "./kit";
import { label, labelW, clipLabel, flow } from "./text";
import type { HotSpots } from "./spots";
import { chip, drawMap } from "./hubTabs";
import { drawCoin } from "./coins";
import { inCoins } from "../content/money";
import { goalWords, payText, type QuestDef } from "../content/quests";
import { itemIcon } from "../art/items";
import { defOf, goalProgress, questProgress, questReady, type QuestRecord } from "../sim/quests";

export type QuestStatus = "active" | "ready" | "done";
export const QUEST_FILTERS = ["all", "active", "done"] as const;
export const QUEST_SORTS = ["status", "name", "progress"] as const;

const FILTER_NAME = { all: "ALL", active: "ACTIVE", done: "DONE" } as const;
const STATUS_TEXT = { active: "ACCEPTED", ready: "READY TO HAND IN", done: "COMPLETED" } as const;
const STATUS_COL = { active: "#f0b050", ready: "#a8e070", done: "#7ae08a" } as const;
const MARKS = {
  active: ["..##...", "..##...", "..##...", "..##...", ".......", "..##...", "..##..."],
  ready: ["...#...", "...##..", "######.", "#######", "######.", "...##..", "...#..."],
  done: [".......", "......#", ".....##", "#...##.", "##.##..", ".###...", "..#...."],
};
const ROWS = 8, ROW_H = 13;
/** What the tab says while there is nothing in it. */
const NOTHING = ["YOU HAVE TAKEN ON NO QUESTS YET. THE GUILD HALL IN WESTWAKE KEEPS A BOARD OF JOBS, AND A CLERK WHO SIGNS PEOPLE UP TO DO THEM."];

/** A quest as the list has it: the record, and what is written about it. */
export interface QuestRow { q: QuestRecord; def: QuestDef }

export class QuestLog {
  filter: (typeof QUEST_FILTERS)[number] = "all";
  sort: (typeof QUEST_SORTS)[number] = "status";
  /** The chosen quest (its record's id); if the filter hides it, or there is none yet, the first one shown stands in. */
  selected = "";
  private scroll = 0;

  constructor(private g: UiHost) {}

  reset() { this.filter = "all"; this.sort = "status"; this.selected = ""; this.scroll = 0; }

  status(q: QuestRecord): QuestStatus { return q.done !== null ? "done" : questReady(this.g.world, this.g.pl, q) ? "ready" : "active"; }
  private progress(q: QuestRecord) { return questProgress(this.g.world, this.g.pl, q); }

  /** The quests shown, in the order shown: by default what can be handed in, what is under way, then the finished, the last finished first. */
  list(): QuestRow[] {
    const rank = { ready: 0, active: 1, done: 2 }, w = this.g.world;
    const shown = w.quests.flatMap((q): QuestRow[] => { const def = defOf(q); return def && (this.filter === "all" || (this.filter === "done") === (q.done !== null)) ? [{ q, def }] : []; });
    if (this.sort === "name") return shown.sort((a, b) => a.def.name.localeCompare(b.def.name));
    if (this.sort === "progress") return shown.sort((a, b) => this.progress(b.q) - this.progress(a.q));
    return shown.sort((a, b) => rank[this.status(a.q)] - rank[this.status(b.q)] || (b.q.done ?? 0) - (a.q.done ?? 0));
  }

  current(): QuestRow | undefined {
    const l = this.list();
    return l.find((r) => r.q.id === this.selected) ?? l[0];
  }

  private blip(f = 500) { this.g.sfx.tone(f, 0.04, "square", 0.02); }

  private move(d: 1 | -1, wrap = true) {
    const l = this.list(), i = l.findIndex((r) => r.q.id === this.current()?.q.id);
    if (i < 0) return;
    const to = wrap ? (i + d + l.length) % l.length : Math.max(0, Math.min(l.length - 1, i + d));
    if (to !== i) { this.selected = l[to].q.id; this.blip(); }
  }
  private choose(id: string) { if (id !== this.selected) { this.selected = id; this.blip(); } }
  setFilter(f: (typeof QUEST_FILTERS)[number]) { if (f !== this.filter) { this.filter = f; this.scroll = 0; this.blip(560); } }
  private stepFilter(d: 1 | -1) { this.setFilter(QUEST_FILTERS[(QUEST_FILTERS.indexOf(this.filter) + d + QUEST_FILTERS.length) % QUEST_FILTERS.length]); }
  cycleSort() { this.sort = QUEST_SORTS[(QUEST_SORTS.indexOf(this.sort) + 1) % QUEST_SORTS.length]; this.blip(560); }

  /** The ABANDON button. It does nothing yet: what giving up a quest costs, and what becomes of the listing, is still to be decided. */
  abandon() {}

  update() {
    const g = this.g;
    if (nav(g, "arrowup", "w")) this.move(-1);
    if (nav(g, "arrowdown", "s")) this.move(1);
    if (nav(g, "arrowleft", "a")) this.stepFilter(-1);
    if (nav(g, "arrowright", "d")) this.stepFilter(1);
    if (g.hit("f", " ")) this.cycleSort();
  }

  /** `x, y` is the top left of the tab's content (310 px panel, 152 px of room below the bar). */
  render(spots: HotSpots, x: number, y: number, nextName: string, next: () => void) {
    this.renderList(spots, x, y);
    this.renderDetail(spots, x + 128, y);
    hintButtons(this.g.ctx, spots, "qhint", [["W/S", "CHOOSE"], ["A/D", "FILTER"], ["R", nextName, next]], x + 150, y + 143, UI.dim, "center", 296);
  }

  private renderList(spots: HotSpots, x: number, y: number) {
    const g = this.g, ctx = g.ctx;
    let cx = x;
    for (const f of QUEST_FILTERS) {
      const w = Math.ceil(labelW(FILTER_NAME[f], { case: "title" })) + 7;
      chip(ctx, spots, `filter:${f}`, cx, y, w, FILTER_NAME[f], this.filter === f, "#c87848", () => this.setFilter(f));
      cx += w + 3;
    }
    hintButtons(ctx, spots, "qsort", [["F", `SORT: ${this.sort.toUpperCase()}`, () => this.cycleSort()]], x, y + 14, UI.mid, "left", 120);

    const l = this.list(), cur = this.current()?.q.id, at = Math.max(0, l.findIndex((r) => r.q.id === cur));
    this.scroll = Math.max(0, Math.min(this.scroll, at, l.length - ROWS), at - ROWS + 1);
    const top = y + 24, w = 122;
    frame(ctx, x, top, w, ROWS * ROW_H + 2, "#0e0c10", "#26222c", "#34303c");
    spots.add("qlist", { x, y: top, w, h: ROWS * ROW_H + 2 }, { wheel: (d) => this.move(d, false), glow: false });
    l.slice(this.scroll, this.scroll + ROWS).forEach(({ q, def }, i) => {
      const ry = top + 1 + i * ROW_H, sel = q.id === cur, s = this.status(q);
      if (sel) {
        ctx.fillStyle = selEdge(g.t); ctx.fillRect(x + 2, ry, w - 4, ROW_H);
        ctx.fillStyle = "#2a2230"; ctx.fillRect(x + 3, ry + 1, w - 6, ROW_H - 2);
      }
      drawMap(ctx, MARKS[s], x + 6, ry + 3, STATUS_COL[s]);
      label(ctx, clipLabel(def.name, w - 26, { case: "title" }), x + 17, ry + 4, sel ? UI.title : s === "done" ? UI.dim : UI.text, "left", { case: "raw" });
      spots.add(`quest:${q.id}`, { x: x + 2, y: ry, w: w - 4, h: ROW_H }, { click: () => this.choose(q.id), wheel: (d) => this.move(d, false) });
    });
    if (l.length > ROWS) {
      // where the rows shown sit among all of them
      const h = ROWS * ROW_H, th = Math.round((h * ROWS) / l.length);
      ctx.fillStyle = "#26222c"; ctx.fillRect(x + w, top + 1, 2, h);
      ctx.fillStyle = "#6a6372"; ctx.fillRect(x + w, top + 1 + Math.round(((h - th) * this.scroll) / (l.length - ROWS)), 2, th);
    }
    if (!l.length) label(ctx, "Nothing here.", x + w / 2, top + 20, UI.dim, "center", { case: "raw" });
  }

  private renderDetail(spots: HotSpots, x: number, y: number) {
    const g = this.g, ctx = g.ctx, row = this.current();
    const w = 170, h = 130, tx = x + 7, room = w - 14;
    frame(ctx, x, y, w, h, "#0e0c10", "#2a2630", "#3a3540");
    if (!row) {
      if (!g.world.quests.length) flow(NOTHING, room, 6).forEach((l, i) => label(ctx, l, x + w / 2, y + 42 + i * 7, UI.mid, "center", { case: "raw" }));
      return;
    }
    const { q, def } = row, s = this.status(q);
    label(ctx, clipLabel(def.name, room, { case: "title", bold: true }), tx, y + 6, UI.title, "left", { case: "raw", bold: true });
    drawMap(ctx, MARKS[s], tx, y + 14, STATUS_COL[s]);
    label(ctx, STATUS_TEXT[s], tx + 10, y + 15, STATUS_COL[s]);
    label(ctx, goalWords(def.goals[0]).label, x + w - 7, y + 15, UI.dim, "right", { case: "title" });
    ctx.fillStyle = "#26222c"; ctx.fillRect(tx, y + 24, room, 1);
    flow([def.desc], room, 4).forEach((l, i) => label(ctx, l, tx, y + 28 + i * 7, "#b8ac90", "left", { case: "raw" }));

    label(ctx, "Requirements", tx, y + 58, UI.gold, "left", { case: "raw" });
    def.goals.slice(0, 3).forEach((goal, i) => {
      const ry = y + 67 + i * 8, p = goalProgress(g.world, g.pl, q, i);
      ctx.fillStyle = p.met ? "#3a6a42" : "#3a3540"; ctx.fillRect(tx, ry, 5, 5);
      ctx.fillStyle = p.met ? "#9af0a8" : "#100e12"; ctx.fillRect(tx + 1, ry + 1, 3, 3);
      label(ctx, clipLabel(goalWords(goal).ask(goal), room - 40), tx + 9, ry, p.met ? UI.ok : UI.text);
      if (s !== "done") label(ctx, `${p.have}/${p.need}`, x + w - 7, ry, p.met ? UI.ok : UI.mid, "right");
    });

    label(ctx, "Rewards", tx, y + 91, UI.gold, "left", { case: "raw" });
    let rx = tx;
    for (const c of inCoins(def.reward.coins)) { drawCoin(ctx, rx, y + 101, c.id); label(ctx, String(c.n), rx + 8, y + 102, UI.text); rx += 8 + Math.ceil(labelW(String(c.n))) + 5; }
    for (const it of (def.reward.items ?? []).slice(0, 2)) {
      frame(ctx, rx, y + 95, 18, 18, "#17141b", "#6a5634", "#a88a4c");
      ctx.drawImage(itemIcon(it.item).a, rx + 1, y + 96);
      if (it.n > 1) label(ctx, `x${it.n}`, rx + 21, y + 102, UI.text, "left", { case: "raw" });
      rx += it.n > 1 ? 36 : 22;
    }
    if (!def.reward.items?.length) label(ctx, payText(def.reward), rx + 4, y + 102, UI.dim);

    if (s === "done") return;
    label(ctx, "Guild clerk, Westwake", tx, y + h - 10, UI.dim, "left", { case: "raw" });
    const bw = 44;
    chip(ctx, spots, "quest:abandon", x + w - bw - 6, y + h - 13, bw, "ABANDON", false, "#c9a040", () => this.abandon());
  }
}
