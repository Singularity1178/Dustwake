// Where a blueprint may go, and taking things apart: placement validity, the
// salvage rules and the `deconstruct` effect live here (sim, testable headless),
// not in the renderer. The build menu only asks `placement()` / `salvageCheck()`
// and acts through sim/commands.ts; an effect re-validates when it fires (the
// world may have changed). Turning a blueprint into the thing is sim/construct.ts.
import { RECIPES, BUILD_REACH, AUTHORED_SALVAGE, isBlueprint, placeRule, planOf, recipeForProp, type Cost, type Recipe } from "../content/build";
import { TS, T, isSolidT } from "../content/tiles";
import { propDef } from "../content/props";
import { ITEM_NAMES, isCritical } from "../content/items";
import { emit, type Actor, type World } from "../world/world";
import type { Area, PropInst } from "../world/area";
import { solidActors } from "../world/presence";
import type { ItemId } from "../content/items";
import { countItem, giveItem, dropSpot, spawnLoose, tossFrom } from "./inventory";
import { actorBox, actorBoxes, propBlocks } from "./collision";
import type { Box } from "./reach";
import { learnPlans, recipeKnown } from "./analysis";
import { actorMessage } from "./messages";
import { witness } from "./reactions";
import { capable } from "../content/actors";
import { socketPositions } from "../content/ritual";
import { powered } from "./actorStats";
import { ROOM_HANG } from "../content/town";

export type BuildBlock = "unknown" | "cost" | "solid" | "occupied" | "noWall" | "wallFace";
export type Placement = { ok: true } | { ok: false; reason: BuildBlock };

export const BLOCK_TEXT: Record<BuildBlock, string> = {
  unknown: "YOU DON'T KNOW HOW TO BUILD THAT",
  cost: "NOT ENOUGH MATERIALS",
  solid: "CAN'T BUILD THERE",
  occupied: "SOMETHING IS IN THE WAY",
  noWall: "MUST HANG ON A WALL",
  wallFace: "ONLY ON A WALL FACE WITH FLOOR BELOW",
};

/** Does `a` know how to build it: all it takes to set down a blueprint, wherever that goes. */
export function canPlan(w: World, a: Actor, recipe: string): Placement {
  const r = RECIPES[recipe];
  return r && capable(a, "build") && powered(a) && recipeKnown(w, a, r) ? { ok: true } : { ok: false, reason: "unknown" };
}
/** Could `a` build it now, start to finish, out of its own pack (the catalog's "can build")? */
export function canBuild(w: World, a: Actor, recipe: string): Placement {
  const known = canPlan(w, a, recipe);
  if (known.ok && !RECIPES[recipe].cost.every((c) => countItem(a, c.item) >= c.n)) return { ok: false, reason: "cost" };
  return known;
}

/** Anchor (feet) of a floor prop built on a tile. */
export const buildAnchor = (tx: number, ty: number) => ({ x: tx * TS + 8, y: ty * TS + 14 });
/**
 * Anchor of a recipe's prop on a tile. Wall props hang at the bottom edge of
 * their wall tile (tx*16+8, ty*16+16): the same anchor the dungeon builder gives
 * its wall torches, banners and chains, so they sort just in front of the wall.
 */
/** In a lived-in room (its wall is two tiles high) things hang at the height the room's own fittings do. */
const hang = (area?: Area) => (area?.base.interior ? ROOM_HANG : 0);
export function recipeAnchor(recipe: string, tx: number, ty: number, area?: Area) {
  const r = RECIPES[recipe];
  return r && placeRule(r) === "wall" ? { x: tx * TS + 8, y: ty * TS + 16 - hang(area) } : buildAnchor(tx, ty);
}

const actorTile = (a: Actor) => ({ tx: Math.floor(a.x / TS), ty: Math.floor((a.y - 3) / TS) });
const inReach = (a: Actor, tx: number, ty: number) => {
  const t = actorTile(a);
  return Math.max(Math.abs(tx - t.tx), Math.abs(ty - t.ty)) <= BUILD_REACH;
};

/**
 * Space a floor recipe claims on tile (tx, ty), in px [x0, y0, x1, y1]: the
 * tile itself plus the prop's collision box (wide props like the bench and
 * the table spill into the neighbouring tiles).
 */
export function footprint(r: Recipe, tx: number, ty: number): Box {
  const x0 = tx * TS, y0 = ty * TS, x1 = x0 + TS, y1 = y0 + TS;
  const bx = propDef(r.prop).box;
  if (!bx) return [x0, y0, x1, y1];
  const a = buildAnchor(tx, ty);
  return [Math.min(x0, a.x - bx[0] / 2), Math.min(y0, a.y - bx[1]), Math.max(x1, a.x + bx[0] / 2), Math.max(y1, a.y)];
}

