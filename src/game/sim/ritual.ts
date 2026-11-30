// Translocation-circle puzzle rules (tutorial).
import { ITEMS, glyphItem, type ItemId } from "../content/items";
import { socketPositions } from "../content/ritual";
import { RUNE_NODES } from "../content/runes";
import { FLAGS } from "../content/flags";
import { CORE_SLOT, type Task } from "../content/tasks";
import { clearFlag, emit, hasFlag, setFlag, type Actor, type World } from "../world/world";
import type { Area } from "../world/area";
import { beginTask, faceTo } from "./tasks";
import { removeItems } from "./inventory";

export function checkRune(w: World, area: Area) {
  const r = area.ritual;
  if (!r) return;
  if (r.sockets.some((s) => s < 0) || !r.core || !r.carved) return;
  const ok = r.sockets.every((s, i) => s === r.solution[i]);
  if (ok) {
    area.updateRitual({ active: true, actT: 0, wrong: r.wrong.map(() => false) });
    // The circle is this area's node in the rune network: lighting it activates the node.
    setFlag(w, RUNE_NODES.dungeon.flag);
    emit(w, { t: "runeActivated" });
  } else {
    area.updateRitual({ wrong: r.sockets.map((s, i) => s !== r.solution[i]) });
    emit(w, { t: "runeFizzled" });
  }
}

export function deactivate(w: World, area: Area) {
  const r = area.ritual;
  if (!r) return;
  area.updateRitual({ active: false, actT: 0 });
  clearFlag(w, RUNE_NODES.dungeon.flag);
  emit(w, { t: "runeDeactivated" });
}

/**
 * Is the aether core home in the socket at the middle of the circle (not floating over it)? It goes in as the first
 * jump opens and never comes out. (A world that crossed before there was a socket to sit in counts too.)
 */
export const coreSeated = (w: World, area: Area) => !!area.ritual?.core && (!!area.ritual.seated || hasFlag(w, FLAGS.tutorialDone));

/** Where the golem stands while the core goes in: where it was, pushed straight out from the middle if it was too near (south, if it was dead on it). */
export function slotStand(c: { x: number; y: number }, from: { x: number; y: number }) {
  const dx = from.x - c.x, dy = from.y - c.y, d = Math.hypot(dx, dy), R = CORE_SLOT.standR;
  if (d >= R) return { x: from.x, y: from.y };
  return d < 4 ? { x: c.x, y: c.y + R } : { x: c.x + (dx / d) * R, y: c.y + (dy / d) * R };
}

/** Is the golem on its feet and moving at this point of the opening (for its walk cycle)? */
export function slotWalking(c: { x: number; y: number }, task: Task): boolean {
  const S = CORE_SLOT, from = task.from;
  if (!task.lead || !from) return false;
  if (task.t >= S.walk && task.t < S.arrive) return true;
  const stand = slotStand(c, from);
  return task.t < S.back && Math.hypot(stand.x - from.x, stand.y - from.y) > 2;
}

/**
 * One step of the first jump's opening (content/tasks.ts: CORE_SLOT): the golem stands off the middle and watches the
 * core go into the socket, then steps up onto it, which is where every traveller leaves from and arrives.
 */
export function stepCoreSlot(w: World, a: Actor, area: Area, task: Task, dt: number) {
  const r = area.ritual;
  if (!r || task.target?.propId !== RUNE_NODES.dungeon.prop) return;
  const S = CORE_SLOT, c = area.ritualPos, t = Math.min(task.t, S.lead);
  const from = (task.from ??= { x: a.x, y: a.y });
  const stand = slotStand(c, from), base = { x: c.x + RUNE_NODES.dungeon.arrive.dx, y: c.y + RUNE_NODES.dungeon.arrive.dy };
  const ease = (x: number) => { x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); };
  const [p, q, k] = t < S.walk ? [from, stand, ease(t / S.back)] : [stand, base, ease((t - S.walk) / (S.arrive - S.walk))];
  a.x = p.x + (q.x - p.x) * k;
  a.y = p.y + (q.y - p.y) * k;
  a.vx = 0; a.vy = 0;
  if (t < S.arrive) faceTo(a, c.x, c.y);
  else a.facing = "down";
  // a footfall every third of a second on the way up
  const stride = (at: number) => Math.floor((Math.min(at, S.arrive) - S.walk) / 0.34);
  if (task.t >= S.walk && task.t - dt < S.arrive && stride(task.t) > stride(task.t - dt)) emit(w, { t: "step", actor: a.id, heavy: stride(task.t) % 2 === 0 });
  if (!r.core) return;
  if (task.t >= S.lift && task.t - dt < S.lift && !r.seated) emit(w, { t: "coreStirred", x: c.x, y: c.y });
  if (task.t >= S.seat && !r.seated) {
    area.updateRitual({ seated: true });
    emit(w, { t: "coreSeated", x: c.x, y: c.y });
  }
}

/** Command from the glyph picker: seat a glyph immediately, then a short reach checks the circle. */
export function placeGlyph(w: World, actor: Actor, area: Area, socket: number, glyph: number) {
  const r = area.ritual;
  if (!r) return;
  const id: ItemId = glyphItem(glyph);
  if (ITEMS[id].glyph === undefined) return;
  if (!removeItems(actor, id, 1)) return;
  const sockets = [...r.sockets], wrong = [...r.wrong];
  sockets[socket] = glyph; wrong[socket] = false;
  area.updateRitual({ sockets, wrong });
  emit(w, { t: "glyphPlaced", socket });
  const s = socketPositions(area.ritualPos)[socket];
  faceTo(actor, s.x, s.y);
  beginTask(actor, { kind: "reach", dur: 0.45, effect: { op: "checkRune" } });
}
