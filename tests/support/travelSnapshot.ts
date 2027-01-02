// Developer tool (not a test): pictures of the people of the road, their beasts and their wagons, without a browser.
//
//   node scripts/travelPreview.mjs [name,name]     -> .preview/travel/<name>.png
//
//   people     every trade of the road: four looks, each way they face, walking, seated, at the reins, and the portrait
//   beasts     every kind and coat, what it wears, and each of its gaits
//   rigs       the wagons, carts, carriages and handcarts from each side, every load, and a tent going up
//   road, noon, night, towns     the running game beside parties on the way, at their halts, in camp, and where they are going
import { mkdirSync, writeFileSync } from "node:fs";
import { RCanvas, png } from "./uiSnapshot";
import { canvas, installDom } from "./townSnapshot";
import { createWorld } from "../../src/game/world/world";
import { ARCHETYPES } from "../../src/game/content/folk";
import { makePerson, type FolkPose } from "../../src/game/sim/folk";
import { folkSprite } from "../../src/game/folkArt";
import { bust } from "../../src/game/portraitArt";
import { beastSprite, coatsOf, drawBeast, strideOf, type BeastAct, type BeastPose, type Tack } from "../../src/game/beastArt";
import { drawRig, rigSprite, type RigPose } from "../../src/game/rigArt";
import { SEATS } from "../../src/game/content/mounts";
import { CARGO, type LoadArt, type RigId } from "../../src/game/content/travel";
import { Pen } from "../../src/game/util";
import { drawTextS } from "../../src/game/font";
import type { Facing } from "../../src/game/golem";
import { player, setFlag } from "../../src/game/world/world";
import { FLAGS } from "../../src/game/content/flags";
import { DAY_SECONDS } from "../../src/game/content/daycycle";
import { teleportTo } from "../../src/game/sim/debug";
import { journeyOf, whereAt, type Seg } from "../../src/game/sim/journeys";
import * as host from "./folkSnapshot";

const GRASS = "#4b6a3a";
const FACINGS: Facing[] = ["down", "left", "right", "up"];

function people(): RCanvas {
  const w = createWorld(1), list = Object.values(ARCHETYPES).filter((a) => a.habitat === "road"), cw = 26, rh = 58;
  const c = canvas(60 + cw * 33, rh * list.length), ctx: any = c.getContext();
  ctx.fillStyle = GRASS; ctx.fillRect(0, 0, c.width, c.height);
  list.forEach((arch, r) => {
    const y = r * rh + 48, look = (k: number) => makePerson(w, { id: `sheet.${arch.id}.${k}`, area: "surface", archetype: arch.id, home: "" }).look;
    drawTextS(ctx, arch.id.toUpperCase(), 2, y - 44, "#ffffff", 1, "left", "#000000");
    let x = 60;
    const put = (k: number, facing: Facing, pose: FolkPose, frame = 0, carry = false) => { const s = folkSprite(arch.garb, arch.age, look(k), { facing, head: null, pose, frame, carry, lantern: false, pole: false, blink: false, offDuty: pose !== "stand" && pose !== "walk" && pose !== "rein" }); ctx.drawImage(s.a, x - s.ax, y - s.ay); x += cw; };
    for (let k = 0; k < 4; k++) for (const f of k ? (["down", "left"] as Facing[]) : FACINGS) put(k, f, "stand");
    for (const f of ["down", "left", "up"] as Facing[]) for (const fr of [1, 3]) put(1, f, "walk", fr);
    for (const f of FACINGS) put(2, f, "rein");
    for (const p of ["sit", "eat", "play", "crouch", "lie", "chop"] as FolkPose[]) put(3, p === "chop" ? "left" : "down", p, 1);
    put(3, "left", "play", 0); put(0, "left", "walk", 2, true); put(3, "left", "sit");
    for (let k = 0; k < 3; k++) { ctx.drawImage(bust(arch.garb, look(k), arch.age, { mood: "puzzled", mouth: 0, blink: false }), x - 8, y - 46); x += 46; }
  });
  return c;
}

