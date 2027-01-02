// The high-resolution HUD (drawn on the 2x UI layer through ui/gui.ts): the game
// speed bar, the management rail on the left (view/menuRail.ts), the notification
// feed, and the mouse in the world: what golem vision reads off the thing under it (view/visionCard.ts),
// a click punches, Shift-click uses what E would use, Shift-click or Shift-drag selects actors, right-click for
// a context menu, an inspector panel for whatever was picked, and the
// performance readout. Presentation only: it acts through the host (a press of
// E on the next tick, the speed, the selection), never on the World directly.
import { golemDead } from "../sim/combat";
import type { Game } from "../game";
import { BASE_W, BASE_H } from "./zoom";
import { THEME, inside, type Rect } from "../ui/gui";
import { drawText2, textWidth2, clipText2, LINE_H2 } from "../ui/font2";
import { GAME_SPEEDS, speedLabel } from "../core/clock";
import { actorName } from "../ui/notify";
import { keyLabel } from "../ui/settings";
import { folkLabel, folkPresent } from "../sim/folk";
import { haulerDoing } from "../sim/haulers";
import { liftOf } from "../sim/riding";
import { travelDoing } from "../sim/travel";
import { ITEM_NAMES, type ItemId } from "../content/items";
import { type Actor } from "../world/world";
import { hasItem } from "../sim/inventory";
import { MenuRail, HUD_LEFT } from "./menuRail";
import { WorkUi } from "./workUi";
import { ScheduleUi } from "./scheduleUi";
import { ZoneUi } from "./zoneUi";
import { BuildUi, kindName, propName } from "./buildUi";
import { isBlueprint } from "../content/build";
import { needText } from "../sim/construct";
import { orderRepair } from "../sim/durability";
import { hpLeft, hpPercent, isBroken, isDamaged, maxHpOf } from "../content/durability";
import { condemned, isRemovable } from "../sim/build";
import { orderRemove } from "../sim/commands";
import type { PropInst } from "../world/area";
import { manaLines } from "./manaText";

type Pick = { kind: "actor"; a: Actor } | { kind: "prop"; p: PropInst } | { kind: "loose"; id: string; item: ItemId; x: number; y: number };

import { sentence, titled } from "../ui/text";
import { actorDef } from "../content/actors";
import { animalGone, type AnimalState } from "../sim/wildlife";
import type { SkeletonState } from "../sim/skeletons";
import { restSpot } from "./toss";
import { harvestDefOf } from "../content/harvest";
import { VISION_MARKS } from "../content/vision";
import { actorCard, corpseCard, looseCard, propCard, wallCard, type Card, type CardRow } from "./visionCard";

const ANIMAL_DOING: Record<AnimalState, string> = {
  idle: "standing", walk: "wandering", graze: "grazing", alert: "watching", rest: "lying down", shy: "moving off", flee: "fleeing",
  stalk: "stalking", chase: "hunting", bite: "attacking", eat: "feeding", sniff: "sniffing", howl: "howling", dead: "dead", gone: "",
};

const SKELETON_DOING: Record<SkeletonState, string> = { rest: "standing", wander: "wandering", chase: "attacking", search: "searching", look: "looking about" };

/** How battered a buildable is, after its name: " 64%", " 15% (broken)". Nothing for one that is whole. */
const wearText = (p: PropInst) => (isDamaged(p) ? ` ${hpPercent(p)}%${isBroken(p) ? " (broken)" : ""}` : "");

/** What a blueprint still needs, as a line of a tooltip: "Needs 4 planks, 2 stone". */
const titledNeed = (p: PropInst) => sentence(needText(p));

// "MARTA - LABOURER" -> "Marta - Labourer": the casing is shared with every base-grid screen (ui/text.ts).
export { titled };

export class HiHud {
  selection: string[] = [];
  inspect: { kind: "actor" | "prop"; id: string } | null = null;
  menu: { x: number; y: number; items: { label: string; run: () => void }[] } | null = null;
  private drag: { x0: number; y0: number; x1: number; y1: number; moved: boolean } | null = null;
  private selRow = -1;
  /** This frame's press went on closing the context menu, so it is not a click on the world. */
  private menuDismissed = false;
  /** The management rail and its windows. It stays as it is when the golem changes areas (Game.reset clears it). */
  readonly rail: MenuRail;

