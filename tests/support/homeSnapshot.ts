// Developer tool (not a test): renders the inside of people's houses (homeInteriors.ts) without a browser, lit as in the
// game, with the household put where the hour says they would be, plus a sheet of every fitting. Same bake, sprites and
// lighting as the game (tests/support/townSnapshot.ts).
//
//   node scripts/homePreview.mjs                 -> .preview/homes/*.png: every home, evening
//   node scripts/homePreview.mjs sheet           -> only the sheet of fittings
//   node scripts/homePreview.mjs cot_old bakery  -> only these buildings
//   node scripts/homePreview.mjs life house_n:2 bakery:20.6 ...
//                                                -> life.png: the household at that hour, lamps and fire as they would have them
import { mkdirSync, writeFileSync } from "node:fs";
import { RCanvas, png } from "./uiSnapshot";
import { canvas, installDom, renderRoom } from "./townSnapshot";
import { sheet } from "./villageSnapshot";
import { auditArea, AUDIT_AREAS } from "./townAudit";
import { HOMES } from "../../src/game/content/homes";
import { HOME_ART } from "../../src/game/art/homeFittings";
import { TS } from "../../src/game/content/tiles";
import { OVERWORLD_ID } from "../../src/game/content/places";
import { ambientAt, hourOf, skyLight, sunLevel } from "../../src/game/content/daycycle";
import { propDef } from "../../src/game/content/props";
import { propSprite } from "../../src/game/art/props";
import { bakeRegion } from "../../src/game/art/tiles";
import { computeVis, makeLight, Lighting, type Light } from "../../src/game/light";
import { createWorld, getArea, player } from "../../src/game/world/world";
import { advanceDayTo } from "../../src/game/sim/daytime";
import { stepWorld } from "../../src/game/sim/step";
import { planAt } from "../../src/game/sim/folk";
import { fireOf, homeStepAt, lampsOf } from "../../src/game/sim/homes";
import { drawActor } from "../../src/game/view/actors";
import { houseById } from "../../src/game/world/houses";
import { roomOf } from "../../src/game/world/rooms";
import { teleportTo } from "../../src/game/sim/debug";

/** Pictures side by side, `cols` to a row. */
function contact(list: RCanvas[], cols: number): RCanvas {
  const cw = Math.max(...list.map((c) => c.width)) + 6, ch = Math.max(...list.map((c) => c.height)) + 6;
  const c = new RCanvas(cols * cw, Math.ceil(list.length / cols) * ch), x: any = c.getContext();
  x.fillStyle = "#08070a"; x.fillRect(0, 0, c.width, c.height);
  list.forEach((s, i) => x.drawImage(s, (i % cols) * cw + ((cw - s.width) >> 1), Math.floor(i / cols) * ch + ((ch - s.height) >> 1)));
  return c;
}

