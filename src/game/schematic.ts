// The schematic: the plan of the whole base as it was drawn up, before the falls (AreaData.plan), on one sheet of
// 320 x 180. The plan takes the left of it, two px to a tile; the detail of the rune circle, the list of rooms and the
// title stand to the right. screens/schematic.ts shows it, and marks where the golem is.
import { type AreaData, T, TS } from "./map";
import { drawText, textWidth } from "./font";
import { makeCanvas, hash2 } from "./util";
import { GLYPHS } from "./content/glyphs";
import { HF } from "./content/halls";
import { HALLS_AT } from "./content/geography";
import { isCollector, isManaLine, isReserveCrystal } from "./content/mana";

const BG = "#173465";
const INK = "#e4ecff";
const INK2 = "#9db6e4";
const HATCH = "#5f80bc";
/** What carries mana is drawn in an ink of its own. */
const MANA = "#c0a4ff";
export const PLAN_X = 12, PLAN_Y = 19, PLAN_S = 2;
/** Where a room's number goes (tiles from its corner), if not in the middle: clear of what is drawn there. */
const NUMBER_AT: Record<number, [number, number]> = { 1: [10, 10], 3: [2.5, 2.5], 13: [4, 3.5], 14: [4, 2], 16: [6.5, 12] };

function circlePx(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, col: string, dashFrom?: number, dashTo?: number) {
  ctx.fillStyle = col;
  const seen = new Set<number>();
  for (let a = 0; a < Math.PI * 2; a += 0.4 / r) {
    const x = Math.round(cx + Math.cos(a) * r), y = Math.round(cy + Math.sin(a) * r);
    const k = y * 1000 + x;
    if (seen.has(k)) continue;
    seen.add(k);
    if (dashFrom !== undefined && dashTo !== undefined && a >= dashFrom && a <= dashTo) {
      if (seen.size % 3 === 0) continue;
      ctx.fillStyle = INK2;
      ctx.fillRect(x, y, 1, 1);
      ctx.fillStyle = col;
      continue;
    }
    ctx.fillRect(x, y, 1, 1);
  }
}
function lineD(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, col: string, dash = 0) {
  const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
  ctx.fillStyle = col;
  for (let i = 0; i <= n; i++) {
    if (dash && Math.floor(i / dash) % 2 === 1) continue;
    ctx.fillRect(Math.round(x0 + ((x1 - x0) * i) / (n || 1)), Math.round(y0 + ((y1 - y0) * i) / (n || 1)), 1, 1);
  }
}
function box(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, col: string) {
  ctx.fillStyle = col;
  ctx.fillRect(x, y, w, 1); ctx.fillRect(x, y + h - 1, w, 1); ctx.fillRect(x, y, 1, h); ctx.fillRect(x + w - 1, y, 1, h);
}
function label(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, col = INK, align: "left" | "center" | "right" = "left") {
  const w = textWidth(s);
  const lx = align === "center" ? x - w / 2 : align === "right" ? x - w : x;
  ctx.fillStyle = BG;
  ctx.fillRect(Math.round(lx) - 1, y - 1, w + 2, 7);
  drawText(ctx, s, x, y, col, 1, align);
}

/** Where the right hand column of the sheet begins (px). */
const COL = 161;

/**
 * The mana lines, dotted, a px wide. Run by run, along the px of the tile that is clear of a wall beside it: the plan's
 * walls take the edge px of the tiles they stand on, and the corridors are only two tiles wide.
 */
function manaLines(ctx: CanvasRenderingContext2D, m: AreaData) {
  const on = new Set<number>();
  for (const p of m.props) if (isManaLine(p.kind)) on.add(Math.floor((p.y - 1) / TS) * m.w + Math.floor(p.x / TS));
  const wall = (i: number) => (m.plan[i] === T.WALL ? 1 : 0);
  ctx.fillStyle = MANA;
  for (const [step, side] of [[1, m.w], [m.w, 1]]) for (const first of on) {
    if (on.has(first - step) || !on.has(first + step)) continue;
    let n = 0, lean = 0;
    for (let i = first; on.has(i); i += step) { n++; lean += wall(i - side) - wall(i + side); }
    const x = PLAN_X + (first % m.w) * PLAN_S, y = PLAN_Y + Math.floor(first / m.w) * PLAN_S, off = lean >= 0 ? 1 : 0;
    for (let k = 0; k < n * PLAN_S; k++) {
      const px = step === 1 ? x + k : x + off, py = step === 1 ? y + off : y + k;
      if ((px + py) % 4 !== 3) ctx.fillRect(px, py, 1, 1);
    }
  }
}