// ---------------------------------------------------------------- beasts
const KINDS = ["horse", "mule", "ox", "cow"] as const;
const beast = (o: Partial<BeastPose>): BeastPose => ({ kind: "horse", act: "stand", view: "side", flip: false, frame: 0, coat: 0, tack: "bare", load: null, throne: false, cloth: 0, ...o });
function beasts(): RCanvas {
  const c = canvas(64 * 13, 54 * 25), ctx: any = c.getContext(), pen = new Pen(ctx, false);
  ctx.fillStyle = GRASS; ctx.fillRect(0, 0, c.width, c.height);
  let r = 0;
  const row = (name: string, list: BeastPose[]) => { list.forEach((o, i) => drawBeast(pen, i * 64 + 32, r * 54 + 50, o)); drawTextS(ctx, name, 2, r * 54 + 2, "#ffffff", 1, "left", "#000000"); r++; };
  for (const kind of KINDS) {
    const n = coatsOf(kind), tack: Tack[] = kind === "cow" ? ["bare", "halter"] : ["bare", "halter", "saddle", "harness", "pack"];
    row(`${kind.toUpperCase()}: COATS`, [...Array(n).keys()].flatMap((coat) => [beast({ kind, coat }), beast({ kind, coat, view: "front" })]));
    row(`${kind.toUpperCase()}: TACK`, tack.flatMap((t, i) => [beast({ kind, coat: i % n, tack: t, load: "sacks", cloth: i }), beast({ kind, coat: i % n, tack: t, load: "sacks", view: "front", cloth: i }), ...(t === "halter" ? [] : [beast({ kind, coat: i % n, tack: t, load: "sacks", view: "back", cloth: i })])]));
    row(`${kind.toUpperCase()}: WALK, GRAZE, LIE`, [...[0, 1, 2, 3, 4, 5, 6, 7].map((frame) => beast({ kind, act: "walk", frame, tack: kind === "cow" ? "bare" : "harness" })), beast({ kind, act: "graze" }), beast({ kind, act: "graze", frame: 2 }), beast({ kind, act: kind === "ox" || kind === "cow" ? "lie" : "doze" }), beast({ kind, act: "shy", tack: "halter" }), beast({ kind, act: "walk", view: "back", frame: 2 })]);
    row(`${kind.toUpperCase()}: IN HARNESS AT GRASS`, kind === "cow" ? [] : (["front", "back"] as const).flatMap((view) => [0, 2].map((frame) => beast({ kind, act: "graze", view, frame, tack: "harness", coat: frame }))));
  }
  for (const act of ["trot", "run"] as BeastAct[]) row(act.toUpperCase(), [0, 1, 2, 3, 4, 5, 6, 7].map((frame) => beast({ act, frame, tack: "saddle", coat: 1, throne: act === "run" })).concat([beast({ act, frame: 1, view: "front", tack: "saddle" }), beast({ act, frame: 3, view: "back", tack: "saddle" })]));
  const loads = [...new Set(Object.values(CARGO).map((x) => x.art))] as LoadArt[];
  row("PACKS", loads.slice(0, 13).map((load, i) => beast({ kind: "mule", coat: i % 3, tack: "pack", load, cloth: i })));
  row("PACKS", loads.slice(0, 13).map((load, i) => beast({ kind: "mule", coat: i % 3, tack: "pack", load, cloth: i, view: i % 2 ? "front" : "back" })));
  // ---- somebody in the saddle
  const w = createWorld(1), trades = ["courier", "soldier", "merchant", "northerner", "wayfarer", "leaguer"];
  const riders = (flip: boolean) => trades.flatMap((id, i) => (["side", "front"] as const).map((v) => ({ id, i, v: i % 2 && v === "front" ? ("back" as const) : v, flip })));
  for (const act of ["stand", "walk", "trot"] as BeastAct[]) {
    riders(act === "walk").forEach(({ id, i, v, flip }, k) => {
      const o = beast({ act, view: v, flip, frame: (k * 3) % 8, coat: i % 6, tack: "saddle", cloth: i, throne: id === "courier" || id === "soldier" }), x = k * 64 + 32, y = r * 54 + 50, a = ARCHETYPES[id];
      const put = () => { const s = folkSprite(a.garb, a.age, makePerson(w, { id: `sheet.${id}.${i}`, area: "surface", archetype: id, home: "" }).look, { facing: v === "side" ? (flip ? "left" : "right") : v === "front" ? "down" : "up", head: null, pose: "ride", frame: 0, carry: false, lantern: false, pole: false, blink: false, offDuty: false }); ctx.drawImage(s.a, x - s.ax + (v === "side" ? (flip ? 1 : -1) : 0), y - s.ay - SEATS[o.kind].up - strideOf(o)); };
      if (v === "front") { put(); drawBeast(pen, x, y, o); } else { drawBeast(pen, x, y, o); put(); }
    });
    drawTextS(ctx, `RIDERS: ${act.toUpperCase()}`, 2, r * 54 + 2, "#ffffff", 1, "left", "#000000"); r++;
  }
  return c;
}