export const overlaps = (a: Box, b: Box) => a[2] > b[0] && a[0] < b[2] && a[3] > b[1] && a[1] < b[3];

/** Does a body stand in `box` that will not leave it by itself (the guardian, a golem with no core)? Anyone else can walk off, and is asked to when building starts (sim/construct.ts). */
function rootedIn(w: World, area: Area, box: Box): boolean {
  return solidActors(w).some((a) => {
    const b = a.area === area.id && !(capable(a, "move") && powered(a)) ? actorBox(a) : null;
    return !!b && overlaps(b, box);
  });
}

/** The broken thing on tile (tx, ty) that this recipe mends by being built over it (`Recipe.mends`), if there is one. */
export function mendable(area: Area, r: Recipe, tx: number, ty: number): PropInst | null {
  if (!r.mends) return null;
  const x = tx * TS, y = ty * TS, here = (p: PropInst) => { const t = propTile(p); return t.tx === tx && t.ty === ty; };
  return area.propsIn(x, y, x + TS, y + TS).find((p) => !!r.mends![p.kind] && here(p)) ?? null;
}

/** Where-only check for a floor recipe. */
function floorSite(w: World, area: Area, r: Recipe, tx: number, ty: number): Placement {
  if (tx < 0 || ty < 0 || tx >= area.w || ty >= area.h || isSolidT(area.grid[ty * area.w + tx])) return { ok: false, reason: "solid" };
  const fp = footprint(r, tx, ty);
  for (let y = Math.floor(fp[1] / TS); y <= Math.floor((fp[3] - 0.01) / TS); y++)
    for (let x = Math.floor(fp[0] / TS); x <= Math.floor((fp[2] - 0.01) / TS); x++)
      if (isSolidT(area.tile(x, y))) return { ok: false, reason: "solid" };
  const [x0, y0, x1, y1] = fp;
  const margin = Math.max(40, area.propMargin), old = mendable(area, r, tx, ty); // rune clearance and overlapping footprints
  for (const p of area.propsIn(x0 - margin, y0 - margin, x1 + margin, y1 + margin)) {
    if (p === old) continue; // (it is what this is built over)
    // Rune circles keep a clear ring; any prop anchored in the footprint or a blocking box overlapping it occupies it.
    if (propDef(p.kind).rune && Math.hypot(p.x - (tx * TS + 8), p.y - (ty * TS + 8)) < 40) return { ok: false, reason: "occupied" };
    if (propDef(p.kind).wallMounted) continue;
    if (p.x >= x0 && p.x < x1 && p.y > y0 && p.y <= y1 + 2 && !(p.taken && !propBlocks(p))) return { ok: false, reason: "occupied" };
    // (another blueprint claims all of its ground, whether or not anything has been put into it)
    const plan = planOf(p), at = propTile(p);
    if (plan ? overlaps(footprint(plan, at.tx, at.ty), fp) : p.box && propBlocks(p) && overlaps(p.box, fp)) return { ok: false, reason: "occupied" };
  }
  if (area.ritual) {
    const c = area.ritualPos;
    const mx = tx * TS + 8, my = ty * TS + 8;
    if (Math.hypot(c.x - mx, c.y - my) < 64 || socketPositions(c).some((s) => Math.hypot(s.x - mx, s.y - my) < 20)) return { ok: false, reason: "occupied" };
  }
  if (rootedIn(w, area, fp)) return { ok: false, reason: "occupied" };
  return { ok: true };
}

/**
 * Where-only check for a wall recipe. "On a wall" means the visible (south)
 * face of a plain WALL tile: the tile itself is WALL (not a door, cracked wall,
 * pillar or rubble, so tutorial walls are never covered) and the tile directly
 * below it is open floor, which is where the face shows and where the golem
 * stands to reach it. Side and back faces aren't drawn in this 3/4 view, so
 * they can't carry anything. One wall-mounted prop per face tile.
 */
