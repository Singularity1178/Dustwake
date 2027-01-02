// Interactables are *derived* from area state (props, loose items, tiles,
// ritual) and cached on the area's revision, so no call site has to remember
// to rebuild them after changing the world.
import { folkPresent, isFolk } from "./folk";
import { liftOf } from "./riding";
import { isHostile } from "./tribes";
import { KEEPER_REACH, isKeeper, keeperPresent } from "./shops";
import { LOOT_REACH } from "../content/corpses";
import { TS, TILE_INTERACT } from "../content/tiles";
import { propDef, heartOf, propReach } from "../content/props";
import { mountFront } from "../content/facing";
import { isBroken } from "../content/durability";
import { HARVEST } from "../content/harvest";
import { runeAt } from "../content/runes";
import { RULES, type Rule } from "../content/interactions";
import { RITUAL_SPOTS } from "../content/ritual";
import type { Target } from "../content/tasks";
import { emit, hasFlag, type Actor, type World } from "../world/world";
import { FLAGS } from "../content/flags";
import { npcDef } from "../content/npcs";
import { meets } from "./requirements";
import type { Area, PropInst } from "../world/area";
import { walledOff } from "./senses";
import { isBlueprint, planOf } from "../content/build";
import { condemned } from "./build";
import { constructSpec, needText, unitsCarried, workReach } from "./construct";
import { beginTask, enqueueTask, faceTo } from "./tasks";
import { actorDef, capable } from "../content/actors";
import { buildRows, scanSpec } from "./analysis";
import { DIG_SITES, digLayerAt } from "../content/digging";
import { digRules } from "./digging";
import { runeState } from "./runes";

export interface Interactable extends Target {
  r: number;
  /** Height of the item above the anchor (marker/glint placement). */
  itemZ?: number;
  /** Something pickable is visible here (for glints). */
  hasItem?: boolean;
}

const cache = new WeakMap<Area, { rev: number; list: Interactable[] }>();

export function interactables(area: Area): Interactable[] {
  const c = cache.get(area);
  if (c && c.rev === area.interactionRevision) return c.list;
  const list = deriveInteractables(area);
  cache.set(area, { rev: area.interactionRevision, list });
  return list;
}

/** Where a hand meets what hangs on the west, north or east of a wall. */
const hungAt = (p: PropInst) => { const f = mountFront(p); return { x: (p.x + f.x) / 2, y: (p.y + f.y) / 2 }; };

function deriveInteractables(area: Area): Interactable[] {
  const I: Interactable[] = [];
  for (const q of area.props) {
    // (something long turned end on is reached for at its middle, and something on a wall in front of it)
    const p = q.dir ? { ...q, ...(propDef(q.kind).wallMounted ? hungAt(q) : heartOf(q)) } : q, def = propDef(p.kind);
    if (def.rune) {
      // The dungeon circle only becomes a usable rune once its core is seated (before that its centre is the "center" spot).
      if (!(area.ritual && !area.ritual.core)) I.push({ kind: "rune", x: p.x, y: p.y, r: 18, propId: p.id });
      continue;
    }
    // A blueprint takes materials (one of a thing no longer built can only be called off: the build menu).
    if (isBlueprint(p)) { if (planOf(p)) I.push({ kind: "blueprint", x: p.x, y: p.y + 2, r: workReach(p), propId: p.id }); continue; }
    // Marked to be taken apart: that comes before whatever else it is for.
    if (condemned(p)) { I.push({ kind: "dismantle", x: p.x, y: p.y + 2, r: propReach(p.kind) + 2, propId: p.id }); continue; }
    // Standing trees, rocks and logs are not interactables (so not in the golem's vision either): they are harvested by punching them (sim/tasks.ts: strike).
    if (HARVEST[p.kind] && !p.taken) continue;
    // A dig site (the buried stair) is dug with E until it is through; open, it is only walked into (sim/portals.ts).
    const dig = DIG_SITES[p.kind];
    if (dig) { if (!p.open && digLayerAt(dig, p.dmg)) I.push({ kind: "dig", x: p.x, y: p.y + dig.dy, r: dig.reach, propId: p.id }); continue; }
    // Broken, it is of no use to anybody until it is repaired (sim/durability.ts); what rests on it can still be had.
    if (isBroken(p) && (def.storage || def.station || def.use) && !(p.item && !p.container && !p.taken)) { I.push({ kind: "broken", x: p.x, y: p.y + 2, r: propReach(p.kind) + 2, propId: p.id }); continue; }
    if (def.storage) { I.push({ kind: "storage", x: p.x, y: p.y + 2, r: propReach(p.kind) + 2, propId: p.id }); continue; }
    // A station is used once nothing rests on it: the dungeon workbench hands over its chisel first (the tutorial
    // needs that), then works as a bench. Built benches carry no item, so they are stations straight away.
    if (def.station && !(p.item && !p.container && !p.taken)) { I.push({ kind: "station", x: p.x, y: p.y + 2, r: propReach(p.kind) + 2, propId: p.id }); continue; }
    if (def.pick) { I.push({ kind: "pick", x: p.x, y: p.y + 2, r: propReach(p.kind), propId: p.id }); continue; }
    if (def.use) { I.push({ kind: def.use, x: p.x, y: p.y + 2, r: propReach(p.kind) + 6, propId: p.id }); continue; }
    if (def.examine) { I.push({ kind: "examine", x: p.x, y: p.y + 2, r: propReach(p.kind) + 4, propId: p.id }); continue; }
    const r = propReach(p.kind);
    if (p.container && !p.open) I.push({ kind: "container", x: p.x, y: p.y + 2, r, propId: p.id, itemZ: p.itemZ, hasItem: !!p.item });
    else if (p.item && !p.container && !p.taken) I.push({ kind: "propItem", x: p.x, y: p.y + 2, r, propId: p.id, itemZ: p.itemZ, hasItem: true });
  }
  for (const l of area.loose) if (!l.taken) I.push({ kind: "item", x: l.x, y: l.y, r: 16, looseId: l.id, hasItem: true });
  for (const i of area.interactiveTiles()) {
    const tx = i % area.w, ty = Math.floor(i / area.w);
    const t = area.grid[i];
    const def = TILE_INTERACT[t];
    if (!def) continue;
    if (def.anchorTopOfRun && area.tile(tx, ty - 1) === t) continue;
    I.push({ kind: def.kind, x: tx * TS + def.dx, y: ty * TS + def.dy, r: def.r, tx, ty });
  }
  const r = area.ritual;
  if (r) {
    const c = area.ritualPos;
    if (!r.core) I.push({ kind: "center", x: c.x, y: c.y, r: RITUAL_SPOTS.center.r });
    if (!r.carved) I.push({ kind: "gap", x: c.x + RITUAL_SPOTS.gap.dx, y: c.y + RITUAL_SPOTS.gap.dy, r: RITUAL_SPOTS.gap.r });
  }
  return I;
}

