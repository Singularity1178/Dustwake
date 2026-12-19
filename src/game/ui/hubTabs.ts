// The golem menu's tab bar (screens/pack.ts draws it): INVENTORY, CORE, QUESTS and SKILLS, each with a small mark,
// and at the right the golem's health and energy (the HUD is put away while the menu is up, so they are read here).
// Presentation only.
import { frame, UI } from "./kit";
import { label, labelW } from "./text";
import { drawBolt, ENERGY_UI } from "./energyIcon";
import type { HotSpots } from "./spots";

/** A menu that opens. SKILLS is on the bar too but has no menu behind it yet. */
export type HubTab = "gear" | "core" | "quests";

const BAG = ["..###..", ".#...#.", "#######", "#######", "###.###", "#######", ".#####."];
const SCROLL = ["######.", "#....#.", "#.##.#.", "#....#.", "#.##.#.", "#....#.", "######."];
const STAR = ["...#...", "...#...", "##.#.##", ".#####.", "..###..", ".##.##.", ".#...#."];
const BOLT = null; // the energy bolt is its own mark (ui/energyIcon.ts)

export const HUB_TABS: readonly { id: HubTab | "skills"; name: string; icon: string[] | null; accent: string }[] = [
  { id: "gear", name: "INVENTORY", icon: BAG, accent: "#c9a040" },
  { id: "core", name: "CORE", icon: BOLT, accent: ENERGY_UI.fill },
  { id: "quests", name: "QUESTS", icon: SCROLL, accent: "#c87848" },
  { id: "skills", name: "SKILLS", icon: STAR, accent: "#9070c0" },
];
/** The tabs `R` steps through. */
export const OPEN_TABS: readonly HubTab[] = ["gear", "core", "quests"];
export const nextTab = (t: HubTab): HubTab => OPEN_TABS[(OPEN_TABS.indexOf(t) + 1) % OPEN_TABS.length];
export const tabName = (t: HubTab) => HUB_TABS.find((x) => x.id === t)!.name;

export function drawMap(ctx: CanvasRenderingContext2D, map: readonly string[], x: number, y: number, col: string) {
  ctx.fillStyle = col;
  map.forEach((row, j) => { for (let i = 0; i < row.length; i++) if (row[i] === "#") ctx.fillRect(x + i, y + j, 1, 1); });
}

/** The bar across the top of the panel: from `x` to `x + w`, 12 px tall at `y`. */
export function drawTabBar(ctx: CanvasRenderingContext2D, spots: HotSpots, x: number, y: number, w: number, active: HubTab, pick: (t: HubTab) => void, inert: () => void) {
  ctx.fillStyle = "#0e0c10"; ctx.fillRect(x + 2, y, w - 4, 12);
  ctx.fillStyle = "#3a3540"; ctx.fillRect(x + 2, y + 12, w - 4, 1);
  let tx = x + 4;
  for (const t of HUB_TABS) {
    const on = t.id === active, shut = t.id === "skills";
    const tw = Math.ceil(labelW(t.name, { case: "title", bold: true })) + 18;
    if (on) {
      // the open tab is one surface with the menu below it
      ctx.fillStyle = "#4e4856"; ctx.fillRect(tx, y, tw, 13);
      ctx.fillStyle = "#141117"; ctx.fillRect(tx + 1, y + 1, tw - 2, 12);
      ctx.fillStyle = t.accent; ctx.fillRect(tx + 1, y + 1, tw - 2, 1);
    }
    const mark = on ? t.accent : shut ? "#37323e" : "#6a6372";
    if (t.icon) drawMap(ctx, t.icon, tx + 5, y + 3, mark);
    else drawBolt(ctx, tx + 6, y + 3, mark);
    label(ctx, t.name, tx + 14, y + 4, on ? UI.title : shut ? "#4a4552" : UI.mid, "left", { case: "title", bold: true });
    spots.add(`tab:${t.id}`, { x: tx, y, w: tw, h: 12 }, { click: t.id === "skills" ? inert : () => pick(t.id as HubTab), glow: !shut });
    tx += tw + 2;
  }
}

/** Health and energy, right-aligned so they end at `right`. Returns where they start. */
export function drawVitals(ctx: CanvasRenderingContext2D, right: number, y: number, hp: number, low: boolean, mana: number | null): number {
  let x = right;
  if (mana !== null) {
    const manaText = String(Math.floor(mana)); // same rounding as manaShown (sim/energy.ts)
    label(ctx, manaText, x, y + 1, ENERGY_UI.text, "right");
    x -= Math.ceil(labelW(manaText)) + 7;
    drawBolt(ctx, x, y, ENERGY_UI.fill);
    x -= 5;
  }
  // whole numbers only, rounded up like the HUD's health bar (view/healthBar.ts): a living golem never reads 0
  const hpText = String(Math.ceil(hp));
  label(ctx, hpText, x, y + 1, low ? UI.bad : UI.text, "right");
  x -= Math.ceil(labelW(hpText)) + 9;
  // the health bar's own emblem: the core, a small amber diamond
  const c = low ? "#c03a2a" : "#ff9a30";
  ctx.fillStyle = c;
  for (let j = 0; j < 7; j++) { const half = 3 - Math.abs(3 - j); ctx.fillRect(x + 3 - half, y + j, half * 2 + 1, 1); }
  ctx.fillStyle = "#fff0c0"; ctx.fillRect(x + 2, y + 2, 2, 2);
  return x;
}

/** A small framed button with a centred label (filter chips, the quest's accept button). */
export function chip(ctx: CanvasRenderingContext2D, spots: HotSpots, id: string, x: number, y: number, w: number, text: string, on: boolean, accent: string, act: () => void) {
  frame(ctx, x, y, w, 10, on ? "#2a2230" : "#100e12", on ? accent : "#2a2630", on ? "#e8d8a8" : "#3a3540");
  label(ctx, text, x + w / 2, y + 3, on ? UI.title : UI.mid, "center", { case: "title" });
  spots.add(id, { x, y, w, h: 10 }, { click: act });
}