  /** Building: its window on the rail, and the plan or tool in hand (view/buildUi.ts). */
  readonly build: BuildUi;

  /** Player zones: their window on the rail, drawing them, picking one (view/zoneUi.ts). */
  readonly zones: ZoneUi;

  /** The work priority lists: the Work window's grid (view/workUi.ts). */
  readonly work: WorkUi;
  readonly schedule: ScheduleUi;
  constructor(private g: Game) { this.rail = new MenuRail(g); this.build = new BuildUi(g); this.zones = new ZoneUi(g); this.work = new WorkUi(g); this.schedule = new ScheduleUi(g); }

  reset() { this.selection = []; this.inspect = null; this.menu = null; this.drag = null; this.zones?.areaChanged(); }
  /** Esc on the play screen: close the menu / zone drawing / the tool in hand / management window / inspector / selection first. True if there was one. */
  dismiss(): boolean {
    if (this.menu) { this.menu = null; return true; }
    if (this.zones.dismiss()) return true;
    if (this.build.dismiss()) return true;
    if (this.rail.current === "zones" && this.zones.back()) return true;
    if (this.rail.close()) return true;
    if (this.inspect) { this.inspect = null; return true; }
    if (this.zones.zone) { this.zones.select(null); return true; }
    if (this.selection.length) { this.selection = []; return true; }
    return false;
  }

  render() {
    const g = this.g, play = g.screens.is("play") && !golemDead(g.pl) && !g.interlude.holding, menu = g.menuOverPlay() && !g.hudPutAway();
    if (play) this.worldMarks();
    // Behind a station or the Esc menu the persistent HUD stays in view, out of reach (Gui.inert): the speed
    // bar, the notices, the readout and the rail's icons (its window would lie over the menu, so it waits).
    // At the Large UI size the golem menu puts it all away (Game.hudPutAway).
    const inert = (draw: () => void) => g.gui.inert(menu, draw);
    // (the rail's window is drawn over them, wherever it has been put: what it covers does not feel the pointer)
    if (play || menu) inert(() => g.gui.masked(play && this.rail.covers(g.gui.input.mx, g.gui.input.my), () => { this.speedBar(); this.feed(); }));
    if (g.settings.bool("perf") && (play || menu)) inert(() => this.perfReadout(HUD_LEFT));
    if (play) {
      const inp = g.gui.input, { zones, build } = this, overMenu = this.overContextMenu(inp.mx, inp.my), overDrop = zones.covers(inp.mx, inp.my);
      build.drawSiteTag();
      // the rail is drawn over these, so where it covers them they do not feel the pointer (nor under a drop-down)
      g.gui.masked(this.rail.covers(inp.mx, inp.my) || overDrop, () => { this.selectionPanel(); this.inspectPanel(); zones.drawPanel(); });
      this.rail.render(overMenu || overDrop || !!this.drag?.moved || zones.dragging);
      if (this.rail.current === "build" && !this.rail.moving) build.drawCard(this.rail.windowRect());
      zones.drawDrop();
      this.contextMenu();
      if (zones.painting) { this.drag = null; this.menu = null; zones.paintPointer(); zones.drawPaintHud(); }
      else if (build.tool) { this.drag = null; build.pointer(); build.drawPointerTag(); }
      else this.worldPointer();
      build.endFrame();
      zones.endFrame();
      this.work.endFrame();
      this.schedule.endFrame();
    } else {
      this.build.leave(); this.zones.leave(); this.work.leave(); this.schedule.leave();
      if (menu) inert(() => this.rail.renderStatic());
    }
  }

  // ------------------------------------------------------------ speed and feed
  private speedBar() {
    const g = this.g, gui = g.gui, L = g.hiLayout(), pauseKeys = g.keysFor("pause").map(keyLabel).join("/");
    // Bottom right corner (the clock sits just above it, game.ts renderClock). Mouse only: W / S / E / Enter / Space never move onto or press these (they are the walk and pick up keys).
    const y0 = L.lh - 21 + Math.round((1 - g.hudReveal) * 22), pw = 5 * 21 + 5, x0 = L.lw - 3 - pw;
    gui.panel({ x: x0, y: y0, w: pw, h: 18 });
    GAME_SPEEDS.forEach((s, i) => {
      const hot = i + 1, tip = s === 0 ? `Pause (${hot} or ${pauseKeys})` : `${speedLabel(s)} speed (${hot})`;
      if (gui.button(`speed.${s}`, { x: x0 + 3 + i * 21, y: y0 + 3, w: 19, h: 12 }, s === 0 ? "||" : `${s}x`, { selected: g.speed === s, tip, noFocus: true })) g.setSpeed(s);
    });
  }

