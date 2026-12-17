// The slimes. A plant slime is a small green drop of jelly with a darker heart and a sprig caught on its crown; a
// rock slime is grey ooze that has taken up dungeon rubble, with stone plates set in it, chips on its crown and a
// little of its magic showing between them. Either breathes and
// wobbles while it sits, squats before a hop, draws out in the air and splashes wide as it lands. Painted with
// art/sculpt.ts. Presentation only: the pose is read from the sim's state.
import type { Pen } from "./util";
import type { Slime } from "./sim/slimes";
import { Sculpt, drawRuns, ramp, type Runs } from "./art/sculpt";

export interface SlimePose {
  /** Half width and height of the body (px). */
  hw: number;
  h: number;
  /** Height off the ground (px). */
  z: number;
  /** -1 looking left, 0 ahead, 1 right; `back`: facing away (no eyes). */
  look: number;
  back: boolean;
  /** Flashing from a blow. */
  hurt: boolean;
  /** Which way the crown leans (-1..1): the wobble, and the sprig trailing a hop. */
  lean: number;
  /** Droplets thrown out at a landing: 0 none, 1 close in, 2 further. */
  splash: number;
  blink: boolean;
  rock: boolean;
}

/** The sitting wobble, eight frames: [half width, height, lean]. */
const IDLE: [number, number, number][] = [[7, 10, 0], [7, 10, 0], [7, 11, 0], [7, 11, 1], [7, 10, 1], [8, 9, 0], [8, 9, -1], [7, 10, -1]];

export function slimePose(s: Slime, facing: string, t: number, rock = false): SlimePose {
  let hw = 7, h = 10, z = 0, lean = 0, splash = 0;
  const look = facing === "left" ? -1 : facing === "right" ? 1 : 0;
  if (s.state === "hop") {
    const k = Math.min(1, s.t / s.dur);
    z = Math.round(Math.sin(k * Math.PI) * 8);
    [hw, h] = k < 0.12 ? [8, 8] : k < 0.35 ? [5, 13] : k < 0.65 ? [6, 11] : k < 0.88 ? [6, 12] : [8, 9];
    lean = k < 0.5 ? -look : look;
  } else if (s.t < 0.07) { hw = 10; h = 6; splash = s.n > 0 ? 1 : 0; }
  else if (s.t < 0.14) { hw = 9; h = 8; splash = s.n > 0 ? 2 : 0; }
  else if (s.t < 0.22) { hw = 6; h = 11; }
  else if (s.dur - s.t < 0.08) { hw = 9; h = 7; }
  else if (s.dur - s.t < 0.17) { hw = 8; h = 8; }
  else [hw, h, lean] = IDLE[Math.floor((t + s.home.x) * 6) % IDLE.length];
  return { hw, h, z, rock, look, back: facing === "up", hurt: s.hurt > 0, lean, splash, blink: s.state === "rest" && (t + s.home.y) % 3.7 < 0.14 };
}

const BODY = ramp("#57b64a"), HURT = ramp("#d9f7c8"), LEAF = ramp("#7a9c34");
const ROCK = ramp("#8b877e"), ROCK_HURT = ramp("#e4ded0"), STONE = ramp("#66625c"), MAGIC = "#8fe6d8";
const EYE = "#12261a", GLINT = "#f4fff0";

