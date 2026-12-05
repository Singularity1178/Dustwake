// Everything that changes the work priority lists (world/workLists.ts). Pure sim.
import { PRIORITY_MAX } from "../content/work";
import { WORK_NAME_MAX, priorityOf, workListWithId, type WorkList } from "../world/workLists";
import type { World } from "../world/world";

/** A name no list has yet: "Priority 2", "Priority 3"... */
function freshName(w: World): string {
  for (let n = w.work.lists.length + 1; ; n++) {
    const name = `Priority ${n}`;
    if (!w.work.lists.some((l) => l.name.toLowerCase() === name.toLowerCase())) return name;
  }
}

/** A new list, every work type blank. */
export function addWorkList(w: World): WorkList {
  const list: WorkList = { id: w.work.nextId++, name: freshName(w), priorities: {} };
  w.work.lists.push(list);
  return list;
}

/**
 * Delete a list. The last one stays (Auto-Work always has a list to go by). Workers that were on it move to the first
 * of those left.
 */
export function deleteWorkList(w: World, id: number): boolean {
  if (w.work.lists.length < 2 || !workListWithId(w.work, id)) return false;
  w.work.lists = w.work.lists.filter((l) => l.id !== id);
  const to = w.work.lists[0].id;
  for (const a of w.actors) if (a.job?.kind === "autoWork" && a.job.args.list === id) a.job.args.list = to;
  return true;
}

/** Give a list another name. An empty one is refused: the old name stays. */
export function renameWorkList(w: World, id: number, name: string): boolean {
  const list = workListWithId(w.work, id), clean = name.replace(/\s+/g, " ").trim().slice(0, WORK_NAME_MAX).trim();
  if (!list || !clean) return false;
  list.name = clean;
  return true;
}

/** Set one number; 0 (or anything below 1) blanks it. */
export function setPriority(w: World, id: number, type: string, n: number): boolean {
  const list = workListWithId(w.work, id);
  if (!list) return false;
  const v = Math.max(0, Math.min(PRIORITY_MAX, Math.round(n)));
  if (v) list.priorities[type] = v; else delete list.priorities[type];
  return true;
}

/**
 * Step a number up (`d` > 0) or down through blank, 1 .. 9. `wrap`: past either end comes round to the other (the
 * clicks); without it the end holds (the wheel). Returns whether it changed.
 */
export function stepPriority(w: World, id: number, type: string, d: number, wrap: boolean): boolean {
  const list = workListWithId(w.work, id);
  if (!list) return false;
  const before = priorityOf(list, type), span = PRIORITY_MAX + 1;
  const next = wrap ? (((before + d) % span) + span) % span : Math.max(0, Math.min(PRIORITY_MAX, before + d));
  setPriority(w, id, type, next);
  return next !== before;
}
