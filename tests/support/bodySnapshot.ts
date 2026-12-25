// Developer tool (not a test): renders the dead to PNG without a browser. A sheet of bodies, each as it fell and then
// with a piece more taken off it, over the same person standing; the icons of what comes off them; and the real host
// (tests/support/folkSnapshot.ts) with a guard killed in Westwake by day and by night, the screen for going through the
// body, and the golem holding the lantern.
//
//   node scripts/bodyPreview.mjs [dir] [bodies,items,lanterns,screens,world]
import { mkdirSync, writeFileSync } from "node:fs";
import { canvas, installDom, scene, sheet, shot, tick } from "./folkSnapshot";
import { png, type RCanvas } from "./uiSnapshot";
import { createWorld, getArea, makeActor, player, type Actor, type World } from "../../src/game/world/world";
import { OVERWORLD_ID } from "../../src/game/content/places";
import { HAULERS } from "../../src/game/content/haulers";
import { ATTACKS } from "../../src/game/content/combat";
import { itemIcon, looseIcon } from "../../src/game/art/items";
import { slotIcon } from "../../src/game/art/slots";
import { corpseSprite } from "../../src/game/corpseArt";
import { folkSprite } from "../../src/game/folkArt";
import { ARCHETYPES } from "../../src/game/content/folk";
import { SHOP_BY_AREA } from "../../src/game/sim/shops";
import { corpseById, leaveBody, takeAll, takeFromBody, type Corpse } from "../../src/game/sim/corpses";
import { damageNpc } from "../../src/game/sim/combat";
import { drawGolem, setGolemStyle, type GolemPose } from "../../src/game/golemStyle";
import { Pen } from "../../src/game/util";
import type { ItemId } from "../../src/game/content/items";
import type { GearSlot } from "../../src/game/content/gear";

const ITEMS: ItemId[] = ["watch_helm", "watch_tabard", "watch_breeches", "watch_spear", "lantern", "felt_hat", "homespun_tunic", "homespun_trousers"];

function items(): RCanvas {
  const out = canvas(ITEMS.length * 22, 46), ctx: any = out.getContext();
  ctx.fillStyle = "#1c1722"; ctx.fillRect(0, 0, out.width, 22);
  ctx.fillStyle = "#4f6e3c"; ctx.fillRect(0, 22, out.width, 24);
  ITEMS.forEach((id, i) => { ctx.drawImage(itemIcon(id).a, i * 22 + 3, 3); ctx.drawImage(looseIcon(id).a, i * 22 + 5, 27); });
  ctx.drawImage(slotIcon("torso").a, 3, 29); ctx.drawImage(slotIcon("legs").a, 150, 29);
  return out;
}

function bodies(): RCanvas {
  const w = createWorld(3);
  for (const id of [OVERWORLD_ID, ...Object.keys(SHOP_BY_AREA)]) getArea(w, id);
  const people = w.actors.filter((a) => a.person), first = (t: string, k = 0) => people.filter((a) => a.person!.archetype === t)[k];
  const row: Actor[] = [first("watch"), first("watch", 1), ...Object.keys(ARCHETYPES).filter((t) => t !== "watch").map((t) => first(t)), ...w.actors.filter((a) => a.keeper), w.actors.find((a) => a.id === HAULERS[0].id)!, makeActor("w", "worker_golem", OVERWORLD_ID, 100, 100)].filter(Boolean);
  row[row.length - 1].powerCore = "ruby_core";
  const cw = 72, ch = 40, out = canvas(30 + cw * 6, row.length * ch), ctx: any = out.getContext();
  row.forEach((a, j) => {
    ctx.fillStyle = j % 2 ? "#4f6e3c" : "#6a6862"; ctx.fillRect(0, j * ch, out.width, ch);
    if (a.person) { const A = ARCHETYPES[a.person.archetype]; if (!A.construct) { const s = folkSprite(A.garb, A.age, a.person.look, { facing: "down", head: null, pose: "stand", frame: 0, carry: false, lantern: true, pole: false, blink: false }); ctx.drawImage(s.a, 14 - s.ax, j * ch + ch - 3 - s.ay); } }
    const c = leaveBody(w, a);
    c.head = j % 2 ? 1 : -1;
    const put = (i: number, c: Corpse) => { const s = corpseSprite(c); ctx.drawImage(s.a, 30 + i * cw + 34 - s.ax, j * ch + 26 - s.ay); };
    put(0, c);
    ([["armR"], ["armL"], ["head"], ["torso"], ["legs"]] as GearSlot[][]).forEach((take, i) => { for (const t of take) delete c.gear[t]; if (i === 1) c.powerCore = null; put(i + 1, c); });
  });
  return out;
}

