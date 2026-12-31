// Where a blueprint may go, and taking things apart: placement validity, the
// salvage rules and the `deconstruct` effect live here (sim, testable headless),
// not in the renderer. The build menu only asks `placement()` / `salvageCheck()`
// and acts through sim/commands.ts; an effect re-validates when it fires (the
// world may have changed). Turning a blueprint into the thing is sim/construct.ts.
import { RECIPES, BUILD_REACH, AUTHORED_SALVAGE, isBlueprint, placeRule, planOf, recipeForProp, turns, type Cost, type Recipe } from "../content/build";
import { SIDES, STEP, mountFront, mountPoint, mountTile, type Side } from "../content/facing";
import { TS, T, isSolidT } from "../content/tiles";
import { boxOf, propDef } from "../content/props";
import { planOfWall } from "../content/walls";
import { FLAGS } from "../content/flags";
import { inDungeon } from "../content/levels";
import { lodeAt } from "../content/geology";
import { ITEM_NAMES, isCritical } from "../content/items";
import { emit, type Actor, type World } from "../world/world";
import { hangsOn, type Area, type PropInst } from "../world/area";
import { solidActors } from "../world/presence";
import type { ItemId } from "../content/items";
import { countItem, giveItem, dropSpot, spawnLoose, tossFrom } from "./inventory";
import { actorBox, actorBoxes, propBlocks } from "./collision";
import type { Box } from "./reach";
import { learnPlans, recipeKnown } from "./analysis";
import { actorMessage } from "./messages";
import { witness } from "./reactions";
import { capable } from "../content/actors";
import { powered } from "./actorStats";
import { HOUSE_HANG } from "../content/houseWalls";
import { fittedIn, houseOn } from "../world/houses";
import { SHAFTS, closeShaft, isShaft, shaftBlock, type ShaftBlock } from "./shafts";

export type BuildBlock = "unknown" | "cost" | "solid" | "occupied" | "noWall" | "wallFace" | "house" | "going" | ShaftBlock;
export type Placement = { ok: true } | { ok: false; reason: BuildBlock };

