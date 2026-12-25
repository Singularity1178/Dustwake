// Developer tool (not a test): renders the goblins to PNG without a browser.
//
//   node scripts/goblinPreview.mjs        -> .preview/goblin/*.png
//
// `sheet`: every pose of a raider in every facing, townsfolk beside them for scale; `kinds`: each sort of goblin in every
// facing, at rest, at a run and fighting; `dead`: what is left of each, dressed and stripped; `items`: what they carry.
// `camps`, `night`: both camps whole, in the real game, by day and by night (with the tribes at peace, so that they go on with
// what they are doing); `fight`: a strip of moments of the golem walking into the small one.
import { writeFileSync, mkdirSync } from "node:fs";
import { RCanvas, png } from "./uiSnapshot";
import { canvas, installDom, shot, tick, newGame } from "./folkSnapshot";
import { createWorld, getArea, player, setFlag, type World } from "../../src/game/world/world";
import { teleportTo } from "../../src/game/sim/debug";
import { advanceDayTo } from "../../src/game/sim/daytime";
import { FLAGS } from "../../src/game/content/flags";
import { OVERWORLD_ID } from "../../src/game/content/places";
import { drawTextS } from "../../src/game/font";
import { ARCHETYPES } from "../../src/game/content/folk";
import { TRIBES } from "../../src/game/content/goblins";
import { WILD_SITES, siteApproach, siteCentre, wildSite } from "../../src/game/content/wildSites";
import { TS } from "../../src/game/content/tiles";
import { makePerson } from "../../src/game/sim/folk";
import { peaceFlag } from "../../src/game/sim/tribes";
import { folkSprite } from "../../src/game/folkArt";
import { FRAMES, goblinSprite, type GoblinAct, type GoblinPose } from "../../src/game/goblinArt";
import { corpseSprite } from "../../src/game/corpseArt";
import { itemIcon } from "../../src/game/art/items";
import type { Corpse } from "../../src/game/sim/corpses";
import type { Facing } from "../../src/game/golem";
import type { Game } from "../../src/game/game";

const FACINGS: Facing[] = ["down", "left", "right", "up"], GRASS = "#4f6e3c", GREY = "#6a6862", DARK = "#2c3030";
const KINDS = ["goblin_raider", "goblin_slinger", "goblin_gatherer", "goblin_boss"];
type Cell = (ctx: any, x: number, y: number) => void;
interface Row { label: string; cells: Cell[] }

const lookOf = (w: World, arch: string, k: number) => makePerson(w, { id: `sheet.${arch}.${k}`, area: "town", archetype: arch, home: "bed.1" }).look;
const gob = (w: World, kind: string, k: number, o: Partial<GoblinPose>): Cell => (ctx, x, y) => {
  const s = goblinSprite(kind, lookOf(w, kind, k), { act: "stand", frame: 0, facing: "down", head: null, armed: false, blink: false, ...o });
  ctx.drawImage(s.a, x - s.ax, y - s.ay);
};
const person = (w: World, arch: string, facing: Facing): Cell => (ctx, x, y) => {
  const a = ARCHETYPES[arch], s = folkSprite(a.garb, a.age, lookOf(w, arch, 1), { facing, head: null, pose: "stand", frame: 0, carry: false, lantern: false, pole: false, blink: false });
  ctx.drawImage(s.a, x - s.ax, y - s.ay);
};
function grid(rows: Row[], cw: number, ch: number): RCanvas {
  const cols = Math.max(...rows.map((r) => r.cells.length)), out = canvas(cols * cw + 4, rows.length * ch), ctx: any = out.getContext();
  rows.forEach((r, j) => {
    ctx.fillStyle = [GRASS, GREY, DARK][j % 3]; ctx.fillRect(0, j * ch, out.width, ch);
    r.cells.forEach((c, i) => { const x = 2 + i * cw + (cw >> 1), y = j * ch + ch - 7; ctx.fillStyle = "rgba(0,0,0,0.3)"; ctx.fillRect(x - 5, y - 1, 10, 2); c(ctx, x, y); });
    drawTextS(ctx, r.label, 2, j * ch + 2, "#ffffff", 1, "left", "#000000");
  });
  return out;
}
const n = (k: number) => Array.from({ length: k }, (_, i) => i);

