// The world renderer, split out of game.ts (Phase 0.6): the lit scene of the area the
// player is in, drawn into the host's scene and emissive buffers and composed through
// the lighting pass onto the world canvas, then the vision overlay. It reads the World
// and the host's presentation state (camera, looks, particles) and never changes the
// World. The overview renderer of Phase 2 sits beside it.
import { GOBLIN } from "../content/goblins";
import { shopOfRoom, shopOpen } from "../sim/shops";
import { drawClosedSign } from "../keeperArt";
import { TS, T, isOpenDoorT, isOpeningT } from "../content/tiles";
import { SeeThrough } from "./seeThrough";
import { FLAME_AT } from "../art/propsTurned";
import { propTile } from "../sim/build";
import { hpShare } from "../content/durability";
import { spotIn } from "../world/zones";
import { inGateFall } from "../content/geography";
import { ITEMS } from "../content/items";
import { lampsHeld, runeMarks } from "../sim/gear";
import { propLook } from "../content/digging";
import { propDef } from "../content/props";
import { glow } from "../content/mana";
import { isBlueprint, planOf } from "../content/build";
import { FLAGS } from "../content/flags";
import { propArt } from "../art/damage";
import { eelRipple, hiveFlight, livelyLook } from "../art/propsVillage";
import { manaLook } from "./manaLook";
import { crackedSprite, pillarSprite, doorSprite, barsSprite } from "../art/tiles";
import { rockCrackSprite } from "../art/deep";
import { mined } from "../sim/mining";
import { gateRubbleSprite, gateEarthSprite, hallFallSprite, GATE_RUBBLE_VARIANTS, EARTH_N, EARTH_E, EARTH_S, EARTH_W } from "../art/fall";
import { itemIcon, looseIcon } from "../art/items";
import { Pen, Sprite, hash2, clamp, lerp, makeCanvas } from "../util";
import { drawGolem, GolemPose } from "../golem";
import { punchExt } from "../golem";
import { PUNCH } from "../content/combat";
import { drawGolemDeath } from "./golemDeath";
import { drawHit, hitShift } from "./hitFx";
import { drawFallen } from "./fallen";
import { golemDead } from "../sim/combat";
import { punchGuard } from "../sim/punch";
import type { Light, RoomLight } from "../light";
import { doorsOf, houseOn } from "../world/houses";
import { CR } from "../circle";
import { CORE_SLOT } from "../content/tasks";
import { RUNE_NODES } from "../content/runes";
import { coreSeated, slotWalking } from "../sim/ritual";
import { circleLines } from "./circleGlow";
import { corePose, drawLooseCore, drawSeatedCore, SURGE_DUR } from "./coreSocket";
import { hasFlag, type Actor } from "../world/world";
import { actorsWho } from "../world/presence";
import { isTribal } from "../sim/tribes";
import type { PropInst } from "../world/area";
import { drawActor, actorShadowMask, actorSilhouette } from "./actors";
import { drawTransitBody, drawTransitMotes } from "./runeTransit";
import type { Transit } from "./runeBodies";
import { drawAttemptGround, drawCrossingAir } from "./crossingDraw";
import { landSpot, restSpot, tossAt } from "./toss";
import { ShadowPass, spriteMask, groundSprite, bodyMask, skyShadows, skyK, buildingBoxes, paintedMask, type ShadowMask, type BuildingBox } from "./shadows";
import { ambientAt, lampGain, sunLevel, twilight, type RGB } from "../content/daycycle";
import type { EpicFx } from "../light";
import { worldHour, exposureOf } from "../sim/daytime";
import type { Game } from "../game";
import { drawZoneGround, drawZoneMarks } from "./zoneOverlay";
import { drawBuildMarks, drawPlanGround } from "./buildOverlay";
import { gfx } from "./gfx";
import { drawDiscoveryFog } from "./discoveryFog";
import { GpuLighting, type GpuEpic, type GpuFrame, type GpuInfo } from "./gpu/gpuLighting";

/** An area with no `ambient` of its own: the dark of the buried halls. */
const BURIED_AMBIENT: RGB = [0.05, 0.045, 0.065];

/** How tall wall mass stands for the sky's shadows (px): a house to its eaves, the town wall to its parapet. */
const WALL_SHADOW_H = 30;

/**
 * How far past the view (px) a thing is still registered as a shadow caster. Shadows are thrown a long way (a tall
 * thing at dawn or dusk casts one up to ~90 px, a lamp's reaches ~80), so a caster that is off screen but whose shadow
 * is not must still throw it; without this, long shadows grew in from the edge of the screen as it scrolled.
 */
const CAST_X = 100, CAST_UP = 72, CAST_DOWN = 56;

/** Rich contact shadows: props with an open underside or a canopy shade the floor under them more deeply. */
const CANOPY_PROPS = new Set([
  "table", "longtable", "maptable", "runetable", "workbench", "gembench", "roundtable", "roundtable_lit",
  "stall", "wagon", "cart", "bench", "pew", "chair", "stool", "bed", "cradle", "brazier",
  "weaponrack", "limbrack", "staffrack", "shoprack", "clothrack", "kegrack", "yokerack", "peltrack",
  "leanto", "scaffold", "crane", "loom", "tree", "towntree", "willow", "netrack", "tenter", "smokehouse", "sawbuck", "waxpress", "woolscale",
]);
/** Rich contact shadows: lights held up on their own post or bowl; lit, their base shades the floor right under it. */
const SELF_LIT = new Set(["brazier", "rune_lamp", "torch_post", "candlestand", "runestand", "marketcross", "campfire", "haltfire", "goblin_fire"]);
/** Rich contact shadows: low soft growth, a light pool only. */
const SOFT_FOLIAGE = new Set(["fern", "tallgrass", "sapling", "sprout", "undergrowth", "bulrush"]);
/** Rich contact shadows: contact shadow by receiver (floor, sprite, face, top). The pools are wide, so a sprite's own
 * pixels take less of them than the plain contact shadow gives (the crease at the foot does the grounding). */
const RICH_AO_BY = new Float32Array([1, 0.2, 0.6, 0]);

/** How much of a body part way into a rune still throws shadows, by its solidity: all of it nearly whole, none nearly gone. */
const fadeOfBody = (solidity: number) => { const t = clamp((solidity - 0.15) / 0.7, 0, 1); return t * t * (3 - 2 * t); };

/**
 * Sky and sun light (Graphics): the outdoor ambient split into the sky's cool light, which is all that shade gets,
 * and the direct light of the sun (warm, golden as it sinks) or the moon (cool). Scaled so a pixel in full light
 * is as bright as the plain ambient: shade gets cooler and a touch darker, sunlit ground a touch warmer.
 */
function skySplit(amb: RGB, hour: number, sun: number): { sky: RGB; dir: RGB } {
  const tw = twilight(hour), ds = 0.3 + 0.32 * sun, d = sun * sun * (3 - 2 * sun);
  const skyT = [0.84 - 0.14 * sun, 0.92 - 0.02 * sun, 1.1 + 0.12 * sun];
  const sunT = [1.06 + 0.04 * sun + 0.16 * tw, 1.02 - 0.01 * sun - 0.04 * tw, 0.92 - 0.04 * sun - 0.18 * tw], moonT = [0.92, 0.98, 1.1];
  const sky: RGB = [0, 0, 0], dir: RGB = [0, 0, 0];
  for (let c = 0; c < 3; c++) { sky[c] = amb[c] * (1 - ds) * skyT[c]; dir[c] = amb[c] * ds * (moonT[c] + (sunT[c] - moonT[c]) * d); }
  const lum = (v: number[]) => v[0] * 0.3 + v[1] * 0.59 + v[2] * 0.11;
  const k = lum(amb) / Math.max(1e-4, lum([sky[0] + dir[0], sky[1] + dir[1], sky[2] + dir[2]]));
  for (let c = 0; c < 3; c++) { sky[c] *= k; dir[c] *= k; }
  return { sky, dir };
}

