// What the worker management screen may offer, and how it words a worker's
// state. Pure sim (no DOM): every list is derived from the World and the data
// rows (HARVEST, CRAFT_RECIPES, JOB_KINDS, RUNE_NODES), never stored, so the
// screen only ever offers targets the order's own validation accepts. Orders
// themselves are built with gatherOrder / craftOrder and given through
// commands.ts: giveWorkerOrder. (What a craft order may name: sim/stations.ts.)
import { actorDef, capable } from "../content/actors";
import { AREA_NAMES } from "../content/geography";
import { inDungeon } from "../content/levels";
import { TS } from "../content/tiles";
import { HOMES, isHome } from "../content/homes";
import { HARVEST, harvestDefOf } from "../content/harvest";
import { ITEM_NAMES, type ItemId } from "../content/items";
import { JOB_KINDS } from "../content/jobs";
import { propDef } from "../content/props";
import { isBroken } from "../content/durability";
import { RECIPES, recipeForProp } from "../content/build";
import { CRAFT_RECIPES, STATIONS, isStation } from "../content/crafting";
import { RUNE_NODES } from "../content/runes";
import type { Area, PropInst } from "../world/area";
import type { Actor, World } from "../world/world";
import type { Job, PropRef } from "../world/jobs";
import { coreCheck } from "./power";
import { powered } from "./actorStats";
import { actorBoxes, nearestFree } from "./collision";
import { areaBase, meansOf, routeExists } from "./routes";
import { portalOpen, portalsOf } from "./portals";
import { AREAS } from "../world/areas";
import { zoneAt, zoneById, zonesOf } from "../world/zones";
import { knownAt, zoneDiscovered } from "../world/discovery";
import { doorIn, doorOut, houseAt, housesOf, roomAt } from "../world/houses";
import type { PlayerZone } from "../world/playerZones";
import { workType } from "../content/work";
import { workListOr } from "../world/workLists";
import { zoneHolds, zoneLabel, zoneMiddle, zoneWithId } from "./places";

export const areaName = (id: string) => AREA_NAMES[id] ?? HOMES[id]?.title ?? id.toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();
/** What the ground at a px point is called: its area, but in the dungeon the dungeon, which is one place on a floor as wide as the land. */
export const placeName = (id: string, x: number, y: number) => (inDungeon(id, Math.floor(x / TS), Math.floor(y / TS)) ? "DUNGEON" : areaName(id));

/** Does this body have what an order kind needs (JOB_KINDS capabilities)? */
export const canTake = (a: Actor, kind: string) => !!JOB_KINDS[kind] && JOB_KINDS[kind].capabilities.every((c) => capable(a, c));

/** Can this actor get to `area`: it is there, or a route leads there for its body, by rune or on foot (sim/routes.ts). */
export const canReach = (w: World, a: Actor, area: string) => routeExists(w, meansOf(a), a.area, area);

/** Is there an area called `id`: authored, or made at runtime? */
const exists = (w: World, id: string) => !!AREAS[id] || !!w.specs?.has(id);

/**
 * The areas an order may name: those the golem has been in (world/discovery.ts), and those an open way leads to from a
 * place it has been. The far end of a way one has stood at can be named; the far end of a rune cannot until it has been
 * used, so the surface stays unknown until the first crossing. "A place it has been" is the zone the way stands in, not
 * the area. (That an area is loaded says nothing: a route planned through it loads it.)
 */
export function knownAreas(w: World): string[] {
  const out = new Set<string>();
  for (const id of w.discovered.keys()) {
    out.add(id);
    const area = w.areas.get(id);
    if (!area) continue;
    for (const p of portalsOf(area)) if (exists(w, p.to.area) && portalOpen(w, p) && knownAt(w, area, p.x + p.w / 2, p.y + p.h / 2)) out.add(p.to.area);
  }
  return [...out].sort();
}

/**
 * The houses of an area an order may name by their signs: every shop and hall whose door is in a place the golem has been.
 * Behind any other front door is somebody's home (content/homes.ts), and that is no place to send anyone.
 */