/** A household at an hour, as the golem would find it if nobody could see it there (it stands in the wall). */
function household(building: string, hour: number, seed = 7, wait = 6): RCanvas {
  const id = Object.values(HOMES).find((x) => x.building.id === building)!.id, w = createWorld(seed), pl = player(w);
  const area = getArea(w, OVERWORLD_ID), h = houseById(area, id)!, home = { x: h.x * TS + 8, y: (h.y + 1) * TS - 2 }, cx = h.x * TS, cy = h.y * TS - 16;
  teleportTo(w, pl, OVERWORLD_ID, home.x, (h.y + h.h + 1) * TS);
  advanceDayTo(w, hour);
  for (let i = 0; i < wait * 20; i++) { pl.x = home.x; pl.y = home.y; stepWorld(w, 0.05); w.events = []; }
  const now = hourOf(w.day), W = h.w * TS, H = h.h * TS + 16, scene = canvas(W, H), emit = canvas(W, H), sc: any = scene.getContext(), ec: any = emit.getContext();
  bakeRegion(sc, area, h.x, h.y - 1, h.x + h.w - 1, h.y + h.h - 1, cx, cy);
  ec.fillStyle = "#000"; ec.fillRect(0, 0, W, H);
  const lamp = lampsOf(w, area, id), fire = fireOf(w, area, id), day = sunLevel(now), on = (kind: string) => { const q = propDef(kind).habit; return q === "house" ? lamp : q === "hearth" ? fire : true; };
  const list: { y: number; f: () => void }[] = [];
  for (const p of area.props) {
    if (!p.id.includes(`/${id}/`)) continue;
    const def = propDef(p.kind), s = propSprite(p.kind, p.v, def.alt === "lit" ? !!p.lit && on(p.kind) : false);
    if (!s) continue;
    list.push({ y: def.wallMounted ? p.y - 0.5 : def.flat ? p.y - 16 : p.y, f: () => {
      sc.drawImage(s.a, Math.round(p.x - s.ax) - cx, Math.round(p.y - s.ay) - cy);
      if (def.daylit) ec.globalAlpha = day; else if (!on(p.kind) && def.alt !== "lit") return;
      ec.drawImage(s.e, Math.round(p.x - s.ax) - cx, Math.round(p.y - s.ay) - cy); ec.globalAlpha = 1;
    } });
  }
  for (const a of w.actors) if (roomOf(w, a) === id && a !== pl) list.push({ y: a.y, f: () => drawActor(sc, ec, w, a, cx, cy, w.time, {} as any) });
  list.sort((a, b) => a.y - b.y).forEach((d) => d.f());
  const lights: Light[] = [];
  for (const l of area.lights) {
    if (l.x < cx || l.x > cx + W || l.y < cy || l.y > cy + H) continue;
    const p = l.owner ? area.prop(l.owner) : undefined, k = p && !on(p.kind) ? (propDef(p.kind).habit === "hearth" ? 0.16 : 0) : 1;
    if (!k) continue;
    const sky = l.sky ? skyLight(l.col, now) : null, L = makeLight(l.x, l.y, l.rad, sky?.col ?? l.col, l.int * k * (sky?.gain ?? 1), 0);
    computeVis(L, area); lights.push(L);
  }
  const lighting = new Lighting(W, H), out = canvas(W, H);
  lighting.accumulate(lights, cx, cy);
  lighting.compose(scene.data, emit.data, out.data, ambientAt(h.ambient, now, "interior"));
  for (const a of w.actors) if (roomOf(w, a) === id && a !== pl) console.log(`${building} ${now.toFixed(1)}h ${a.id} (${a.person!.traits}): ${planAt(w, a).act} / ${homeStepAt(w, a)?.deed} at ${a.life!.spot ?? "-"} ${a.life!.state} ${a.life!.pose}`);
  return out;
}

export function run(dir = ".preview/homes", what: string[] = []) {
  installDom();
  mkdirSync(dir, { recursive: true });
  const save = (name: string, c: RCanvas, scale = 1) => writeFileSync(`${dir}/${name}.png`, png(c, scale));
  if (what[0] === "life") {
    const shots = what.slice(1).map((q) => { const [b, hour, seed] = q.split(":"); return household(b, Number(hour), Number(seed ?? 7)); });
    save("life", contact(shots, Math.min(3, shots.length)), shots.length < 2 ? 5 : shots.length < 5 ? 3 : 2);
    return;
  }
  if (!what.length || what.includes("sheet")) save("sheet", sheet(Object.keys(HOME_ART), 8, 16, 50, 52, "#6a5038"), 2);
  const picked = Object.values(HOMES).filter((h) => !what.length || what.includes(h.building.id) || what.includes(h.kind));
  let bad = 0;
  for (const site of AUDIT_AREAS) for (const f of auditArea(site)) { bad++; console.log(`${site}: [${f.check}] ${f.msg}`); }
  const shots = picked.map((h) => renderRoom(h.id).lit);
  for (let i = 0; i < shots.length; i += 6) save(`homes_${i / 6}`, contact(shots.slice(i, i + 6), 3), 2);
  console.log(picked.map((h, i) => `${(i / 6) | 0}.${i % 6} ${h.building.id} (${h.kind}, ${h.trade}, ${h.people.length})`).join("\n"));
  console.log(bad ? `${bad} finding(s)` : "layout: clean");
}
