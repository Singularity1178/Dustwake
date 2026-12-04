// Moving about the management screen with its own keys, for the tests that drive
// it: the main view is a grid of buttons (W / S by row, A / D along it), every
// other view a column.
import assert from "node:assert/strict";
import { MAIN_GRID, type ManageUi } from "../../src/game/screens/manage";
import type { ScreenHost } from "./screenHost";
import { gridLayout } from "../../src/game/screens/transfer";
import { capacity } from "../../src/game/sim/inventory";
import type { EquipSlotId } from "../../src/game/sim/equipment";
import type { ItemId } from "../../src/game/content/items";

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
/** From the main view: MODIFY. */
export function openModify(sh: ScreenHost, ui: ManageUi) {
  if (ui.view === "main") choose(sh, ui, "MODIFY");
  assert.equal(ui.view, "modify");
}
/** On MODIFY, walk the cursor to the equipment slot `id` with the movement keys. */
export function gotoSlot(sh: ScreenHost, ui: ManageUi, id: EquipSlotId) {
  openModify(sh, ui);
  const m = ui.equip;
  // off the pack's last column, onto the slots
  for (let n = 0; n < 12 && !m.slot; n++) sh.press("d");
  for (let n = 0; n < 12 && m.slot !== id; n++) {
    const to = m.rect(id), at = m.rect(m.slot!);
    sh.press(to.y < at.y ? "w" : to.y > at.y ? "s" : to.x < at.x ? "a" : "d");
  }
  assert.equal(m.slot, id, `the cursor reached slot ${id}`);
}
/** On MODIFY, E on the first `item` in your pack. */
export function equipFrom(sh: ScreenHost, ui: ManageUi, item: ItemId) {
  openModify(sh, ui);
  const m = ui.equip;
  const i = (sh.host.pl.inventory as ({ item: ItemId } | null)[]).findIndex((s) => s?.item === item);
  assert.ok(i >= 0, `no ${item} in the pack`);
  // a view just opened puts its cursor on the first slot when it is first drawn
  sh.draw();
  // from the slots, over into the pack; then along it to the item
  for (let n = 0; n < 6 && m.slot; n++) sh.press("a");
  assert.equal(m.slot, null, "the cursor crossed into the pack");
  // by row, then along it (D off a row's end would cross back to the slots)
  const cols = gridLayout(capacity(sh.host.world, sh.host.pl), "pack").cols, row = (n: number) => Math.floor(n / cols);
  for (let n = 0; n < 12 && row(m.cursor) !== row(i); n++) sh.press(row(i) > row(m.cursor) ? "s" : "w");
  for (let n = 0; n < 12 && m.cursor !== i; n++) sh.press(i > m.cursor ? "d" : "a");
  assert.equal(m.cursor, i);
  sh.press("e");
}
/** On MODIFY, E on the filled slot `id`: take off what is in it. */
export function takeOff(sh: ScreenHost, ui: ManageUi, id: EquipSlotId) {
  gotoSlot(sh, ui, id);
  sh.press("e");
}
