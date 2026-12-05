// Work priority lists: named sets of numbers, one per work type (content/work.ts), that Auto-Work goes by. Like zones
// they belong to the world and are known by name; any worker can be told to use any of them. Pure data (no DOM):
// what a list is, how to look one up, and how they are saved. Everything that changes them is in sim/workLists.ts.
import { DEFAULT_PRIORITIES, DEFAULT_WORK_LIST, PRIORITY_MAX } from "../content/work";

export const WORK_NAME_MAX = 16;

export interface WorkList {
  /** Never reused, even after the list is deleted. */
  id: number;
  name: string;
  /** Work type id -> 1..PRIORITY_MAX (higher goes first). No entry: that work is not done. */
  priorities: Record<string, number>;
}

/** A world's lists (World.work). Saved (v26). */
export interface WorkLists {
  /** Oldest first. Never empty. */
  lists: WorkList[];
  nextId: number;
}

export const newWorkLists = (): WorkLists => ({ lists: [{ id: 1, name: DEFAULT_WORK_LIST, priorities: { ...DEFAULT_PRIORITIES } }], nextId: 2 });

export const workListWithId = (w: WorkLists, id: unknown): WorkList | undefined => w.lists.find((l) => l.id === id);
/** The list `id` names, or the first when it names none (it was deleted). */
export const workListOr = (w: WorkLists, id: unknown): WorkList => workListWithId(w, id) ?? w.lists[0];
/** A list's number for a work type; 0: blank. */
export const priorityOf = (l: WorkList, type: string): number => l.priorities[type] ?? 0;

export type WorkListsSave = WorkLists;
const copy = (l: WorkList): WorkList => ({ id: l.id, name: l.name, priorities: { ...l.priorities } });
export const workListsToJson = (w: WorkLists): WorkListsSave => ({ lists: w.lists.map(copy), nextId: w.nextId });

export function workListsFromJson(s: WorkListsSave | undefined): WorkLists {
  if (!s?.lists?.length) return newWorkLists();
  // (numbers out of range are dropped; a work type this version doesn't know keeps its number)
  const lists = s.lists.map((l) => ({
    id: l.id, name: l.name,
    priorities: Object.fromEntries(Object.entries(l.priorities ?? {}).filter(([, n]) => Number.isInteger(n) && n >= 1 && n <= PRIORITY_MAX)),
  }));
  return { lists, nextId: Math.max(s.nextId ?? 1, ...lists.map((l) => l.id + 1)) };
}