  private feed() {
    const g = this.g, gui = g.gui, L = g.hiLayout(), items = g.notes.items;
    // (below what the golem has just come by, which has the corner: ui/gains.ts)
    let y = Math.max(Math.round(L.lh * 0.2), g.gains.rows.length ? Math.ceil(((g.gainsTop + g.gains.height) * L.lh) / L.uh) + 1 : 0);
    for (const n of items) {
      const text = n.count > 1 ? `${n.text} (x${n.count})` : n.text;
      const w = Math.min(Math.round(L.lw * 0.42), textWidth2(text) + 14), x = L.lw - 4 - w + Math.round((1 - g.hudReveal) * (w + 4));
      const r = { x, y, w, h: 14 }, a = Math.min(1, (n.ttl - n.age) / 1.2, n.age / 0.15);
      const ctx = gui.ctx!;
      ctx.globalAlpha = Math.max(0, a);
      if (gui.button(`note.${n.id}`, r, "", { tip: "Click to dismiss" })) g.notes.dismiss(n.id);
      const col = n.level === "alert" ? gui.palette.alert : n.level === "warn" ? gui.palette.warn : gui.palette.info;
      gui.fill({ x: r.x + 1, y: r.y + 1, w: 3, h: r.h - 2 }, col);
      drawText2(ctx, clipText2(text, w - 12), r.x + 8, r.y + 3, n.level === "info" ? THEME.text : col);
      ctx.globalAlpha = 1;
      y += 16;
    }
  }

  // ------------------------------------------------------------ the world under the mouse
  private layerOf(wx: number, wy: number) {
    const g = this.g, L = g.hiLayout();
    return g.cam.toLayer(wx, wy, g.vw, g.vh, L.lw, L.lh);
  }

  /** What of a body can be pointed at: half its width, and from how far over its feet to how far under them (px). */
  private extent(a: Actor): { half: number; top: number; foot: number } {
    const tall = actorDef(a).body.height, up = liftOf(this.g.world, a);
    if (a.rig) return { half: a.rig.what === "handcart" ? 10 : 18, top: tall + 2, foot: 3 };
    return { half: a.beast && a.beast.kind !== "ewe" ? 11 : 7, top: up + (a.slime ? 12 : a.animal || a.beast ? tall + 2 : 26), foot: 3 - up };
  }

  /** What is under world point (wx, wy): the frontmost actor, prop or loose item. */
  pick(wx: number, wy: number, felled = false): Pick | null {
    const g = this.g, area = g.area;
    let best: Pick | null = null, by = -Infinity;
    for (const a of g.world.actors) {
      if (a.area !== area.id || a.y <= by || Math.abs(wx - a.x) > 20 || !folkPresent(a) || animalGone(a)) continue;
      const e = this.extent(a);
      if (wx >= a.x - e.half && wx <= a.x + e.half && wy >= a.y - e.top && wy <= a.y + e.foot) { best = { kind: "actor", a }; by = a.y; }
    }
    // (a prop's box reaches at most a few tiles from its point: only those standing near the click are asked)
    for (const p of area.propsIn(wx - 128, wy - 32, wx + 128, wy + 256)) {
      if (p.taken && !p.container && !maxHpOf(p.kind) && !(felled && harvestDefOf(p))) continue; // (`taken`, on a bench, is only what lay on it)
      const b = p.box ?? [p.x - 7, p.y - 14, p.x + 7, p.y];
      if (wx >= b[0] && wx <= b[2] && wy >= Math.min(b[1], p.y - 14) && wy <= b[3] && p.y > by) { best = { kind: "prop", p }; by = p.y; }
    }
    for (const l of area.loose) {
      const at = restSpot(l); // (where it is drawn, so the pointer finds what it sees)
      if (!l.taken && Math.abs(wx - at.x) <= 5 && wy >= at.y - 6 && wy <= at.y + 4 && at.y > by) { best = { kind: "loose", id: l.id, item: l.item, x: at.x, y: at.y }; by = at.y; }
    }
    // (nothing under the discovery fog can be pointed at: its name would give it away)
    if (best) {
      const at = best.kind === "actor" ? best.a : best.kind === "prop" ? best.p : best;
      if (g.fogged(at.x, at.y - 3)) return null;
    }
    return best;
  }