function wallSite(area: Area, tx: number, ty: number): Placement {
  if (tx < 0 || ty < 0 || tx >= area.w || ty >= area.h) return { ok: false, reason: "noWall" };
  // (indoors the row of wall by the floor is T.FRONT, so that lamps light the whole of a two-tile wall: townInteriors.ts)
  const t = area.tile(tx, ty);
  if (t !== T.WALL && !(t === T.FRONT && area.base.interior)) return { ok: false, reason: "noWall" };
  if (isSolidT(area.tile(tx, ty + 1))) return { ok: false, reason: "wallFace" };
  const ax = tx * TS + 8, ay = ty * TS + 16 - hang(area);
  for (const p of area.propsIn(ax - 12, ay - 8, ax + 12, ay + 8)) {
    if (propDef(p.kind).wallMounted && Math.abs(p.x - ax) < 12 && Math.abs(p.y - ay) < 8) return { ok: false, reason: "occupied" };
  }
  return { ok: true };
}

/** Is (tx, ty) a site this recipe could stand on (whoever is asking)? */
export function siteFor(w: World, area: Area, recipe: string, tx: number, ty: number): Placement {
  const r = RECIPES[recipe];
  if (!r) return { ok: false, reason: "unknown" };
  return placeRule(r) === "wall" ? wallSite(area, tx, ty) : floorSite(w, area, r, tx, ty);
}

/**
 * May `a` set down a blueprint of `recipe` on tile (tx, ty)? It has to know how to build the thing, and the thing has to
 * fit there. How far off the tile is does not matter, nor whether there is anything to build it from yet.
 */
export function placement(w: World, a: Actor, area: Area, recipe: string, tx: number, ty: number): Placement {
  const can = canPlan(w, a, recipe);
  return can.ok ? siteFor(w, area, recipe, tx, ty) : can;
}

// ---------------------------------------------------------------- deconstruction
export type DeconBlock = "none" | "fixed" | "reach" | "holds";
export type Deconstruct = { ok: true; prop: PropInst; refund: Cost[] } | { ok: false; reason: DeconBlock; prop?: PropInst; /** holds: what still rests on / is kept in the prop. */ item?: ItemId };

export const DECON_TEXT: Record<DeconBlock, string> = {
  none: "NOTHING TO TAKE APART HERE",
  fixed: "THAT CAN'T BE TAKEN APART",
  reach: "TOO FAR AWAY",
  holds: "TAKE WHAT IS ON IT FIRST",
};
/** The refusal in words (a prop that still holds something names it). */
export const deconMessage = (chk: Extract<Deconstruct, { ok: false }>) =>
  chk.reason === "holds" && chk.item ? `TAKE THE ${ITEM_NAMES[chk.item]} FIRST` : DECON_TEXT[chk.reason];

/**
 * What taking a prop apart gives back, or null if it can't be. A built prop
 * refunds what it cost when it was built (`refund`; older saves didn't record
 * it: the cost of its recipe, else the recipe for its kind). An authored prop
 * only if its kind has a row in AUTHORED_SALVAGE (every kind a recipe builds is
 * one): the full cost of the recipe that makes it, crafted materials included.
 */
function salvageSource(p: PropInst): readonly Cost[] | null {
  // (a blueprint is called off, not taken apart: it gives back what was put into it, never what it would have cost)
  if (isBlueprint(p)) return null;
  if (p.dyn) {
    if (p.refund) return p.refund;
    const id = p.recipe && RECIPES[p.recipe] ? p.recipe : recipeForProp(p.kind);
    return id ? RECIPES[id].cost : null;
  }
  const s = AUTHORED_SALVAGE[p.kind];
  if (!s) return null;
  if ("refund" in s) return s.refund;
  const r = RECIPES[s.recipe];
  return r ? r.cost : null;
}
// Copy only when a caller needs the refund, not when testing cursor highlights.
export function salvageOf(p: PropInst): Cost[] | null {
  return salvageSource(p)?.map((c) => ({ ...c })) ?? null;
}
export const isDeconstructable = (p: PropInst) => salvageSource(p) !== null;

/** Tile a prop is anchored in (wall props: their wall tile). */
export const propTile = (p: PropInst) => ({ tx: Math.floor(p.x / TS), ty: Math.floor((p.y - 1) / TS) });

/** Can the build menu's Remove tool do anything about it: call off a blueprint, or have the thing taken apart? */
export const isRemovable = (p: PropInst) => isBlueprint(p) || isDeconstructable(p);

/**
 * The prop a remove cursor on tile (tx, ty) points at: one anchored in the
 * tile (removable ones first), else one whose footprint covers it. Rune
 * circles are never targets.
 */
