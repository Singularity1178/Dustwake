// The golem menu's QUESTS tab: a filterable, sortable list at the left and the chosen quest's pages at the right.
// A PLACEHOLDER: the quests are content/quests.ts, and accepting or abandoning one is remembered by this menu only,
// until the game is reloaded or a new one starts. Presentation only: nothing here changes the world.
import { type UiHost, type HintButton, UI, frame, nav, selEdge, hintButtons } from "./kit";
import { label, labelW, clipLabel, flow } from "./text";
import type { HotSpots } from "./spots";
import { chip, drawMap } from "./hubTabs";
import { QUESTS, type QuestDef, type QuestNeed } from "../content/quests";
import { itemIcon } from "../art/items";
import { countItem } from "../sim/inventory";
import { hasFlag } from "../world/world";

export type QuestStatus = "active" | "open" | "done";
export const QUEST_FILTERS = ["all", "active", "open", "done"] as const;
export const QUEST_SORTS = ["status", "name", "progress"] as const;

const FILTER_NAME = { all: "ALL", active: "ACTIVE", open: "OPEN", done: "DONE" } as const;
const STATUS_TEXT = { active: "ACCEPTED", open: "NOT ACCEPTED", done: "COMPLETED" } as const;
const STATUS_COL = { active: "#f0b050", open: "#8a8392", done: "#7ae08a" } as const;
const MARKS = {
  active: ["..##...", "..##...", "..##...", "..##...", ".......", "..##...", "..##..."],
  open: ["..###..", ".#...#.", "#.....#", "#.....#", "#.....#", ".#...#.", "..###.."],
  done: [".......", "......#", ".....##", "#...##.", "##.##..", ".###...", "..#...."],
};
const ROWS = 8, ROW_H = 13;

export class QuestLog {
  filter: (typeof QUEST_FILTERS)[number] = "all";
  sort: (typeof QUEST_SORTS)[number] = "status";
  /** The chosen quest; if the filter hides it, the first one shown stands in. */
  selected = QUESTS[0].id;
  private scroll = 0;
  /** What was accepted or abandoned in this menu since the game began. */
  private taken = new Map<string, boolean>();

  constructor(private g: UiHost) {}

  reset() { this.filter = "all"; this.sort = "status"; this.selected = QUESTS[0].id; this.scroll = 0; this.taken.clear(); }

  status(q: QuestDef): QuestStatus {
    if (q.doneWhen && hasFlag(this.g.world, q.doneWhen)) return "done";
    return (this.taken.get(q.id) ?? !!q.accepted) ? "active" : "open";
  }

  private met(n: QuestNeed): number {
    if (n.item) return Math.min(1, countItem(this.g.pl, n.item) / (n.n ?? 1));
    return n.flag && hasFlag(this.g.world, n.flag) ? 1 : 0;
  }
  private progress(q: QuestDef) { return q.needs.reduce((s, n) => s + this.met(n), 0) / Math.max(1, q.needs.length); }

  /** The quests shown, in the order shown. */
  list(): QuestDef[] {
    const rank = { active: 0, open: 1, done: 2 };
    const shown = QUESTS.filter((q) => this.filter === "all" || this.status(q) === this.filter);
    if (this.sort === "name") return shown.sort((a, b) => a.name.localeCompare(b.name));
    if (this.sort === "progress") return shown.sort((a, b) => this.progress(b) - this.progress(a));
    return shown.sort((a, b) => rank[this.status(a)] - rank[this.status(b)]);
  }

  current(): QuestDef | undefined {
    const l = this.list();
    return l.find((q) => q.id === this.selected) ?? l[0];
  }

  private blip(f = 500) { this.g.sfx.tone(f, 0.04, "square", 0.02); }

  private move(d: 1 | -1, wrap = true) {
    const l = this.list(), q = this.current();
    if (!q) return;
    const i = l.indexOf(q), to = wrap ? (i + d + l.length) % l.length : Math.max(0, Math.min(l.length - 1, i + d));
    if (to !== i) { this.selected = l[to].id; this.blip(); }
  }
  private choose(id: string) { if (id !== this.selected) { this.selected = id; this.blip(); } }
  setFilter(f: (typeof QUEST_FILTERS)[number]) { if (f !== this.filter) { this.filter = f; this.scroll = 0; this.blip(560); } }
  private stepFilter(d: 1 | -1) { this.setFilter(QUEST_FILTERS[(QUEST_FILTERS.indexOf(this.filter) + d + QUEST_FILTERS.length) % QUEST_FILTERS.length]); }
  cycleSort() { this.sort = QUEST_SORTS[(QUEST_SORTS.indexOf(this.sort) + 1) % QUEST_SORTS.length]; this.blip(560); }

  /** Accept an open quest, or give up an accepted one. */
  toggle() {
    const q = this.current();
    if (!q) return;
    const s = this.status(q);
    if (s === "done") { this.g.sfx.tone(180, 0.1, "square", 0.04); return; }
    // keep it chosen even as the filter or the order moves it
    this.selected = q.id;
    this.taken.set(q.id, s === "open");
    this.g.sfx.tone(s === "open" ? 520 : 300, 0.08, "triangle", 0.05);
  }

  update() {
    const g = this.g;
    if (nav(g, "arrowup", "w")) this.move(-1);
    if (nav(g, "arrowdown", "s")) this.move(1);
    if (nav(g, "arrowleft", "a")) this.stepFilter(-1);
    if (nav(g, "arrowright", "d")) this.stepFilter(1);
    if (g.hit("f", " ")) this.cycleSort();
    if (g.hit("e", "enter")) this.toggle();
  }