// ---------------------------------------------------------------- what goes on wheels, and tents
const rig = (o: Partial<RigPose>): RigPose => ({ what: "wagon", view: "side", flip: false, spin: 0, load: null, full: 3, look: 0, throne: false, parked: false, lamp: false, inside: false, ...o });
function rigs(): RCanvas {
  const W = 84, H = 72, c = canvas(W * 10, H * 15), ctx: any = c.getContext(), pen = new Pen(ctx, false), glow = new Pen(ctx, true);
  void glow;
  ctx.fillStyle = GRASS; ctx.fillRect(0, 0, c.width, c.height);
  let r = 0;
  const row = (name: string, list: RigPose[]) => { list.forEach((o, i) => drawRig(pen, i * W + 40, r * H + 54, o)); drawTextS(ctx, name, 2, r * H + 2, "#ffffff", 1, "left", "#000000"); r++; };
  for (const what of ["wagon", "cart", "carriage", "handcart"] as RigId[]) {
    const load: LoadArt | null = what === "wagon" ? "bales" : what === "carriage" ? null : "sacks";
    row(what.toUpperCase(), [0, 1, 2].flatMap((look) => (["side", "front", "back"] as const).map((view) => rig({ what, view, look: look * 5, load, flip: look === 1, throne: look === 2, lamp: look === 1, inside: what === "carriage" }))).concat([rig({ what, parked: true, load, look: 3 })]));
    row(`${what.toUpperCase()}: WHEELS, LOADING`, [0, 1, 2, 3].map((spin) => rig({ what, spin, load, look: 2 })).concat(([0, 1, 2, 3] as const).map((full) => rig({ what, full, load, parked: true, look: 1 })), [rig({ what, view: "front", parked: true, load, look: 1 }), rig({ what, view: "back", parked: true, full: 1, load, look: 1 })]));
  }
  const loads = [...new Set(Object.values(CARGO).map((x) => x.art))] as LoadArt[];
  row("CART LOADS", loads.slice(0, 10).map((load, i) => rig({ what: "cart", load, look: i })));
  row("CART LOADS", loads.slice(10).map((load, i) => rig({ what: "cart", load, look: i })).concat(loads.slice(0, 10 - loads.slice(10).length).map((load) => rig({ what: "cart", load, view: "back" }))));
  row("HANDCART LOADS", loads.slice(0, 10).map((load, i) => rig({ what: "handcart", load, look: i })));
  row("FROM THE FRONT", loads.slice(0, 10).map((load, i) => rig({ what: i % 2 ? "cart" : "handcart", load, look: i, view: "front" })));
  row("TENTS", ([0, 1, 2, 3] as const).map((full) => rig({ what: "tent", full })).concat([1, 2, 3, 6, 11].map((look) => rig({ what: "tent", look, lamp: look === 6 })), [rig({ what: "tent", throne: true })]));
  // ---- hitched, with somebody at the reins
  const w = createWorld(1), teams: [RigId, BeastPose["kind"], number][] = [["wagon", "horse", 2], ["cart", "horse", 1], ["cart", "ox", 2], ["carriage", "horse", 2]];
  const man = (id: string, x: number, y: number, facing: Facing, lift: number) => { const a = ARCHETYPES[id], s = folkSprite(a.garb, a.age, makePerson(w, { id: `sheet.${id}.1`, area: "surface", archetype: id, home: "" }).look, { facing, head: null, pose: "rein", frame: 0, carry: false, lantern: false, pole: false, blink: false, offDuty: false }); ctx.drawImage(s.a, x - s.ax, y - s.ay - lift); };
  teams.forEach(([what, kind, n], i) => {
    const x = (i % 4) * 190 + 52, y = r * H + 54, o = rig({ what, load: what === "wagon" ? "bales" : "barrels", look: i, inside: true }), B = SEATS[what];
    const b = (k: number) => drawBeast(pen, x + 50 + k, y - (k ? 3 : 0), beast({ kind, tack: "harness", act: "walk", frame: (i * 2 + (k ? 3 : 0)) % 8, coat: i + (k ? 1 : 0) }));
    if (n === 2) b(3);
    drawRig(pen, x, y, o); man(i === 2 ? "bargeman" : "carter", x + B.ahead, y, "right", B.up); b(0);
  });
  r++;
  teams.forEach(([what, kind, n], i) => {
    const y = r * H + 62, x = i * 190 + 50, o = { what, load: (what === "wagon" ? "bales" : "barrels") as LoadArt, look: i, inside: true }, B = SEATS[what];
    const pair = (bx: number, by: number, view: "front" | "back") => { for (const m of n === 2 ? [-1, 1] : [0]) drawBeast(pen, bx + m * 8, by, beast({ kind, tack: "harness", act: "walk", view, frame: m + 2, coat: i })); };
    // going up the screen
    pair(x, y - 26, "back"); man("carter", x, y, "up", B.up + (B.far ?? 0)); drawRig(pen, x, y, rig({ ...o, view: "back" }));
    // and coming down it
    drawRig(pen, x + 90, y - 26, rig({ ...o, view: "front" })); man("carter", x + 90, y - 26, "down", B.up); pair(x + 90, y, "front");
  });
  return c;
}
void beastSprite; void rigSprite;

