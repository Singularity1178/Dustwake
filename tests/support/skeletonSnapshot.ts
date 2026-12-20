// Developer tool (not a test): renders the skeletons to PNG without a browser.
//
//   node scripts/skeletonPreview.mjs        -> .preview/skeleton/*.png
//
// `sheet`: every view of every animation (standing, the shamble, the shamble with its arms out after a quarry, the
// attack), with townsfolk beside them for scale, on the dungeon's dark floor and on plain grey; `view_<facing>`: one
// facing of it, larger. `scale`: one skeleton between two townspeople, in each facing, with rulers at the rows a
// person's crown, chin, shoulders and hips are on. `dungeon_side`, `dungeon_front`: the real game, a skeleton that
// has seen the golem coming for it across the throne hall and striking, a strip of moments.
//
// For a closer look at chosen poses, name them in CLOSE (rows split by `/`, cells by `,`, each `<d|l|r|u>:<what><n>`
// with what = stand, walk, reach, hit, half, out, hurt or folk), e.g.
//   CLOSE="d:folk,d:stand0,r:walk3/r:hit4,r:hit5,d:hit5" node scripts/skeletonPreview.mjs .preview/skeleton none
// (CLOSE_SCALE and CLOSE_NAME set the zoom and the file's name).
import { writeFileSync, mkdirSync } from "node:fs";
import { RCanvas, png } from "./uiSnapshot";
import { canvas, installDom, shot, tick, newGame } from "./folkSnapshot";
import { createWorld, getArea, player, setFlag, type World } from "../../src/game/world/world";
import { teleportTo } from "../../src/game/sim/debug";
import { FLAGS } from "../../src/game/content/flags";
import { drawTextS } from "../../src/game/font";
import { ARCHETYPES } from "../../src/game/content/folk";
import { makePerson } from "../../src/game/sim/folk";
import { folkSprite } from "../../src/game/folkArt";
import { Pen } from "../../src/game/util";
import type { Facing } from "../../src/game/golem";
import { drawSkeleton, REACH, STAND_FRAMES, SWING_FRAMES, WALK_FRAMES, type SkeletonPose } from "../../src/game/skeletonArt";

const FACINGS: Facing[] = ["down", "left", "right", "up"];
const FLOOR = "#3b3842", GREY = "#6a6862";

type Cell = (ctx: any, x: number, y: number) => void;

/** A townsperson, feet at (x, y). */
function person(w0: World, arch: string, k: number, facing: Facing, walk = -1): Cell {
  const a = ARCHETYPES[arch], look = makePerson(w0, { id: `sheet.${arch}.${k}`, area: "town", archetype: arch, home: "door.watch" }).look;
  return (ctx, x, y) => {
    const s = folkSprite(a.garb, a.age, look, { facing, head: null, pose: walk < 0 ? "stand" : "walk", frame: Math.max(0, walk), carry: false, lantern: false, pole: false, blink: false });
    ctx.drawImage(s.a, x - s.ax, y - s.ay);
  };
}

/** A skeleton, feet at (x, y). */
const bones = (o: SkeletonPose): Cell => (ctx, x, y) => drawSkeleton(new Pen(ctx, false), x, y, o);

export const poseOf = (facing: Facing, o: Partial<SkeletonPose> = {}): SkeletonPose => ({
  view: facing === "up" ? "back" : facing === "down" ? "front" : "side", flip: facing === "left",
  moving: false, frame: 0, reach: 0, strike: -1, hurt: false, ...o,
});

interface Row { label: string; cells: Cell[] }

function grid(rows: Row[], cw: number, ch: number, bg: (j: number) => string): RCanvas {
  const cols = Math.max(...rows.map((r) => r.cells.length));
  const out = canvas(cols * cw + 4, rows.length * ch), ctx: any = out.getContext();
  rows.forEach((r, j) => {
    ctx.fillStyle = bg(j); ctx.fillRect(0, j * ch, out.width, ch);
    r.cells.forEach((c, i) => {
      const x = 2 + i * cw + (cw >> 1), y = j * ch + ch - 4;
      ctx.fillStyle = "rgba(0,0,0,0.3)"; ctx.fillRect(x - 5, y - 1, 11, 2);
      c(ctx, x, y);
    });
    drawTextS(ctx, r.label, 2, j * ch + 2, "#ffffff", 1, "left", "#000000");
  });
  return out;
}

