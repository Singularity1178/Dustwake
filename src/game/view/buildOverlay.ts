// How building shows on the map (presentation only):
//
//   - under every blueprint, the ground it claims: a faint blue wash with ticked corners, painted with the floor, that
//     fades as the thing goes up,
//   - over everything, on the finished frame: the mark on what is to be taken apart; and, by the tool in hand
//     (view/buildUi.ts), the plan held over the tile it points at (with the sides of walls it would fit, for one that hangs;
//     for a wall, the whole run that is being dragged out),
//     or what can be removed.
//
// Drawn on the world layer, so it sits exactly on the world's pixels.
import { placeRule, planOf, turns, RECIPES, isBlueprint } from "../content/build";
import { SIDES, STEP, asDir, type Side } from "../content/facing";
import { propDef } from "../content/props";
import { T, TS, WALL_RISE } from "../content/tiles";
import { footprint, isRemovable, placement, propTile, hungOnTile, recipeAnchor, removeCheck, siteFor } from "../sim/build";
import { builtShare } from "../sim/construct";
import { blueprintSprite, recipeSprite } from "../art/blueprints";
import { propArt } from "../art/damage";
import { planLook } from "./manaLook";
import { wallPlan } from "./wallPlans";
import type { PropInst } from "../world/area";
import type { Game } from "../game";

type Ctx = CanvasRenderingContext2D;

const FITS = { fill: "90,170,255", edge: "#9ccaff" }, NOT = { fill: "230,70,70", edge: "#ff7a6a" };
const AMBER = "#f0a040", AMBER_HOT = "#ffd070";
/** How far round the pointer the wall faces that would take a hanging thing are picked out (tiles). */
const FACES = 6;

/** World-space bounds of what is drawn for a prop (its tile, if it has no sprite). */
export function spriteBounds(p: PropInst): { x: number; y: number; w: number; h: number } {
  const def = propDef(p.kind), plan = planOf(p);
  const s = isBlueprint(p) ? plan && recipeSprite(plan, plan.v, p.dir) : propArt(p, p.v, def.alt === "lit" ? !!p.lit : def.alt === "taken" ? p.taken : p.open);
  if (!s) { const t = propTile(p); return { x: t.tx * TS, y: t.ty * TS, w: TS, h: TS }; }
  return { x: Math.round(p.x - s.ax), y: Math.round(p.y - s.ay), w: s.w, h: s.h };
}

/** Corner ticks round a box, `k` px long. */
function corners(ctx: Ctx, x: number, y: number, w: number, h: number, k: number) {
  for (const [cx, cy, sx, sy] of [[x, y, 1, 1], [x + w - 1, y, -1, 1], [x, y + h - 1, 1, -1], [x + w - 1, y + h - 1, -1, -1]]) {
    ctx.fillRect(sx > 0 ? cx : cx - k + 1, cy, k, 1);
    ctx.fillRect(cx, sy > 0 ? cy + 1 : cy - k + 1, 1, k - 1);
  }
}
function outline(ctx: Ctx, x: number, y: number, w: number, h: number) {
  ctx.fillRect(x, y, w, 1); ctx.fillRect(x, y + h - 1, w, 1); ctx.fillRect(x, y + 1, 1, h - 2); ctx.fillRect(x + w - 1, y + 1, 1, h - 2);
}

/** The ground a blueprint claims, onto the scene and emissive buffers, under everything that stands (a plan on a wall claims none). `glow`: how much its ink shines, 0..1. */
export function drawPlanGround(p: PropInst, sc: Ctx, ec: Ctx, camX: number, camY: number, glow: number) {
  const r = planOf(p);
  if (!r || placeRule(r) === "wall") return;
  const t = propTile(p), b = footprint(r, t.tx, t.ty, p.dir), k = 1 - 0.75 * builtShare(p);
  const x = Math.round(b[0] - camX), y = Math.round(b[1] - camY), w = Math.round(b[2] - b[0]), h = Math.round(b[3] - b[1]);
  for (const [ctx, wash, line] of [[sc, 0.17, 0.6], [ec, 0.06 * glow, 0.28 * glow]] as const) {
    ctx.globalAlpha = wash * k; ctx.fillStyle = "#4a86dc"; ctx.fillRect(x, y, w, h);
    ctx.globalAlpha = line * k; ctx.fillStyle = "#a8d0ff"; corners(ctx, x, y, w, h, 4);
    ctx.globalAlpha = 1;
  }
}