const knownHouses = (w: World, area: Area) => housesOf(area).filter((h) => { const d = doorOut(h); return !isHome(h.id) && knownAt(w, area, d.x, d.y); });

const SHORT: Record<string, string> = { storage_chest: "CHEST", workbench: "BENCH" };
/** A prop kind's name: the recipe that builds it (`recipe`, where the prop says which: a blueprint does), else its kind. */
export function propLabel(kind: string, recipe?: string): string {
  const id = recipe && RECIPES[recipe] ? recipe : recipeForProp(kind);
  return id ? RECIPES[id].name : kind.toUpperCase().replace(/_/g, " ");
}

export interface PropOption { ref: PropRef; kind: string; label: string; area: string }

/** The longest name a prop may be given. */
export const PROP_NAME_MAX = 20;
/** What a typed name becomes: upper case, one space between words, trimmed, no longer than PROP_NAME_MAX. Empty means "no name of its own". */
export const cleanPropName = (s: string) => s.toUpperCase().replace(/\s+/g, " ").trim().slice(0, PROP_NAME_MAX).trim();

/** Which prop of its kind this is, among those in the same house or out of doors with it, and how many there are: the orders' numbering (stable id order). */
function kindIndex(area: Area, p: PropInst): { n: number; of: number } {
  const room = roomAt(area, p.x, p.y), same = area.props.filter((q) => q.kind === p.kind && roomAt(area, q.x, q.y) === room).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return { n: same.indexOf(p) + 1, of: same.length };
}

/**
 * What a prop is called until the player names it: the house or area it is in, its kind and (with several of a kind there)
 * its number, as every order screen words it: "DUNGEON CHEST 1", "DUNGEON CHEST 2", "SURFACE CHEST", "GUILD HALL CHEST".
 */
export function defaultPropName(area: Area, p: PropInst): string {
  const { n, of } = kindIndex(area, p), h = houseAt(area, p.x, p.y);
  return `${h ? areaName(h.id) : placeName(area.id, p.x, p.y)} ${SHORT[p.kind] ?? p.kind.toUpperCase().replace(/_/g, " ")}${of > 1 ? ` ${n}` : ""}`;
}

/** A prop's name: the one the player gave it, else its default. The one name the storage screen and the orders both use. */
export const propName = (area: Area, p: PropInst) => p.name || defaultPropName(area, p);

/**
 * Props the worker can get to in the places the golem has been (world/discovery.ts: `knownAt`), in stable area then
 * id order, with labels like "SURFACE CHEST 2". A chest in a town the golem has never walked into is not offered,
 * though it stands in the same area as one that is.
 */
function propOptions(w: World, a: Actor, want: (p: PropInst) => boolean): PropOption[] {
  const out: PropOption[] = [];
  for (const id of [...w.discovered.keys()].sort()) {
    const area = w.areas.get(id);
    if (!area || !canReach(w, a, id)) continue;
    const props = area.props.filter((p) => want(p) && knownAt(w, area, p.x, p.y)).sort((p, q) => (p.id < q.id ? -1 : p.id > q.id ? 1 : 0));
    for (const p of props) {
      out.push({ ref: { area: id, prop: p.id }, kind: p.kind, area: id, label: propName(area, p) });
    }
  }
  return out;
}

/** Storage props the worker can deposit into. */
export const storageOptions = (w: World, a: Actor) => propOptions(w, a, (p) => !!p.inventory && !!propDef(p.kind).storage && !isBroken(p));
/** Work stations the worker can craft at. */
export const stationOptions = (w: World, a: Actor) => propOptions(w, a, (p) => !!propDef(p.kind).station && !isBroken(p));

/** What the order screen calls a worker's own pack as the place to put what it gathers. */
export const INVENTORY_LABEL = "INVENTORY";
export interface GatherTarget { label: string; ref: PropRef | { playerZone: number } | null }
/**
 * Where a gather order may put what it gathers: every storage prop the worker can get to, then "any chest" in each of
 * the keeper's zones that has one, then its own pack (`ref: null`), which is always there, so a gather can be ordered
 * before any chest is built.
 */
