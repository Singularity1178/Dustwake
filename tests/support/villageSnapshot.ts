// Developer tool (not a test): renders the three villages, the workshops behind their doors, every house in the land on
// one sheet, and every village sprite, without a browser. Same bake, sprites and lighting as the game
// (tests/support/townSnapshot.ts); used to look at the art while drawing it.
//
//   node scripts/villagePreview.mjs [houses] [villages] [rooms] [sprites]     -> .preview/village/*.png (default: all)
import { writeFileSync, mkdirSync } from "node:fs";
import { RCanvas, png } from "./uiSnapshot";
import { canvas, installDom, renderArea, renderRoom } from "./townSnapshot";
import { BUILDINGS, ESTABLISHMENTS, interiorId, type Building } from "../../src/game/content/town";
import { VILLAGES } from "../../src/game/content/villages";
import { houseCanvas, PAD } from "../../src/game/art/houses";
import { houseShell } from "../../src/game/art/houses/shell";
import { VILLAGE_ART } from "../../src/game/art/propsVillage";
import { propSprite } from "../../src/game/art/props";
import { TS } from "../../src/game/content/tiles";

/** Houses side by side on grass, `cols` to a row. */
export function houseSheet(list: readonly Building[], cols: number): RCanvas {
  const cw = 300, rows = Math.ceil(list.length / cols), tall: number[] = [];
  for (let i = 0; i < rows; i++) tall.push(Math.max(...list.slice(i * cols, i * cols + cols).map((b) => b.h * TS)) + 34);
  const c = new RCanvas(cols * cw, tall.reduce((a, b) => a + b, 0)), x: any = c.getContext();
  x.fillStyle = "#33502c"; x.fillRect(0, 0, c.width, c.height);
  let y = 0;
  list.forEach((b, i) => {
    const col = i % cols, row = (i / cols) | 0;
    if (i && !col) y += tall[row - 1];
    const left = col * cw + ((cw - b.w * TS) >> 1), foot = y + tall[row] - 18;
    if (!b.door) { x.drawImage(houseCanvas(b), left - PAD.l, foot - b.h * TS - PAD.t); return; }
    const s = houseShell(b), pic = canvas(s.w, s.h), px: any = pic.getContext(), img = px.createImageData(s.w, s.h);
    img.data.set(s.d); px.putImageData(img, 0, 0);
    x.drawImage(pic, left, foot - s.h);
  });
  return c;
}
/** Every sprite of a registry, `each` variants apiece. */
export function sheet(kinds: readonly string[], each: number, cols: number, cw: number, ch: number, ground = "#4a5a44"): RCanvas {
  const c = new RCanvas(cols * cw, Math.ceil((kinds.length * each) / cols) * ch), x: any = c.getContext();
  x.fillStyle = ground; x.fillRect(0, 0, c.width, c.height);
  kinds.forEach((k, i) => { for (let v = 0; v < each; v++) { const s = propSprite(k, v, false), n = i * each + v; if (s) x.drawImage(s.a, (n % cols) * cw + ((cw - s.w) >> 1), Math.floor(n / cols) * ch + ch - 3 - s.h); } });
  return c;
}

export function run(dir = ".preview/village", what: string[] = []) {
  installDom();
  mkdirSync(dir, { recursive: true });
  const save = (name: string, c: RCanvas, scale = 1) => writeFileSync(`${dir}/${name}.png`, png(c, scale));
  const on = (k: string) => !what.length || what.includes(k);
  if (on("houses")) {
    for (const v of VILLAGES) save(`houses_${v.id}`, houseSheet(v.houses, 4), 2);
    for (let i = 0; i < BUILDINGS.length; i += 12) save(`houses_town_${i / 12}`, houseSheet(BUILDINGS.slice(i, i + 12), 4), 2);
  }
  if (on("villages")) for (const v of VILLAGES) { const r = renderArea(v.id); save(`${v.id}_flat`, r.flat); save(`${v.id}_lit`, r.lit); }
  if (on("rooms")) for (const id of [...ESTABLISHMENTS.map(interiorId), "bracken_honey", "dale_wool", "marshend_eels"]) {
    const r = renderRoom(id);
    save(`${id}_flat`, r.flat, 2); save(`${id}_lit`, r.lit, 2);
  }
  if (on("sprites")) save("sprites", sheet(Object.keys(VILLAGE_ART), 3, 12, 66, 70), 2);
}