export class WorldRenderer {
  /** The frame's shadow masks (view/shadows.ts). */
  readonly shadows = new ShadowPass();
  /** What stands behind walls, and how it is kept in sight. */
  readonly seeThrough = new SeeThrough();
  /** The bare ground with the haze of the houses over it, for the shadow pass. */
  private hazed: ReturnType<typeof makeCanvas> | null = null;
  constructor(private g: Game) {}

  /** The camera's top-left (rounded, shaken) the last frame was drawn from: what the mouse is pointing into. */
  lastView = { x: 0, y: 0 };

  // ---- which engine lights the frame (Settings > Display > Graphics > Lighting > Renderer; docs/view/gpu-lighting.md)
  /** The engine that lit the last frame: the GPU pass (view/gpu/gpuLighting.ts) or the CPU engine (light.ts). */
  backend: "cpu" | "gpu" = "cpu";
  /** Developer override (scripts/gpuCheck.mjs): light with this engine whatever the setting says. */
  force: "cpu" | "gpu" | null = null;
  /** Developer: leave the vision overlay off, so the frame is the lit world alone (to compare the two engines). */
  bare = false;
  private gpu: GpuLighting | null = null;
  private gpuTried = { hard: false, soft: false };
  /** This frame is being lit again on the CPU, after the GPU could not. */
  private cpuOnce = false;

  /**
   * The GPU pass, if this frame is to be lit by it. `auto` takes it only on real graphics hardware (a browser's
   * software WebGL is usually slower than the CPU engine); `gpu` takes whatever WebGL2 there is; `cpu` never does.
   * It is made on first use, and never where there is no WebGL2 (Node: the snapshot tests light on the CPU).
   */
  private gpuPass(): GpuLighting | null {
    const want = this.force ?? gfx.renderer;
    if (want === "cpu" || this.cpuOnce) return null;
    if (this.gpu?.broken) {
      this.gpu.dispose(); this.gpu = null;
      if (want === "gpu") this.g.notes?.push("GPU lighting stopped working. The CPU lights the world.", "warn", "gpu");
    }
    if (!this.gpu) {
      if (!this.gpuTried.hard) { this.gpuTried.hard = true; this.gpu = GpuLighting.create(false); }
      if (!this.gpu && want === "gpu" && !this.gpuTried.soft) {
        this.gpuTried.soft = true; this.gpu = GpuLighting.create(true);
        if (!this.gpu) this.g.notes?.push("GPU lighting is not available here. The CPU lights the world.", "warn", "gpu");
      }
    }
    const g = this.gpu;
    if (!g || g.lost || (want === "auto" && g.info.software)) return null;
    return g;
  }

  /** What lights the world, for the performance readout and the developer hook. */
  gpuInfo(): { backend: "cpu" | "gpu"; gpu: GpuInfo | null } { return { backend: this.backend, gpu: this.gpu && !this.gpu.broken ? this.gpu.info : null }; }
  /** Developer (timing): wait for the GPU to finish the frame it was sent. */
  gpuFinish() { this.gpu?.finish(); }