/** One facing: standing, the shamble with the arms hanging and with them out, the attack on the move and standing. */
export function viewSheet(f: Facing, hurt = false): RCanvas {
  const w0 = createWorld(1), n = (k: number) => Array.from({ length: k }, (_, i) => i);
  const rows: Row[] = [
    { label: `STAND ${f.toUpperCase()}`, cells: [...n(STAND_FRAMES).map((frame) => bones(poseOf(f, { frame, hurt }))), person(w0, "resident", 1, f), person(w0, "labourer", 2, f), person(w0, "watch", 3, f), bones(poseOf(f, { reach: 1 })), bones(poseOf(f, { reach: REACH })), bones(poseOf(f, { hurt: true }))] },
    { label: "SHAMBLE", cells: n(WALK_FRAMES).map((frame) => bones(poseOf(f, { moving: true, frame, hurt }))) },
    { label: "SHAMBLE, REACHING", cells: n(WALK_FRAMES).map((frame) => bones(poseOf(f, { moving: true, frame, reach: REACH, hurt }))) },
    { label: "ATTACK", cells: [...n(SWING_FRAMES).map((strike) => bones(poseOf(f, { reach: REACH, strike, hurt }))), person(w0, "resident", 1, f, 2), person(w0, "resident", 1, f, 6)] },
    { label: "ATTACK, SHAMBLING", cells: n(SWING_FRAMES).map((strike) => bones(poseOf(f, { moving: true, frame: (strike * 2) % WALK_FRAMES, reach: REACH, strike, hurt }))) },
  ];
  return grid(rows, 30, 40, (j) => (j % 2 ? FLOOR : GREY));
}

/** Every animation, in every view. */
export function animSheet(): RCanvas {
  const sheets = FACINGS.map((f) => viewSheet(f));
  const out = canvas(Math.max(...sheets.map((c) => c.width)), sheets.reduce((h, c) => h + c.height, 0)), ctx: any = out.getContext();
  let y = 0;
  for (const c of sheets) { ctx.drawImage(c, 0, y); y += c.height; }
  return out;
}

/** Close up: chosen poses a row, large. `spec` is rows of cells: `<facing>:<what>` with what = stand<n> | walk<n> | reach<n> | hit<n> | folk. */
export function closeSheet(spec: string): RCanvas {
  const w0 = createWorld(1);
  const cell = (c: string): Cell => {
    const [fs, what] = c.split(":"), f = ({ d: "down", l: "left", r: "right", u: "up" } as Record<string, Facing>)[fs[0]];
    const m = /^([a-z]+)(\d*)$/.exec(what)!, n = Number(m[2] || 0);
    switch (m[1]) {
      case "folk": return person(w0, n ? "labourer" : "resident", n ? 2 : 1, f);
      case "walk": return bones(poseOf(f, { moving: true, frame: n }));
      case "reach": return bones(poseOf(f, { moving: true, frame: n, reach: REACH }));
      case "hit": return bones(poseOf(f, { reach: REACH, strike: n }));
      case "half": return bones(poseOf(f, { reach: 1, frame: n }));
      case "out": return bones(poseOf(f, { reach: REACH, frame: n }));
      case "hurt": return bones(poseOf(f, { hurt: true, frame: n }));
      default: return bones(poseOf(f, { frame: n }));
    }
  };
  const rows = spec.split("/").map((r) => ({ label: "", cells: r.split(",").map(cell) }));
  return grid(rows, 32, 40, (j) => (j % 2 ? FLOOR : GREY));
}

