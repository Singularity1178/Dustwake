// Debug kits (testing only, not part of the game's rules): the same pure sim
// functions the tests call, so what the Ctrl+6 key does is checked headless.
import { FLAGS, NPC_AWAKE, npcFlag } from "../content/flags";
import { RECIPES } from "../content/build";
import { analysisFlag } from "../content/vision";
import { ACTORS, actorDef } from "../content/actors";
import { ITEMS, ITEM_IDS, type ItemId } from "../content/items";
import { RUNE_NODES } from "../content/runes";
import { AREA_NAMES } from "../content/geography";
import { HOMES, type Home } from "../content/homes";
import { ARCHETYPES } from "../content/folk";
import { SHOPS } from "../content/shops";
import type { Establishment } from "../content/town";
import { VILLAGES } from "../content/villages";
import { PLOTS } from "../content/kingdom";
import { OVERWORLD_ID, ZONE } from "../content/places";
import type { AreaData, House } from "../map";
import { doorIn, housesOf } from "../world/houses";
import { npcDef } from "../content/npcs";
import { END, type DialoguePage } from "../content/dialogue";
import { TS } from "../content/tiles";
import { AREAS } from "../world/areas";
import { zoneAt, zonesOf } from "../world/zones";
import { player, setActorFlag, setFlag, clearFlag, hasFlag, enterArea, getArea, areaOf, type Actor, type World } from "../world/world";
import { countItem, giveItem, addItems, removeItems, heldItems, dropSpot, spawnLoose, tossFrom } from "./inventory";
import { actorBoxes, boxFree } from "./collision";
import { ensureWorn, reconcileGear, wears } from "./gear";
import { folkPresent } from "./folk";
import { keeperPresent } from "./shops";
import { placeName as townName } from "./journeys";
import { nearestParty, travelDoing } from "./travel";
import { roadNet } from "../world/roads";
import { isUnderground } from "../content/levels";

/**
 * A conversation with answers to pick from, for trying the dialogue window (debug menu, WORLD): nothing in the game gives
 * the golem more to answer with than "..." yet. It branches, comes back, and has a list longer than the window shows.
 */
export const SAMPLE_TALK: DialoguePage[] = [
  {
    id: "ask", text: "A TEST OF THE DIALOGUE WINDOW. W AND S MOVE, E ANSWERS. SO DO THE NUMBERS AND THE MOUSE.",
    options: [{ text: "(NOD)", to: "yes" }, { text: "(SHAKE HEAD)", to: "no" }, { text: "(ASK FOR A LONGER LIST)", to: "list" }, { text: "...", to: END }],
  },
  { id: "yes", text: "THAT ANSWER LED HERE.", to: "ask" },
  { id: "no", text: "THAT ONE LED TO A PAGE OF ITS OWN. BOTH LEAD BACK.", to: "ask" },
  {
    id: "list", text: "SEVEN ANSWERS. FIVE ARE SHOWN AT ONCE.", to: "ask",
    options: ["THE FIRST", "THE SECOND", "THE THIRD", "THE FOURTH", "THE FIFTH", "THE SIXTH", "THE SEVENTH"].map((text) => ({ text })),
  },
];

/** What the gear kit tops the pack up to (wood and stone, the crafted materials, the chisel for carving). */
import type { Requirement } from "../content/interactions";
export const GEAR_KIT: [ItemId, number][] = [["wood", 40], ["stone", 40], ["planks", 40], ["cut_stone", 40], ["chisel", 1]];
/** One of each: worn or carried, the kit never hands out a second. */
export const GEAR_KIT_RUNES: ItemId[] = ["rune_swift", "rune_glow"];