  renderWorld() {
    const sc = this.g.scene.ctx, ec = this.g.emit.ctx, area = this.g.area;
    const { x: camX, y: camY } = this.g.cam.view();
    this.lastView = { x: camX, y: camY };
    const W = this.g.vw, H = this.g.vh; // the world layer is view-sized (zoom)
    const hour = worldHour(this.g.world);
    sc.fillStyle = "#000"; sc.fillRect(0, 0, W, H);
    ec.fillStyle = "#000"; ec.fillRect(0, 0, W, H);
    // the ground: the chunks under the camera (baked by now), then one more of the margin around it (view/areaView.ts)
    this.g.view.prepare(camX, camY, W, H);
    this.g.view.draw(sc, camX, camY, W, H);
    this.g.view.idle();
    // with a building tool in hand the walls' tops fade, and the floor under them shows (view/seeThrough.ts)
    const walls = this.seeThrough;
    this.g.roofs.prepare(area, camX, camY, W, H);
    walls.update(area, !!this.g.hud?.build.tool, this.g.t, (h, ty) => this.g.roofs.shut(h) && (this.g.roofs.shown || ty > h.y), camX, camY, W, H);
    walls.ground(this.g.view, sc, camX, camY);
    const spr = (s: Sprite, x: number, y: number) => {
      const dx = Math.round(x - s.ax - camX), dy = Math.round(y - s.ay - camY);
      if (dx > W || dy > H || dx + s.w < 0 || dy + s.h < 0) return;
      sc.drawImage(s.a, dx, dy);
      ec.drawImage(s.e, dx, dy);
    };
    const daylight = sunLevel(hour), roofs = this.g.roofs;
    // ---- Graphics > Doorway daylight: by day a soft wedge of it spills a little way in at an open door, fanning out and fading
    if (gfx.doorLight && daylight > 0) for (const h of roofs.inView()) {
      if (roofs.shut(h)) continue;
      sc.fillStyle = "#f4e8c4";
      for (const d of doorsOf(h)) {
        if (!isOpenDoorT(area.tile(d.x, d.y))) continue;
        // (`out`: how far from the wall each band of it lies; `a`: along the wall)
        const x = d.x * TS - camX, y = d.y * TS - camY, ww = d.w * TS;
        for (let step = 0; step < 5; step++) {
          const out = step * 3, a = step * 2;
          sc.globalAlpha = daylight * (0.22 - step * 0.04);
          if (d.side === "s") sc.fillRect(x - step, y - 3 - out, ww + a, 3);
          else if (d.side === "n") sc.fillRect(x - step, y + TS + out, ww + a, 3);
          else sc.fillRect(d.side === "w" ? x + TS + out : x - 3 - out, y - step, 3, TS + a);
        }
      }
      sc.globalAlpha = 1;
    }
    // ---- rune circle (floor layer)
    const r = area.ritual;
    if (r) {
      const c = area.ritualPos;
      const schemRead = hasFlag(this.g.world, FLAGS.knowSchematic);
      const ccx = c.x - CR - camX, ccy = c.y - CR - camY;
      if (ccx > -140 && ccx < W + 10 && ccy > -140 && ccy < H + 10) {
        sc.drawImage(this.g.circle.base, ccx, ccy);
        sc.drawImage(r.carved ? this.g.circle.gapCarved : this.g.circle.chalk, ccx, ccy);
        // how it glows: with the mana it gets, and steadily, until that is enough (view/circleGlow.ts)
        const look = circleLines(this.g.circlePower, r, this.g.envT);
        let lvl = look.level;
        // a body going through it: the circle fills with it
        const held = this.g.bodies.rune(c.x, c.y);
        lvl += held.charge * 0.25;
        ec.globalAlpha = clamp(lvl, 0, 1);
        ec.drawImage(this.g.circle.glow, ccx, ccy);
        if (r.carved) ec.drawImage(this.g.circle.glowGap, ccx, ccy);
        if (!r.carved && schemRead) { ec.globalAlpha = 0.5; ec.drawImage(this.g.circle.ghost, ccx, ccy); }
        if (look.over > 0) {
          ec.globalCompositeOperation = "lighter";
          ec.globalAlpha = look.over;
          ec.drawImage(this.g.circle.glow, ccx, ccy);
          if (r.carved) ec.drawImage(this.g.circle.glowGap, ccx, ccy);
          ec.globalCompositeOperation = "source-over";
        }
        if (held.charge > 0) {
          ec.globalCompositeOperation = "lighter";
          ec.globalAlpha = clamp(held.charge * held.charge * 0.35, 0, 1);
          ec.drawImage(this.g.circle.glow, ccx, ccy);
          ec.drawImage(this.g.circle.glowGap, ccx, ccy);
          ec.globalCompositeOperation = "source-over";
        }
        ec.globalAlpha = 1;
        // the core, once it is home in the socket: part of the floor, stood on like the rest of the dais
        if (coreSeated(this.g.world, area)) drawSeatedCore(sc, ec, Math.round(c.x - camX), Math.round(c.y - camY), this.g.envT, this.g.coreSurge / SURGE_DUR, this.g.circle.pixels);
      }
    }
    // ---- rune circles that are props (surface), and any the golem is trying out on its way to drawing one
    for (const p of area.propsOfKind("runecircle")) this.drawSurfaceRune(p, camX, camY);
    drawAttemptGround(this.g, camX, camY);
    // ---- the earth under the fall on the stair (art/fall.ts): flat on the floor, so ground to the shadow pass
    if (area.id === "dungeon") {
      // it runs out onto bare floor, and stops short at another tile of a fall or at a wall (the halls' other falls are bare stone)
      const bare = (x: number, y: number) => area.tile(x, y) === T.FLOOR;
      const ex0 = Math.max(0, Math.floor(camX / TS) - 1), ex1 = Math.min(area.w - 1, Math.floor((camX + W) / TS) + 1);
      const ey0 = Math.max(0, Math.floor(camY / TS) - 1), ey1 = Math.min(area.h - 1, Math.floor((camY + H) / TS) + 1);
      for (let ty = ey0; ty <= ey1; ty++)
        for (let tx = ex0; tx <= ex1; tx++) {
          if (area.tile(tx, ty) !== T.RUBBLE || !inGateFall(tx, ty)) continue;
          const open = (bare(tx, ty - 1) ? EARTH_N : 0) | (bare(tx + 1, ty) ? EARTH_E : 0) | (bare(tx, ty + 1) ? EARTH_S : 0) | (bare(tx - 1, ty) ? EARTH_W : 0);
          spr(gateEarthSprite(open, (tx + ty * 2) % 3), tx * TS + 8, ty * TS + 16);
        }
    }
    // ---- player zones: a wash on the ground, under everything that stands (view/zoneOverlay.ts)
    drawZoneGround(this.g, sc, ec, camX, camY);
    // Enhanced lighting (Settings > Display > Graphics): the shadow pass runs. Classic lighting is the plain compose, which
    // reads no shadow masks, so nothing is gathered for it.
    const fx = gfx.enhanced;
    // The engine: the GPU pass lights the frame in shaders, from the scene and emissive canvases as textures; the CPU
    // engine reads them back and lights them in loops. The shadow masks below are the same for both.
    const gpu = this.gpuPass();
    // what the ground looks like before anything stands on it (the shadow pass tells floor from sprite by it)
    // (read once the things lying flat on the floor are down too: see `floor` below)
    let ground: Uint8ClampedArray | null = null;
    const sh = this.shadows;
    if (fx) { sh.begin(W, H); sh.tvar = area.tvar; }
    // the houses in view, and what of them is shut away under a roof (view/roofs.ts)
    type CastOpts = { id?: string; castK?: number; ao?: number; under?: number; bw?: number; self?: boolean };
    const cast = (m: ShadowMask | null, x: number, y: number, depth: number, o?: CastOpts) => { if (fx && m) sh.add({ m, x, y, depth, ...o }); };
    // what lies flat on the floor is part of the floor: drawn before anything stands, so shadows fall across it
    // (drawn as a standing sprite, a shadow stopped dead at its edge)
    const floor: { y: number; f: () => void }[] = [];
    // ---- sortables
    type D = { y: number; f: () => void };
    const list: D[] = [];
    const vx0 = camX - 48, vx1 = camX + W + 48, vy0 = camY - 16, vy1 = camY + H + 60;
    // (what only throws a shadow into the view reaches further than what is drawn in it)
    const cx0 = camX - CAST_X, cx1 = camX + W + CAST_X, cy0 = camY - CAST_UP, cy1 = camY + H + 60 + CAST_DOWN;
    // (a blueprint's ink glows so that it can be read in the dark; under the open sky by day it hardly needs to)
    const inkGlow = area.base.outdoor ? 1 - 0.7 * daylight : 1;
    const drawn = (x: number, y: number) => x >= vx0 && x <= vx1 && y >= vy0 && y <= vy1;
    // (the props standing in the box, in the area's own order: world/area.ts keeps them by place, so a frame costs
    // what is near the camera, not every prop of the land)
    for (const p of area.propsIn(cx0, cy0, cx1, cy1)) {
      const seen = drawn(p.x, p.y);
      const def = propDef(p.kind);
      // (a chimney is part of the picture of its house's roof; the prop is where its smoke comes from)
      if (def.smoke || roofs.hides(area, p.x, p.y)) continue;
      // (a wall somebody built is on the ground already, with its tile: only the blows it has taken are laid over it. While
      // the last of it is going in, it is drawn as its blueprint is, up to where it has got to)
      if (def.tile) {
        const t = propTile(p), lost = 1 - hpShare(p);
        if (seen && lost > 0) sc.drawImage(rockCrackSprite(lost < 0.4 ? 1 : lost < 0.7 ? 2 : 3, Math.floor(hash2(t.tx, t.ty, 7) * 8)), t.tx * TS - camX, t.ty * TS - camY);
        if (!this.g.sites.rising(p)) continue;
      }
      // Where people keep the lights, a lamp is as lit as the hour says (content/daycycle.ts): a doused torch shows
      // its unlit art, a rune or a lantern stops glowing, and a dark window is just the painted window under it.
      const lvl = def.daylit ? daylight : def.habit ? this.g.tendedLevel(p, hour) : 1;
      const alt = def.alt === "lit" ? !!p.lit && lvl > 0.05 : def.alt === "taken" ? p.taken : p.open;
      // (a blueprint, as far as it is built, or a thing whose last piece is just going in: view/buildSites.ts)
      const art = this.g.sites.art(p) ?? propArt(p, livelyLook(p.kind, p.v, p.x, p.y, this.g.envT) ?? manaLook(area, p, this.g.envT) ?? propLook(p), alt);
      if (!art) continue;
      if (lvl <= 0.01 && def.habit === "window") continue;
      // what stands on the ground throws a shadow (what lies flat on it, or hangs on a wall, does not)
      const casts = !def.flat && !def.wallMounted && !def.rune && def.habit !== "window";
      // (drawn without the soft shadow its art paints under itself: the shadow pass does that now, in the light's own
      // direction. With Graphics > Painted ground shadows on, the art is drawn as it was painted, blob and all.)
      const bare = casts && (fx || !gfx.painted) ? groundSprite(art) : art;
      const s = casts && !gfx.painted ? bare : art;
      // (its footprint's depth, from its collision box: how much of the sprite is its top seen receding, not height)
      if (casts) {
        // (rich contact shadows: how deep its pools are, how wide its base, and whether its own light stands on it)
        // (a blueprint stands on the footprint of what it is a plan of, and only what is built of it throws a shadow)
        const lamp = !!def.light && glow(p) > 0 && lvl > 0.2 && (def.light.when === "always" || !!p.lit), kind = planOf(p)?.prop ?? p.kind, box = propDef(kind).box;
        cast(spriteMask(bare), p.x, p.y, box?.[1] ?? 4, { id: p.id, under: SOFT_FOLIAGE.has(kind) ? 0.32 : CANOPY_PROPS.has(kind) ? 0.62 : 0.54, bw: box?.[0], self: lamp && SELF_LIT.has(kind) });
      }
      if (!seen) continue;
      if (isBlueprint(p)) floor.push({ y: p.y, f: () => drawPlanGround(p, sc, ec, camX, camY, inkGlow) });
      const body = () => {
        if (isBlueprint(p)) { ec.globalAlpha = inkGlow; spr(s, p.x, p.y); ec.globalAlpha = 1; }
        else if (lvl < 1 && def.alt !== "lit") this.drawDimmed(s, p, lvl, def.habit === "window", camX, camY);
        else if (def.sway && !alt && gfx.sway) this.drawSwaying(s, p, camX, camY); else spr(s, p.x, p.y);
      };
      // (flat and with nothing to bump into: it lies on the floor. A flat-drawn thing with a footprint, a stair's cheek
      // wall or the buried gate, stands)
      const lies = !!def.flat && !def.box && !def.openBox;
      if (lies) floor.push({ y: p.y, f: body });
      list.push({
        y: def.wallMounted ? p.y - 0.5 : def.flat ? p.y - 16 : p.y,
        f: () => {
          if (!lies) body();
          if (p.kind === "skep" && area.base.outdoor && daylight > 0.4) hiveFlight(sc, p.x - camX, p.y - camY, this.g.envT, p.x + p.y * 7);
          if (p.lit && def.fire && lvl > 0.05 && glow(p) > 0 && !this.g.sites.rising(p)) this.drawFlame(p, def.fire.big, camX, camY);
          if (p.item && !p.container && !p.taken && ITEMS[p.item].showOnProp !== false) spr(itemIcon(p.item), p.x + (def.itemDx ?? 0), p.y - (p.itemZ ?? 8));
        },
      });
    }
    for (const l of area.loose) {
      if (l.taken || l.x < cx0 || l.x > cx1 || l.y < cy0 || l.y > cy1 || roofs.hides(area, l.x, l.y, true)) continue;
      const icon = looseIcon(l.item), bare = fx || !gfx.painted ? groundSprite(icon) : icon, ic = gfx.painted ? icon : bare;
      const air = l.toss ? tossAt(l.toss, landSpot(l), this.g.world.time) : null;
      const at = restSpot(l);
      // (a stack that was already lying there stays while the new pieces fly in)
      if (!air || l.toss!.merged) {
        cast(spriteMask(bare), at.x, at.y + 2, 3, { ao: 0.7, under: 0.42, bw: 5 });
        if (drawn(at.x, at.y)) list.push({ y: at.y, f: () => spr(ic, at.x, at.y + 2) });
      }
      // (in flight it is drawn over what threw it)
      if (air && drawn(air.x, air.y)) list.push({ y: Math.max(air.y, l.toss!.y + 1), f: () => spr(ic, Math.round(air.x), Math.round(air.y + 2 - air.z)) });
    }
    // the pieces on their way into a blueprint
    for (const f of this.g.sites.inFlight()) if (drawn(f.x, f.y)) list.push({ y: f.y, f: () => spr(f.icon, Math.round(f.x), Math.round(f.y - f.z)) });
    const AW = area.w;
    const tx0 = Math.max(0, Math.floor(camX / TS) - 1), tx1 = Math.min(AW - 1, Math.floor((camX + W) / TS) + 1);
    const ty0 = Math.max(0, Math.floor(camY / TS) - 1), ty1 = Math.min(area.h - 1, Math.floor((camY + H) / TS) + 3);
    // (the tiles whose shadows can reach the view, drawn or not)
    const sx0 = Math.max(0, Math.floor(cx0 / TS)), sx1 = Math.min(AW - 1, Math.floor(cx1 / TS));
    const sy0 = Math.max(0, Math.floor(cy0 / TS)), sy1 = Math.min(area.h - 1, Math.floor(cy1 / TS));
    for (let ty = sy0; ty <= sy1; ty++)
      for (let tx = sx0; tx <= sx1; tx++) {
        const t = area.grid[ty * AW + tx];
        if (t === T.WATER && hash2(tx, ty, 994) < 0.055 && area.tile(tx - 1, ty) === T.WATER && area.tile(tx + 1, ty) === T.WATER) {
          eelRipple(sc, tx * TS + 8 - camX, ty * TS + 8 - camY, this.g.envT, tx + ty);
        }
        const mine = t === T.WALL || isOpeningT(t) ? houseOn(area, tx, ty) : null;
        // a wall somebody has begun to dig through (sim/mining.ts)
        if ((t === T.WALL || mine) && area.tileDmg.size && tx >= tx0 && tx <= tx1 && ty >= ty0 && ty <= ty1) {
          const k = mined(area, tx, ty);
          if (k > 0) {
            const crack = () => sc.drawImage(rockCrackSprite(k < 0.4 ? 1 : k < 0.7 ? 2 : 3, Math.floor(hash2(tx, ty, 7) * 8)), tx * TS - camX, ty * TS - camY);
            // (in a house's wall it shows on its roof's picture as well, where the roofs are on)
            if (mine) { floor.push({ y: Infinity, f: crack }); list.push({ y: (mine.y + mine.h - 1) * TS + 1.6, f: crack }); } else crack();
          }
        }
        const x = tx * TS + 8, y = ty * TS + 16;
        // (the fall on the stair keeps its own heaps; the others are shaped by how deep in a heap the tile lies)
        const rubble = () => {
          const v = Math.floor(hash2(tx, ty, 5) * GATE_RUBBLE_VARIANTS);
          if (area.id === "dungeon" && inGateFall(tx, ty) && !area.tileDmg.has(ty * AW + tx)) return gateRubbleSprite(v);
          let n = 0;
          for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (area.tile(tx + i, ty + j) === T.RUBBLE) n++;
          const blows = Math.ceil((area.tileDmg.get(ty * AW + tx) ?? 0) / 2);
          // (only some tiles at a heap's heart carry a big block over the rest, so they don't repeat in rows)
          return hallFallSprite(n >= 3 && hash2(tx, ty, 9) < 0.4 ? 2 : n >= 1 ? 1 : 0, v, Math.min(2, blows) as 0 | 1 | 2, area.id === "dungeon" && inGateFall(tx, ty));
        };
        if (t !== T.RUBBLE && t !== T.PILLAR && (tx < tx0 || tx > tx1 || ty < ty0 || ty > ty1)) continue;
        if (tx < tx0 || tx > tx1 || ty < ty0 || ty > ty1) {
          // off screen: only its shadow
          if (t === T.RUBBLE) cast(spriteMask(rubble()), x, y, 10, { under: 0.5, bw: 18 });
          else { const broken = area.tvar[ty * AW + tx] === 1; cast(spriteMask(pillarSprite(broken)), x, y, 7, { under: broken ? 0.52 : 0.6, bw: 16 }); }
          continue;
        }
        if (t === T.RUBBLE) {
          const s = rubble(), sd = this.g.shudder, jx = sd && sd.tx === tx && sd.ty === ty ? Math.round(Math.sin(this.g.t * 80) * 2 * Math.min(1, sd.t / 0.3)) : 0;
          list.push({ y, f: () => spr(s, x + jx, y) }); cast(spriteMask(s), x, y, 10, { under: 0.5, bw: 18 });
        }
        else if (t === T.CRACKED) {
          const s = crackedSprite(tx, ty);
          // a slam that didn't break it: the debris jolts side to side as the shudder dies away
          const sh = this.g.shudder, jx = sh && sh.tx === tx && ty === sh.ty ? Math.round(Math.sin(this.g.t * 80) * 2 * Math.min(1, sh.t / 0.3)) : 0;
          list.push({ y, f: () => spr(s, x + jx, y) });
        }
        else if (t === T.PILLAR) { const broken = area.tvar[ty * AW + tx] === 1, s = pillarSprite(broken); list.push({ y, f: () => spr(s, x, y) }); cast(spriteMask(s), x, y, 7, { under: broken ? 0.52 : 0.6, bw: 16 }); }
        else if (t === T.LOCKED) { const s = doorSprite(); list.push({ y, f: () => spr(s, x, y) }); }
        else if (t === T.BARS) { const s = barsSprite(); list.push({ y, f: () => spr(s, x, y) }); }
      }
    // the aether core before it is home: floating over the socket, or on its way down into it
    if (r?.core && !coreSeated(this.g.world, area)) {
      const c = area.ritualPos, task = this.g.pl.area === area.id ? this.g.pl.task : null;
      const going = task?.lead && task.target?.propId === RUNE_NODES.dungeon.prop ? task.t : null;
      if (drawn(c.x, c.y)) list.push({ y: c.y, f: () => drawLooseCore(sc, ec, itemIcon("core"), Math.round(c.x - camX), Math.round(c.y - camY), corePose(going, this.g.envT, r.active), this.g.envT) });
    }
    // the motes of bodies going through runes: light in the air, drawn over everything that stands
    const motes: (() => void)[] = [];
    /** A body part way through a rune: what still stands of it in the depth order, the rest in the air. */
    const passing = (tr: Transit, ax: number, ay: number) => {
      const x = Math.round(ax - camX), y = Math.round(ay - camY);
      list.push({ y: ay, f: () => drawTransitBody(sc, ec, tr.body, tr.phase, tr.k, tr.rune, x, y) });
      motes.push(() => drawTransitMotes(sc, ec, tr.body, tr.phase, tr.k, tr.rune, x, y));
    };
    // the dead, on the ground under everything that stands (view/fallen.ts)
    for (const c of this.g.world.corpses) {
      if (c.area === area.id && drawn(c.x, c.y) && !roofs.hides(area, c.x, c.y, true)) floor.push({ y: c.y, f: () => drawFallen(sc, ec, c, camX, camY, this.g.hits.get(c.id)) });
    }
    // NPCs (one generic path: art looked up by NpcDef id)
    for (const a of this.g.world.actors) {
      if (a.id === this.g.world.playerId || a.area !== area.id || a.x < cx0 || a.x > cx1 || a.y < cy0 || a.y > cy1 || roofs.hides(area, a.x, a.y, true)) continue;
      const tr = drawn(a.x, a.y) ? this.g.bodies.of(a) : null;
      if (tr) passing(tr, a.x, a.y);
      else if (drawn(a.x, a.y)) list.push({ y: a.y, f: () => this.drawNpc(a, camX, camY) });
      // (a body going into a rune: its shadows fade with it)
      const there = fadeOfBody(this.g.bodies.solidity(a));
      if (there <= 0) continue;
      // (Graphics > Exact actor shadows: the outline of its pose this frame; else a rounded column the size of its body)
      cast(fx && gfx.actorShadows ? actorSilhouette(this.g.world, a, this.g.envT, this.g.npcLook(a)) : actorShadowMask(this.g.world, a), Math.round(a.x), Math.round(a.y), 4,
        // (somebody in a saddle touches no ground: the shade under them is their mount's)
        { id: a.id, castK: there, ao: a.riding ? 0 : there, bw: a.rig ? 28 : a.beast ? 20 : 10 });
    }
    // stones from goblins' slings (sim/goblins.ts), over their own small shadows
    for (const a of actorsWho(this.g.world, isTribal)) {
      const s = a.area === area.id ? a.life?.raid?.stone : null;
      if (!s) continue;
      const k = clamp(s.t / s.dur, 0, 1), x = s.x0 + (s.x1 - s.x0) * k, y = s.y0 + (s.y1 - s.y0) * k, z = 9 * (1 - k * 0.4) + Math.sin(k * Math.PI) * Math.hypot(s.x1 - s.x0, s.y1 - s.y0) * GOBLIN.stone.arc;
      list.push({ y, f: () => {
        const px = Math.round(x - camX), py = Math.round(y - camY), up = Math.round(z);
        sc.fillStyle = "rgba(0,0,0,0.3)"; sc.fillRect(px - 1, py, 3, 1);
        sc.fillStyle = "#2a2622"; sc.fillRect(px - 1, py - up - 1, 3, 3);
        sc.fillStyle = "#c8c2b4"; sc.fillRect(px - 1, py - up - 1, 2, 2);
        ec.fillStyle = "#000"; ec.fillRect(px - 1, py - up - 1, 3, 3);
      } });
    }
    // a shop out of hours: a CLOSED card on the counter where the keeper would stand, sorted by its foot like any prop
    for (const h of roofs.inView()) {
      const shop = roofs.shut(h) ? undefined : shopOfRoom(h.id), counter = shop && !shopOpen(this.g.world, shop.id) ? spotIn(area, "keeper", h.id) : undefined;
      if (!counter) continue;
      const sy = counter.y + 12;
      list.push({ y: sy, f: () => drawClosedSign(sc, Math.round(counter.x - camX), Math.round(sy - camY)) });
    }
    // player
    const pl = this.g.pl;
    const through = this.g.hideGolem ? null : this.g.bodies.of(pl);
    if (through) { passing(through, pl.x, pl.y); this.g.selfPose = null; }
    if (!this.g.hideGolem) {
      if (!through && this.g.bodies.solidity(pl) >= 0.5) list.push({ y: pl.y, f: () => this.drawPlayer(camX, camY) });
      const there = fadeOfBody(this.g.bodies.solidity(pl));
      if (there > 0) {
        // lifted off the ground (a slam's hop), its contact shadow shrinks and fades, and its cast shadows thin away
        const z = Math.max(0, this.g.look.z);
        const m = fx && gfx.actorShadows && !golemDead(pl) ? paintedMask((p, x, y) => drawGolem(p, x, y, this.playerPose())) : bodyMask(14, 22);
        const down = 1 - Math.min(1, Math.max(0, (z - 1) / 9));
        cast(m, Math.round(pl.x), Math.round(pl.y), 5, { id: pl.id, ao: there * clamp(1 - z / 14, 0.25, 1), castK: there * down, bw: 14 });
      }
    }
    // world particles
    for (const p of this.g.particles) {
      if (p.kind === "debris" || p.kind === "dust" || p.kind === "smoke" || p.kind === "splash") {
        list.push({ y: p.y, f: () => { sc.fillStyle = p.col; const s = p.size; sc.fillRect(Math.round(p.x - camX), Math.round(p.y - p.z - camY), s, s); if (p.emit === false) { ec.fillStyle = "#000"; ec.fillRect(Math.round(p.x - camX), Math.round(p.y - p.z - camY), s, s); } } });
      }
    }
    // the haze in the houses, over whoever is in them (view/roofs.ts). It takes the light of the hour, and no lamp's.
    floor.push({ y: -Infinity, f: () => walls.stand(this.g.view, sc, ec, camX, camY) }, { y: Infinity, f: () => walls.lay(sc, ec) });
    const sky = ambientAt(area.base.ambient ?? BURIED_AMBIENT, hour, exposureOf(area)).map((v) => v * gfx.ambient);
    const stains: ((on: CanvasRenderingContext2D) => void)[] = [];
    for (const s of roofs.layers(area, sc, ec, camX, camY, this.g.envT, sky)) { if (s.floor) floor.push({ y: Infinity, f: s.floor }); if (s.stain) stains.push(s.stain); if (s.behind) list.push(s.behind); list.push(s); }
    floor.sort((a, b) => (a.y === b.y ? 0 : a.y - b.y));
    for (const d of floor) d.f();
    list.push(...walls.veil(sc, ec));
    if (fx) {
      let bare = this.g.scene;
      // (under a haze bare ground looks like the haze: it is laid over a copy, and over the frame itself when everybody is down)
      if (stains.length) {
        if (this.hazed?.c.width !== W || this.hazed.c.height !== H) this.hazed = makeCanvas(W, H);
        bare = this.hazed;
        bare.ctx.drawImage(this.g.scene.c, 0, 0);
        for (const f of stains) f(bare.ctx);
      }
      if (gpu) gpu.keepGround(bare.c);
      else ground = bare.ctx.getImageData(0, 0, W, H).data;
    }
    list.sort((a, b) => a.y - b.y);
    for (const d of list) d.f();
    for (const f of motes) f();
    drawCrossingAir(this.g, camX, camY);
    // moonbeam
    const moon = this.g.view.byId("moon");
    if (moon) {
      // moonlight through the broken roof by night, the same shaft as a sunbeam by day
      const sun = daylight, mx = Math.round(moon.x - this.g.shaft.ax - camX), my = Math.round(moon.y + 2 - this.g.shaft.ay - camY);
      ec.globalCompositeOperation = "lighter";
      if (sun < 1) { ec.globalAlpha = 1 - sun; ec.drawImage(this.g.shaft.e, mx, my); }
      if (sun > 0) { ec.globalAlpha = sun; ec.drawImage(this.g.sunShaft.e, mx, my); }
      ec.globalAlpha = 1; ec.globalCompositeOperation = "source-over";
    }
    // floating particles
    for (const p of this.g.particles) {
      if (p.kind === "debris" || p.kind === "dust" || p.kind === "smoke" || p.kind === "splash") continue;
      const x = Math.round(p.x - camX), y = Math.round(p.y - p.z - camY);
      if (x < -2 || y < -2 || x > W + 2 || y > H + 2 || roofs.covers(area, p.x, p.y)) continue;
      if (p.kind === "glint") {
        const a = Math.sin(clamp(p.life, 0, 1) * Math.PI);
        ec.globalCompositeOperation = "lighter";
        ec.fillStyle = `rgba(255,240,200,${a})`;
        ec.fillRect(x, y, 1, 1);
        if (a > 0.5) { ec.fillStyle = `rgba(255,240,200,${a * 0.5})`; ec.fillRect(x - 1, y, 3, 1); ec.fillRect(x, y - 1, 1, 3); }
        ec.globalCompositeOperation = "source-over";
        continue;
      }
      if (p.emit) {
        ec.globalCompositeOperation = "lighter";
        ec.globalAlpha = clamp(p.life * 1.5, 0, 1);
        ec.fillStyle = p.col; ec.fillRect(x, y, p.size, p.size);
        ec.globalAlpha = 1;
        ec.globalCompositeOperation = "source-over";
      } else if (p.kind === "mote") {
        sc.fillStyle = p.col; sc.fillRect(x, y, 1, 1);
      } else { sc.fillStyle = p.col; sc.fillRect(x, y, p.size, p.size); }
    }
    // ---- lighting
    const sImg = gpu ? null : sc.getImageData(0, 0, W, H);
    const eImg = gpu ? null : ec.getImageData(0, 0, W, H);
    const active: Light[] = this.g.hideGolem ? [] : [this.g.glight];
    // the lights that can reach the view, in the registry's order (the rest would add nothing to the sum)
    for (const L of this.g.view.lightsNear(camX, camY, camX + W, camY + H)) if (L.on && roofs.shows(area, L)) active.push(L);
    // what is floor and what is sprite (the shadow pass's receiver map; surface relief gathers the lamps' direction
    // with their light, on what is not floor)
    // (the GPU pass works both out itself, per pixel: the receiver map and the lamps' sum)
    const exposure = exposureOf(area), outdoor = exposure === "outdoor";
    // the houses in view and those whose shadows reach it (what they are painted on, their shadows, and the relief of their fronts and roofs)
    const boxes: BuildingBox[] = fx && outdoor ? buildingBoxes(area.decals, camX - CAST_X, camY - CAST_UP, camX + W + CAST_X, camY + H + 16) : [];
    // what of the frame is under a roof, or on top of one
    let zoned: ReturnType<typeof roofs.zones> = null;
    sh.over = (cls) => { zoned = roofs.zones(area, camX, camY, W, H, cls); };
    if (!fx) zoned = roofs.zones(area, camX, camY, W, H, null);
    if (fx && gpu) sh.classes(area.grid, area.w, area.h, camX, camY, boxes);
    if (!gpu) {
      if (fx) sh.receivers(ground!, sImg!.data, area.grid, area.w, area.h, camX, camY, boxes);
      this.g.lighting.accumulate(active, camX, camY, fx && gfx.relief, fx ? sh.recv : null);
    }
    // the hour: the sky's share of the ambient by how much of it this area sees, and lamps counting for less in daylight
    // the ambient light and the lamps, scaled by Graphics > Ambient light and Lamp strength (100%: as designed)
    const base = ambientAt(area.base.ambient ?? BURIED_AMBIENT, hour, exposure);
    const amb: RGB = [base[0] * gfx.ambient, base[1] * gfx.ambient, base[2] * gfx.ambient];
    const gain = lampGain(hour, exposure) * gfx.lamps;
    const indoors = zoned as ReturnType<typeof roofs.zones>, night = indoors ? ambientAt(indoors.house?.ambient ?? BURIED_AMBIENT, hour, "interior") : base;
    const rooms: RoomLight | null = indoors && { zone: indoors.zone, amb: [night[0] * gfx.ambient, night[1] * gfx.ambient, night[2] * gfx.ambient], gain: lampGain(hour, "interior") * gfx.lamps };
    const frame: GpuFrame = { W, H, camX, camY, scene: this.g.scene.c, emit: this.g.emit.c, lights: active, amb, steps: gfx.steps, gain, rooms };
    /** GPU: whether it lit the frame. */
    let lit = true;
    if (!fx) {
      // Classic lighting: the ambient light plus the lamps, as it was composed before shadows were cast
      if (gpu) lit = gpu.render(frame);
      else this.g.lighting.compose(sImg!.data, eImg!.data, this.g.outImg.data, amb, gfx.steps, gain, undefined, camX, camY, rooms);
    } else {
      // ---- shadows: what is floor and what is sprite, the contact shadows, the sky's and the lamps' shadows
      if (gfx.contact) sh.contact(camX, camY, 1, gfx.richContact);
      const traced = outdoor && gfx.walls && gfx.roofShadows;
      let sunK = 0, splitK = 0;
      const sky = outdoor && (gfx.sun || gfx.walls) ? skyShadows(hour, daylight) : null;
      if (sky && gfx.walls) {
        sh.walls(area.grid, area.w, area.h, sky, camX, camY, WALL_SHADOW_H, boxes);
        sh.buildings(boxes, sky, camX, camY, traced ? 0 : WALL_SHADOW_H);
      }
      // (after the walls and houses, before the casters: a sprite takes the shadow on the ground at its foot, so only
      // theirs, never its own)
      const epicOn = gfx.richContact || traced || gfx.relief || gfx.skySplit || gfx.bloomWide;
      // (the GPU pass does this in a shader, later: it is handed the sun mask as it stands now)
      if (epicOn) { if (!gpu) sh.surface(traced, gfx.relief, boxes, camX, camY); else if (traced) sh.keepWalls(); }
      if (sky) {
        if (gfx.sun) sh.sky(sky, camX, camY);
        sunK = skyK(sky) * gfx.shadowK;
        // (split: a shadow takes the direct light, all of it at full strength: the sun's level, or the moon's share)
        splitK = Math.min(1, skyK(sky) / 0.52) * gfx.shadowK;
      }
      // (a shadow takes from what its light gives, so only the lights that light the view throw any into it)
      if (gfx.lampShadows) sh.lamps(active, (L) => L.cur * (L.glow ?? 1) * (L.day ?? 1), camX, camY, { blur: gfx.softShadows });
      let epic: EpicFx | null = null, gEpic: GpuEpic | null = null;
      const split = epicOn && gfx.skySplit && outdoor ? skySplit(amb, hour, daylight) : null;
      if (epicOn) {
        const k = split ? Math.min(0.98, splitK) : Math.min(0.95, sunK);
        let sunDir: [number, number] = [0, 0];
        if (outdoor) {
          // (the sun's and the moon's, each as much as it lights the hour: at twilight it turns from one to the other
          // a little at a time)
          let sx = 0, sy = 0, sum = 0;
          for (const d of skyShadows(hour, daylight)) {
            const len = Math.hypot(d.kx, d.ky) || 1, hz = len / Math.sqrt(len * len + 0.9), w = d.k * d.k;
            sx -= (d.kx / len) * hz * w; sy -= (d.ky / len) * hz * w; sum += w;
          }
          if (sum > 0) sunDir = [sx / sum, sy / sum];
        }
        if (gpu) gEpic = { split, sprK: k * 0.85, sunDir, wide: gfx.bloomWide, foot: traced && sh.wallAny, wallSun: sh.wallSun, relief: gfx.relief, roofs: boxes };
        else epic = {
          aoBy: gfx.richContact ? RICH_AO_BY : undefined, split, spr: traced ? sh.spr : null, sprK: k * 0.85,
          nx: gfx.relief ? sh.nx : null, ny: gfx.relief ? sh.ny : null, dX: gfx.relief ? this.g.lighting.dX : null, dY: gfx.relief ? this.g.lighting.dY : null,
          sunDir, wide: gfx.bloomWide,
        };
        if (split) sunK = splitK;
      }
      // (strengths clamp short of "takes all the light": a shadow never turns light negative)
      const aoBase = gfx.richContact ? (outdoor ? 0.56 + 0.12 * daylight : 0.68) : outdoor ? 0.5 + 0.12 * daylight : 0.62;
      const k = {
        sunK: Math.min(split ? 0.98 : 0.95, sunK), lampK: Math.min(1, 0.9 * gfx.shadowK), aoK: Math.min(0.95, aoBase * gfx.shadowK),
        bloomK: 2.4 * gfx.bloom, vignette: gfx.vignette,
      };
      if (gpu) lit = gpu.render({ ...frame, fx: { cls: sh.cls, sun: sh.sun, lamp: sh.lamp, ao: sh.ao, any: sh.any, ...k, aoBy: gfx.richContact ? RICH_AO_BY : undefined, epic: gEpic } });
      else this.g.lighting.compose(sImg!.data, eImg!.data, this.g.outImg.data, amb, gfx.steps, gain, { sun: sh.sun, lamp: sh.lamp, ao: sh.ao, recv: sh.recv, any: sh.any, ...k, epic }, camX, camY, rooms);
    }
    if (gpu && !lit) {
      // The GPU could not light this frame (its context was lost, or it failed): light this same frame on the CPU.
      this.cpuOnce = true;
      try { this.renderWorld(); } finally { this.cpuOnce = false; }
      return;
    }
    if (gpu) gpu.blit(this.g.wctx); else this.g.wctx.putImageData(this.g.outImg, 0, 0);
    this.backend = gpu ? "gpu" : "cpu";
    if (this.bare) return;
    // the discovery fog, over the lit world and under the player's own marks and the vision overlay
    if (this.g.settings.bool("discoveryFog")) drawDiscoveryFog(this.g.wctx, this.g.world, area, camX, camY, W, H, this.g.t, this.g.pl.x, this.g.pl.y);
    // the picked zone's outline and a zone drag's preview, over the lit frame; and what the build menu's tools show there
    drawZoneMarks(this.g, this.g.wctx, camX, camY);
    drawBuildMarks(this.g, this.g.wctx, camX, camY);
    const eye = this.g.eyeSpot();
    this.g.vision.draw(this.g.wctx, this.g.pl, camX, camY, W, H, this.g.t, eye && { x: eye.x + eye.w / 2 - 1, y: eye.y, w: eye.w, show: eye.show });
  }

