// Developer tool (not a test): renders the market town, its six interiors and
// the surface's west road to PNG without a browser, lit the way the game lights
// them (the real bake, the real prop sprites and emissive layer, the real light
// tracing and compose), plus a contact sheet of every town sprite. Used to look
// at layout, palette and the rune-light / firelight split while building.
//
//   node scripts/townPreview.mjs        -> .preview/town/*.png
import { writeFileSync, mkdirSync } from "node:fs";
import { RCanvas, png } from "./uiSnapshot";
import { SITE_BUILDERS } from "./places";
import { lot } from "./houseSnapshot";
import { ALL_BUILDINGS, VILLAGES } from "../../src/game/content/villages";
import type { AreaData } from "../../src/game/map";
import { Area } from "../../src/game/world/area";
import { bakeRegion } from "../../src/game/art/tiles";
import { propSprite, PROP_ART } from "../../src/game/art/props";
import { TOWN_PROP_ART } from "../../src/game/art/propsTown";
import { propDef } from "../../src/game/content/props";
import { computeVis, makeLight, Lighting, type Light } from "../../src/game/light";
import { TS } from "../../src/game/content/tiles";
import { ESTABLISHMENTS, interiorId } from "../../src/game/content/town";
import { WEST_ROAD } from "../../src/game/content/geography";

/** The UI snapshot canvas, plus the two pixel calls the background bake and the lighting need. */
class TCanvas extends RCanvas {
  getContext() {
    const ctx: any = super.getContext();
    if (!ctx.__px) {
      ctx.__px = true;
      ctx.putImageData = (img: { data: Uint8ClampedArray; width: number; height: number }, x: number, y: number) => {
        for (let j = 0; j < img.height; j++) {
          const ty = y + j; if (ty < 0 || ty >= this.height) continue;
          for (let i = 0; i < img.width; i++) { const tx = x + i; if (tx < 0 || tx >= this.width) continue; const s = (j * img.width + i) * 4, d = (ty * this.width + tx) * 4; this.data[d] = img.data[s]; this.data[d + 1] = img.data[s + 1]; this.data[d + 2] = img.data[s + 2]; this.data[d + 3] = img.data[s + 3]; }
        }
      };
      ctx.getImageData = (x: number, y: number, w: number, h: number) => {
        const out = new Uint8ClampedArray(w * h * 4);
        for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const s = ((y + j) * this.width + x + i) * 4, d = (j * w + i) * 4; out[d] = this.data[s]; out[d + 1] = this.data[s + 1]; out[d + 2] = this.data[s + 2]; out[d + 3] = this.data[s + 3]; }
        return { data: out, width: w, height: h };
      };
    }
    return ctx;
  }
}
export const canvas = (w: number, h: number) => { const c = new TCanvas(w, h); c.getContext(); return c; };
/** Stand in for the browser's document, so sprites and bakes can be made in Node. */
export function installDom() { (globalThis as any).document = { createElement: () => new TCanvas() }; }

/** One area, as the game would draw it with nobody in it: [lit, unlit albedo]. */
export function renderArea(id: string | AreaData, ambient?: [number, number, number]): { lit: RCanvas; flat: RCanvas; area: Area } {
  const area = new Area(typeof id === "string" ? SITE_BUILDERS[id]() : id);
  const W = area.w * TS, H = area.h * TS;
  const scene = canvas(W, H), emit = canvas(W, H);
  bakeRegion(scene.getContext() as any, area, 0, 0, area.w - 1, area.h - 1);
  const ec: any = emit.getContext(), sc: any = scene.getContext();
  ec.fillStyle = "#000"; ec.fillRect(0, 0, W, H);
  const list: { y: number; f: () => void }[] = [];
  for (const p of area.props) {
    const def = propDef(p.kind), alt = def.alt === "lit" ? !!p.lit : def.alt === "taken" ? p.taken : p.open;
    const s = propSprite(p.kind, p.v, alt);
    if (!s) continue;
    list.push({ y: def.wallMounted ? p.y - 0.5 : def.flat ? p.y - 16 : p.y, f: () => { sc.drawImage(s.a, Math.round(p.x - s.ax), Math.round(p.y - s.ay)); ec.drawImage(s.e, Math.round(p.x - s.ax), Math.round(p.y - s.ay)); } });
  }
  list.sort((a, b) => a.y - b.y);
  for (const d of list) d.f();
  const flat = canvas(W, H); (flat.getContext() as any).drawImage(scene, 0, 0);
  const lights: Light[] = [];
  for (const l of area.lights) {
    if (l.owner) { const p = area.prop(l.owner); if (!p || (propDef(p.kind).light?.when === "lit" && !p.lit)) continue; }
    const L = makeLight(l.x, l.y, l.rad, l.col, l.int, l.flick, l.id);
    if (l.id === "runeglow") L.cur = 0;
    computeVis(L, area); lights.push(L);
  }
  const lighting = new Lighting(W, H);
  lighting.accumulate(lights, 0, 0);
  const out = canvas(W, H);
  lighting.compose(scene.data, emit.data, out.data, ambient ?? area.base.ambient ?? [0.05, 0.045, 0.065]);
  return { lit: out, flat, area };
}
/** A house's room by night, its roof off and its walls round it, with nothing of the street but a strip of lawn. */
export function renderRoom(id: string): { lit: RCanvas; flat: RCanvas } {
  const site = [SITE_BUILDERS.town, ...VILLAGES.map((v) => SITE_BUILDERS[v.id])].map((f) => f()).find((d) => d.houses?.some((h) => h.id === id));
  const h = site?.houses!.find((q) => q.id === id);
  if (!h) throw new Error(`no house "${id}"`);
  return renderArea(lot(id, h.w + 2, h.h + 4, [[ALL_BUILDINGS[h.art], h.zone, 1, 2]]), h.ambient);
}