export function gatherTargets(w: World, a: Actor): GatherTarget[] {
  const chests = storageOptions(w, a);
  const zones = zonesHolding(w, a, chests).map((z) => ({ label: `ANY CHEST IN ${playerZoneName(w, z)}`, ref: { playerZone: z.id } }));
  return [...chests.map((o) => ({ label: o.label, ref: o.ref })), ...zones, { label: INVENTORY_LABEL, ref: null }];
}

// ---------------------------------------------------------------- the keeper's zones
export const playerZoneName = (w: World, z: PlayerZone) => zoneLabel(w, z, areaName);
/** The keeper's zones `a` can get to, in the order they were painted. */
export const orderZones = (w: World, a: Actor): PlayerZone[] => w.zoning.zones.filter((z) => w.areas.has(z.area) && canReach(w, a, z.area));
/** Those of them with at least one of `props` standing in them. */
export function zonesHolding(w: World, a: Actor, props: readonly PropOption[]): PlayerZone[] {
  return orderZones(w, a).filter((z) => props.some((o) => { const p = w.areas.get(o.area)!.prop(o.ref.prop)!; return zoneHolds(z, o.area, p.x, p.y); }));
}

/** Resources the world can yield: every item a harvestable pays, in data order. */
export function gatherResources(): ItemId[] {
  const out: ItemId[] = [];
  for (const d of Object.values(HARVEST)) for (const i of [d.perHit.item, d.final?.item]) if (i && !out.includes(i)) out.push(i);
  return out;
}

const yields = (p: PropInst, item: ItemId) => {
  const d = harvestDefOf(p);
  return d?.perHit.item === item || d?.final?.item === item;
};
export const sourceCount = (area: Area, item: ItemId) => area.props.filter((p) => yields(p, item)).length;

/** Areas the worker can get to that still hold something yielding `item`. */
export interface GatherSource {
  area: string;
  /** The place of `area` to gather in (world/zones.ts), where it has any. */
  zone?: string;
  /** Or the keeper's zone to gather in (World.zoning). */
  playerZone?: number;
  label: string; count: number;
}
/**
 * Where a worker can be sent to gather `item`: the places the golem has been that the worker can get to and that
 * still hold some. An area made of zones (the overworld) is offered zone by zone ("THE OLD ROAD", "THE RUINS"):
 * somewhere to be sent is a place, and the surface as a whole is too big to be one. Only the zones the golem has
 * walked into are offered (world/discovery.ts); ground no zone covers goes by the area's name. The keeper's own
 * zones that hold some are offered after those (their counts overlap the places they lie in).
 */
export function gatherSources(w: World, a: Actor, item: ItemId): GatherSource[] {
  const own = orderZones(w, a).flatMap((z): GatherSource[] => {
    const count = w.areas.get(z.area)!.props.filter((p) => yields(p, item) && zoneHolds(z, z.area, p.x, p.y)).length;
    return count ? [{ area: z.area, playerZone: z.id, label: playerZoneName(w, z), count }] : [];
  });
  return [...placeSources(w, a, item), ...own];
}

function placeSources(w: World, a: Actor, item: ItemId): GatherSource[] {
  return [...w.discovered.keys()].sort().filter((id) => w.areas.has(id) && canReach(w, a, id)).flatMap((id): GatherSource[] => {
    const area = w.areas.get(id)!, zones = zonesOf(area);
    if (!zones.length) { const count = sourceCount(area, item); return count ? [{ area: id, label: areaName(id), count }] : []; }
    const counts = new Map<string, number>();
    let rest = 0;
    for (const p of area.props) {
      if (!yields(p, item)) continue;
      const z = zoneAt(area, p.x, p.y);
      if (z) counts.set(z.id, (counts.get(z.id) ?? 0) + 1); else rest++;
    }
    const out: GatherSource[] = zones.filter((z) => counts.get(z.id) && zoneDiscovered(w, id, z.id)).map((z) => ({ area: id, zone: z.id, label: z.name, count: counts.get(z.id)! }));
    if (rest) out.push({ area: id, label: areaName(id), count: rest });
    return out;
  });
}