  /**
   * The surface rune: not there at all while dormant, written by the golem's pen
   * in the crossing, whole and glowing from then on. Layers come cached from
   * SurfaceRuneArt (re-rasterised only while it is being drawn).
   */
  drawSurfaceRune(p: PropInst, camX: number, camY: number) {
    const st = this.g.surfaceRuneState();
    const ccx = Math.round(p.x - CR - camX), ccy = Math.round(p.y - CR - camY);
    if (ccx > -140 && ccx < this.g.vw + 10 && ccy > -140 && ccy < this.g.vh + 10) {
      const sc = this.g.scene.ctx, ec = this.g.emit.ctx;
      const L = this.g.runeArt.layers(st.t);
      sc.drawImage(L.scene, ccx, ccy);
      if (st.glow > 0) {
        ec.globalAlpha = clamp(st.glow, 0, 1);
        ec.drawImage(L.emit, ccx, ccy);
        if (st.glow > 1) {
          ec.globalCompositeOperation = "lighter";
          ec.globalAlpha = clamp(st.glow - 1, 0, 1);
          ec.drawImage(L.emit, ccx, ccy);
          ec.globalCompositeOperation = "source-over";
        }
        ec.globalAlpha = 1;
      }
    }
  }

  /** A tended lamp part-lit or out: its glow at `lvl`. A lit window (`whole`) is nothing but its glow, so all of it fades. */
  drawDimmed(s: Sprite, p: PropInst, lvl: number, whole: boolean, camX: number, camY: number) {
    const dx = Math.round(p.x - s.ax - camX), dy = Math.round(p.y - s.ay - camY);
    if (dx > this.g.vw || dy > this.g.vh || dx + s.w < 0 || dy + s.h < 0) return;
    const sc = this.g.scene.ctx, ec = this.g.emit.ctx;
    if (whole) sc.globalAlpha = lvl;
    sc.drawImage(s.a, dx, dy);
    sc.globalAlpha = 1;
    if (lvl > 0.01) { ec.globalAlpha = lvl; ec.drawImage(s.e, dx, dy); ec.globalAlpha = 1; }
  }