/** Every flag that unlocks a gear slot (read from the slot rows, so a new locked slot is covered with no change here). */
/** The upgrade flag that opens a slot by itself: its own `actorFlags`, or those of the last alternative (the left arm: the iron arm, else `golem.slot.armL`). */
const ownFlags = (r?: Requirement): string[] => (!r ? [] : [...(r.actorFlags ?? []), ...(r.any?.length ? ownFlags(r.any[r.any.length - 1]) : [])]);
export const slotUnlockFlags = (a?: Actor): string[] => Object.values((a ? actorDef(a) : ACTORS.golem).gearUnlocks ?? {}).flatMap((r) => ownFlags(r));

/** Debug only (Ctrl+4, Ctrl+6): every analysis-gated plan read, from the live catalog. Saves never do this. */
export function learnAllPlans(w: World) {
  for (const r of Object.values(RECIPES)) if (r.teaches) setFlag(w, r.teaches);
  for (const r of Object.values(RECIPES)) if (r.analysis) w.flags.add(analysisFlag(r.analysis));
  // (a row with no plan to read is known by its flags: the mana works)
  for (const r of Object.values(RECIPES)) if (!r.analysis) for (const f of r.requires?.flags ?? []) setFlag(w, f);
}

/** Are all the slots that can be unlocked, unlocked? */
export const allSlotsUnlocked = (w: World, a = player(w)) => slotUnlockFlags(a).every((f) => a.upgrades.includes(f));

/**
 * Ctrl+6, a toggle. ON: every build plan (and masonry, for the brazier), the
 * basket worn so everything fits, the materials topped up (never stacked past
 * the target on a second press), the rune chisel, both runes (unless already
 * held or worn), and every locked gear slot unlocked (the second arm and the
 * other three rune slots). OFF: the slots lock again; anything worn in them
 * goes back to the pack (nothing is deleted). Materials and runes stay.
 * Returns whether the kit is now ON.
 */
export function toggleGearKit(w: World, a: Actor): boolean {
  if (allSlotsUnlocked(w, a)) {
    for (const f of slotUnlockFlags(a)) setActorFlag(a, f, false);
    reconcileGear(w, a);
    return false;
  }
  setFlag(w, FLAGS.knowMasonry); learnAllPlans(w);
  ensureWorn(w, a, "basket");
  for (const [item, n] of GEAR_KIT) { const have = countItem(a, item); if (have < n) giveItem(w, a, item, n - have); }
  for (const r of GEAR_KIT_RUNES) if (!wears(a, r) && countItem(a, r) === 0) giveItem(w, a, r, 1);
  for (const f of slotUnlockFlags(a)) setActorFlag(a, f);
  return true;
}

// ---------------------------------------------------------------- debug menu (Ctrl+0)
// Everything the debug menu does to the world lives here as pure sim functions,
// so tests run them headless. The menu (screens/debug.ts) only picks and displays.
/** The number of units of an item held in the pack, plus worn (the menu shows both). */
export const heldCount = (a: Actor, id: ItemId) => countItem(a, id) + (wears(a, id) ? 1 : 0);

/** What a summon did, for the menu's status line. */
export type SummonResult = { ok: boolean; text: string };

/**
 * Summon `n` of an item into the pack (what does not fit lands on the ground
 * beside the golem, as every pickup does). Body parts that install themselves
 * (the iron arm) are installed instead of packed, like picking them up.
 */
export function summonItem(w: World, a: Actor, id: ItemId, n: number): SummonResult {
  const def = ITEMS[id];
  if (def.equip) { setActorOrWorldFlag(w, a, def.equip.flag, true); return { ok: true, text: `${def.name} INSTALLED` }; }
  n = Math.max(1, Math.floor(n));
  const before = countItem(a, id);
  giveItem(w, a, id, n);
  const stored = countItem(a, id) - before;
  return { ok: true, text: stored >= n ? `+${n} ${def.name}` : `+${stored} PACKED, ${n - stored} ON THE GROUND` };
}