  label(p: Pick): string {
    const g = this.g;
    if (p.kind === "loose") return titled(ITEM_NAMES[p.item] ?? p.item);
    if (p.kind === "prop" && isBlueprint(p.p)) return `${titled(propName(p.p))} (blueprint)`;
    if (p.kind === "prop") return `${titled(p.p.name ?? kindName(p.p.kind))}${wearText(p.p)}`;
    const a = p.a;
    if (a.id === g.world.playerId) return "You (the maintainer)";
    return titled(a.person ? folkLabel(a) : actorName(a));
  }

  private status(p: Pick): string {
    if (p.kind === "loose") return "";
    if (p.kind === "prop" && isBlueprint(p.p)) return titledNeed(p.p);
    if (p.kind === "prop") return [condemned(p.p) ? "to be taken apart" : "", p.p.open ? "open" : "", p.p.lit && !isBroken(p.p) ? "lit" : "", p.p.inventory?.some(Boolean) ? "holds items" : ""].filter(Boolean).join(", ");
    const a = p.a;
    if (a.journey && !a.reaction) return travelDoing(this.g.world, a);
    if (a.life) return `${a.life.act}, ${a.life.state}`;
    if (a.slime) return a.slime.state === "hop" ? "hopping" : "resting";
    if (a.skeleton) return SKELETON_DOING[a.skeleton.state];
    if (a.animal) return ANIMAL_DOING[a.animal.state];
    if (a.hauler) return haulerDoing(this.g.world, a);
    if (a.job && a.job.status !== "done") return `order: ${a.job.status}${a.job.reason ? ` (${a.job.reason})` : ""}`;
    if (a.task) return `busy: ${a.task.kind}`;
    return "";
  }

  private isTarget(p: Pick): boolean {
    const t = this.g.target;
    if (!t) return false;
    return (p.kind === "actor" && t.actorId === p.a.id) || (p.kind === "prop" && t.propId === p.p.id) || (p.kind === "loose" && t.looseId === p.id);
  }

  private worldPointer() {
    const g = this.g, gui = g.gui, inp = gui.input, m = g.mouse;
    if (!Number.isFinite(m.x)) { if (!inp.down) this.drag = null; return; }
    const overUi = gui.pointerOver || !!this.menu;
    const wp = g.cam.toWorld(m.x, m.y, g.vw, g.vh, BASE_W, BASE_H);
    const hit = this.pick(wp.x, wp.y);
    // A plain left click on the world is the attack, on the press itself. Using, selecting and box-selecting are Shift + the mouse.
    const free = inp.pressed && !overUi && !this.zones.swallow && !this.menuDismissed;
    if (free && !g.keys.has("shift")) { g.punchAt(wp.x, wp.y); g.attackHeld = true; }
    if (free && g.keys.has("shift")) this.drag = { x0: wp.x, y0: wp.y, x1: wp.x, y1: wp.y, moved: false };
    if (this.drag && inp.down) {
      this.drag.x1 = wp.x; this.drag.y1 = wp.y;
      if (Math.hypot(wp.x - this.drag.x0, wp.y - this.drag.y0) > 4) this.drag.moved = true;
    }
    if (this.drag && inp.released) {
      const d = this.drag;
      if (d.moved) {
        const x0 = Math.min(d.x0, d.x1), x1 = Math.max(d.x0, d.x1), y0 = Math.min(d.y0, d.y1), y1 = Math.max(d.y0, d.y1);
        this.selection = g.world.actors.filter((a) => a.area === g.area.id && a.id !== g.world.playerId && !g.fogged(a.x, a.y - 3) && a.x >= x0 && a.x <= x1 && a.y >= y0 && a.y <= y1 + 4 && !animalGone(a) && folkPresent(a)).map((a) => a.id);
        this.zones.select(null);
      } else if (hit && this.isTarget(hit)) g.mouseUse = true;
      else {
        // someone else is picked ahead of the zone they stand in; a second click on them goes through to the zone
        const other = hit?.kind === "actor" && hit.a.id !== g.world.playerId ? hit.a.id : null;
        const again = !!other && this.selection.length === 1 && this.selection[0] === other;
        const zone = !other || again ? this.zones.pickAt(m.x, m.y) : null;
        this.zones.select(zone?.id ?? null);
        if (!zone && other) this.selection = [other];
        else if (!zone && !hit) this.selection = [];
      }
      this.drag = null;
    }
    if (inp.rpressed && !gui.pointerOver) {
      const items = this.menuFor(hit);
      this.menu = items.length ? { x: inp.mx, y: inp.my, items } : null;
    }
    if (!overUi && !this.drag?.moved) this.visionCard(wp.x, wp.y, hit, inp.mx, inp.my);
  }