  /** Foliage in the wind: the upper part of the sprite shifts by a pixel now and then. */
  drawSwaying(s: Sprite, p: PropInst, camX: number, camY: number) {
    const dx = Math.round(p.x - s.ax - camX), dy = Math.round(p.y - s.ay - camY);
    if (dx > this.g.vw || dy > this.g.vh || dx + s.w < 0 || dy + s.h < 0) return;
    const sc = this.g.scene.ctx, ec = this.g.emit.ctx;
    const wv = Math.sin(this.g.envT * 1.6 + p.x * 0.031 + p.y * 0.017) + 0.4 * Math.sin(this.g.envT * 3.7 + p.x * 0.11);
    const o = Math.round(wv * 0.75);
    if (!o) { sc.drawImage(s.a, dx, dy); ec.drawImage(s.e, dx, dy); return; }
    const cut = Math.floor(s.h * 0.55);
    for (const [src, ctx] of [[s.a, sc], [s.e, ec]] as const) {
      ctx.drawImage(src, 0, 0, s.w, cut, dx + o, dy, s.w, cut);
      ctx.drawImage(src, 0, cut, s.w, s.h - cut, dx, dy + cut, s.w, s.h - cut);
    }
  }

  drawFlame(p: PropInst, big: boolean, camX: number, camY: number) {
    const ec = this.g.emit.ctx;
    const [ox, oy] = FLAME_AT[p.dir ?? "s"], bx = Math.round(p.x + ox - camX), by = Math.round(p.y + oy - camY - 15 + (propDef(p.kind).fire?.dy ?? 0));
    const t = this.g.envT * 12 + p.x;
    const cols = ["#ff5a10", "#ff9a30", "#ffd060", "#fff0b0"];
    const w = big ? 8 : 3;
    for (let i = 0; i < w; i++) {
      const hgt = Math.max(1, Math.round((big ? 7 : 4) * (1 - Math.abs(i - (w - 1) / 2) / w) + Math.sin(t + i * 1.7) * 1.5 + Math.sin(t * 1.7 + i) * 0.8));
      for (let j = 0; j < hgt; j++) {
        const k = Math.min(3, Math.floor((j / hgt) * 4));
        ec.fillStyle = cols[3 - k];
        if (j === hgt - 1) ec.fillStyle = cols[0];
        ec.fillRect(bx - Math.floor(w / 2) + i, by - j + (big ? 2 : 0), 1, 1);
      }
    }
  }

