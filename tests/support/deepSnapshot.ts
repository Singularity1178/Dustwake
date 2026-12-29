// Developer tool (not a test): renders the old quarry and the ground round it, the ways down to it, and any other stretch of a
// level, to PNG without a browser. It drives the real host, as dungeonSnapshot.ts does, and takes the same modes (lit, dim,
// flat). Tiles of the quarry are given in the halls' own (deep.ts), so what is under what reads straight off.
//
//   node scripts/deepPreview.mjs                               -> .preview/deep/*.png
//   node scripts/deepPreview.mjs name=area:x,y,w,h[,scale[,mode[,hour]]] ...     a region of an area, in its own tiles (`quarry:` = the halls' tiles)
//   node scripts/deepPreview.mjs name=area@x,y[,scale[,mode[,hour]]] ...         a close-up with the golem standing there
import { writeFileSync, mkdirSync } from "node:fs";
import { RCanvas, png } from "./uiSnapshot";
import { installDom } from "./daySnapshot";
import { Game } from "../../src/game/game";
import { createWorld, player, setFlag } from "../../src/game/world/world";
import { teleportTo } from "../../src/game/sim/debug";
import { advanceDayTo } from "../../src/game/sim/daytime";
import { FLAGS } from "../../src/game/content/flags";
import { TS } from "../../src/game/content/tiles";
import { UNDER2_ID, underHalls } from "../../src/game/content/levels";
import { SINK_PX } from "../../src/game/content/quarry";
import { drawText } from "../../src/game/font";

type Mode = "lit" | "dim" | "flat";
/* eslint-disable @typescript-eslint/no-explicit-any */
const mk = (w: number, h: number): RCanvas => { const c = (globalThis as any).document.createElement("canvas") as RCanvas; c.width = w; c.height = h; c.getContext(); return c; };

function host(area: string, tx: number, ty: number, hour: number) {
  const g = new Game(mk(320, 180) as unknown as HTMLCanvasElement, mk(320, 180) as unknown as HTMLCanvasElement), w = createWorld(7);
  setFlag(w, FLAGS.golemArm);
  if (!teleportTo(w, player(w), area, tx * TS + 8, ty * TS + 8)) throw new Error(`no room for the golem at ${area} ${tx},${ty}`);
  g.resume(w); advanceDayTo(w, hour);
  for (let i = 0; i < 60; i++) g.update(1 / 60);
  return { g, w };
}
function relight(g: Game, mode: Mode) {
  if (mode === "lit") return;
  const L = (g as any).lighting, orig = L.compose.bind(L);
  L.compose = (s: Uint8ClampedArray, e: Uint8ClampedArray, o: Uint8ClampedArray, amb: [number, number, number], steps: number, gain: number) =>
    mode === "flat" ? orig(s, e, o, [1, 1, 1], steps, 0) : orig(s, e, o, [Math.max(amb[0], 0.5), Math.max(amb[1], 0.5), Math.max(amb[2], 0.55)], steps, gain);
}
const frame = (g: Game): RCanvas => { (g.canvas as unknown as RCanvas).getContext(); g.render(); return g.canvas as unknown as RCanvas; };
const crop = (src: RCanvas, x: number, y: number, w: number, h: number) => { const c = mk(w, h); (c.getContext() as any).drawImage(src, x, y, w, h, 0, 0, w, h); return c; };

/** A stretch of an area in one frame, nobody in it, tile numbers along its edges (less `ox`, `oy`). */
function region(area: string, x: number, y: number, w: number, h: number, mode: Mode, hour: number, ox = 0, oy = 0): RCanvas {
  const stand = area === UNDER2_ID ? underHalls(35, 19) : { x: Math.floor(SINK_PX.x / TS), y: Math.floor(SINK_PX.y / TS) + 3 };
  const { g } = host(area, ...(area === "dungeon" ? [36, 19] as const : [stand.x, stand.y] as const), hour);
  (g as any).hideGolem = true;
  // (what is hidden from the player is not hidden from whoever is laying it out)
  g.settings.set("discoveryFog", false);
  const W = w * TS, H = h * TS;
  g.setZoom(Math.ceil(Math.max(W / 320, H / 180)));
  (g as any).cam.x = x * TS; (g as any).cam.y = y * TS; relight(g, mode);
  const f = crop(frame(g), 0, 0, W, H), out = mk(W + 14, H + 7), ctx: any = out.getContext();
  ctx.fillStyle = "#101014"; ctx.fillRect(0, 0, out.width, out.height); ctx.drawImage(f, 14, 7);
  for (let i = 0; i < w; i++) drawText(ctx, String(x + i - ox), 14 + i * TS + 8, 1, (x + i - ox) % 5 ? "#8a8a94" : "#ffffff", 1, "center");
  for (let j = 0; j < h; j++) drawText(ctx, String(y + j - oy), 13, 7 + j * TS + 6, (y + j - oy) % 5 ? "#8a8a94" : "#ffffff", 1, "right");
  return out;
}
function view(area: string, tx: number, ty: number, mode: Mode, hour: number): RCanvas {
  const { g } = host(area, tx, ty, hour);
  relight(g, mode);
  const f = frame(g);
  return crop(f, 0, 0, f.width, f.height);
}

const DEFAULTS = [
  "quarry_flat=quarry:0,-38,78,62,1,flat", "quarry_lit=quarry:0,-38,78,62,1,lit", "cut=quarry:22,-18,32,28,2,dim", "shaft=quarry:26,8,20,16,3,dim", "west=quarry:3,2,28,19,3,dim",
  "east=quarry:49,-1,24,20,3,dim", "iron=quarry:49,-16,18,14,3,dim", "cave=quarry:0,-23,26,20,3,dim", "sink=quarry:56,-38,22,18,3,dim", "long=quarry:44,-26,20,14,3,dim",
  "v_shaft=quarry@36,19,3,lit", "v_west=quarry@17,15,3,lit", "v_cut=quarry@34,0,3,lit", "v_sink=quarry@68,-26,3,lit,12", "pit=dungeon@36,19,3,dim",
  `hole=surface:${Math.floor(SINK_PX.x / TS) - 14},${Math.floor(SINK_PX.y / TS) - 13},28,24,2,flat,12`,
];

export function run(dir = ".preview/deep", args: string[] = []): number {
  installDom();
  mkdirSync(dir, { recursive: true });
  for (const arg of args.length ? args : DEFAULTS) {
    const [name, spec] = arg.split("="), m = /^(\w+)([:@])(.*)$/.exec(spec ?? "");
    if (!m) throw new Error(`expected name=area:x,y,w,h or name=area@x,y, got "${arg}"`);
    const quarry = m[1] === "quarry", area = quarry ? UNDER2_ID : m[1], o = quarry ? underHalls(0, 0) : { x: 0, y: 0 }, close = m[2] === "@", p = m[3].split(","), n = close ? 2 : 4;
    const x = Number(p[0]) + o.x, y = Number(p[1]) + o.y, scale = Number(p[n] ?? 2), mode = (p[n + 1] ?? "dim") as Mode, hour = Number(p[n + 2] ?? 1);
    const t = Date.now(), c = close ? view(area, x, y, mode, hour) : region(area, x, y, Number(p[2]), Number(p[3]), mode, hour, o.x, o.y);
    writeFileSync(`${dir}/${name}.png`, png(c, scale)); console.log(`${dir}/${name}.png  ${c.width * scale}x${c.height * scale}  ${Date.now() - t} ms`);
  }
  return 0;
}