/** Why a gather from `from` into `storage` (null: its own pack) can't be run (text), or null. The worker finds its own way there and back. */
export function gatherRefusal(w: World, a: Actor, item: ItemId, from: string | undefined, storage: GatherTarget["ref"]): string | null {
  if (!canTake(a, "gatherDeposit")) return "IT CANNOT DO THAT WORK";
  if (!from) return `NO ${ITEM_NAMES[item]} TO BE FOUND`;
  // (keeping what it gathers, there is nowhere it has to get back to)
  const to = !storage ? undefined : "area" in storage ? storage.area : zoneWithId(w.zoning, storage.playerZone)?.area;
  if (to && !routeExists(w, meansOf(a), from, to)) return "NO WAY BACK FROM THERE";
  return null;
}

export interface WalkOption { label: string; area: string; x: number; y: number; /** The keeper's zone to go into (World.zoning). */ playerZone?: number }
/** The keeper's zones it can be sent to. Where in one it stands is chosen when it gets there. */
export const walkZones = (w: World, a: Actor): WalkOption[] =>
  orderZones(w, a).map((z) => ({ label: playerZoneName(w, z), area: z.area, ...zoneMiddle(z), playerZone: z.id }));
/**
 * Places to send it: where one comes into each area, each place of an area made of zones, beside each storage prop
 * and station, and by each rune. All of it from the discovery record (world/discovery.ts): an area the golem has
 * been in offers what stands in the parts of it the golem has seen; an area it only knows the door of (`knownAreas`)
 * offers where one comes in, and nothing of what is inside.
 */
export function walkOptions(w: World, a: Actor): WalkOption[] {
  const size = actorDef(a).body.box, out: WalkOption[] = [];
  const spot = (area: Area, x: number, y: number) => nearestFree(area, x, y, actorBoxes(w, area.id, a.id), size);
  const add = (label: string, area: Area, x: number, y: number) => { const s = spot(area, x, y); if (s) out.push({ label, area: area.id, x: s.x, y: s.y }); };
  // (listed once, not once per area: both walk every prop of every place the golem has been)
  const props = [...storageOptions(w, a), ...stationOptions(w, a)];
  for (const id of knownAreas(w)) {
    if (!canReach(w, a, id)) continue;
    const area = w.areas.get(id);
    if (!area) {
      // Known but not loaded (the far end of a door nobody has been through): only where one comes in, read from
      // its builder. Listing it instantiates nothing; the area comes into being when someone walks in.
      const s = areaBase(id)?.start;
      if (s) out.push({ label: `${placeName(id, s.x, s.y)} START`, area: id, x: s.x, y: s.y });
      continue;
    }
    if (!w.discovered.has(id)) {
      // Known by its door, and loaded only because someone else has been in: still only where one comes in.
      add(`${placeName(id, area.start.x, area.start.y)} START`, area, area.start.x, area.start.y);
      continue;
    }
    if (knownAt(w, area, area.start.x, area.start.y)) add(`${placeName(id, area.start.x, area.start.y)} START`, area, area.start.x, area.start.y);
    // each place of an area made of zones (world/zones.ts) the golem has walked into: where one arrives in it (the East Gate, the middle of the road)
    for (const z of zonesOf(area)) if (zoneDiscovered(w, id, z.id) && Math.hypot(z.anchor.x - area.start.x, z.anchor.y - area.start.y) > 1) add(`${z.name} START`, area, z.anchor.x, z.anchor.y);
    for (const h of knownHouses(w, area)) { const d = doorIn(h); add(`${areaName(h.id)} START`, area, d.x, d.y); }
    for (const o of props) {
      if (o.area !== id) continue;
      const p = area.prop(o.ref.prop)!;
      add(o.label, area, p.x, p.y + 12);
    }
    for (const n of Object.values(RUNE_NODES).filter((n) => n.area === id).sort((p, q) => (p.id < q.id ? -1 : 1))) {
      const p = area.prop(n.prop);
      if (p && knownAt(w, area, p.x, p.y)) add(`${placeName(id, p.x, p.y)} RUNE`, area, p.x + n.arrive.dx, p.y + n.arrive.dy);
    }
  }
  return out;
}