/** What building shows over the lit frame. */
export function drawBuildMarks(g: Game, ctx: Ctx, camX: number, camY: number) {
  const ui = g.hud?.build;
  if (!ui || !g.screens.has("play")) return;
  for (const p of g.area.marked()) drawCondemned(p, ctx, camX, camY, g.vw, g.vh);
  if (!ui.tool || !g.screens.is("play")) return;
  if (ui.tool.kind === "remove") drawRemovable(g, ctx, camX, camY); else drawGhost(g, ui.tool.recipe, ctx, camX, camY);
  ctx.globalAlpha = 1;
}

/** The mark on a thing to be taken apart: a small amber cross on a dark plate, over the middle of it. */
function drawCondemned(p: PropInst, ctx: Ctx, camX: number, camY: number, vw: number, vh: number) {
  const b = spriteBounds(p), x = Math.round(b.x + b.w / 2 - camX) - 4, y = Math.round(b.y + b.h / 2 - camY) - 4;
  if (x < -9 || y < -9 || x > vw || y > vh) return;
  ctx.globalAlpha = 0.8; ctx.fillStyle = "#140c08"; ctx.fillRect(x, y + 1, 9, 7); ctx.fillRect(x + 1, y, 7, 9);
  ctx.globalAlpha = 1; ctx.fillStyle = AMBER;
  for (let i = 0; i < 5; i++) { ctx.fillRect(x + 2 + i, y + 2 + i, 1, 1); ctx.fillRect(x + 6 - i, y + 2 + i, 1, 1); }
}

/** The plan in hand, over the tile the pointer is on: blue where it fits, red where it does not. */
function drawGhost(g: Game, recipe: string, ctx: Ctx, camX: number, camY: number) {
  const r = RECIPES[recipe], ui = g.hud.build, at = ui.pointed(), run = ui.stretch();
  if (!r || !(at || run.length)) return;
  const pulse = 0.2 + 0.08 * Math.sin(g.t * 6);
  const wash = (b: readonly number[], c: typeof FITS) => {
    const x = Math.round(b[0] - camX), y = Math.round(b[1] - camY), w = Math.round(b[2] - b[0]), h = Math.round(b[3] - b[1]);
    ctx.fillStyle = `rgba(${c.fill},${pulse})`; ctx.fillRect(x, y, w, h);
    ctx.fillStyle = c.edge; outline(ctx, x, y, w, h);
  };
  const put = (tx: number, ty: number, dir: Side, ok: boolean, v?: number) => {
    const s = blueprintSprite(recipe, 0, { bad: !ok, v, dir: asDir(dir).dir }), a = recipeAnchor(recipe, tx, ty, g.area, dir);
    if (s) ctx.drawImage(s.a, Math.round(a.x - s.ax - camX), Math.round(a.y - s.ay - camY));
  };
  // a wall: the tile, or all of the run that is being dragged out, each joined to the next as it will stand
  if (r.wall !== undefined) {
    const tiles = run.length ? run : [at!], laid = new Set(tiles.map((t) => `${t.tx},${t.ty}`));
    const fits = tiles.map((t) => placement(g.world, g.pl, g.area, recipe, t.tx, t.ty).ok);
    tiles.forEach((t, i) => { ctx.fillStyle = `rgba(${(fits[i] ? FITS : NOT).fill},${pulse})`; ctx.fillRect(t.tx * TS - camX, t.ty * TS - camY, TS, TS); });
    tiles.map((t, i) => ({ t, ok: fits[i] })).sort((p, q) => p.t.ty - q.t.ty).forEach(({ t, ok }) => put(t.tx, t.ty, "s", ok, wallPlan(g.area, recipe, t.tx, t.ty, laid)));
    return;
  }
  const { tx: X, ty: Y } = at!, way = ui.wayAt(at!), ok = placement(g.world, g.pl, g.area, recipe, X, Y, way).ok, c = ok ? FITS : NOT;
  if (placeRule(r) === "wall") {
    // the sides of the walls round the pointer that it would fit, fainter further off, so the rule reads at a glance
    for (let j = -FACES; j <= FACES; j++) for (let i = -FACES; i <= FACES; i++) {
      const tx = X + i, ty = Y + j, d = Math.hypot(i, j);
      if (d > FACES || g.area.tile(tx, ty) !== T.WALL) continue;
      for (const side of SIDES) {
        if ((!d && side === way) || !siteFor(g.world, g.area, recipe, tx, ty, side).ok) continue;
        ctx.fillStyle = FITS.edge; ctx.globalAlpha = (0.75 + 0.2 * Math.sin(g.t * 5)) * (1 - (d / (FACES + 1)) ** 2);
        ctx.fillRect(...sideLine(tx * TS - camX, ty * TS - camY, side));
      }
    }
    ctx.globalAlpha = 1;
    wash([X * TS, Y * TS, (X + 1) * TS, (Y + 1) * TS], c);
    ctx.fillStyle = c.edge; ctx.fillRect(...sideLine(X * TS - camX, Y * TS - camY, way));
  } else {
    const b = footprint(r, X, Y, way);
    wash(b, c);
    if (turns(r)) arrow(ctx, (b[0] + b[2]) / 2 - camX, (b[1] + b[3]) / 2 - camY, (b[2] - b[0]) / 2, (b[3] - b[1]) / 2, way, c.edge);
  }
  put(X, Y, way, ok, planLook(g.area, recipe, X, Y));
}
/** The line along one side of a wall tile at (x, y) on the frame. (Its north side is seen where its top ends: content/tiles.ts WALL_RISE.) */
const sideLine = (x: number, y: number, d: Side): [number, number, number, number] =>
  d === "s" ? [x + 3, y + TS - 2, TS - 6, 2] : d === "n" ? [x + 3, y - WALL_RISE - 1, TS - 6, 2] : [d === "e" ? x + TS - 1 : x - 1, y - 2, 2, TS - 5];