/** A skeleton between two people, each facing, with rulers at a person's crown, chin, shoulders, hips and soles. */
export function scaleSheet(): RCanvas {
  const w0 = createWorld(1), cw = 76, ch = 40;
  const out = canvas(FACINGS.length * cw, ch * 2), ctx: any = out.getContext();
  [GREY, FLOOR].forEach((bg, j) => FACINGS.forEach((f, i) => {
    const x0 = i * cw, y = j * ch + ch - 6;
    ctx.fillStyle = bg; ctx.fillRect(x0, j * ch, cw, ch);
    for (const [row, c] of [[-22, "#c83a2a"], [-14, "#d8a030"], [-12, "#3a8ac8"], [-7, "#4aa84a"], [0, "#101010"]] as const) { ctx.fillStyle = c; ctx.fillRect(x0, y + row, cw, 1); }
    person(w0, "resident", 1, f)(ctx, x0 + 14, y);
    bones(poseOf(f))(ctx, x0 + 38, y);
    person(w0, "labourer", 2, f)(ctx, x0 + 62, y);
  }));
  return out;
}

/**
 * The game itself: the golem in the throne hall, a skeleton that has seen it coming for it from `dx` px away (from the
 * left, or from above with `dy`). A strip of moments `step` seconds apart, cropped to the two of them.
 */
export function dungeonStrip(dx: number, dy: number, moments: number, step: number): RCanvas {
  const g = newGame(), w = createWorld(7);
  setFlag(w, FLAGS.golemEye); setFlag(w, FLAGS.golemArm); setFlag(w, FLAGS.tutorialDone);
  getArea(w, "dungeon");
  const a = w.actors.find((x) => x.id === "skeleton.1")!, pl = player(w);
  if (!teleportTo(w, pl, "dungeon", a.x + dx, a.y + dy)) throw new Error("no room beside skeleton.1");
  g.resume(w);
  tick(g, 30);
  const S = a.skeleton!;
  S.state = "chase"; S.t = 0; S.target = pl.id; S.seen = { x: pl.x, y: pl.y }; S.lost = 0;
  const cw = 150, ch = 96, cols = 3, out = canvas(cw * cols, ch * Math.ceil(moments / cols)), ctx: any = out.getContext();
  for (let i = 0; i < moments; i++) {
    tick(g, Math.round(step * 60));
    const full = shot(g), k = full.width / 320;
    // (the camera keeps the golem near the middle of the view)
    ctx.drawImage(full, Math.round(full.width / 2 - cw / 2 - (dx * k) / 3), Math.round(full.height / 2 - ch / 2 - (dy * k) / 3 - 6), cw, ch, (i % cols) * cw, Math.floor(i / cols) * ch, cw, ch);
    drawTextS(ctx, `${((i + 1) * step).toFixed(1)}S ${S.swing >= 0 ? "ATTACK" : a.moving ? "SHAMBLE" : "STAND"}`, (i % cols) * cw + 3, Math.floor(i / cols) * ch + 3, "#ffffff", 1, "left", "#000000");
  }
  return out;
}

export function run(dir = ".preview/skeleton", only = "") {
  installDom();
  mkdirSync(dir, { recursive: true });
  const want = (n: string) => !only || only.split(",").includes(n);
  const save = (name: string, c: RCanvas, scale = 1) => { writeFileSync(`${dir}/${name}.png`, png(c, scale)); console.log(`${dir}/${name}.png  ${c.width * scale}x${c.height * scale}`); };
  if (want("sheet")) save("sheet", animSheet(), 3);
  for (const f of FACINGS) if (want(f) || want("views")) save(`view_${f}`, viewSheet(f), 4);
  if (want("scale")) save("scale", scaleSheet(), 6);
  if (process.env.CLOSE) save(process.env.CLOSE_NAME ?? "close", closeSheet(process.env.CLOSE), Number(process.env.CLOSE_SCALE ?? 9));
  if (want("dungeon")) {
    save("dungeon_side", dungeonStrip(52, 0, 6, 0.55), 3);
    save("dungeon_front", dungeonStrip(0, 52, 6, 0.55), 3);
  }
}
