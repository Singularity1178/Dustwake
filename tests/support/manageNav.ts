// Moving about the management screen with its own keys, for the tests that drive
// it: the main view is a grid of buttons (W / S by row, A / D along it), every
// other view a column.
import assert from "node:assert/strict";
import { MAIN_GRID, type ManageUi } from "../../src/game/screens/manage";
import type { ScreenHost } from "./screenHost";

/** Move the cursor to row `i` of the current view, or of the open list. */
export function gotoRow(sh: ScreenHost, ui: ManageUi, i: number) {
  const at = () => (ui.picker ? ui.picker.at : ui.row);
  const main = !ui.picker && ui.view === "main";
  const line = (n: number) => (main ? MAIN_GRID.findIndex((r) => r.includes(n)) : n);
  for (let n = 0; n < 200 && line(at()) !== line(i); n++) sh.press(line(i) > line(at()) ? "s" : "w");
  for (let n = 0; main && n < 4 && at() !== i; n++) sh.press(i > at() ? "d" : "a");
  assert.equal(at(), i, `the cursor reached row ${i}`);
}

/** Move to the row starting `label`. */
export function goto(sh: ScreenHost, ui: ManageUi, label: string) {
  const i = ui.menu.findIndex((r) => r.label.startsWith(label));
  assert.ok(i >= 0, `no row "${label}" in ${ui.menu.map((r) => r.label).join(" | ")}`);
  gotoRow(sh, ui, i);
}
/** E on the row starting `label`. */
export const choose = (sh: ScreenHost, ui: ManageUi, label: string) => { goto(sh, ui, label); sh.press("e"); };

/** In the open list, E on the entry called `label`. */
export function pick(sh: ScreenHost, ui: ManageUi, label: string) {
  assert.ok(ui.picker, "a list is open");
  const i = ui.picker.items.findIndex((x) => x.label === label);
  assert.ok(i >= 0, `no entry "${label}" in ${ui.picker.items.map((x) => x.label).join(" | ")}`);
  gotoRow(sh, ui, i);
  sh.press("e");
}
/** From the main view: MODIFY, the slot called `slot`, and `entry` of its list. */
export function modify(sh: ScreenHost, ui: ManageUi, slot: string, entry: string) {
  if (ui.view === "main") choose(sh, ui, "MODIFY");
  choose(sh, ui, slot);
  pick(sh, ui, entry);
}