/** A small arrowhead outside a footprint (its middle and half its size), on the side the thing faces. */
function arrow(ctx: Ctx, cx: number, cy: number, hw: number, hh: number, d: Side, col: string) {
  const [dx, dy] = STEP[d], x = Math.round(cx + dx * (hw + 5)), y = Math.round(cy + dy * (hh + 5));
  ctx.fillStyle = col;
  for (let i = 0; i < 3; i++) { const half = 2 - i, at = i - 1; if (dx) ctx.fillRect(x + dx * at, y - half, 1, half * 2 + 1); else ctx.fillRect(x - half, y + dy * at, half * 2 + 1, 1); }
}

/** Everything in sight the Remove tool could do something about, and the one it points at. */
function drawRemovable(g: Game, ctx: Ctx, camX: number, camY: number) {
  const target = g.hud.build.target(), blink = 0.4 + 0.22 * Math.sin(g.t * 5);
  for (const p of g.area.propsIn(camX - 32, camY - 16, camX + g.vw + 32, camY + g.vh + 48)) {
    if (!isRemovable(p)) continue;
    const b = spriteBounds(p);
    ctx.globalAlpha = p === target ? 1 : blink; ctx.fillStyle = p === target ? AMBER_HOT : AMBER;
    corners(ctx, b.x - camX - 1, b.y - camY - 1, b.w + 2, b.h + 2, 4);
  }
  if (!target) {
    // (the halls' own walls are not all picked out, there being so many: only the one that is pointed at)
    const o = g.hud.build.oldWall();
    if (!o) return;
    const x = o.tx * TS - camX, y = o.ty * TS - WALL_RISE - camY, col = hungOnTile(g.area, o.tx, o.ty).length ? NOT.edge : AMBER_HOT;
    ctx.globalAlpha = 1; ctx.fillStyle = col; corners(ctx, x - 1, y - 1, TS + 2, TS + WALL_RISE + 2, 4);
    ctx.globalAlpha = 0.16; ctx.fillRect(x, y, TS, TS + WALL_RISE);
    return;
  }
  const b = spriteBounds(target), can = isBlueprint(target) || removeCheck(g.area, target).ok;
  ctx.globalAlpha = 0.16; ctx.fillStyle = can ? AMBER : NOT.edge; ctx.fillRect(b.x - camX, b.y - camY, b.w, b.h);
}