const scanCache = new WeakMap<Area, { rev: number; list: Interactable[] }>();
/**
 * Buildable props as scan targets. They are deliberately not normal
 * interactables: E on furniture does nothing unless vision/scan mode is on.
 * `taken` is no reason to skip one: on a buildable it only means the item that
 * rested on it was picked up (the workbench's
 * chisel), and the furniture is still there to read. Cached on the same
 * revision as interactables because props move.
 */
export function scanTargets(area: Area): Interactable[] {
  const c = scanCache.get(area);
  if (c && c.rev === area.interactionRevision) return c.list;
  const list = buildableTargets(area.props);
  scanCache.set(area, { rev: area.interactionRevision, list });
  return list;
}

function buildableTargets(props: Area["props"]) {
  const list: Interactable[] = [];
  for (const p of props) {
    if (!buildRows(p.kind).length) continue;
    list.push({ kind: "buildable", x: p.x, y: p.y + 2, r: propReach(p.kind) + 2, propId: p.id });
  }
  return list;
}

/** Further than anybody can be spoken to from: the longest reach (a keeper's, KEEPER_REACH) and how far ahead the golem feels. */
const ARMS_LENGTH = 64;
/**
 * Interactables derived from the NPC actors standing in an area, and the dead lying in it (both live
 * on the World, not the Area, so these are not part of the area's cached list).
 * One generic path for every NPC: the talk target carries the actor id and the
 * NpcDef id; the "npc" rules (content/interactions.ts) decide the work.
 * `by`: only those within arm's length of there, and well over (what findTarget could pick for somebody standing there).
 */
export function npcInteractables(w: World, area: Area, by?: { x: number; y: number }): Interactable[] {
  const out: Interactable[] = [];
  for (const a of w.actors) {
    if (a.id === w.playerId || a.area !== area.id) continue;
    if (by && (Math.abs(a.x - by.x) > ARMS_LENGTH || Math.abs(a.y - by.y) > ARMS_LENGTH)) continue;
    const d = actorDef(a).body;
    if (isHostile(w, a)) continue; // (there is no talking to one that means it harm: sim/tribes.ts)
    if (!folkPresent(a) || !keeperPresent(a)) continue; // a townsperson indoors, a keeper out of hours: not there to talk to
    const kind = capable(a, "worker") ? "worker" : npcDef(a.npc) ? "npc" : isFolk(a) ? "folk" : isKeeper(a) ? "keeper" : null;
    // a keeper is spoken to across the counter
    if (kind) out.push({ kind, x: a.x, y: a.y + 2, r: kind === "keeper" ? KEEPER_REACH : d.reach, itemZ: d.height - 12 + liftOf(w, a), actorId: a.id, npc: a.npc });
  }
  // the dead (sim/corpses.ts), picked clean or not
  for (const c of w.corpses) if (c.area === area.id) out.push({ kind: "corpse", x: c.x, y: c.y, r: LOOT_REACH, itemZ: 2, corpseId: c.id });
  return out;
}

