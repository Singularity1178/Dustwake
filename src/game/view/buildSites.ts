// Building as it is seen (presentation only; the work itself is sim/construct.ts). Each unit of material a builder puts
// in leaves its hands, flies to the working edge of the blueprint and lands there, and that much more of the thing goes
// up (art/blueprints.ts: any buildable, from its own sprite). When the last one lands the finished prop, which the sim
// put in the blueprint's place as it was handed over, is let stand as itself.
//
// It runs on the environment's clock, so it keeps step with the game speed and holds while the game is paused. Nothing
// here is saved: a site nobody is at is simply drawn as far as it is built.
import { RECIPES, costUnits, isBlueprint, placeRule } from "../content/build";
import type { ItemId } from "../content/items";
import { itemIcon, shrinkSprite } from "../art/items";
import { STAGES, blueprintSprite, recipeSprite } from "../art/blueprints";
import { propTile } from "../sim/build";
import { builtShare } from "../sim/construct";
import { actorById, type SimEvent } from "../world/world";
import type { PropInst } from "../world/area";
import type { Sprite } from "../util";
import type { Game } from "../game";
import { planLook } from "./manaLook";
import { wallPlan } from "./wallPlans";

/** A unit's flight (s), how high it is lobbed (px), and how fast the thing rises to meet it (share of what is left a second). */
const FLIGHT = 0.24, LOB = 11, RISE = 16;

/** A site being worked at: how much of it is shown standing, and how much is in place (the units still in the air are not). */
interface Look { recipe: string; shown: number; to: number }
interface Flying { icon: Sprite; site: string; share: number; item: ItemId; t: number; from: { x: number; y: number; z: number }; to: { x: number; y: number; z: number } }

const pieces = new Map<ItemId, Sprite>();
/** One unit of a material, small enough to be a piece of what is being built. */
function piece(item: ItemId): Sprite {
  let s = pieces.get(item);
  if (!s) pieces.set(item, (s = shrinkSprite(itemIcon(item), 8)));
  return s;
}

/** What a material sounds like going in. Anything not listed knocks like wood. */
const RINGS: Partial<Record<ItemId, "stone" | "iron">> = { stone: "stone", cut_stone: "stone", iron_ingot: "iron", iron_ore: "iron" };

export class BuildSites {
  /** By prop: blueprints being worked at, and things just finished whose last unit has yet to land. */
  private looks = new Map<string, Look>();
  private flying: Flying[] = [];

  constructor(private g: Game) {}

  /** Another area, or another session: whatever was going up here is out of sight. */
  reset() { this.looks.clear(); this.flying = []; }

  /** The sprite a prop is drawn with while it is a blueprint, or still going up. Null: its own art. */
  art(p: PropInst): Sprite | null {
    const look = this.looks.size ? this.looks.get(p.id) : undefined;
    if (look) return blueprintSprite(look.recipe, look.shown * STAGES, { hot: look.to - look.shown > 0.004 || this.flying.some((f) => f.site === p.id), v: this.lie(p, look.recipe), dir: p.dir });
    return isBlueprint(p) && p.recipe ? blueprintSprite(p.recipe, builtShare(p) * STAGES, { v: this.lie(p, p.recipe), dir: p.dir }) : null;
  }
  /** The variant that suits where it stands: a mana line runs to what is beside it, and a wall joins it. */
  private lie(p: PropInst, recipe: string) { const t = propTile(p); return wallPlan(this.g.area, recipe, t.tx, t.ty) ?? planLook(this.g.area, recipe, t.tx, t.ty); }
  /** Is the thing finished, but not yet to the eye? (Its fire waits to be lit.) */
  rising(p: PropInst): boolean { return this.looks.size > 0 && this.looks.has(p.id) && !isBlueprint(p); }

  /** The units in the air, to be drawn at (x, y) `z` px up, sorted by `y`. */
  inFlight(): { icon: Sprite; x: number; y: number; z: number }[] {
    return this.flying.map((f) => {
      const k = Math.min(1, f.t / FLIGHT), at = (a: number, b: number) => a + (b - a) * k;
      return { icon: f.icon, x: at(f.from.x, f.to.x), y: Math.max(f.from.y, f.to.y) + 1, z: at(f.from.z, f.to.z) + 4 * LOB * k * (1 - k) + (Math.max(f.from.y, f.to.y) + 1 - at(f.from.y, f.to.y)) };
    });
  }