export const BLOCK_TEXT: Record<BuildBlock, string> = {
  unknown: "YOU DON'T KNOW HOW TO BUILD THAT",
  cost: "NOT ENOUGH MATERIALS",
  solid: "CAN'T BUILD THERE",
  occupied: "SOMETHING IS IN THE WAY",
  noWall: "MUST HANG ON A WALL",
  wallFace: "THERE IS NO FLOOR ON THAT SIDE OF IT",
  house: "NOT INSIDE SOMEBODY'S HOUSE",
  going: "THAT WALL IS TO BE TAKEN APART",
  noBelow: "THERE IS NO WAY DOWN FROM HERE",
  noAbove: "THERE IS NO WAY UP FROM HERE",
  noStep: "LEAVE ROOM IN FRONT OF IT TO CLIMB",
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
/** Anchor of a recipe's prop on a tile, turned to `dir`. What hangs on a wall hangs at the foot of that side of its tile
 * (content/facing.ts: mountPoint); on the south that is where the dungeon builder puts its wall torches, banners and chains. */
/** On the inside of a house's north wall things hang at the height the room's own fittings do. */
const hang = (area: Area | undefined, tx: number, ty: number) => (area && fittedIn(area, tx * TS + 8, ty * TS + 16) ? HOUSE_HANG : 0);
export function recipeAnchor(recipe: string, tx: number, ty: number, area?: Area, dir: Side = "s") {
  const r = RECIPES[recipe];
  if (!r || placeRule(r) !== "wall") return buildAnchor(tx, ty);
  const at = mountPoint(tx, ty, dir);
  return dir === "s" ? { x: at.x, y: at.y - hang(area, tx, ty) } : at;
}

const actorTile = (a: Actor) => ({ tx: Math.floor(a.x / TS), ty: Math.floor((a.y - 3) / TS) });
const inReach = (a: Actor, tx: number, ty: number) => {
  const t = actorTile(a);
  return Math.max(Math.abs(tx - t.tx), Math.abs(ty - t.ty)) <= BUILD_REACH;
};

/**
 * Space a floor recipe claims on tile (tx, ty), in px [x0, y0, x1, y1]: the
 * tile itself plus the prop's collision box (wide props like the bench and
 * the table spill into the neighbouring tiles, to either side or, turned end
 * on, up the map from the tile).
 */
export function footprint(r: Recipe, tx: number, ty: number, dir: Side = "s"): Box {
  const x0 = tx * TS, y0 = ty * TS, x1 = x0 + TS, y1 = y0 + TS;
  const bx = boxOf(r.prop, dir);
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

/** Where-only check for a floor recipe. */
function floorSite(w: World, area: Area, r: Recipe, tx: number, ty: number, dir: Side): Placement {
  if (tx < 0 || ty < 0 || tx >= area.w || ty >= area.h || isSolidT(area.grid[ty * area.w + tx])) return { ok: false, reason: "solid" };
  // (what is somebody's is not walled up, and the holes in it are not the golem's to stop)
  if (r.wall !== undefined && houseOn(area, tx, ty)) return { ok: false, reason: "house" };
  const fp = footprint(r, tx, ty, dir);
  for (let y = Math.floor(fp[1] / TS); y <= Math.floor((fp[3] - 0.01) / TS); y++)
    for (let x = Math.floor(fp[0] / TS); x <= Math.floor((fp[2] - 0.01) / TS); x++)
      if (isSolidT(area.tile(x, y))) return { ok: false, reason: "solid" };
  const [x0, y0, x1, y1] = fp;
  const margin = Math.max(40, area.propMargin); // rune clearance and overlapping footprints
  for (const p of area.propsIn(x0 - margin, y0 - margin, x1 + margin, y1 + margin)) {
    // Rune circles keep a clear ring; any prop anchored in the footprint or a blocking box overlapping it occupies it.
    if (propDef(p.kind).rune && Math.hypot(p.x - (tx * TS + 8), p.y - (ty * TS + 8)) < 40) return { ok: false, reason: "occupied" };
    if (propDef(p.kind).wallMounted) continue;
    if (p.x >= x0 && p.x < x1 && p.y > y0 && p.y <= y1 + 2 && !(p.taken && !propBlocks(p))) return { ok: false, reason: "occupied" };
    // (another blueprint claims all of its ground, whether or not anything has been put into it)
    const plan = planOf(p), at = propTile(p);
    if (plan ? overlaps(footprint(plan, at.tx, at.ty, p.dir), fp) : p.box && propBlocks(p) && overlaps(p.box, fp)) return { ok: false, reason: "occupied" };
  }
  if (area.ritual) {
    const c = area.ritualPos;
    const mx = tx * TS + 8, my = ty * TS + 8;
    if (Math.hypot(c.x - mx, c.y - my) < 64) return { ok: false, reason: "occupied" };
  }
  if (rootedIn(w, area, fp)) return { ok: false, reason: "occupied" };
  return { ok: true };
}

/**
 * Where-only check for a wall recipe: side `dir` of a plain WALL tile, built or there from the first (not a door, cracked
 * wall, pillar or rubble, so tutorial walls are never covered), with open floor against that side, which is where
 * whoever hangs it stands. One wall-mounted prop on each side of a tile.
 */
function wallSite(area: Area, tx: number, ty: number, dir: Side): Placement {
  if (tx < 0 || ty < 0 || tx >= area.w || ty >= area.h) return { ok: false, reason: "noWall" };
  if (area.tile(tx, ty) !== T.WALL) return { ok: false, reason: "noWall" };
  if (isSolidT(area.tile(tx + STEP[dir][0], ty + STEP[dir][1]))) return { ok: false, reason: "wallFace" };
  // (one of the halls' own that is marked comes down only with nothing on it: removeCheck)
  const wall = area.wallAt(tx, ty);
  if (wall?.decon && area.isOldWall(wall)) return { ok: false, reason: "going" };
  const at = mountPoint(tx, ty, dir), ax = at.x, ay = dir === "s" ? at.y - hang(area, tx, ty) : at.y;
  for (const p of area.propsIn(ax - 12, ay - 16, ax + 12, ay + 16)) {
    if (!propDef(p.kind).wallMounted || (p.dir ?? "s") !== dir) continue;
    if (hangsOn(p, tx, ty) || (dir === "s" && Math.abs(p.x - ax) < 12 && Math.abs(p.y - ay) < 8)) return { ok: false, reason: "occupied" };
  }
  return { ok: true };
}

/** Is (tx, ty) a site this recipe could stand on (whoever is asking)? */
export function siteFor(w: World, area: Area, recipe: string, tx: number, ty: number, dir: Side = "s"): Placement {
  const r = RECIPES[recipe];
  if (!r) return { ok: false, reason: "unknown" };
  const site = placeRule(r) === "wall" ? wallSite(area, tx, ty, dir) : floorSite(w, area, r, tx, ty, dir);
  // a ladder to another level has to have somewhere to come out (sim/shafts.ts)
  const shut = site.ok && isShaft(r.prop) ? shaftBlock(w, area, SHAFTS[r.prop], tx, ty) : null;
  return shut ? { ok: false, reason: shut } : site;
}

/**
 * May `a` set down a blueprint of `recipe` on tile (tx, ty)? It has to know how to build the thing, and the thing has to
 * fit there. How far off the tile is does not matter, nor whether there is anything to build it from yet.
 */
export function placement(w: World, a: Actor, area: Area, recipe: string, tx: number, ty: number, dir: Side = "s"): Placement {
  const can = canPlan(w, a, recipe);
  return can.ok ? siteFor(w, area, recipe, tx, ty, dir) : can;
}

/**
 * The way a recipe goes on this tile, for somebody who has turned it to `want`: that way if it fits so, or for something
 * that hangs on a wall whichever side of the wall will take it. (`want` if none does, so that it is `want` that is refused.)
 */
export function fitting(w: World, area: Area, recipe: string, tx: number, ty: number, want: Side): Side {
  const r = RECIPES[recipe];
  if (!r || !turns(r)) return "s";
  if (placeRule(r) !== "wall" || siteFor(w, area, recipe, tx, ty, want).ok) return want;
  return SIDES.find((d) => siteFor(w, area, recipe, tx, ty, d).ok) ?? want;
}

// ---------------------------------------------------------------- deconstruction
export type DeconBlock = "none" | "fixed" | "reach" | "holds" | "hung";
export type Deconstruct = { ok: true; prop: PropInst; refund: Cost[] } | { ok: false; reason: DeconBlock; prop?: PropInst; /** holds: what still rests on / is kept in the prop. */ item?: ItemId };

export const DECON_TEXT: Record<DeconBlock, string> = {
  none: "NOTHING TO TAKE APART HERE",
  fixed: "THAT CAN'T BE TAKEN APART",
  reach: "TOO FAR AWAY",
  holds: "TAKE WHAT IS ON IT FIRST",
  hung: "SOMETHING HANGS ON THAT WALL. TAKE IT DOWN FIRST",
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
export const propTile = (p: PropInst) => (p.dir && propDef(p.kind).wallMounted ? mountTile(p) : { tx: Math.floor(p.x / TS), ty: Math.floor((p.y - 1) / TS) });

/** What hangs on a built wall, blueprints with it: what has to come down before the wall does. */
export const hungOn = (area: Area, wall: PropInst): PropInst[] => { const t = propTile(wall); return hungOnTile(area, t.tx, t.ty); };
/** The same of any wall tile. */
export function hungOnTile(area: Area, tx: number, ty: number): PropInst[] {
  const x = tx * TS, y = ty * TS;
  return area.propsIn(x - 2, y - 2, x + TS + 2, y + TS + 2).filter((p) => hangsOn(p, tx, ty));
}

/** Can the build menu's Remove tool do anything about it: call off a blueprint, or have the thing taken apart? */
export const isRemovable = (p: PropInst) => isBlueprint(p) || isDeconstructable(p);

/**
 * The prop a remove cursor on tile (tx, ty) points at: one anchored in the
 * tile (removable ones first), else one whose footprint covers it. Rune
 * circles are never targets.
 */
export function deconTargetAt(area: Area, tx: number, ty: number): PropInst | null {
  const x = tx * TS, y = ty * TS, m = Math.max(1, area.propMargin);
  const cands = area.propsIn(x - m, y - m, x + TS + m, y + TS + m).filter((p) => !propDef(p.kind).rune);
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
 * As `salvageCheck`, of a prop where it stands. One of the halls' own walls waits until what hangs on it has been taken down:
 * that is a thing by itself, and may be one that cannot go. (What is hung on a wall the golem built comes down with it.)
 */
export function removeCheck(area: Area, p: PropInst | undefined): Deconstruct {
  const chk = salvageCheck(p);
  return chk.ok && area.isOldWall(chk.prop) && hungOn(area, chk.prop).length ? { ok: false, reason: "hung", prop: chk.prop } : chk;
}

/**
 * The plan of the wall that whoever built the halls laid on this tile, if the golem may take it apart: once the tutorial is
 * over and the halls are its own. Null for bare rock and what has ore in it (that is mined: sim/mining.ts), for the rim
 * of the map, for a wall no side of which is open, for one that is a prop already, and anywhere but in the halls (a house's
 * walls are its owner's).
 */
export function oldWallAt(w: World, area: Area, tx: number, ty: number): string | null {
  if (!w.flags.has(FLAGS.tutorialDone) || !inDungeon(area.id, tx, ty) || area.tile(tx, ty) !== T.WALL || area.wallAt(tx, ty)) return null;
  const i = ty * area.w + tx;
  if (tx < 2 || ty < 2 || tx >= area.w - 2 || ty >= area.h - 2 || lodeAt(area.tvar[i])) return null;
  if (SIDES.every((d) => isSolidT(area.tile(tx + STEP[d][0], ty + STEP[d][1])))) return null;
  return planOfWall(area.style[i]) ?? null;
}

/**
 * Is the prop marked to be taken apart (the build menu's Remove tool), and can it be? Then that is what E on it does and
 * what a worker on Constructing comes for. Something resting on it is picked up first, as at a bench.
 */
export const condemned = (p: PropInst) => !!p.decon && !(p.item && !p.container && !p.taken) && salvageCheck(p).ok;

/** Can actor `a` take apart prop `propId` right now: a thing that can go (`salvageCheck`), a body that can do it, near enough. */
export function deconstructCheck(_w: World, a: Actor, area: Area, propId: string | undefined): Deconstruct {
  const chk = removeCheck(area, propId ? area.prop(propId) : undefined);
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
  // (what hangs on a wall comes down first, and gives back what it is made of as if it had been taken down by itself)
  if (propDef(p.kind).tile) for (const q of hungOn(area, p)) {
    const at = mountFront(q), back = isBlueprint(q) ? q.placed ?? [] : q.dyn ? salvageOf(q) ?? [] : [];
    area.removeProp(q.id);
    for (const c of back) spawnLoose(area, c.item, c.n, at.x, at.y, tossFrom(w, q, 6));
  }
  area.removeProp(p.id);
  if (isShaft(p.kind)) closeShaft(w, area.id, p);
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