export function deconTargetAt(area: Area, tx: number, ty: number): PropInst | null {
  const x = tx * TS, y = ty * TS, m = Math.max(1, area.propMargin);
  const cands = area.propsIn(x - m, y - m, x + TS + m, y + TS + m).filter((p) => !propDef(p.kind).rune && p.kind !== "pedestal");
  const anchored = cands.filter((p) => { const t = propTile(p); return t.tx === tx && t.ty === ty; });
  const pick = anchored.find(isRemovable) ?? anchored[0];
  if (pick) return pick;
  const r: Box = [tx * TS, ty * TS, tx * TS + TS, ty * TS + TS];
  const boxed = cands.filter((p) => p.box && (propBlocks(p) || isBlueprint(p)) && overlaps(p.box, r));
  return boxed.find(isRemovable) ?? boxed[0] ?? null;
}

/**
 * Can this prop be taken apart at all, whoever is to do it? Refused while something
 * progress-critical (`isCritical`) still rests on it or is kept in it: the
 * dungeon workbench holds the rune chisel, which the tutorial depends on.
 * Take the item first, then the prop can go. Anything else resting on a prop
 * is spilled onto the ground when it is taken apart.
 */
export function salvageCheck(p: PropInst | undefined): Deconstruct {
  if (!p) return { ok: false, reason: "none" };
  const refund = salvageOf(p);
  if (!refund) return { ok: false, reason: "fixed", prop: p };
  if (p.item && !p.taken && isCritical(p.item)) return { ok: false, reason: "holds", prop: p, item: p.item };
  const critical = p.inventory?.find((s) => s && isCritical(s.item));
  if (critical) return { ok: false, reason: "holds", prop: p, item: critical.item };
  return { ok: true, prop: p, refund };
}

/**
 * Is the prop marked to be taken apart (the build menu's Remove tool), and can it be? Then that is what E on it does and
 * what a worker on Constructing comes for. Something resting on it is picked up first, as at a bench.
 */
export const condemned = (p: PropInst) => !!p.decon && !(p.item && !p.container && !p.taken) && salvageCheck(p).ok;

/** Can actor `a` take apart prop `propId` right now: a thing that can go (`salvageCheck`), a body that can do it, near enough. */
export function deconstructCheck(_w: World, a: Actor, area: Area, propId: string | undefined): Deconstruct {
  const chk = salvageCheck(propId ? area.prop(propId) : undefined);
  if (!chk.prop) return chk;
  if (!capable(a, "build") || !powered(a)) return { ok: false, reason: "fixed", prop: chk.prop };
  if (!chk.ok) return chk;
  const t = propTile(chk.prop);
  return inReach(a, t.tx, t.ty) ? chk : { ok: false, reason: "reach", prop: chk.prop };
}

/**
 * The `deconstruct` effect. Re-validates, removes the prop (its light and
 * interactables follow via area.revision), spills anything non-critical resting
 * on or in it onto the ground, then refunds the full cost through giveItem, so a
 * full pack drops the overflow on the ground like any pickup.
 */
export function applyDeconstruct(w: World, a: Actor, area: Area, propId: string | undefined): boolean {
  const chk = deconstructCheck(w, a, area, propId);
  if (!chk.ok) { actorMessage(w, a, deconMessage(chk)); return false; }
  const p = chk.prop;
  const held = p.item && !p.taken ? p.item : undefined;
  const contents = p.inventory?.flatMap((s) => s ? [{ ...s }] : []) ?? [];
  area.removeProp(p.id);
  for (const s of contents) {
    const spot = dropSpot(area, a, actorBoxes(w, area.id, a.id)) ?? a;
    spawnLoose(area, s.item, s.n, spot.x, spot.y, tossFrom(w, p));
  }
  if (held) {
    const spot = dropSpot(area, a, actorBoxes(w, area.id, a.id));
    const x = spot ? spot.x : a.x, y = spot ? spot.y : a.y;
    spawnLoose(area, held, 1, x, y, tossFrom(w, p));
    emit(w, { t: "itemDropped", actor: a.id, item: held, n: 1, x, y, reason: "overflow" });
  }
  for (const c of chk.refund) giveItem(w, a, c.item, c.n);
  emit(w, { t: "deconstructed", actor: a.id, prop: p.id, kind: p.kind, x: p.x, y: p.y });
  // (taking apart what it put up itself is nobody's business; what was there already is somebody's)
  if (a.id === w.playerId && !p.dyn) witness(w, area, { property: { x: p.x, y: p.y } });
  // Taking a thing apart reads its pattern as surely as scanning it, so no plan
  // is ever lost with the last example of its kind (the dungeon's only workbench),
  // whoever it was that took it apart.
  const fresh = learnPlans(w, a, p);
  if (fresh.length) emit(w, { t: "message", text: `PLAN LEARNED: ${fresh[0][1].name}` });
  return true;
}