export function poseSheet(kind = "goblin_raider"): RCanvas {
  const w = createWorld(1), rows: Row[] = [];
  const acts: GoblinAct[] = ["stand", "walk", "run", "sit", "warm", "lie", "crouch", "cower", "reach", "wave", kind === "goblin_slinger" ? "sling" : "club", "hurt"];
  for (const f of FACINGS) for (const part of [acts.slice(0, 3), acts.slice(3, 10), acts.slice(10)]) {
    rows.push({ label: `${f} ${part.join(" ")}`.toUpperCase(), cells: [...part.flatMap((act) => n(FRAMES[act]).map((frame) => gob(w, kind, 1, { act, frame, facing: f, armed: act === "club" || act === "sling" || act === "run" }))), person(w, "labourer", f)] });
  }
  return grid(rows, 28, 40);
}
export function kindSheet(): RCanvas {
  const w = createWorld(1), rows: Row[] = [];
  for (const kind of KINDS) rows.push({ label: kind.toUpperCase().replace("_", " "), cells: [
    ...n(3).flatMap((k) => FACINGS.map((facing) => gob(w, kind, k, { facing, armed: k !== 1 }))),
    gob(w, kind, 0, { act: "run", frame: 1, facing: "right", armed: true }), gob(w, kind, 0, { act: "sit", facing: "down" }), gob(w, kind, 0, { act: "lie" }), gob(w, kind, 0, { head: "left" }), person(w, "resident", "down"), person(w, "watch", "right"),
  ] });
  return grid(rows, 30, 44);
}
export function deadSheet(): RCanvas {
  const w = createWorld(1), out = canvas(4 * 74, 4 * 40), ctx: any = out.getContext();
  KINDS.forEach((kind, j) => n(4).forEach((i) => {
    ctx.fillStyle = [GRASS, GREY][(i + j) % 2]; ctx.fillRect(i * 74, j * 40, 74, 40);
    const c = {
      id: `dead.${kind}.${i}`, plan: "goblin", head: i % 2 ? 1 : -1, person: { archetype: kind, look: lookOf(w, kind, i) }, name: kind, powerCore: null, inventory: [], coins: 0,
      gear: i < 2 ? { head: "dented_pot", torso: "goblin_rags", armR: "goblin_club" } : {},
    } as unknown as Corpse;
    const s = corpseSprite(c); ctx.drawImage(s.a, i * 74 + 37 - s.ax, j * 40 + 26 - s.ay);
  }));
  return out;
}
export function itemSheet(): RCanvas {
  const out = canvas(6 * 22, 22), ctx: any = out.getContext(); ctx.fillStyle = "#17141b"; ctx.fillRect(0, 0, out.width, 22);
  (["goblin_rags", "goblin_club", "goblin_sling", "dented_pot", "felt_hat", "watch_spear"] as const).forEach((it, i) => ctx.drawImage(itemIcon(it).a, i * 22 + 3, 3));
  return out;
}

/** The game, with the golem at a camp: `at` px from its middle. */
export function atCamp(site: string, hour: number, at: { x: number; y: number }, o: { peace?: boolean; settle?: number; zoom?: number } = {}): { g: Game; w: World } {
  const g = newGame(), w = createWorld(7), c = siteCentre(wildSite(site)!);
  for (const f of [FLAGS.golemEye, FLAGS.golemArm, FLAGS.tutorialDone]) setFlag(w, f);
  if (o.peace) for (const t of Object.keys(TRIBES)) w.flags.add(peaceFlag(t));
  getArea(w, OVERWORLD_ID);
  if (!teleportTo(w, player(w), OVERWORLD_ID, c.x + at.x, c.y + at.y)) throw new Error(`no room at ${site}`);
  if (!player(w).upgrades.includes("golem.arm")) player(w).upgrades.push("golem.arm");
  advanceDayTo(w, hour);
  g.resume(w);
  tick(g, Math.round((o.settle ?? 3) * 60));
  if (o.zoom) { g.setZoom(o.zoom); tick(g, 90); }
  return { g, w };
}
export function campPicture(site: string, hour: number): RCanvas {
  return shot(atCamp(site, hour, { x: 0, y: 40 }, { peace: true, zoom: 3 }).g);
}
export function fightStrip(site: string, hour: number, moments: number, step: number): RCanvas {
  const s = wildSite(site)!, way = siteApproach(s), far = (s.radius + 5) * TS;
  const { g, w } = atCamp(site, hour, { x: way.x * far, y: way.y * far }, { settle: 1, zoom: 1.5 });
  const cols = 3, cw = 480, ch = 270, out = canvas(cw * cols, ch * Math.ceil(moments / cols)), ctx: any = out.getContext(), c = siteCentre(s), pl = player(w);
  let t = 0;
  for (let i = 0; i < moments; i++) {
    for (let k = 0; k < step * 60; k++) {
      // walked in by hand: to the middle, and hitting whatever is nearest
      const foe = w.actors.filter((a) => a.person?.zone === site && a.life!.pose !== "lie").sort((a, b) => Math.hypot(a.x - pl.x, a.y - pl.y) - Math.hypot(b.x - pl.x, b.y - pl.y))[0];
      const d = foe ? Math.hypot(foe.x - pl.x, foe.y - pl.y) : 999, to = d < 90 ? foe! : c;
      if (d > 20) { pl.x += ((to.x - pl.x) / Math.hypot(to.x - pl.x, to.y - pl.y)) * 0.8; pl.y += ((to.y - pl.y) / Math.hypot(to.x - pl.x, to.y - pl.y)) * 0.8; }
      tick(g); t += 1 / 60;
    }
    ctx.drawImage(shot(g), (i % cols) * cw, Math.floor(i / cols) * ch, cw, ch);
    drawTextS(ctx, `${t.toFixed(1)}S HP ${Math.round(pl.hp ?? 100)}`, (i % cols) * cw + 4, Math.floor(i / cols) * ch + ch - 10, "#ffffff", 1, "left", "#000000");
  }
  return out;
}

export function run(dir = ".preview/goblin", only = "") {
  installDom();
  mkdirSync(dir, { recursive: true });
  const want = (k: string) => !only || only.split(",").includes(k);
  const save = (name: string, c: RCanvas, scale = 1) => { writeFileSync(`${dir}/${name}.png`, png(c, scale)); console.log(`${dir}/${name}.png  ${c.width * scale}x${c.height * scale}`); };
  if (want("sheet")) save("sheet", poseSheet(), 3);
  if (want("kinds")) save("kinds", kindSheet(), 4);
  if (want("dead")) save("dead", deadSheet(), 4);
  if (want("items")) save("items", itemSheet(), 6);
  for (const s of WILD_SITES) {
    if (want("camps")) save(`${s.id}_day`, campPicture(s.id, 18));
    if (want("night")) save(`${s.id}_night`, campPicture(s.id, 23));
  }
  if (want("fight")) save("fight", fightStrip("camp_mudear", 13, 9, 1.6));
}