export function buildSchematic(m: AreaData, solution: number[]): HTMLCanvasElement {
  const MW = m.w, MH = m.h;
  const { c, ctx } = makeCanvas(320, 180);
  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, 320, 180);
  // grid
  for (let x = 0; x < 320; x += 4) for (let y = 0; y < 180; y++) {
    if (x % 16 === 0) { ctx.fillStyle = "#1f3f78"; ctx.fillRect(x, y, 1, 1); }
    else if (y % 2 === 0) { ctx.fillStyle = "#1a3a6e"; ctx.fillRect(x, y, 1, 1); }
  }
  for (let y = 0; y < 180; y += 4) for (let x = 0; x < 320; x++) {
    if (y % 16 === 0) { ctx.fillStyle = "#1f3f78"; ctx.fillRect(x, y, 1, 1); }
    else if (x % 2 === 0) { ctx.fillStyle = "#1a3a6e"; ctx.fillRect(x, y, 1, 1); }
  }
  // borders
  box(ctx, 3, 3, 314, 174, INK);
  box(ctx, 5, 5, 310, 170, INK2);
  // header
  drawText(ctx, "SANCTUM OF VEYRHOLD - GENERAL PLAN", 10, 9, INK);
  drawText(ctx, "DWG. 7-B", 310, 9, INK2, 1, "right");
  ctx.fillStyle = INK2; ctx.fillRect(8, 16, 304, 1);

  // ---- plan ----
  const P = m.plan;
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= MW || y >= MH ? T.WALL : P[y * MW + x]);
  const isW = (x: number, y: number) => at(x, y) === T.WALL;
  for (let ty = 0; ty < MH; ty++)
    for (let tx = 0; tx < MW; tx++) {
      const sx = PLAN_X + tx * PLAN_S, sy = PLAN_Y + ty * PLAN_S;
      if (isW(tx, ty)) {
        let near = false;
        for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (!isW(tx + i, ty + j)) near = true;
        if (!near) continue;
        for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
          ctx.fillStyle = (sx + i + sy + j) % 3 === 0 ? HATCH : "#24467f";
          ctx.fillRect(sx + i, sy + j, 1, 1);
        }
      } else {
        ctx.fillStyle = BG; ctx.fillRect(sx, sy, 2, 2);
      }
    }
  for (let ty = 0; ty < MH; ty++)
    for (let tx = 0; tx < MW; tx++) {
      if (isW(tx, ty)) continue;
      const sx = PLAN_X + tx * PLAN_S, sy = PLAN_Y + ty * PLAN_S;
      ctx.fillStyle = INK;
      if (isW(tx - 1, ty)) ctx.fillRect(sx, sy, 1, 2);
      if (isW(tx + 1, ty)) ctx.fillRect(sx + 1, sy, 1, 2);
      if (isW(tx, ty - 1)) ctx.fillRect(sx, sy, 2, 1);
      if (isW(tx, ty + 1)) ctx.fillRect(sx, sy + 1, 2, 1);
      const t = at(tx, ty);
      if (t === T.PILLAR) { ctx.fillStyle = INK; ctx.fillRect(sx, sy, 2, 2); }
      if (t === T.BARS) { ctx.fillStyle = INK2; ctx.fillRect(sx, sy + (ty % 2), 2, 1); }
      if (t === T.LOCKED) { ctx.fillStyle = INK; ctx.fillRect(sx, sy - 1, 1, 4); ctx.fillStyle = INK2; ctx.fillRect(sx + 1, sy - 1, 2, 1); }
    }
  // thresholds on the original plan (doorways marked by short ticks)
  // rune circle on plan
  const rcx = PLAN_X + (m.ritual!.x / TS) * PLAN_S, rcy = PLAN_Y + (m.ritual!.y / TS) * PLAN_S;
  circlePx(ctx, rcx, rcy, 7, INK, 0.26, 1.31);
  circlePx(ctx, rcx, rcy, 4, INK2);
  ctx.fillStyle = INK; ctx.fillRect(Math.round(rcx), Math.round(rcy), 1, 1);
  // what stands in the rooms: the throne and the carpet up to it, the garden's beds, the crystals of the reserve
  const hx = PLAN_X + HALLS_AT.x * PLAN_S, hy = PLAN_Y + HALLS_AT.y * PLAN_S;
  ctx.fillStyle = INK; ctx.fillRect(hx + 69, hy + 6, 5, 3); ctx.fillStyle = BG; ctx.fillRect(hx + 70, hy + 7, 3, 1);
  lineD(ctx, hx + 72, hy + 10, hx + 72, hy + 82, INK2, 2);
  ctx.fillStyle = INK2;
  for (let i = 0; i < m.style.length; i++) if (P[i] === T.FLOOR && m.style[i] === HF.BED) ctx.fillRect(PLAN_X + (i % MW) * PLAN_S, PLAN_Y + Math.floor(i / MW) * PLAN_S, 2, 1);
  const spot = (p: { x: number; y: number }): [number, number] => [PLAN_X + Math.floor(p.x / TS) * PLAN_S, PLAN_Y + Math.floor((p.y - 1) / TS) * PLAN_S];
  for (const p of m.props) if (isReserveCrystal(p.kind)) { const [x, y] = spot(p); ctx.fillStyle = MANA; ctx.fillRect(x, y, 1, 2); ctx.fillStyle = INK2; ctx.fillRect(x + 1, y + 1, 1, 1); }
  manaLines(ctx, m);
  for (const p of m.props) if (isCollector(p.kind)) { const [x, y] = spot(p); ctx.fillStyle = BG; ctx.fillRect(x - 1, y - 1, 4, 4); box(ctx, x - 1, y - 1, 4, 4, MANA); }

  // room numbers
  for (const r of m.rooms) {
    const [nx, ny] = NUMBER_AT[r.num] ?? [r.w / 2, r.h / 2], cx = PLAN_X + (r.x + nx) * PLAN_S, cy = Math.round(PLAN_Y + (r.y + ny) * PLAN_S) - 2;
    const s = String(r.num), w = textWidth(s);
    ctx.fillStyle = BG; ctx.fillRect(Math.round(cx - w / 2) - 2, cy - 2, w + 4, 9);
    box(ctx, Math.round(cx - w / 2) - 2, cy - 2, w + 4, 9, INK2);
    drawText(ctx, s, cx, cy, INK, 1, "center");
  }
  // ways out: the stair up, off the foot of the plan; and the shaft of the quarry, which goes down where it is
  for (const e of m.exits) {
    const ex = PLAN_X + e.x * PLAN_S, ey = PLAN_Y + e.y * PLAN_S;
    if (e.dir === "down") {
      ctx.fillStyle = BG; ctx.fillRect(ex - 4, ey - 1, 9, 5);
      box(ctx, ex - 4, ey - 1, 9, 5, INK);
      lineD(ctx, ex - 3, ey, ex + 3, ey + 2, INK2); lineD(ctx, ex + 3, ey, ex - 3, ey + 2, INK2);
    } else {
      lineD(ctx, ex, ey - 6, ex, ey + 2, INK);
      ctx.fillStyle = INK; ctx.fillRect(ex - 2, ey, 5, 1); ctx.fillRect(ex - 1, ey + 1, 3, 1);
      label(ctx, e.label, ex + 7, ey - 3, INK2);
    }
  }
  // the circle is drawn again larger: detail A
  ctx.fillStyle = BG; ctx.fillRect(rcx - 15, rcy + 3, 9, 9);
  circlePx(ctx, rcx - 11, rcy + 7, 4, INK);
  drawText(ctx, "A", rcx - 12, rcy + 5, INK);

  // compass and scale, in the solid rock at the foot of the plan
  const ccx = 15, ccy = 165;
  circlePx(ctx, ccx, ccy, 5, INK2);
  ctx.fillStyle = INK; for (let i = 0; i < 6; i++) ctx.fillRect(ccx - Math.floor(i / 3), ccy - 6 + i, 1 + 2 * Math.floor(i / 3), 1);
  ctx.fillStyle = INK2; for (let i = 0; i < 4; i++) ctx.fillRect(ccx - Math.floor((3 - i) / 2), ccy + i + 1, 1 + 2 * Math.floor((3 - i) / 2), 1);
  drawText(ctx, "N", ccx, ccy - 12, INK, 1, "center");
  box(ctx, 26, 161, 20, 4, INK);
  ctx.fillStyle = INK; ctx.fillRect(26, 161, 10, 4);
  drawText(ctx, "30 FT", 36, 167, INK2, 1, "center");

  drawText(ctx, "ARRAY SEG. IV UNCUT.", COL, 119, INK2);
  drawText(ctx, "CUT PER DETAIL A,", COL, 125, INK2);
  drawText(ctx, "SET GLYPHS + CORE.", COL, 131, INK2);

  // ---- Detail A ----
  box(ctx, COL, 20, 84, 96, INK);
  drawText(ctx, "DEST: SURFACE", COL + 3, 23, INK2);
  const cx = COL + 42, cy = 62, R = 30;
  circlePx(ctx, cx, cy, R, INK, 0.26, 1.31);
  circlePx(ctx, cx, cy, R - 2, INK, 0.26, 1.31);
  circlePx(ctx, cx, cy, 23, INK, 0.26, 1.31);
  circlePx(ctx, cx, cy, 9, INK);
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2 + Math.PI / 8;
    const gap = a >= 0.26 && a <= 1.31;
    lineD(ctx, cx + Math.cos(a) * 9, cy + Math.sin(a) * 9, cx + Math.cos(a) * 23, cy + Math.sin(a) * 23, gap ? INK2 : INK, gap ? 1 : 0);
  }
  for (let k = 0; k < 24; k++) {
    const a = (k / 24) * Math.PI * 2 + Math.PI / 24;
    const gap = a >= 0.26 && a <= 1.31;
    ctx.fillStyle = gap ? INK2 : INK;
    ctx.fillRect(Math.round(cx + Math.cos(a) * 25.5), Math.round(cy + Math.sin(a) * 25.5), 1, 1);
  }
  const sp = [[0, -26], [26, 0], [0, 26], [-26, 0]];
  for (let i = 0; i < 4; i++) {
    const a = sp[i], b = sp[(i + 1) % 4];
    lineD(ctx, cx + a[0] * 0.8 + b[0] * 0.2, cy + a[1] * 0.8 + b[1] * 0.2, cx + b[0] * 0.8 + a[0] * 0.2, cy + b[1] * 0.8 + a[1] * 0.2, i === 1 ? INK2 : INK, i === 1 ? 1 : 0);
  }
  for (let i = 0; i < 4; i++) {
    const sx = cx + sp[i][0] - 5, sy = cy + sp[i][1] - 5;
    ctx.fillStyle = BG; ctx.fillRect(sx, sy, 11, 11);
    box(ctx, sx, sy, 11, 11, INK);
    const pat = GLYPHS[solution[i]].pat;
    ctx.fillStyle = INK;
    for (let j = 0; j < 7; j++) for (let k = 0; k < 7; k++) if (pat[j][k] === "#") ctx.fillRect(sx + 2 + k, sy + 2 + j, 1, 1);
  }
  // core
  ctx.fillStyle = INK;
  for (let i = 0; i < 4; i++) { ctx.fillRect(cx - i, cy - 3 + i, 1 + 2 * i, 1); ctx.fillRect(cx - i, cy + 3 - i, 1 + 2 * i, 1); }
  ctx.fillStyle = BG; ctx.fillRect(cx, cy - 1, 1, 3);
  // segment IV callout
  lineD(ctx, cx + 20, cy + 18, cx + 30, cy + 26, INK2);
  label(ctx, "IV", cx + 31, cy + 25, INK);
  lineD(ctx, cx - 24, cy - 24, cx - 34, cy - 30, INK2);
  drawText(ctx, "I", cx - 28, cy - 34, INK2);
  drawText(ctx, "CORE", COL + 4, cy + 26, INK2);
  lineD(ctx, COL + 16, cy + 25, cx - 3, cy + 3, INK2, 1);
  ctx.fillStyle = INK2; ctx.fillRect(COL + 2, 98, 80, 1);
  drawText(ctx, "DETAIL A", cx, 101, INK, 1, "center");
  drawText(ctx, "TRANSLOCATION ARRAY", cx, 108, INK2, 1, "center");

  // ---- Room schedule, and what the violet ink is ----
  const list = COL + 87;
  drawText(ctx, "ROOM SCHEDULE", list, 20, INK);
  ctx.fillStyle = INK2; ctx.fillRect(list, 26, 60, 1);
  for (const r of m.rooms) drawText(ctx, `${r.num} ${r.name}`, list, 23 + r.num * 6, INK2);
  lineD(ctx, list, 129, list + 8, 129, MANA); drawText(ctx, "MANA LINE", list + 12, 127, INK2);
  box(ctx, list + 3, 133, 4, 4, MANA); drawText(ctx, "COLLECTOR", list + 12, 133, INK2);

  // ---- Title block ----
  const tx = COL, ty = 140, tw = 150;
  box(ctx, tx, ty, tw, 33, INK);
  ctx.fillStyle = INK2;
  [ty + 8, ty + 16, ty + 24].forEach((y) => ctx.fillRect(tx, y, tw, 1));
  ctx.fillRect(tx + 95, ty, 1, 25);
  const row = (n: number, left: string, right = "") => { drawText(ctx, left, tx + 3, ty + 2 + n * 8, n ? INK2 : INK); drawText(ctx, right, tx + 98, ty + 2 + n * 8, INK2); };
  row(0, "SANCTUM OF VEYRHOLD", "SHEET 1/1"); row(1, "GEN. PLAN - ONE FLOOR", "SCALE 1:96"); row(2, "DRAWN M. OSSEN", "REV. C"); row(3, "BY ORDER OF THE THRONE");
  // seal
  const slx = tx + 138, sly = ty + 24;
  circlePx(ctx, slx, sly, 8, "#c88c8c");
  circlePx(ctx, slx, sly, 6, "#c88c8c");
  ctx.fillStyle = "#c88c8c";
  ctx.fillRect(slx - 1, sly - 3, 3, 1); ctx.fillRect(slx - 2, sly - 2, 5, 1); ctx.fillRect(slx - 3, sly - 1, 7, 1);
  ctx.fillRect(slx - 1, sly + 1, 3, 1);

  // aging: fold lines, specks, stains
  for (let y = 6; y < 174; y++) if (hash2(1, y, 5) < 0.7) { ctx.fillStyle = "rgba(200,220,255,0.10)"; ctx.fillRect(160, y, 1, 1); }
  for (let x = 6; x < 314; x++) if (hash2(x, 1, 6) < 0.7) { ctx.fillStyle = "rgba(200,220,255,0.10)"; ctx.fillRect(x, 90, 1, 1); }
  for (let i = 0; i < 260; i++) {
    const x = (hash2(i, 0, 11) * 320) | 0, y = (hash2(i, 1, 11) * 180) | 0;
    ctx.fillStyle = hash2(i, 2, 11) < 0.5 ? "rgba(255,255,255,0.12)" : "rgba(0,0,30,0.25)";
    ctx.fillRect(x, y, 1, 1);
  }
  for (let y = 0; y < 180; y++) for (let x = 0; x < 320; x++) {
    const e = Math.min(x, y, 319 - x, 179 - y);
    if (e < 6 && hash2(x, y, 12) < (6 - e) / 8) { ctx.fillStyle = "rgba(5,12,30,0.5)"; ctx.fillRect(x, y, 1, 1); }
  }
  // stain
  for (let j = -9; j <= 9; j++) for (let i = -14; i <= 14; i++) {
    const v = (i * i) / 196 + (j * j) / 81;
    if (v < 1 && v > 0.75 && hash2(i, j, 13) < 0.6) { ctx.fillStyle = "rgba(10,20,50,0.35)"; ctx.fillRect(288 + i, 150 + j, 1, 1); }
  }
  return c;
}