  /** The golem's pose this frame (drawn by drawPlayer; its exact shadow is thrown from it too). */
  playerPose(): GolemPose {
    const pl = this.g.pl, lk = this.g.look;
    const a = pl.task;
    let raise = 0, reach = 0, pound: number | undefined, scrub: number | undefined;
    if (a) {
      const k = a.t / a.dur;
      if (a.kind === "reach" || a.kind === "push" || a.kind === "dismantle") reach = Math.sin(Math.min(1, k) * Math.PI);
      if (a.kind === "smash") raise = a.t < 0.5 ? a.t / 0.5 : a.t < 0.62 ? lerp(1, -1, (a.t - 0.5) / 0.12) : lerp(-1, 0, clamp((a.t - 0.62) / 0.5, 0, 1));
      if (a.kind === "carve") reach = 0.4 + 0.6 * Math.abs(Math.sin(a.t * 14));
      if (a.kind === "craft") reach = 0.3 + 0.7 * Math.abs(Math.sin(a.t * 9));
      if (a.kind === "construct" || a.kind === "repair") reach = Math.sin(Math.min(1, k) * Math.PI);
      // (a stroke is once there and back, so one runs on into the next)
      if (a.kind === "clean") scrub = Math.min(1, k) * Math.PI * 2;
      if (a.kind === "attach") reach = 0.3;
      if (a.kind === "punch") { const k2 = a.t / a.dur; raise = k2 < 0.35 ? k2 / 0.35 : k2 < 0.5 ? lerp(1, -1, (k2 - 0.35) / 0.15) : lerp(-1, 0, clamp((k2 - 0.5) / 0.4, 0, 1)); }
      if (a.kind === "channel") reach = 0.2;
      // the first jump's opening: arms down while it steps about, raised toward the core as that goes in
      if (a.lead && a.t < a.lead) {
        const into = clamp((a.t - CORE_SLOT.lift) / (CORE_SLOT.seat + 0.35 - CORE_SLOT.lift), 0, 1);
        reach = this.g.area.ritual?.core ? 0.7 * Math.sin(Math.PI * into) : 0;
      }
      if (a.kind === "slam") pound = k;
    }
    // (a tick goes by between two strokes of cleaning: it stays down for it)
    if (!a && pl.queue[0]?.kind === "clean") scrub = 0;
    // the punch pose holds (fists back in guard, ext 0) for as long as the chain lives, so the arms never drop between swings
    const pu = !a && pl.punch ? pl.punch : null;
    const punch = pu ? { arm: pu.arm, ext: pu.t < PUNCH.swing ? punchExt(pu.t / PUNCH.swing, PUNCH.hit / PUNCH.swing) : 0, dx: pu.ax, dy: pu.ay, ready: punchGuard(pl) } : undefined;
    const run = !a && !pu ? this.g.sprintBlend : null;
    const slot = !!a?.lead && !!this.g.area.ritual && slotWalking(this.g.area.ritualPos, a);
    return {
      // (stepping out of the way of what it is about to build, it walks: sim/construct.ts)
      facing: this.g.gaze ?? pl.facing, phase: slot ? a!.t * 9 : pl.phase, moving: slot || !!a?.held || (pl.moving && !a), hasArm: this.g.hasArm, dormant: lk.dormant,
      eye: clamp(lk.eye + this.g.eyeBoost + this.g.vision.k * 0.35, 0, 1.6), core: lk.core, raise, reach, t: this.g.envT,
      eyeFixed: hasFlag(this.g.world, FLAGS.golemEye), back: pl.gear.back, runes: runeMarks(this.g.world, pl), lamps: lampsHeld(pl), pound, scrub, dip: run?.dip || undefined, punch,
      stride: pl.punch && !a ? pl.stride : undefined, run: run?.run,
    };
  }