  /**
   * In golem vision, what it reads off the thing under the pointer, if that is in sight (view/visionCard.ts). Without it
   * the world has nothing to say to the pointer: the golem has to look.
   */
  private visionCard(wx: number, wy: number, hit: Pick | null, mx: number, my: number) {
    const card = this.cardAt(wx, wy, hit);
    if (!card) { this.cardId = ""; return; }
    if (card.id !== this.cardId) { this.cardId = card.id; this.cardT = this.g.t; }
    this.drawCard(card, mx, my, Math.min(1, (this.g.t - this.cardT) / 0.1));
  }
  /** The card the pointer last was on, and since when. */
  private cardId = "";
  private cardT = 0;

  cardAt(wx: number, wy: number, hit: Pick | null = this.pick(wx, wy)): Card | null {
    const g = this.g, { vision, world: w, area } = g;
    if (!vision.on || vision.k < 0.5) return null;
    hit ??= this.pick(wx, wy, true);
    const at = !hit ? null : hit.kind === "actor" ? hit.a : hit.kind === "prop" ? hit.p : hit;
    // (somebody is seen if their feet are, whatever part of them is pointed at)
    if (!vision.sight.sees(wx, wy) && !(at && vision.sight.sees(at.x, at.y - 3))) return null;
    if (hit) return hit.kind === "actor" ? actorCard(w, hit.a) : hit.kind === "prop" ? propCard(w, area, hit.p) : looseCard(area.looseItem(hit.id)!);
    const body = !g.fogged(wx, wy) && w.corpses.find((c) => c.area === area.id && Math.abs(wx - c.x) <= 13 && wy >= c.y - 9 && wy <= c.y + 4);
    return body ? corpseCard(w, body) : wallCard(area, wx, wy);
  }

  private menuFor(hit: Pick | null): { label: string; run: () => void }[] {
    const g = this.g, out: { label: string; run: () => void }[] = [];
    if (hit) {
      if (hit.kind !== "loose") out.push({ label: "Inspect", run: () => this.showInspect(hit.kind === "actor" ? { kind: "actor", id: hit.a.id } : { kind: "prop", id: hit.p.id }) });
      if (this.isTarget(hit)) out.push({ label: "Use (E)", run: () => { g.mouseUse = true; } });
      if (hit.kind === "prop" && isDamaged(hit.p)) out.push({ label: "Repair", run: () => { orderRepair(g.world, g.pl, hit.p.id); g.drainEvents(); } });
      if (hit.kind === "prop" && isRemovable(hit.p)) out.push({
        label: isBlueprint(hit.p) ? "Call off blueprint" : hit.p.decon ? "Don't take it apart" : "Take apart",
        run: () => { const r = orderRemove(g.world, g.pl, hit.p.id); if (r.did === "refused") { g.say(r.text); g.sfx.thud(); } g.drainEvents(); },
      });
      if (hit.kind === "actor" && hit.a.id !== g.world.playerId) {
        const on = this.selection.includes(hit.a.id);
        out.push({ label: on ? "Deselect" : "Add to selection", run: () => { this.zones.select(null); this.selection = on ? this.selection.filter((x) => x !== hit.a.id) : [...this.selection, hit.a.id]; } });
      }
    }
    if (this.selection.length) out.push({ label: "Clear selection", run: () => { this.selection = []; } });
    // building: the window, and the last plan straight back in hand
    const last = this.build.picked;
    if (this.rail.current !== "build") out.push({ label: "Build...", run: () => this.rail.open("build") });
    if (last) out.push({ label: `Place ${titled(propName({ kind: "", recipe: last }))}`, run: () => { if (this.rail.current !== "build") this.rail.open("build"); this.build.pick(last); } });
    // the screens the keys open (not while the golem is busy, as with the keys)
    if (!g.pl.task) {
      out.push({ label: "Pack", run: () => g.packUi.open() });
      if (hasItem(g.pl, "schematic")) out.push({ label: "Schematic", run: () => g.schemUi.open() });
    }
    out.push({ label: g.speed === 0 ? "Resume" : "Pause", run: () => g.togglePause() });
    out.push({ label: "Menu...", run: () => g.systemMenu.open() });
    return out;
  }