  /** A unit has gone in (sim: `materialPlaced`): it sets off from the builder's hands. (If it was the last, its blueprint has already made way for the thing itself: `onBuilt` follows, and takes the look over.) */
  onPlaced(e: Extract<SimEvent, { t: "materialPlaced" }>) {
    const a = actorById(this.g.world, e.actor), r = RECIPES[e.recipe];
    if (!a || !r) return;
    if (!this.looks.has(e.prop)) { const stood = Math.max(0, e.share - 1 / costUnits(r.cost)); this.looks.set(e.prop, { recipe: e.recipe, shown: stood, to: stood }); }
    const s = recipeSprite(r), w = s?.w ?? 16, h = s?.h ?? 16, side = a.facing === "left" ? -6 : a.facing === "right" ? 6 : 0;
    // (it goes to where the work has got to: up from the ground, or down from where it hangs)
    const high = h * (placeRule(r) === "wall" ? 1 - e.share : e.share) - 2;
    this.flying.push({
      icon: piece(e.item), site: e.prop, share: e.share, item: e.item, t: 0,
      from: { x: a.x + side, y: a.y, z: 10 }, to: { x: e.x + (Math.random() - 0.5) * w * 0.55, y: e.y, z: Math.max(1, high) },
    });
  }

  /** A blueprint is finished: the prop that took its place goes on rising from where the blueprint had got to. */
  onBuilt(e: Extract<SimEvent, { t: "built" }>) {
    const look = this.looks.get(e.from) ?? { recipe: e.recipe, shown: 1, to: 1 };
    this.looks.delete(e.from);
    this.looks.set(e.prop, look);
    for (const f of this.flying) if (f.site === e.from) f.site = e.prop;
    if (!this.flying.some((f) => f.site === e.prop)) look.to = 1;
  }
  /** A blueprint was called off. */
  onGone(id: string) { this.looks.delete(id); this.flying = this.flying.filter((f) => f.site !== id); }

  /** One frame, on the environment's clock. */
  step(dt: number) {
    if (!this.looks.size && !this.flying.length) return;
    this.flying = this.flying.filter((f) => {
      if ((f.t += dt) < FLIGHT) return true;
      const look = this.looks.get(f.site);
      if (look) look.to = Math.max(look.to, f.share);
      this.land(f);
      return false;
    });
    for (const [id, l] of this.looks) {
      l.shown = Math.min(l.to, l.shown + Math.max(dt * 0.25, (l.to - l.shown) * (1 - Math.exp(-dt * RISE))));
      if (l.shown < l.to || this.flying.some((f) => f.site === id)) continue;
      // at rest again: a blueprint is drawn as far as it is built, a finished thing as itself
      this.looks.delete(id);
      const p = this.g.area.prop(id);
      if (p && !isBlueprint(p)) this.done(p);
    }
  }

  /** A unit lands: a knock by its material, and a puff where it went in. */
  private land(f: Flying) {
    const g = this.g, near = g.volAt(f.to.x, f.to.y), ring = RINGS[f.item];
    if (near > 0.08) {
      if (ring === "stone") { g.sfx.noise(0.05, 0.1 * near, "bandpass", 2600, 3); g.sfx.tone(210, 0.07, "square", 0.03 * near, 140); }
      else if (ring === "iron") { g.sfx.tone(880, 0.12, "triangle", 0.05 * near, 740); g.sfx.noise(0.04, 0.06 * near, "bandpass", 3400, 4); }
      else { g.sfx.noise(0.06, 0.14 * near, "lowpass", 900, 2); g.sfx.tone(170, 0.08, "triangle", 0.07 * near, 110); }
    }
    for (let i = 0; i < 4; i++) g.spawn({ x: f.to.x + (Math.random() - 0.5) * 6, y: f.to.y + 1, z: f.to.z, vx: (Math.random() - 0.5) * 26, vy: (Math.random() - 0.5) * 6, vz: 6 + Math.random() * 14, life: 0.35 + Math.random() * 0.25, kind: i ? "dust" : "spark", col: i ? "#a89c84" : "#ffe2a0", emit: !i, g: 60 });
  }

  /** The last of it is in place. */
  private done(p: PropInst) {
    const g = this.g, near = g.volAt(p.x, p.y), s = p.recipe && RECIPES[p.recipe] ? recipeSprite(RECIPES[p.recipe]) : null, w = s?.w ?? 16, h = s?.h ?? 16;
    if (near > 0.08) { g.sfx.place(); g.sfx.tone(520, 0.2, "triangle", 0.05 * near); g.sfx.tone(780, 0.26, "triangle", 0.035 * near, undefined, 0.07); }
    for (let i = 0; i < 14; i++) g.spawn({ x: p.x + (Math.random() - 0.5) * w, y: p.y + 1, z: Math.random() * h * 0.7, vx: (Math.random() - 0.5) * 34, vy: (Math.random() - 0.5) * 6, vz: 10 + Math.random() * 20, life: 0.6, kind: "spark", col: Math.random() < 0.5 ? "#ffd27a" : "#bfe0ff", emit: true, g: 80 });
    for (let i = 0; i < 10; i++) g.spawn({ x: p.x + (Math.random() - 0.5) * (w + 8), y: p.y + 1, z: 1, vx: (Math.random() - 0.5) * 30, vy: (Math.random() - 0.5) * 6, vz: 3 + Math.random() * 5, life: 0.6 + Math.random() * 0.4, kind: "dust", col: "#8a8478", g: 8 });
  }
}