// ---------------------------------------------------------------- amounts
/** What the amount row steps through; the last is "repeat until told otherwise". */
export const AMOUNTS: readonly (number | "REPEAT")[] = [1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 30, 40, 50, 99, "REPEAT"];

// ---------------------------------------------------------------- wording
export type Tone = "ok" | "warn" | "bad" | "dim";
/** Short reasons an order blocks (`Job.reason`), at most 15 characters so "BLOCKED: " fits beside them. */
export const BLOCK_TEXT: Record<string, string> = {
  storageFull: "STORAGE FULL", missingStorage: "NO STORAGE", packFull: "PACK FULL", noResource: "NO RESOURCE",
  cannotHarvest: "CAN'T HARVEST", noTravel: "CAN'T TRAVEL", noRoute: "NO WAY THERE", missingRune: "RUNE MISSING",
  pathBlocked: "PATH BLOCKED", craftChanged: "CRAFT FAILED", missingStation: "NO STATION", cost: "NO MATERIALS",
  energy: "NO ENERGY", tools: "NEEDS TOOL", unknown: "UNKNOWN RECIPE", arrivalBlocked: "ARRIVAL BLOCKED", unknownJob: "UNKNOWN ORDER",
  missingZone: "ZONE GONE", noLeader: "NO ONE THERE",
};
/** Why an auto-worker stands idle (`Job.idle`). */
export const IDLE_TEXT = { noWork: "NO WORK SET", noSource: "NOTHING TO DO", packFull: "PACK FULL", noMaterials: "NO MATERIALS" } as const;
export const blockText = (reason: string | null) => (reason && BLOCK_TEXT[reason]) || "STUCK";

const PHASE_TEXT: Record<string, string> = { gather: "GATHERING", deposit: "STORING", craft: "CRAFTING", walk: "WALKING", follow: "FOLLOWING", stay: "KEEPING CLOSE", wait: "WAITING", fetch: "FETCHING", build: "BUILDING", dismantle: "TAKING APART" };

/** The worker's body state: the core in it and whether it runs on it. */
export function powerState(a: Actor): { text: string; tone: Tone } {
  if (!actorDef(a).power) return { text: "NEEDS NO CORE", tone: "ok" };
  if (!a.powerCore) return { text: "NO CORE", tone: "bad" };
  if (!coreCheck(a, a.powerCore).sufficient) return { text: "CORE TOO WEAK", tone: "warn" };
  return { text: ITEM_NAMES[a.powerCore], tone: "ok" };
}

export function refLabel(w: World, ref: PropRef): string {
  const p = w.areas.get(ref.area)?.prop(ref.prop);
  return p ? defaultPropName(w.areas.get(ref.area)!, p) : "MISSING";
}

const amountText = (j: Job) => (j.args.repeat === true ? `${j.completed} DONE (REPEAT)` : `${j.completed}/${j.args.amount}`);

export interface JobView {
  /** "GATHER WOOD", "CRAFT PLANKS", "GO TO SURFACE". */
  title: string;
  progress: string;
  phase: string;
  status: string;
  tone: Tone;
  /** Where from, where to. */
  lines: string[];
}

/** The name of a zone an order holds by id. */
const namedZone = (w: World, id: unknown): string | undefined => { const z = typeof id === "number" ? zoneWithId(w.zoning, id) : undefined; return z && playerZoneName(w, z); };