  /** The inspector and a management window share the left side: opening either puts the other away. */
  private showInspect(what: NonNullable<HiHud["inspect"]>) { this.rail.close(); this.zones.select(null); this.inspect = what; }

  private contextRect(): Rect | null {
    const m = this.menu;
    if (!m) return null;
    const L = this.g.hiLayout(), w = 110, h = m.items.length * 13 + 6;
    return { x: Math.min(m.x, L.lw - w - 2), y: Math.min(m.y, L.lh - h - 2), w, h };
  }
  private overContextMenu(x: number, y: number) { const r = this.contextRect(); return !!r && inside(r, x, y); }

  private contextMenu() {
    const g = this.g, gui = g.gui, m = this.menu, box = this.contextRect();
    this.menuDismissed = false;
    if (!m || !box) return;
    const { x, y, w, h } = box;
    gui.panel(box);
    let picked = false;
    m.items.forEach((it, i) => { if (gui.button(`ctx.${i}.${it.label}`, { x: x + 3, y: y + 3 + i * 13, w: w - 6, h: 12 }, it.label)) { it.run(); picked = true; } });
    const inp = gui.input, outside = Number.isFinite(inp.mx) && (inp.mx < x || inp.my < y || inp.mx > x + w || inp.my > y + h);
    if (picked || ((inp.pressed || inp.rpressed) && outside)) { this.menu = null; this.menuDismissed = inp.pressed; }
  }

  private worldMarks() {
    const g = this.g, gui = g.gui, col = gui.palette.select;
    for (const id of this.selection) {
      const a = g.world.actors.find((x) => x.id === id);
      if (!a || a.area !== g.area.id) continue;
      const e = this.extent(a), p0 = this.layerOf(a.x - e.half - 1, a.y - e.top - 1), p1 = this.layerOf(a.x + e.half + 1, a.y + e.foot);
      const r = { x: Math.round(p0.x), y: Math.round(p0.y), w: Math.round(p1.x - p0.x), h: Math.round(p1.y - p0.y) }, k = 4;
      for (const [cx, cy, sx, sy] of [[r.x, r.y, 1, 1], [r.x + r.w, r.y, -1, 1], [r.x, r.y + r.h, 1, -1], [r.x + r.w, r.y + r.h, -1, -1]]) {
        gui.fill({ x: sx > 0 ? cx : cx - k, y: cy, w: k, h: 1 }, col);
        gui.fill({ x: cx, y: sy > 0 ? cy : cy - k, w: 1, h: k }, col);
      }
    }
    const d = this.drag;
    if (d?.moved) {
      const p0 = this.layerOf(Math.min(d.x0, d.x1), Math.min(d.y0, d.y1)), p1 = this.layerOf(Math.max(d.x0, d.x1), Math.max(d.y0, d.y1));
      const r = { x: p0.x, y: p0.y, w: p1.x - p0.x, h: p1.y - p0.y };
      gui.ctx!.globalAlpha = 0.15; gui.fill(r, col); gui.ctx!.globalAlpha = 1;
      gui.stroke(r, col);
    }
  }