export function crop(src: RCanvas, x: number, y: number, w: number, h: number): RCanvas {
  const c = canvas(w, h);
  (c.getContext() as any).drawImage(src, x, y, w, h, 0, 0, w, h);
  return c;
}

/** Every town sprite (4 variants), on a mid-grey ground, with its glow added. */
export function spriteSheet(): RCanvas {
  const kinds = Object.keys(TOWN_PROP_ART), cols = 8, cw = 84, chh = 66;
  const rows = Math.ceil((kinds.length * 4) / cols), c = canvas(cols * cw, rows * chh), ctx: any = c.getContext();
  ctx.fillStyle = "#4a4a50"; ctx.fillRect(0, 0, c.width, c.height);
  let n = 0;
  for (const k of kinds) for (let v = 0; v < 4; v++, n++) {
    const s = propSprite(k, v, false)!;
    const x = (n % cols) * cw + ((cw - s.w) >> 1), y = Math.floor(n / cols) * chh + chh - 2 - s.h;
    ctx.drawImage(s.a, x, y);
    ctx.globalCompositeOperation = "lighter"; // the snapshot canvas ignores this; glow pixels were drawn into the albedo too
  }
  return c;
}

export function run(dir = ".preview/town") {
  installDom();
  mkdirSync(dir, { recursive: true });
  const save = (name: string, c: RCanvas, scale = 1) => writeFileSync(`${dir}/${name}.png`, png(c, scale));
  if (!Object.keys(PROP_ART).length) throw new Error("no art");
  save("sprites", spriteSheet(), 2);
  const t = renderArea("town");
  save("town_night", t.lit); save("town_flat", t.flat);
  const views: [string, number, number, number, number][] = [
    ["square", 38, 34, 30, 20], ["high", 62, 34, 48, 18], ["oldquarter", 5, 4, 50, 28], ["low", 20, 50, 60, 20],
    ["yard", 72, 60, 40, 24], ["back", 5, 64, 60, 20], ["westroad", 0, 34, 30, 18], ["north_east", 62, 4, 52, 34],
    ["westbar", 0, 30, 24, 24], ["eastgate", 98, 32, 22, 20], ["wall_nw", 0, 0, 34, 14], ["wall_se", 84, 72, 36, 16],
  ];
  for (const [name, x, y, w, h] of views) { save(`town_${name}`, crop(t.lit, x * TS, y * TS, w * TS, h * TS), 2); }
  save("town_square_flat", crop(t.flat, 38 * TS, 34 * TS, 30 * TS, 20 * TS), 2);
  for (const e of ESTABLISHMENTS) {
    const r = renderRoom(interiorId(e));
    save(`in_${e}`, r.lit, 3); save(`in_${e}_flat`, r.flat, 2);
  }
  const s = renderArea("wild"), ry = WEST_ROAD.surface.y0;
  save("surface_road", crop(s.lit, 0, (ry - 6) * TS, 26 * TS, 15 * TS), 2); save("surface_road_flat", crop(s.flat, 0, (ry - 6) * TS, 26 * TS, 15 * TS), 2);
}