/** An actor's current order and how it is going, for the management screen. Null with no order. */
export function jobView(w: World, a: Actor): JobView | null {
  const j = a.job;
  if (!j) return null;
  let title = "ORDER", progress = "", lines: string[] = [];
  if (j.kind === "gatherDeposit") {
    title = `GATHER ${ITEM_NAMES[j.args.resource as ItemId] ?? "?"}`; progress = amountText(j);
    const src = w.areas.get(String(j.args.fromArea)), fz = src && typeof j.args.fromZone === "string" ? zoneById(src, j.args.fromZone) : undefined;
    const from = j.args.fromPlayerZone !== undefined ? namedZone(w, j.args.fromPlayerZone) ?? "MISSING ZONE" : fz?.name ?? areaName(String(j.args.fromArea));
    const store = j.args.storage as GatherTarget["ref"];
    const to = !store ? INVENTORY_LABEL : "area" in store ? refLabel(w, store) : `ANY CHEST IN ${namedZone(w, store.playerZone) ?? "MISSING ZONE"}`;
    lines = [`FROM ${from}`, `TO ${to}`];
  } else if (j.kind === "craftAt") {
    title = `CRAFT ${CRAFT_RECIPES.find((r) => r.id === j.args.recipe)?.name ?? "?"}`; progress = amountText(j);
    const station = j.args.station as unknown as PropRef | null, kind = String(j.args.stationKind);
    lines = [station ? `AT ${refLabel(w, station)}` : `AT ANY ${isStation(kind) ? STATIONS[kind].name : "WORKSTATION"}`];
    if (j.args.playerZone !== undefined) lines.push(`IN ${namedZone(w, j.args.playerZone) ?? "MISSING ZONE"}`);
    else if (!station && j.target) lines.push(`NOW: ${refLabel(w, j.target)}`);
  } else if (j.kind === "walk") {
    // a settlement is named for itself ("GO TO WESTWAKE"); open country by its area
    const to = w.areas.get(String(j.args.area)), tz = to ? zoneAt(to, Number(j.args.x), Number(j.args.y)) : null;
    if (j.args.playerZone !== undefined) { title = `GO TO ${namedZone(w, j.args.playerZone) ?? "MISSING ZONE"}`; lines = [areaName(String(j.args.area))]; }
    else {
      title = `GO TO ${tz?.kind === "settlement" ? tz.name : placeName(String(j.args.area), Number(j.args.x), Number(j.args.y))}`;
      lines = [`${Math.round(Number(j.args.x))},${Math.round(Number(j.args.y))}`];
    }
  } else if (j.kind === "follow") {
    const leader = w.actors.find((x) => x.id === j.args.leader);
    title = `FOLLOW ${!leader ? "?" : leader.id === w.playerId ? "YOU" : leader.name ?? actorDef(leader).name}`;
  } else if (j.kind === "autoWork") {
    title = "AUTO-WORK";
    lines = [`LIST: ${workListOr(w.work, j.args.list).name.toUpperCase()}`];
    const t = j.phase === "wait" ? undefined : workType(j.work), site = j.site && w.areas.get(j.site.area)?.prop(j.site.prop);
    if (t) lines.push(`WORK: ${t.name.toUpperCase()}${site ? ` (${propLabel(site.kind, site.recipe)})` : ""}`);
  }
  const phase = j.transit || a.task?.effect?.op === "travel" ? "TRAVELLING" : PHASE_TEXT[j.phase] ?? j.phase.toUpperCase();
  let status = "WORKING", tone: Tone = "ok";
  if (j.kind === "follow" && j.status === "running") { status = j.phase === "wait" ? "CAN'T REACH YOU" : "FOLLOWING"; tone = j.phase === "wait" ? "warn" : "ok"; }
  else if (j.kind === "autoWork" && j.status === "running" && j.phase === "wait") { status = IDLE_TEXT[j.idle ?? "noSource"]; tone = "warn"; }
  else if (j.status === "done") { status = "DONE"; tone = "dim"; }
  else if (j.status === "blocked") { status = `BLOCKED: ${blockText(j.reason)}`; tone = "bad"; }
  else if (j.status === "paused") { status = j.reason === "power" ? "WAITING FOR POWER" : "PAUSED"; tone = "warn"; }
  return { title, progress, phase: j.status === "done" ? "FINISHED" : phase, status, tone, lines };
}

/** One line for the head of the screen: what the body is doing. */
export function workerStatus(w: World, a: Actor): { text: string; tone: Tone } {
  const v = jobView(w, a);
  if (v) return { text: v.status, tone: v.tone };
  return powered(a) ? { text: "IDLE: NO ORDER", tone: "dim" } : { text: "OFF: NO POWER", tone: "bad" };
}