/** Summon `n` of an item onto the ground in front of the golem (stacks merge up to their stack size). */
export function summonLoose(w: World, a: Actor, id: ItemId, n: number): SummonResult {
  const def = ITEMS[id];
  if (def.equip) return { ok: false, text: `${def.name} CANNOT LIE ON THE GROUND` };
  const area = areaOf(w, a);
  const spot = dropSpot(area, a, actorBoxes(w, area.id, a.id));
  if (!spot) return { ok: false, text: "NO ROOM ON THE GROUND HERE" };
  n = Math.max(1, Math.floor(n));
  spawnLoose(area, id, n, spot.x, spot.y, tossFrom(w, a));
  return { ok: true, text: `${n} ${def.name} ON THE GROUND` };
}

/** Delete up to `n` of an item from the pack. Returns how many went. */
export function deleteItem(a: Actor, id: ItemId, n: number): number {
  const k = Math.min(n, countItem(a, id));
  if (k > 0) removeItems(a, id, k);
  return k;
}

/** Empty the pack (worn gear stays on). Returns the number of units removed. */
export function clearPack(a: Actor): number {
  let n = 0;
  for (const id of new Set(heldItems(a))) n += deleteItem(a, id, countItem(a, id));
  return n;
}

/** Every item with a stack size above one, topped up to `to` in the pack (what does not fit lands on the ground). */
export function fillMaterials(w: World, a: Actor, to = 40) {
  for (const id of ITEM_IDS) {
    if (!ITEMS[id].tags.includes("material")) continue;
    const have = countItem(a, id);
    if (have < to) giveItem(w, a, id, to - have);
  }
}

/** The story kit (Ctrl+2): the aether core, the chisel and the schematic, skipping what is held or placed. Returns how many were given. */
export function grantStoryKit(w: World, a: Actor): number {
  const r = areaOf(w, a).ritual;
  let given = 0;
  const give = (id: ItemId) => { addItems(w, a, id, 1); given++; };
  if (countItem(a, "core") === 0 && !r?.core) give("core");
  for (const id of ["chisel", "schematic"] as ItemId[]) if (countItem(a, id) === 0) give(id);
  return given;
}

/** The build kit (Ctrl+4): every build flag and plan, the basket worn, 40 of each raw and crafted material. */
export function grantBuildKit(w: World, a: Actor) {
  setFlag(w, FLAGS.knowMasonry); learnAllPlans(w); ensureWorn(w, a, "basket");
  for (const id of ["wood", "stone", "planks", "cut_stone"] as ItemId[]) addItems(w, a, id, 40);
}

/** Set a flag wherever it lives: body flags (the arm, the slots) on the actor, the rest on the world. */
function setActorOrWorldFlag(w: World, _a: Actor, f: string, on: boolean) { if (on) setFlag(w, f); else clearFlag(w, f); }

export const flagOn = (w: World, f: string) => hasFlag(w, f);

/** Unlock every gear slot (true) or lock them all again (false: worn items go back to the pack). */
export function setAllSlots(w: World, a: Actor, on: boolean) {
  for (const f of slotUnlockFlags(a)) setActorFlag(a, f, on);
  if (!on) reconcileGear(w, a);
}

/** One row of the debug menu's flag list. */
export interface DebugFlag { flag: string; label: string; group: "BODY" | "KNOWLEDGE" | "STORY" | "RUNES" | "PLANS" | "NPCS" }

const pretty = (s: string) => s.replace(/[._]/g, " ").toUpperCase();

