// How building shows on the map (presentation only):
//
//   - under every blueprint, the ground it claims: a faint blue wash with ticked corners, painted with the floor, that
//     fades as the thing goes up,
//   - over everything, on the finished frame: the mark on what is to be taken apart; and, by the tool in hand
//     (view/buildUi.ts), the plan held over the tile it points at (with the wall faces it would fit, for one that hangs),
//     or what can be removed.
//
// Drawn on the world layer, so it sits exactly on the world's pixels.
import { placeRule, planOf, RECIPES, isBlueprint } from "../content/build";
import { propDef } from "../content/props";
import { TS } from "../content/tiles";
import { footprint, isRemovable, placement, propTile, recipeAnchor, salvageCheck, siteFor } from "../sim/build";
import { builtShare } from "../sim/construct";
import { blueprintSprite, recipeSprite } from "../art/blueprints";
import { propSprite } from "../art/props";
import { planLook } from "./manaLook";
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
  const s = isBlueprint(p) ? plan && recipeSprite(plan) : propSprite(p.kind, p.v, def.alt === "lit" ? !!p.lit : def.alt === "taken" ? p.taken : p.open);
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
  const t = propTile(p), b = footprint(r, t.tx, t.ty), k = 1 - 0.75 * builtShare(p);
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
  const r = RECIPES[recipe], at = g.hud.build.pointed();
  if (!r || !at) return;
  if (placeRule(r) === "wall") {
    // the wall faces round the pointer that it would fit, fainter further off, so the rule reads at a glance
    ctx.fillStyle = FITS.edge;
    for (let j = -FACES; j <= FACES; j++) for (let i = -FACES; i <= FACES; i++) {
      const tx = at.tx + i, ty = at.ty + j, d = Math.hypot(i, j);
      if (!d || d > FACES || !siteFor(g.world, g.area, recipe, tx, ty).ok) continue;
      ctx.globalAlpha = (0.75 + 0.2 * Math.sin(g.t * 5)) * (1 - (d / (FACES + 1)) ** 2);
      ctx.fillRect(tx * TS - camX + 3, ty * TS - camY + TS - 2, TS - 6, 2);
    }
    ctx.globalAlpha = 1;
  }
  const ok = placement(g.world, g.pl, g.area, recipe, at.tx, at.ty).ok, c = ok ? FITS : NOT, pulse = 0.2 + 0.08 * Math.sin(g.t * 6);
  const b = placeRule(r) === "wall" ? [at.tx * TS, at.ty * TS, (at.tx + 1) * TS, (at.ty + 1) * TS] : footprint(r, at.tx, at.ty);
  const x = Math.round(b[0] - camX), y = Math.round(b[1] - camY), w = Math.round(b[2] - b[0]), h = Math.round(b[3] - b[1]);
  ctx.fillStyle = `rgba(${c.fill},${pulse})`; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = c.edge; outline(ctx, x, y, w, h);
  const s = blueprintSprite(recipe, 0, { bad: !ok, v: planLook(g.area, recipe, at.tx, at.ty) }), a = recipeAnchor(recipe, at.tx, at.ty, g.area);
  if (s) ctx.drawImage(s.a, Math.round(a.x - s.ax - camX), Math.round(a.y - s.ay - camY));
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
  if (!target) return;
  const b = spriteBounds(target), can = isBlueprint(target) || salvageCheck(target).ok;
  ctx.globalAlpha = 0.16; ctx.fillStyle = can ? AMBER : NOT.edge; ctx.fillRect(b.x - camX, b.y - camY, b.w, b.h);
}
