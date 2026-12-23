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
import { canvas, crop, installDom, renderArea } from "./townSnapshot";
import { sheet } from "./villageSnapshot";
import { auditArea } from "./townAudit";
import { HOMES } from "../../src/game/content/homes";
import { HOME_ART } from "../../src/game/art/homeFittings";
import { TS } from "../../src/game/content/tiles";
import { OVERWORLD_ID } from "../../src/game/content/places";
import { ambientAt, hourOf, skyLight, sunLevel } from "../../src/game/content/daycycle";
import { propDef } from "../../src/game/content/props";
import { propSprite } from "../../src/game/art/props";
import { bakeRegion } from "../../src/game/art/tiles";
import { computeVis, makeLight, Lighting, type Light } from "../../src/game/light";
import { createWorld, enterArea, getArea, player } from "../../src/game/world/world";
import { advanceDayTo } from "../../src/game/sim/daytime";
import { stepWorld } from "../../src/game/sim/step";
import { planAt } from "../../src/game/sim/folk";
import { fireOf, homeStepAt, lampsOf } from "../../src/game/sim/homes";
import { drawActor } from "../../src/game/view/actors";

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
  const h = Object.values(HOMES).find((x) => x.building.id === building)!, w = createWorld(seed), pl = player(w);
  getArea(w, OVERWORLD_ID);
  const area = getArea(w, h.id), m = area.rooms[0], home = { x: 24, y: 24 };
  enterArea(w, pl, h.id, home.x, home.y);
  advanceDayTo(w, hour);
  for (let i = 0; i < wait * 20; i++) { pl.x = home.x; pl.y = home.y; stepWorld(w, 0.05); w.events = []; }
  const now = hourOf(w.day), W = area.w * TS, H = area.h * TS, scene = canvas(W, H), emit = canvas(W, H), sc: any = scene.getContext(), ec: any = emit.getContext();
  bakeRegion(sc, area, 0, 0, area.w - 1, area.h - 1);
  ec.fillStyle = "#000"; ec.fillRect(0, 0, W, H);
  const lamp = lampsOf(w, h.id), fire = fireOf(w, h.id), day = sunLevel(now), on = (kind: string) => { const q = propDef(kind).habit; return q === "house" ? lamp : q === "hearth" ? fire : true; };
  const list: { y: number; f: () => void }[] = [];
  for (const p of area.props) {
    const def = propDef(p.kind), s = propSprite(p.kind, p.v, def.alt === "lit" ? !!p.lit && on(p.kind) : false);
    if (!s) continue;
    list.push({ y: def.wallMounted ? p.y - 0.5 : def.flat ? p.y - 16 : p.y, f: () => {
      sc.drawImage(s.a, Math.round(p.x - s.ax), Math.round(p.y - s.ay));
      if (def.daylit) ec.globalAlpha = day; else if (!on(p.kind) && def.alt !== "lit") return;
      ec.drawImage(s.e, Math.round(p.x - s.ax), Math.round(p.y - s.ay)); ec.globalAlpha = 1;
    } });
  }
  for (const a of w.actors) if (a.area === h.id && a !== pl) list.push({ y: a.y, f: () => drawActor(sc, ec, w, a, 0, 0, w.time, {} as any) });
  list.sort((a, b) => a.y - b.y).forEach((d) => d.f());
  const lights: Light[] = [];
  for (const l of area.lights) {
    const p = l.owner ? area.prop(l.owner) : undefined, k = p && !on(p.kind) ? (propDef(p.kind).habit === "hearth" ? 0.16 : 0) : 1;
    if (!k) continue;
    const sky = l.sky ? skyLight(l.col, now) : null, L = makeLight(l.x, l.y, l.rad, sky?.col ?? l.col, l.int * k * (sky?.gain ?? 1), 0);
    computeVis(L, area); lights.push(L);
  }
  const lighting = new Lighting(W, H), out = canvas(W, H);
  lighting.accumulate(lights, 0, 0);
  lighting.compose(scene.data, emit.data, out.data, ambientAt(area.base.ambient!, now, "interior"));
  for (const a of w.actors) if (a.area === h.id && a !== pl) console.log(`${building} ${now.toFixed(1)}h ${a.id} (${a.person!.traits}): ${planAt(w, a).act} / ${homeStepAt(w, a)?.deed} at ${a.life!.spot ?? "-"} ${a.life!.state} ${a.life!.pose}`);
  return crop(out, (m.x - 1) * TS, (m.y - 3) * TS, (m.w + 2) * TS, (m.h + 5) * TS);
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
  const shots = picked.map((h) => {
    for (const f of auditArea(h.id)) { bad++; console.log(`${h.id}: [${f.check}] ${f.msg}`); }
    const r = renderArea(h.id), m = r.area.rooms[0];
    return crop(r.lit, (m.x - 1) * TS, (m.y - 3) * TS, (m.w + 2) * TS, (m.h + 5) * TS);
  });
  for (let i = 0; i < shots.length; i += 6) save(`homes_${i / 6}`, contact(shots.slice(i, i + 6), 3), 2);
  console.log(picked.map((h, i) => `${(i / 6) | 0}.${i % 6} ${h.building.id} (${h.kind}, ${h.trade}, ${h.people.length})`).join("\n"));
  console.log(bad ? `${bad} finding(s)` : "layout: clean");
}