/** Every flag the game reads that can be toggled: the FLAGS table, the rune sites, every analysis plan and each NPC's awake state. */
export function debugFlags(w: World): DebugFlag[] {
  const out: DebugFlag[] = [];
  const seen = new Set<string>();
  const add = (flag: string, label: string, group: DebugFlag["group"]) => { if (!seen.has(flag)) { seen.add(flag); out.push({ flag, label, group }); } };
  const group = (f: string): DebugFlag["group"] => (f.startsWith("golem.") ? "BODY" : f.startsWith("know.") ? "KNOWLEDGE" : "STORY");
  for (const f of Object.values(FLAGS)) add(f, pretty(f), group(f));
  for (const n of Object.values(RUNE_NODES)) add(n.flag, `RUNE: ${n.name}`, "RUNES");
  const keys = new Set<string>();
  for (const r of Object.values(RECIPES)) if (r.analysis) keys.add(r.analysis);
  for (const k of keys) add(analysisFlag(k), `PLAN: ${pretty(k)}`, "PLANS");
  for (const a of w.actors) if (a.kind === "npc") add(npcFlag(a.id, NPC_AWAKE), `${npcDef(a.npc)?.name ?? pretty(a.id)} AWAKE`, "NPCS");
  // Anything else already set on the world (a flag a newer feature added) is listed too, so nothing is hidden.
  for (const f of [...w.flags].sort()) add(f, pretty(f), group(f));
  return out;
}

/** A place the debug menu can send the golem. */
export interface DebugPlace {
  /** Its name within its folder. */
  label: string;
  /** The folder it is listed in: a settlement, or one of the wider ones (`placeFolder`). */
  group: string;
  /** The folder inside that one, for the kinds there are many of. */
  sub?: "HOUSES" | "PEOPLE";
  /** A word or two on what it is ("TAVERN KEEPER", "CITY"). */
  kind?: string;
  /** More about it, for the detail panel. */
  note?: string;
  area: string; x: number; y: number;
}
/** A place's name in full: "WESTWAKE: MARKET SQUARE". */
export const placeName = (p: DebugPlace) => `${p.group}: ${p.label}`;

const areaName = (id: string) => AREA_NAMES[id] ?? HOMES[id]?.title ?? pretty(id);

// ---- the folders places are listed in
/** Outside Westwake's East Gate, where the roads cross: where "nearest" is reckoned from while the golem is underground. */
const ROADS_FROM = { x: 1982 * TS, y: 1160 * TS };
const COUNTRY = "ROADS AND COUNTRY", EMPIRE = "EMPIRE TOWNS", OTHER = "OTHER PLACES";
/** Settlements with streets and houses of their own: a folder each. */
const SETTLED: Record<string, string> = { [ZONE.westwake]: "WESTWAKE", ...Object.fromEntries(VILLAGES.map((v) => [v.id, v.name])) };
/** The order the folders are listed in. */
export const PLACE_FOLDERS: readonly string[] = ["DUNGEON", ...Object.values(SETTLED), COUNTRY, EMPIRE, OTHER];
const PLOT_OF = new Map(PLOTS.map((p) => [p.id, p]));
const zoneFolder = (zone: string | undefined) => (zone && SETTLED[zone]) || (zone && PLOT_OF.has(zone) ? EMPIRE : COUNTRY);
/** The folder a point of an area belongs in (`base`: the area's definition, for the overworld's zones). */
function placeFolder(id: string, base: AreaData | undefined, x: number, y: number): string {
  if (isUnderground(id)) return "DUNGEON";
  return id === OVERWORLD_ID ? zoneFolder(base && zoneAt(base, x, y)?.id) : OTHER;
}
/** The folder the actor is in now. */
export const folderOfActor = (w: World, a: Actor) => placeFolder(a.area, areaOf(w, a).base, a.x, a.y);

/** What a house's building id says about where it stands ("house_l1": the first on the Low Street). */
const WHERE: Record<string, string> = { n: "NORTH", s: "SOUTH", e: "EAST", w: "WEST", l: "LOW ST", h: "HIGH ST" };
function houseName(h: Home): string {
  const id = h.building.id, [, noun, rest] = /^(cot|house|townhouse)_(.+)$/.exec(id) ?? [];
  if (id === "bakery") return "BAKERY";
  if (h.kind === "barracks") return "WATCH HOUSE";
  if (!noun) return `${pretty(id)} ${h.kind.toUpperCase()}`;
  const [, words, no] = /^(.*?)(\d*)$/.exec(rest)!;
  return [...words.split("_").map((t) => WHERE[t] ?? t.toUpperCase()), noun === "cot" ? "COTTAGE" : noun.toUpperCase(), no].filter(Boolean).join(" ");
}