// ---------------------------------------------------------------- the running game, beside somebody on a journey
/** Which party, which part of its way (the k-th of that kind), how far through it, and where the golem stands from them. */
interface Shot { trip: string; n?: number; at: Seg["kind"] | "night"; k?: number; f: number; dx?: number; dy?: number; run?: number }
const SEED = 7;
function beside(o: Shot): { label: string; img: RCanvas } {
  const g = host.newGame(), w = createWorld(SEED), j = journeyOf(SEED, `${o.trip}.${o.n ?? 2}`)!;
  const legs = j.segs.filter((s) => (o.at === "night" ? s.kind === "halt" && s.night : o.at === "halt" ? s.kind === "halt" && !s.night : o.at === "stay" ? s.kind === "stay" && !s.hidden : s.kind === o.at)), s = legs[o.k ?? 0];
  if (!s) throw new Error(`${o.trip}: no such part`);
  const t = s.t0 + (s.t1 - s.t0) * o.f, at = whereAt(SEED, j, t), pl = player(w);
  for (const f of [FLAGS.golemEye, FLAGS.golemArm, FLAGS.tutorialDone]) setFlag(w, f);
  w.day = t / DAY_SECONDS;
  if (!teleportTo(w, pl, "surface", at.x + (o.dx ?? 0), at.y + (o.dy ?? 56))) throw new Error(`${o.trip}: no room`);
  g.resume(w);
  host.tick(g, Math.round((o.run ?? 3) * 60));
  return { label: `${o.trip} ${o.at}`, img: host.shot(g) };
}
const around = (list: Shot[]) => () => { host.installDom(); return host.sheet(3, list.map(beside)); };
const road = around([
  { trip: "selhaven_cloth", at: "road", f: 0.3 }, { trip: "silver_west", at: "road", f: 0.3 }, { trip: "market_bracken", at: "road", f: 0.5 },
  { trip: "tolls", at: "road", f: 0.5 }, { trip: "post_south", at: "road", f: 0.4 }, { trip: "post_supply", at: "road", f: 0.6 },
]);
const noon = around([{ trip: "selhaven_cloth", at: "halt", f: 0.5 }, { trip: "silver_west", at: "halt", f: 0.5 }, { trip: "north_patrol", at: "halt", f: 0.5 }, { trip: "north_cattle", at: "halt", f: 0.5 }, { trip: "golems_north", at: "halt", f: 0.5 }, { trip: "coast_riders", at: "halt", f: 0.5 }]);
const night = around([{ trip: "selhaven_cloth", at: "night", f: 0.1 }, { trip: "silver_west", at: "night", f: 0.14 }, { trip: "north_patrol", at: "night", f: 0.5 }, { trip: "north_cattle", at: "night", f: 0.2 }, { trip: "sun_players", at: "night", f: 0.2 }, { trip: "hill_envoy", at: "night", f: 0.96 }]);
const towns = around([{ trip: "dale_wool", at: "stay", k: 1, f: 0.1 }, { trip: "bracken_coal", at: "stay", k: 1, f: 0.85 }, { trip: "market_bracken", at: "stay", k: 1, f: 0.3, dx: -700 }, { trip: "elms_carrier", at: "stay", f: 0.9 }, { trip: "marsh_reeds", at: "stay", f: 0.8 }, { trip: "stable_remounts", at: "stay", f: 0.4 }]);

const SHEETS: Record<string, () => RCanvas> = { people, beasts, rigs, road, noon, night, towns };
export function run(only: string, dir = ".preview/travel") {
  installDom(); mkdirSync(dir, { recursive: true });
  for (const [name, make] of Object.entries(SHEETS)) { if (only && !only.split(",").includes(name)) continue; writeFileSync(`${dir}/${name}.png`, png(make() as any, 2)); console.log(`${dir}/${name}.png`); }
}