/** Westwake with one of the watch dead beside the golem, and a neighbour. */
export function killing(hour: number): { g: ReturnType<typeof scene>["g"]; w: World; ids: string[] } {
  const { g, w } = scene("town", 47, 34, hour, 1), pl = player(w), ids: string[] = [];
  const near = (t: string, dx: number, dy: number) => {
    const a = w.actors.find((x) => x.person?.archetype === t && !ids.includes(x.id))!;
    a.area = pl.area; a.x = pl.x + dx; a.y = pl.y + dy; a.hp = 1; ids.push(a.id);
    damageNpc(w, a, ATTACKS.golemPunch);
  };
  near("watch", 14, -4); near("labourer", -34, 10); near("resident", 40, 22); near("guard_golem", -30, -30);
  pl.facing = "right";
  return { g, w, ids };
}

/** The golem with a lantern in its right hand, its left, and both, from every side, at rest and at work, in both sprite sets. */
function lanterns(): RCanvas {
  const base: GolemPose = { facing: "down", phase: 0, moving: false, hasArm: true, dormant: 0, eye: 1, core: 0.9, raise: 0, reach: 0, t: 0, eyeFixed: true };
  const acts: Partial<GolemPose>[] = [{}, { moving: true, phase: 0.2 }, { moving: true, phase: 3.3 }, { moving: true, phase: 1, run: 1 }, { reach: 1 }, { slam: 1 }, { slam: -1 }, { punch: { arm: 0, ext: 1, dx: 0, dy: 1 } }];
  const lamps: [boolean, boolean][] = [[true, false], [false, true], [true, true]], cw = 34, ch = 40, faces = ["down", "left", "right", "up"] as const;
  const out = canvas(cw * acts.length * 2, ch * lamps.length * 4), ctx: any = out.getContext();
  (["redrawn", "original"] as const).forEach((style, k) => {
    setGolemStyle(style);
    lamps.forEach((l, i) => faces.forEach((facing, f) => acts.forEach((a, n) => {
      const x = (k * acts.length + n) * cw, y = (i * 4 + f) * ch, aim = { down: [0, 1], up: [0, -1], left: [-1, 0], right: [1, 0] }[facing];
      ctx.fillStyle = (i + n) % 2 ? "#4f6e3c" : "#58763f"; ctx.fillRect(x, y, cw, ch);
      drawGolem(new Pen(ctx, false), x + 17, y + 34, { ...base, ...a, ...(a.punch ? { punch: { ...a.punch, dx: aim[0], dy: aim[1] } } : {}), facing, lamps: l });
    })));
  });
  setGolemStyle("redrawn");
  return out;
}

/** The screens: a guard's body as it was, half stripped, a worker's, and the golem's own menu with money and a lantern. */
function screens(): RCanvas {
  const { g, w, ids } = killing(11), pl = player(w), imgs: { label: string; img: RCanvas }[] = [];
  const show = (label: string) => { tick(g, 2); imgs.push({ label, img: shot(g) }); };
  const near = (id: string) => { const c = corpseById(w, id)!; pl.x = c.x; pl.y = c.y + 6; g.lootUi.open(id); };
  near(ids[0]); show("");
  takeFromBody(w, pl, ids[0], "head"); takeFromBody(w, pl, ids[0], "torso"); g.lootUi.at = "armL"; show("");
  takeAll(w, pl, ids[0]); g.lootUi.at = "torso"; show("");
  g.screens.popToBase(); near(ids[1]); show(""); g.screens.popToBase(); near(ids[3]); show(""); g.screens.popToBase();
  pl.coins = 1_234_567; pl.gear.armR = "lantern";
  g.packUi.open("view"); show("");
  return sheet(2, imgs);
}

export function run(dir = ".preview/body", only = "") {
  installDom();
  mkdirSync(dir, { recursive: true });
  const want = (n: string) => !only || only.split(",").includes(n);
  const save = (name: string, c: RCanvas, scale = 1) => { writeFileSync(`${dir}/${name}.png`, png(c, scale)); console.log(`${dir}/${name}.png`); };
  if (want("items")) save("items", items(), 5);
  if (want("bodies")) save("bodies", bodies(), 3);
  if (want("lanterns")) save("lanterns", lanterns(), 3);
  if (want("screens")) save("screens", screens(), 2);
  if (want("world")) for (const h of [11, 23]) {
    const { g, w } = killing(h);
    tick(g, 20);
    save(`world_${h}`, shot(g), 3);
    player(w).gear.armR = "lantern"; player(w).x -= 40; player(w).y += 26;
    tick(g, 60);
    save(`lantern_${h}`, shot(g), 3);
  }
}