/** A house one can be put down in: just inside its door. */
function housePlace(id: string, h: House): DebugPlace {
  const home = HOMES[h.id], at = { area: id, ...doorIn(h), group: zoneFolder(h.zone) };
  if (home) {
    const trades = home.archetypes.map((t) => ARCHETYPES[t]?.title ?? pretty(t));
    const who = [...new Set(trades)].map((t) => `${trades.filter((x) => x === t).length} ${t}`).join(", ");
    return { ...at, sub: "HOUSES", label: houseName(home), kind: trades[0], note: `HOME OF: ${who}` };
  }
  return { ...at, label: areaName(h.id), kind: h.id.startsWith("town_") ? pretty(h.id.slice(5)) : "WORKSHOP" };
}

/** The places of an area that are there whether or not anybody has been: its start, zones, houses and rooms. */
function fixedPlaces(id: string, base: AreaData): DebugPlace[] {
  const at = { area: id, x: base.start.x, y: base.start.y }, group = placeFolder(id, base, at.x, at.y);
  const out: DebugPlace[] = [], zones = zonesOf(base);
  // (the overworld's own start is one of its zones' too)
  if (!zones.some((z) => z.anchor.x === at.x && z.anchor.y === at.y)) out.push({ ...at, group, label: group === OTHER ? areaName(id) : "START" });
  for (const z of zones) {
    const plot = PLOT_OF.get(z.id), settled = SETTLED[z.id];
    out.push({
      area: id, x: z.anchor.x, y: z.anchor.y, group: zoneFolder(z.id), label: settled ? "WAY IN" : z.name,
      kind: plot?.kind.toUpperCase(), note: plot ? `${plot.trade}. MARKED OUT, NOT BUILT YET.` : undefined,
    });
  }
  // (where whoever is on their way to a place that is not built yet goes in: docs/sim/travel.md)
  if (id === OVERWORLD_ID) for (const e of roadNet().ends.values()) {
    out.push({ area: id, x: e.x, y: e.y + (e.mouth === "south" ? 30 : -70), group: EMPIRE, label: `${townName(e.place)} ${e.kind === "gate" ? "GATEHOUSE" : "WAYHOUSE"}`, kind: "ROAD'S END" });
  }
  for (const h of housesOf(base)) out.push(housePlace(id, h));
  for (const r of base.rooms) {
    const x = (r.x + r.w / 2) * TS, y = (r.y + r.h / 2) * TS;
    out.push({ area: id, x, y, group: placeFolder(id, base, x, y), label: r.name });
  }
  if (base.ritual) out.push({ area: id, x: base.ritual.x, y: base.ritual.y + 36, group, label: "CIRCLE" });
  return out;
}
/** Kept for good per area: the builders are pure, and the overworld's is slow. */
const fixedCache = new Map<string, DebugPlace[]>();
function fixedOf(id: string, base?: AreaData): DebugPlace[] {
  let list = fixedCache.get(id);
  if (!list) fixedCache.set(id, (list = fixedPlaces(id, base ?? AREAS[id]())));
  return list;
}

/** Somebody to go to: named, with their trade, in the settlement they belong to. */
function personPlace(w: World, a: Actor, base: AreaData): DebugPlace {
  const zone = a.person?.zone, keeper = a.keeper && SHOPS[a.keeper.shop as Establishment]?.keeper.title;
  const label = a.person?.name ?? a.keeper?.name ?? npcDef(a.npc)?.name ?? actorDef(a).name;
  return {
    area: a.area, x: a.x, y: a.y + 14, sub: "PEOPLE",
    group: zone ? zoneFolder(zone) : placeFolder(a.area, base, a.x, a.y),
    label: a.kind === "hauler" ? `${label} ${a.id.split(".").pop()}` : label,
    kind: a.person ? ARCHETYPES[a.person.archetype]?.title : keeper,
    note: `ID: ${a.id.toUpperCase().replace(/_/g, "-")}${a.journey ? `\n${travelDoing(w, a).toUpperCase()}.` : folkPresent(a) && keeperPresent(a) ? "" : "\nUPSTAIRS JUST NOW."}`,
  };
}