  /** `x, y` is the top left of the tab's content (310 px panel, 152 px of room below the bar). */
  render(spots: HotSpots, x: number, y: number, nextName: string, next: () => void) {
    this.renderList(spots, x, y);
    this.renderDetail(spots, x + 128, y);
    const q = this.current(), s = q && this.status(q);
    const act: HintButton[] = s === "open" || s === "active" ? [["E", s === "open" ? "ACCEPT" : "ABANDON", () => this.toggle()]] : [];
    hintButtons(this.g.ctx, spots, "qhint", [["W/S", "CHOOSE"], ["A/D", "FILTER"], ...act, ["R", nextName, next]], x + 150, y + 143, UI.dim, "center", 296);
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

    const l = this.list(), cur = this.current(), at = cur ? l.indexOf(cur) : 0;
    this.scroll = Math.max(0, Math.min(this.scroll, at, l.length - ROWS), at - ROWS + 1);
    const top = y + 24, w = 122;
    frame(ctx, x, top, w, ROWS * ROW_H + 2, "#0e0c10", "#26222c", "#34303c");
    spots.add("qlist", { x, y: top, w, h: ROWS * ROW_H + 2 }, { wheel: (d) => this.move(d, false), glow: false });
    l.slice(this.scroll, this.scroll + ROWS).forEach((q, i) => {
      const ry = top + 1 + i * ROW_H, sel = q === cur, s = this.status(q);
      if (sel) {
        ctx.fillStyle = selEdge(g.t); ctx.fillRect(x + 2, ry, w - 4, ROW_H);
        ctx.fillStyle = "#2a2230"; ctx.fillRect(x + 3, ry + 1, w - 6, ROW_H - 2);
      }
      drawMap(ctx, MARKS[s], x + 6, ry + 3, STATUS_COL[s]);
      label(ctx, clipLabel(q.name, w - 26, { case: "title" }), x + 17, ry + 4, sel ? UI.title : s === "done" ? UI.dim : UI.text, "left", { case: "raw" });
      const use = () => this.choose(q.id);
      spots.add(`quest:${q.id}`, { x: x + 2, y: ry, w: w - 4, h: ROW_H }, { click: use, double: () => { use(); this.toggle(); }, wheel: (d) => this.move(d, false) });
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
    const g = this.g, ctx = g.ctx, q = this.current();
    const w = 170, h = 130;
    frame(ctx, x, y, w, h, "#0e0c10", "#2a2630", "#3a3540");
    if (!q) return;
    const s = this.status(q), tx = x + 7, room = w - 14;
    label(ctx, clipLabel(q.name, room, { case: "title", bold: true }), tx, y + 6, UI.title, "left", { case: "raw", bold: true });
    drawMap(ctx, MARKS[s], tx, y + 14, STATUS_COL[s]);
    label(ctx, STATUS_TEXT[s], tx + 10, y + 15, STATUS_COL[s]);
    label(ctx, clipLabel(q.giver, 70, { case: "title" }), x + w - 7, y + 15, UI.dim, "right", { case: "raw" });
    ctx.fillStyle = "#26222c"; ctx.fillRect(tx, y + 24, room, 1);
    flow(q.desc, room, 4).forEach((l, i) => label(ctx, l, tx, y + 28 + i * 7, "#b8ac90", "left", { case: "raw" }));

    label(ctx, "Requirements", tx, y + 58, UI.gold, "left", { case: "raw" });
    q.needs.slice(0, 3).forEach((n, i) => {
      const ry = y + 67 + i * 8, ok = s === "done" || this.met(n) >= 1;
      ctx.fillStyle = ok ? "#3a6a42" : "#3a3540"; ctx.fillRect(tx, ry, 5, 5);
      ctx.fillStyle = ok ? "#9af0a8" : "#100e12"; ctx.fillRect(tx + 1, ry + 1, 3, 3);
      label(ctx, clipLabel(n.text, room - 40), tx + 9, ry, ok ? UI.ok : UI.text);
      if (n.item && s !== "done") label(ctx, `${Math.min(countItem(g.pl, n.item), n.n ?? 1)}/${n.n ?? 1}`, x + w - 7, ry, ok ? UI.ok : UI.mid, "right");
    });

    label(ctx, "Rewards", tx, y + 91, UI.gold, "left", { case: "raw" });
    let rx = tx;
    for (const r of q.rewards.slice(0, 2)) {
      if (r.item) {
        frame(ctx, rx, y + 99, 18, 18, "#17141b", "#6a5634", "#a88a4c");
        ctx.drawImage(itemIcon(r.item).a, rx + 1, y + 100);
      } else {
        ctx.fillStyle = UI.gold;
        for (let j = 0; j < 5; j++) { const half = 2 - Math.abs(2 - j); ctx.fillRect(rx + 2 - half, y + 106 + j, half * 2 + 1, 1); }
      }
      const off = r.item ? 22 : 8, text = clipLabel(r.text, 72 - off);
      label(ctx, text, rx + off, y + 106, UI.text, "left", { case: "raw" });
      rx += off + Math.ceil(labelW(text, { case: "raw" })) + 8;
    }

    if (s !== "done") {
      const name = s === "open" ? "ACCEPT" : "ABANDON", bw = 44;
      chip(ctx, spots, "quest:act", x + w - bw - 6, y + h - 13, bw, name, s === "open", "#c9a040", () => this.toggle());
    }
  }
}