  /** An NPC, flashing and knocked while a blow on it is being shown (view/hitFx.ts). */
  drawNpc(a: Actor, camX: number, camY: number) {
    const sc = this.g.scene.ctx, ec = this.g.emit.ctx, hit = this.g.hits.get(a.id);
    const draw = (s: CanvasRenderingContext2D, e: CanvasRenderingContext2D, cx: number, cy: number) =>
      drawActor(s, e, this.g.world, a, cx, cy, this.g.envT, this.g.npcLook(a));
    if (!hit) { draw(sc, ec, camX, camY); return; }
    drawHit(sc, ec, a.x - camX, a.y - camY, hit, (s, e, x, y) => draw(s, e, Math.round(a.x) - x, Math.round(a.y) - y));
  }

  drawPlayer(camX: number, camY: number) {
    const pl = this.g.pl, lk = this.g.look, sc = this.g.scene.ctx;
    // (its shadow is the shadow pass's: view/shadows.ts; the painted blob under it only with Graphics > Painted ground shadows)
    if (gfx.painted) {
      sc.fillStyle = "rgba(0,0,0,0.45)";
      const sx = Math.round(pl.x - camX), sy = Math.round(pl.y - camY);
      const sw = Math.max(4, 8 - Math.round(lk.z / 3));
      sc.fillRect(sx - sw, sy - 1, sw * 2, 2);
      sc.fillRect(sx - sw + 2, sy - 2, sw * 2 - 4, 4);
    }
    const a = pl.task;
    const pose = this.playerPose();
    if (golemDead(pl)) {
      drawGolemDeath(sc, false, pl.x - camX, pl.y - camY, pose, this.g.deathT);
      drawGolemDeath(this.g.emit.ctx, true, pl.x - camX, pl.y - camY, pose, this.g.deathT);
      this.g.selfPose = null;
      return;
    }
    const ox = pl.x - camX + (a?.kind === "push" ? Math.round(Math.sin(a.t * 40)) : 0), oy = pl.y - camY - lk.z;
    const paint = (s: CanvasRenderingContext2D, e: CanvasRenderingContext2D, x: number, y: number) => {
      drawGolem(new Pen(s, false), x, y, pose);
      drawGolem(new Pen(e, true), x, y, pose);
    };
    // struck: it flashes and is knocked away from the blow for a moment (view/hitFx.ts)
    const hit = this.g.hits.get(pl.id), shift = hit ? hitShift(hit) : { x: 0, y: 0 };
    if (hit) drawHit(sc, this.g.emit.ctx, ox, oy, hit, paint); else paint(sc, this.g.emit.ctx, ox, oy);
    this.g.selfPose = { pose, x: ox + shift.x + camX, y: oy + shift.y + camY };
  }
}