function paint(s: Sculpt, o: SlimePose) {
  const air = o.z > 0;
  const mat = o.rock ? (o.hurt ? ROCK_HURT : ROCK) : o.hurt ? HURT : BODY, { hw, h, lean } = o;
  // a dome, row by row from the crown: round above, sagging full at the foot
  const rows: [number, number][] = [];
  for (let j = 0; j < h; j++) {
    const v = (j + 0.6) / h; // 0 crown .. 1 foot
    const full = v < 0.68 ? Math.sqrt(1 - ((0.68 - v) / 0.68) ** 2) : 1 - ((v - 0.68) / 0.32) ** 2 * 0.1;
    const w = Math.max(1, Math.round(hw * full)), shift = Math.round(lean * (1 - v) * 1.4);
    rows.push([-w + shift, w + shift]);
  }
  // off the ground it draws its foot up into a drop
  if (air) { const n = rows.length; for (const [k, cut] of [[1, 2], [2, 1]] as const) { rows[n - k] = [rows[n - k][0] + cut, rows[n - k][1] - cut]; } }
  const top = -h;
  rows.forEach(([a, b], j) => {
    const v = j / (h - 1 || 1);
    for (let x = a; x <= b; x++) {
      const u = (x - (a + b) / 2) / ((b - a) / 2 + 0.6);
      // lit from the upper left; light carried through the jelly gathers again low on the far side
      let tone = 2;
      const lit = -u * 0.7 - (v - 0.45) * 1.1;
      if (lit > 0.5) tone = 3;
      else if (lit < -0.55) tone = 1;
      if (v > 0.6 && u > 0.15 && u < 0.75 && v < 0.92) tone = 3;
      if (j === h - 1 || u > 0.88) tone = Math.max(0, tone - 1);
      s.px(x, top + j, mat[tone]);
    }
  });
  // the heart of it, dim through the jelly, off to one side
  if (!o.hurt && !o.back) { const cx = Math.round(hw * 0.45) - o.look * 2; s.px(cx, -4, mat[1]); s.px(cx - 1, -3, mat[1]); s.px(cx, -3, mat[1]); }
  if (!o.hurt && o.back) for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1], [-1, 1], [1, -1]] as const) s.px(dx, -5 + dy, mat[1]);
  s.px(Math.round(hw * 0.55), -3, mat[4]); s.px(Math.round(hw * 0.3), -2, mat[3]);
  s.px(-Math.round(hw * 0.6), -3, mat[3]);
  // the wet shine
  const sx = rows[2]?.[0] ?? -3;
  s.px(sx + 2, top + 2, GLINT); s.px(sx + 3, top + 2, mat[4]); s.px(sx + 1, top + 3, GLINT); s.px(sx + 1, top + 4, mat[4]); s.px(sx + 4, top + 1, mat[4]);
  if (!o.back) {
    const ey = top + Math.max(2, Math.round(h * 0.4));
    const gaze = o.look * (hw > 6 ? 2 : 1);
    for (const x of [-3 + gaze, 2 + gaze - (hw > 5 ? 0 : 1)]) {
      if (o.hurt) { s.px(x, ey, EYE); s.px(x + 1, ey + 1, EYE); s.px(x, ey + 2, EYE); continue; }
      if (o.blink || h < 8) { s.px(x, ey + 1, EYE); s.px(x + 1, ey + 1, EYE); continue; }
      s.rect(x, ey, 2, 3, EYE);
    }
    const mx = o.look * 2;
    s.px(mx - 1, ey + 3, mat[0]); s.px(mx, ey + 3, mat[0]);
  }
  if (o.rock) { paintStone(s, o, top); return; }
  // a sprig: two leaves on a short stem, trailing the wobble
  const tx = Math.round(lean * 1.4) + 1, ty = top - 1;
  s.px(tx, ty, LEAF[1]); s.px(tx - lean, ty - 1, LEAF[1]);
  const lx = tx - lean;
  s.px(lx - 1, ty - 2, LEAF[3]); s.px(lx - 2, ty - 2, LEAF[4]); s.px(lx - 2, ty - 3, LEAF[3]);
  s.px(lx + 1, ty - 1, LEAF[2]); s.px(lx + 2, ty - 2, LEAF[2]); s.px(lx + 1, ty - 2, LEAF[3]);
}

/** The rubble a rock slime is made round: plates low in its flanks, clear of the face, and chips on its crown. */
function paintStone(s: Sculpt, o: SlimePose, top: number) {
  const { hw, lean } = o, e = Math.round(hw * 0.7);
  if (!o.hurt) {
    s.rect(-e, -3, 3, 2, STONE[2]); s.px(-e, -3, STONE[4]); s.px(-e + 1, -3, STONE[3]); s.px(-e + 2, -2, STONE[0]);
    s.rect(e - 2, -4, 3, 3, STONE[1]); s.px(e - 2, -4, STONE[3]); s.px(e - 1, -4, STONE[2]); s.px(e, -2, STONE[0]);
    if (o.back) { s.rect(-2, -6, 4, 3, STONE[2]); s.px(-2, -6, STONE[4]); s.px(-1, -6, STONE[3]); s.px(1, -4, STONE[0]); }
    s.px(e - 3, -3, MAGIC); s.px(-e + 3, -2, MAGIC);
  }
  const tx = Math.round(lean * 1.4), ty = top;
  s.rect(tx - 2, ty - 2, 4, 3, STONE[2]); s.px(tx - 2, ty - 2, STONE[4]); s.px(tx - 1, ty - 2, STONE[4]); s.px(tx, ty - 2, STONE[3]); s.px(tx + 1, ty, STONE[0]);
  s.rect(tx + 2, ty, 2, 2, STONE[1]); s.px(tx + 2, ty, STONE[3]);
  s.px(tx - 3, ty + 1, STONE[3]);
}

const cache = new Map<string, Runs>();
/** The painted frame of a pose (height off the ground aside). */
export function slimeSprite(o: SlimePose): Runs {
  const key = `${o.hw}|${o.h}|${o.look}|${+o.back}|${+o.hurt}|${o.lean}|${+o.blink}|${+(o.z > 0)}|${+o.rock}`;
  let r = cache.get(key);
  if (!r) {
    const s = new Sculpt(32, 28, 16, 23);
    paint(s, o);
    cache.set(key, (r = s.finish().runs()));
  }
  return r;
}

/** Feet at (x, y). */
export function drawSlime(p: Pen, x: number, y: number, o: SlimePose) {
  p.ox = x; p.oy = y - o.z;
  p.flip = false;
  drawRuns(p, slimeSprite(o));
  if (!o.splash) return;
  const goo = o.rock ? ROCK : BODY;
  const d = o.hw + o.splash, up = o.splash === 1 ? 3 : 2;
  for (const m of [-1, 1]) {
    p.r(m * d - 1, -up, 2, 2, goo[2]); p.p(m * d - 1, -up, goo[4]);
    p.p(m * (d + 2), -1, goo[1]);
  }
}