  // ------------------------------------------------------------ panels
  private selectionPanel() {
    const g = this.g, gui = g.gui, L = g.hiLayout();
    const sel = this.selection.map((id) => g.world.actors.find((a) => a.id === id)).filter((a): a is Actor => !!a);
    if (sel.length !== this.selection.length) this.selection = sel.map((a) => a.id);
    // (kept, but not shown, while a management window is up)
    if (!sel.length || this.rail.current) return;
    // (it starts right of the rail and ends where it always did, short of the notice at the foot of the screen)
    const rows = Math.min(6, sel.length), w = Math.min(200, L.lw * 0.4) - (HUD_LEFT - 4), h = 22 + rows * 12 + 4;
    const r = { x: HUD_LEFT, y: L.lh - h - 26, w, h };
    gui.panel(r, `Selected (${sel.length})`);
    const res = gui.list("hud.sel", { x: r.x + 3, y: r.y + 18, w: r.w - 6, h: rows * 12 + 2 }, sel.length, 12, this.selRow, (i, row) => {
      const p: Pick = { kind: "actor", a: sel[i] };
      gui.textIn(this.label(p), row.x + 3, row.y + 2, row.w * 0.55);
      gui.textIn(this.status(p), row.x + row.w * 0.57, row.y + 2, row.w * 0.42, THEME.dim);
    }, { noFocus: true }); // mouse only: the movement keys are the golem's
    this.selRow = res.sel;
    if (res.clicked >= 0) this.showInspect({ kind: "actor", id: sel[res.clicked].id });
  }

  private inspectPanel() {
    const g = this.g, gui = g.gui, ins = this.inspect;
    if (!ins) return;
    const lines: string[] = [];
    let title = "";
    if (ins.kind === "actor") {
      const a = g.world.actors.find((x) => x.id === ins.id);
      if (!a) { this.inspect = null; return; }
      title = this.label({ kind: "actor", a });
      lines.push(`Kind: ${a.kind} (${a.definition})`, `Where: ${a.area} at ${Math.round(a.x)}, ${Math.round(a.y)}`);
      if (a.life) lines.push(`Doing: ${a.life.act} (${a.life.state})`, `Place held: ${a.life.spot ?? "none"}`);
      if (a.journey) lines.push(sentence(travelDoing(g.world, a).toUpperCase()));
      if (a.task) lines.push(`Task: ${a.task.kind} ${Math.round((a.task.t / Math.max(0.001, a.task.dur)) * 100)}%`);
      if (a.job) lines.push(`Order: ${a.job.status}${a.job.reason ? ` (${a.job.reason})` : ""}`);
      if (a.powerCore !== undefined && a.kind !== "folk" && a.kind !== "hauler" && !a.animal && !a.beast && !a.rig) lines.push(`Core: ${a.powerCore ? titled(ITEM_NAMES[a.powerCore]) : "none"}`);
      const held = a.inventory.filter(Boolean).map((s) => `${titled(ITEM_NAMES[s!.item])} x${s!.n}`);
      lines.push(held.length ? `Carries: ${held.join(", ")}` : "Carries nothing");
    } else {
      const p = g.area.prop(ins.id);
      if (!p) { this.inspect = null; return; }
      title = this.label({ kind: "prop", p });
      lines.push(`Kind: ${p.kind}`, `Id: ${p.id}`);
      if (maxHpOf(p.kind)) lines.push(`HP: ${Math.ceil(hpLeft(p) - 1e-6)} / ${maxHpOf(p.kind)} (${hpPercent(p)}%${isBroken(p) ? ", broken" : ""})`);
      lines.push(...manaLines(g.area, p.id));
      const st = this.status({ kind: "prop", p });
      if (st) lines.push(`State: ${st}`);
      if (p.item && !p.taken) lines.push(`Holds: ${titled(ITEM_NAMES[p.item])}`);
      const inv = (p.inventory ?? []).filter(Boolean).map((s) => `${titled(ITEM_NAMES[s!.item])} x${s!.n}`);
      if (inv.length) lines.push(`Contents: ${inv.slice(0, 6).join(", ")}${inv.length > 6 ? "..." : ""}`);
    }
    const w = 210, h = 22 + lines.length * LINE_H2 + 6, r = { x: HUD_LEFT, y: 40, w, h };
    gui.panel(r, clipText2(title, w - 30));
    if (gui.button("hud.inspect.close", { x: r.x + w - 16, y: r.y + 3, w: 12, h: 11 }, "x", { tip: "Close (Esc)" })) this.inspect = null;
    lines.forEach((l, i) => gui.textIn(l, r.x + 6, r.y + 20 + i * LINE_H2, w - 12, i < 2 ? THEME.dim : THEME.text));
  }