/**
 * Every place worth jumping to, in folder order: each area's start, zones and
 * rooms, the rune sites, the houses, and everybody standing in the areas
 * visited so far. An area not visited yet is read from its pure builder, never
 * instantiated here, so opening the menu changes nothing in the world.
 */
export function debugPlaces(w: World): DebugPlace[] {
  const out: DebugPlace[] = [], people: DebugPlace[] = [];
  for (const id of Object.keys(AREAS)) {
    const area = w.areas.get(id);
    out.push(...fixedOf(id, area?.base));
    if (!area) continue;
    for (const n of Object.values(RUNE_NODES)) {
      const p = n.area === id ? area.prop(n.prop) : undefined;
      if (p) { const x = p.x + n.arrive.dx, y = p.y + n.arrive.dy; out.push({ label: `RUNE: ${n.name}`, group: placeFolder(id, area.base, x, y), area: id, x, y }); }
    }
    for (const a of w.actors) if (a.area === id && a.id !== w.playerId && !a.slime && !a.skeleton && !a.animal && !a.beast && !a.rig) people.push(personPlace(w, a, area.base));
  }
  // the nearest of those who are on the roads, which changes all the time
  const pl = player(w), from = pl.area === OVERWORLD_ID ? pl : ROADS_FROM;
  for (const camp of w.travel ? [false, true] : []) {
    const at = nearestParty(w, from, camp);
    if (at) out.push({ area: OVERWORLD_ID, x: at.x, y: at.y + 44, group: COUNTRY, label: camp ? "NEAREST HALT WITH PEOPLE AT IT" : "NEAREST PARTY ON THE ROAD", kind: "TRAVELERS", note: `WHO: ${at.key.replace(/\.\d+$/, "").replace(/_/g, " ").toUpperCase()}` });
  }
  // by trade, so one of a kind is quick to find
  people.sort((a, b) => (a.kind ?? "").localeCompare(b.kind ?? "") || a.label.localeCompare(b.label));
  const all = [...out.filter((p) => !p.sub), ...out.filter((p) => p.sub), ...people];
  return PLACE_FOLDERS.flatMap((f) => all.filter((p) => p.group === f));
}

/**
 * Put the actor at (x, y) in an area, nudged to the nearest free spot (a ring
 * search, so a room's centre that holds a table still works). Crosses areas
 * through enterArea. False (and nothing moves) if no free spot is near.
 */
export function teleportTo(w: World, a: Actor, areaId: string, x: number, y: number): boolean {
  if (!AREAS[areaId] && !w.specs?.has(areaId)) return false;
  const area = getArea(w, areaId);
  area.layAround(Math.floor(x / TS), Math.floor(y / TS));
  const bodies = actorBoxes(w, areaId, a.id), size = actorDef(a).body.box;
  let spot: { x: number; y: number } | null = null;
  for (let r = 0; r <= 12 && !spot; r++) {
    for (let dy = -r; dy <= r && !spot; dy++) for (let dx = -r; dx <= r && !spot; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      const px = Math.round(x + dx * 4), py = Math.round(y + dy * 4);
      if (boxFree(area, px, py, bodies, size)) spot = { x: px, y: py };
    }
  }
  if (!spot) return false;
  if (a.area !== areaId) enterArea(w, a, areaId, spot.x, spot.y);
  a.x = spot.x; a.y = spot.y; a.vx = 0; a.vy = 0;
  a.task = null; a.queue = [];
  return true;
}