/** Everything the golem could interact with in an area: area-derived plus NPCs. */
export const allInteractables = (w: World, area: Area) => [...interactables(area), ...npcInteractables(w, area)];

/** Closest interactable in front of the actor, within its reach radius (`extra`: NPC interactables). */
export function findTarget(area: Area, a: Actor, extra: readonly Interactable[] = []): Interactable | null {
  return findTargetIn(interactables(area), a, undefined, extra, area);
}

/** The buildable prop in front of the actor, used only while scan mode is on. */
export function findScanTarget(area: Area, a: Actor) {
  // propReach is capped at 30; allow the +2 reach, facing offset (6) and vertical offsets (3 + 2).
  const r = 30 + 2 + 6 + 3 + 2;
  return findTargetIn(buildableTargets(area.propsIn(a.x - r, a.y - r, a.x + r, a.y + r)), a, undefined, [], area);
}

/** findTarget's geometry over any list (scan targets use their own list). `area`: nothing beyond a house's wall there. */
export function findTargetIn(list: readonly Interactable[], a: Actor, accept?: (it: Interactable) => boolean, extra: readonly Interactable[] = [], area?: Area): Interactable | null {
  const fx = a.facing === "left" ? -1 : a.facing === "right" ? 1 : 0;
  const fy = a.facing === "up" ? -1 : a.facing === "down" ? 1 : 0;
  const px = a.x + fx * 6, py = a.y - 3 + fy * 6;
  let best: Interactable | null = null, bd = 1, plan: Interactable | null = null, pd = 1;
  for (let i = 0; i < list.length + extra.length; i++) {
    const it = i < list.length ? list[i] : extra[i - list.length];
    if (accept && !accept(it)) continue;
    const dx = it.x - px, dy = it.y - py;
    if (Math.abs(dx) >= it.r || Math.abs(dy) >= it.r || (area && walledOff(area, a, it))) continue;
    // (a body underfoot gives way to whatever else is in reach)
    const d = Math.hypot(dx, dy) / it.r + (it.kind === "corpse" ? 0.15 : 0);
    if (d < bd) { bd = d; best = it; }
    if (it.kind === "blueprint" && d < pd) { pd = d; plan = it; }
  }
  // (what is only there to be looked at gives way to a plan in reach: among the crystals of the mana reserve there is
  // always a broken one nearer than the one being mended)
  return plan && best?.kind === "examine" ? plan : best;
}

export { meets };

const pick = (w: World, a: Actor, rules: Rule[]) => rules.find((r) => meets(w, a, r.when));

/** E on a blueprint: put in all the golem has of what it needs, a unit after another (walking off, or striking, leaves the rest: sim/step.ts). With none of it, it is told what is wanted. */
function build(a: Actor, area: Area, it: Interactable) {
  const p = area.prop(it.propId!)!, r = planOf(p)!, target: Target = { kind: it.kind, x: p.x, y: p.y, propId: p.id };
  const n = unitsCarried(a, p), unit = constructSpec(a, r);
  if (!n) { beginTask(a, { kind: "reach", dur: 0.4, effect: { op: "message", text: needText(p) } }, target); return; }
  beginTask(a, unit, target);
  for (let i = 1; i < n; i++) enqueueTask(a, unit, target);
}

/** Start the work implied by interacting with `it`. */
export function interact(w: World, a: Actor, area: Area, it: Interactable) {
  if (a.task || a.area !== area.id) return;
  faceTo(a, it.x, it.y - 4);
  const scan = scanSpec(a, it.propId ? area.prop(it.propId) : undefined);
  if (scan) { beginTask(a, scan, it); return; }
  let rules = RULES[it.kind];
  if (it.kind === "blueprint") { build(a, area, it); return; }
  if (it.kind === "dig") { const key = digRules(area, it.propId); rules = key ? RULES[key] : []; }
  let first = false;
  if (it.kind === "rune") {
    // A rune carries only while it is lit and something answers it (sim/runes.ts); otherwise E gets its refusal.
    const node = runeAt(area.id, it.propId!), state = node ? runeState(w, node) : "dormant";
    if (state !== "linked") rules = state === "severed" ? RULES.runeSevered : area.ritual ? RULES.runeStarved : RULES.runeDormant;
    else first = !hasFlag(w, FLAGS.tutorialDone);
  }
  const rule = rules && pick(w, a, rules);
  if (!rule) return;
  const { r: _r, itemZ: _z, hasItem: _h, ...target } = it;
  beginTask(a, rule.task, target);
  if (rule.task.kind === "channel") emit(w, { t: "teleport", actor: a.id, first, x: it.x, y: it.y });
}