  private perfReadout(x: number) {
    const g = this.g, gui = g.gui, p = g.perf, lod = g.world.lod, here = g.area.id;
    let near = 0, far = 0;
    for (const a of g.world.actors) if (a.area !== here) far++; else near++;
    const r: Rect = { x, y: 24, w: 150, h: 56 };
    gui.panel(r);
    gui.text(`${Math.round(p.fps)} fps  ${p.ticks} tick/f  sim ${p.simMs.toFixed(2)} ms`, r.x + 4, r.y + 3, THEME.text);
    gui.text(lod ? `LOD a${lod.counts.active} n${lod.counts.near} f${lod.counts.far}  here ${near} away ${far}` : `LOD off  here ${near} away ${far}`, r.x + 4, r.y + 13, THEME.dim);
    // which engine lit the last frame (view/worldRenderer.ts): the GPU pass, or the CPU engine
    const li = g.renderer.gpuInfo();
    gui.text(li.backend === "gpu" ? `light GPU  ${li.gpu?.float === "RGBA32F" ? 32 : 16}-bit float${li.gpu?.software ? "  software" : ""}` : "light CPU", r.x + 4, r.y + 23, THEME.dim);
    gui.graph({ x: r.x + 3, y: r.y + 34, w: r.w - 6, h: 19 }, p.history, { min: 0, budget: 4, unit: "ms" });
  }

  private drawCard(card: Card, x: number, y: number, k: number) {
    const gui = this.g.gui, L = this.g.hiLayout(), ctx = gui.ctx!, PADX = 7, GAP = 12, ROW = LINE_H2 + 1;
    const col = card.mark ? VISION_MARKS[card.mark].color : "#8fb6c0", tone = { alert: gui.palette.alert, plan: VISION_MARKS.plan.color, read: THEME.dim };
    const title = clipText2(card.title, 180), barred = (r: CardRow) => (r.of ? 3 : 0);
    const w = Math.max(24, textWidth2(title), ...card.rows.map((r) => textWidth2(r.label) + (r.value ? GAP + textWidth2(r.value) : 0))) + PADX * 2;
    const h = LINE_H2 + 7 + (card.rows.length ? 4 : 0) + card.rows.reduce((s, r) => s + ROW + barred(r), 0);
    let tx = Math.round(x + 12), ty = Math.round(y + 10);
    if (tx + w > L.lw - 2) tx = Math.round(x - w - 6);
    if (ty + h > L.lh - 2) ty = Math.round(y - h - 4);
    ctx.save();
    ctx.globalAlpha = k;
    gui.fill({ x: tx, y: ty, w, h }, "rgba(6,13,19,0.9)");
    gui.stroke({ x: tx, y: ty, w, h }, "#24454f");
    // a corner of its mark's colour at each end of the edge it is read from
    for (const [cx, cy, sx, sy] of [[tx, ty, 1, 1], [tx + w, ty, -1, 1], [tx, ty + h, 1, -1], [tx + w, ty + h, -1, -1]]) {
      gui.fill({ x: sx > 0 ? cx : cx - 5, y: sy > 0 ? cy : cy - 1, w: 5, h: 1 }, col);
      gui.fill({ x: sx > 0 ? cx : cx - 1, y: sy > 0 ? cy : cy - 5, w: 1, h: 5 }, col);
    }
    gui.text(title, tx + PADX, ty + 4, THEME.text);
    let ry = ty + LINE_H2 + 7;
    if (card.rows.length) gui.fill({ x: tx + PADX, y: ry - 2, w: w - PADX * 2, h: 1 }, "#24454f");
    ry += 2;
    for (const r of card.rows) {
      const c = r.tone ? tone[r.tone] : THEME.dim;
      gui.text(r.label, tx + PADX, ry, c);
      if (r.value) gui.text(r.value, tx + w - PADX - textWidth2(r.value), ry, THEME.text);
      ry += ROW;
      if (r.of) {
        const share = Math.max(0, Math.min(1, r.of[0] / r.of[1])), full = w - PADX * 2;
        gui.fill({ x: tx + PADX, y: ry - 1, w: full, h: 1 }, "#1c2f37");
        gui.fill({ x: tx + PADX, y: ry - 1, w: Math.round(full * share), h: 1 }, r.label !== "Health" ? "#5fb8ff" : share < 0.3 ? gui.palette.alert : "#7fd8c0");
        ry += barred(r);
      }
    }
    ctx.restore();
  }
}
