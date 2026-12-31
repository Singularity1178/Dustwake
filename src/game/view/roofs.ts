// What is inside the houses, and whether it is seen (presentation). docs/world/buildings.md: what is seen of a house, and when.
//
// A house's walls are part of the ground and always there to see, the same from the street as from the room. What is inside
// them is dark, and that dark is a picture laid over the floor:
//   - over the house the golem is in there is none: it dissolves as the golem goes in, and comes back as it leaves;
//   - through a hole in a wall, a pane of glass, or a window or an open door the golem stands at, it is cut away over
//     exactly the floor it can see (sim/explore.ts: seenInto);
//   - everywhere else it is whole, and nothing in there shows: not who it is, nor their words, nor their lamps.
//
// THE ROOFS (art/houses/shell.ts) are not shown. They are kept, whole and at full size, and `shown` lays them over the houses
// in place of the dark (the debug menu: VIEW > ROOFS). All else here goes the same way for either.
//
// The picture is laid down twice in a frame (view/worldRenderer.ts): with the ground, so that the shadow pass takes it for
// ground, and again in the depth order, at its south wall, over whoever is inside. It dissolves in the pattern
// the light bands are cut with, a pixel at a time, and never goes half clear: half of it over a lit room would be neither
// in the sun nor in the lamplight.
//
// It is also what tells the light engines what is indoors (light.ts: ZONE): a room has its own ambient, by its own
// windows; the dark over it, and the top of a roof, take no lamplight.
import { TS, T, WALL_RISE, isOpenDoorT } from "../content/tiles";
import { VEIL } from "./seeThrough";
import { ALL_BUILDINGS } from "../content/villages";
import { doorRect, houseShell, type HouseShell } from "../art/houses/shell";
import { seenInto } from "../sim/explore";
import { fittedIn, houseUnder, isInner, footTile, houseOn, housesOf, ringOf, type House } from "../world/houses";
import type { Area } from "../world/area";
import { BAYER, ZONE, type Light } from "../light";
import { makeCanvas } from "../util";
import { RECV } from "./shadows";

/** Steps a roof dissolves in, and how long it takes to (s). */
const STEPS = 16, FADE = 0.25;
/** What is in a house that is not seen into: next to black by day, and black by night. */
const DARK = [19, 18, 23] as const;

type Canvas = ReturnType<typeof makeCanvas>;
interface Look {
  h: House; shell: HouseShell;
  /** How far its roof is off: 0 whole, 1 gone. */
  k: number;
  /** The floor tiles seen from outside (rows of `h.w`), and a number that changes with them. */
  seen: Uint8Array | null; seenVer: number;
  /** What the picture was last made from, and the picture: its colours, the same in black for the glow layer, and what each pixel of it is (0: cut away). */
  key: string; pic: Canvas; ink: Canvas; what: Uint8Array;
  /** The state of its wall the last time it was looked at. */
  ring: string;
}

export class Roofs {
  private looks = new Map<string, Look>();
  private area: Area | null = null;
  private seenKey = "";
  private seenHouses = new Set<string>();
  /** The house the golem is in, or on its threshold. */
  inside: House | null = null;
  /** The house whose room lights what is seen indoors in this frame. */
  private lit: House | null = null;
  private view: Look[] = [];
  /** Off: every room is dark or seen at once (the snapshots). */
  instant = false;
  /** Debug: the roofs are on, over the walls and all. */
  shown = false;

  private look(h: House): Look {
    let l = this.looks.get(h.id);
    if (!l) {
      const shell = houseShell(ALL_BUILDINGS[h.art]);
      l = { h, shell, k: 0, seen: null, seenVer: 0, key: "", pic: makeCanvas(shell.w, shell.h), ink: makeCanvas(shell.w, shell.h), what: new Uint8Array(shell.w * shell.h), ring: "" };
      this.looks.set(h.id, l);
    }
    return l;
  }

  /** Once a frame: whose room is seen, and what is seen into. (x, y): the golem's feet. */
  update(area: Area, x: number, y: number, dt: number) {
    const fresh = area !== this.area;
    if (fresh) { this.area = area; this.looks.clear(); this.seenHouses.clear(); this.seenKey = ""; }
    if (!housesOf(area).length) { this.inside = this.lit = null; return; }
    const was = this.inside;
    this.inside = houseUnder(area, x, y);
    if (this.inside) this.look(this.inside);
    if (this.inside !== was || fresh) this.seenKey = "";
    for (const [id, l] of this.looks) {
      const to = this.inside === l.h ? 1 : 0;
      l.k = fresh || this.instant ? to : l.k < to ? Math.min(to, l.k + dt / FADE) : Math.max(to, l.k - dt / FADE);
      // (what is far off and shut is forgotten: its picture is made again when it comes into view)
      if (!to && l.k === 0 && !l.seen && Math.hypot((l.h.x + l.h.w / 2) * TS - x, (l.h.y + l.h.h / 2) * TS - y) > 900) this.looks.delete(id);
    }
    // what is seen into goes by the tile the golem is on, and by what has become of the walls about it
    const t = footTile(x, y), key = `${t.tx},${t.ty},${area.layoutRevision},${[...area.openDoors.keys()].join()}`;
    if (key !== this.seenKey) {
      this.seenKey = key;
      const now = new Set<string>();
      for (const h of housesOf(area)) {
        if (h === this.inside || h.x > t.tx + 12 || h.x + h.w < t.tx - 12 || h.y > t.ty + 12 || h.y + h.h < t.ty - 12) continue;
        const seen = seenInto(area, h, x, y - 4);
        if (!seen) continue;
        const l = this.look(h);
        if (!l.seen || l.seen.some((v, i) => v !== seen[i])) { l.seen = seen; l.seenVer++; }
        now.add(h.id);
      }
      for (const id of this.seenHouses) if (!now.has(id)) { const l = this.looks.get(id); if (l) { l.seen = null; l.seenVer++; } }
      this.seenHouses = now;
    }
    // one room's light at a time: the golem's, or the nearest it is looking into (or has just left)
    this.lit = this.inside;
    if (!this.lit) {
      let best = Infinity;
      for (const l of this.looks.values()) if (l.k > 0 || l.seen) { const d = Math.hypot((l.h.x + l.h.w / 2) * TS - x, (l.h.y + l.h.h / 2) * TS - y); if (d < best) { best = d; this.lit = l.h; } }
    }
  }

  /** Is what stands at the px point (x, y) out of sight, in a room that is not seen into? */
  covers(area: Area, x: number, y: number): boolean {
    const t = footTile(x, y), h = houseOn(area, t.tx, t.ty);
    if (!h || !isInner(h, t.tx, t.ty)) return false;
    const l = this.looks.get(h.id);
    if (!l) return true;
    return l.k < 0.5 && !l.seen?.[(t.ty - h.y) * h.w + t.tx - h.x];
  }
  /** Is all of a house shut away: nothing in it need be drawn. */
  shut(h: House): boolean { const l = this.looks.get(h.id); return !l || (l.k === 0 && !l.seen); }
  /**
   * Is what stands (or hangs) at (x, y) shut away with the house it is in? The street side of its south wall is out of
   * doors: a sign and a lamp hang there. So is the outside of its west wall. `body`: it is somebody, or something on the
   * ground, and so in plain sight if it is in a doorway or a gap in the wall.
   *
   * Of a house that is only looked into, what is well away from the floor that is seen is left out altogether: the dark
   * lies over the floor, and a tall thing against the wall would stand up out of it.
   */
  hides(area: Area, x: number, y: number, body = false): boolean {
    const h = fittedIn(area, x, y);
    if (!h) return false;
    const { tx, ty } = footTile(x, y), l = this.looks.get(h.id), cx = tx - h.x, cy = ty - h.y;
    if (!this.shown && !isInner(h, tx, ty) && (body || cx === 0)) return false;
    if (!l || (l.k === 0 && !l.seen)) return true;
    if (l.k > 0 || this.shown) return false;
    for (let j = Math.max(1, cy - 1); j <= Math.max(1, Math.min(h.h - 2, cy)); j++) for (let i = Math.max(1, cx - 1); i <= Math.min(h.w - 2, cx + 1); i++) if (l.seen![j * h.w + i]) return false;
    return true;
  }
  private reach = new WeakMap<Light, { ver: number; h: House | null; out: boolean; cover: [number, number, number, number] | null }>();
  /**
   * May a lamp's light be seen at all? Not one that stands under a shut roof and shines out nowhere. One that does, by a
   * window, a glass wall or a hole, is told what lies over it (`Light.cover`), so that the frame is spared the part of
   * its light that is under there: in a town that is most of what the lamps give.
   */
  shows(area: Area, L: Light): boolean {
    let r = this.reach.get(L);
    if (!r || r.ver !== L.ver) {
      const tx = Math.floor(L.x / TS), ty = Math.floor(L.y / TS), on = houseOn(area, tx, ty);
      // (what hangs on the street side of its south wall is out of doors)
      const h = on && ty < on.y + on.h - 1 ? on : null;
      let out = false;
      if (h) for (let i = 0; i < L.vis.length && !out; i++) {
        const x = L.ox + (i % L.n), y = L.oy + Math.floor(i / L.n);
        out = L.vis[i] > 0 && (x < h.x || y < h.y || x >= h.x + h.w || y >= h.y + h.h);
      }
      this.reach.set(L, (r = { ver: L.ver, h, out, cover: h && [h.x * TS, h.y * TS, (h.x + h.w) * TS, (h.y + h.h - 1) * TS] }));
    }
    const under = !!r.h && this.shut(r.h);
    L.cover = under ? r.cover : null;
    return !under || r.out;
  }
  /** The houses in the view (prepare). */
  *inView(): Generator<House> { for (const l of this.view) yield l.h; }

  /** The houses in the view, their pictures brought up to date. Call before the ground is kept (view/worldRenderer.ts). */
  prepare(area: Area, camX: number, camY: number, W: number, H: number) {
    this.view.length = 0;
    for (const h of housesOf(area)) {
      const x = h.x * TS, y = h.y * TS - WALL_RISE;
      if (x >= camX + W || y >= camY + H || x + h.w * TS <= camX || (h.y + h.h) * TS <= camY) continue;
      const l = this.look(h);
      this.view.push(l);
      this.refresh(area, l);
    }
  }

  private refresh(area: Area, l: Look) {
    const { h, shell } = l, step = Math.floor(l.k * STEPS + 1e-6);
    let ring = "";
    for (const [x, y] of ringOf(h)) { const t = area.grid[y * area.w + x]; if (open(t)) ring += `${x},${y},${t};`; }
    const key = `${+this.shown}|${step}|${l.seen ? l.seenVer : 0}|${ring}`;
    if (key === l.key) return;
    l.key = key; l.ring = ring;
    const { w, h: ph, front } = shell, what = l.what, X0 = h.x * TS, Y0 = h.y * TS - WALL_RISE;
    // (without the roof: the floor, up to where the top of the south wall stands over it, and the face of the north wall, which
    // is not covered, but is as dark as the room it is in)
    const south = new Uint8Array(h.w), roof = this.shown;
    for (let c = 1; c < h.w - 1; c++) south[c] = +open(area.grid[(h.y + h.h - 1) * area.w + h.x + c]);
    const is = (x: number, y: number) => {
      if (roof) return y < front ? RECV.top : RECV.face;
      if (x < TS || x >= w - TS || y < WALL_RISE) return 0;
      return y < TS + WALL_RISE ? RECV.face : y < front + (south[x >> 4] ? WALL_RISE : 0) ? RECV.top : 0;
    };
    for (let y = 0; y < ph; y++) for (let x = 0; x < w; x++) what[y * w + x] = step && BAYER[((Y0 + y) & 3) * 4 + ((X0 + x) & 3)] < step / STEPS ? 0 : is(x, y);
    const cut = (x: number, y: number, cw: number, ch: number) => { for (let j = Math.max(0, y); j < Math.min(ph, y + ch); j++) what.fill(0, j * w + Math.max(0, x), j * w + Math.min(w, x + cw)); };
    if (step < STEPS) {
      // the wall that is gone, and the door that stands open
      for (const [tx, ty] of ringOf(h)) {
        const t = area.grid[ty * area.w + tx], x = (tx - h.x) * TS, y = (ty - h.y) * TS + WALL_RISE, end = ty === h.y || ty === h.y + h.h - 1;
        if (t === T.FLOOR && (roof || ty === h.y)) cut(x, y - (end ? WALL_RISE : 0), TS, TS + (end ? WALL_RISE : 0));
      }
      const door = doorRect(ALL_BUILDINGS[h.art]);
      if (roof && door && area.grid[h.door.y * area.w + h.door.x] === T.DOORWAY) cut(door.x, front + door.y, door.w, door.h);
      // and the floor that is seen, with the wall behind it
      if (l.seen) for (let ty = 1; ty < h.h - 1; ty++) for (let tx = 1; tx < h.w - 1; tx++) {
        if (!l.seen[ty * h.w + tx]) continue;
        const y = ty * TS + WALL_RISE, up = ty === 1 ? TS + WALL_RISE : 0;
        cut(tx * TS, y - up, TS, (roof ? Math.min(TS, front - y) : TS) + up);
      }
    }
    const img = l.pic.ctx.createImageData(w, ph), ink = l.ink.ctx.createImageData(w, ph), d = img.data, s = shell.d;
    for (let i = 0, o = 0; i < what.length; i++, o += 4) if (roof ? what[i] : what[i] === RECV.top) { const c = roof ? s : DARK, k = roof ? o : 0; d[o] = c[k]; d[o + 1] = c[k + 1]; d[o + 2] = c[k + 2]; d[o + 3] = 255; ink.data[o + 3] = 255; }
    l.pic.ctx.putImageData(img, 0, 0); l.ink.ctx.putImageData(ink, 0, 0);
  }

  /**
   * What to lay over the houses in this frame: `whole` with the ground, then `f` at `y` in the depth order. Behind a roof, what
   * it stands over shows through it, as behind any wall (view/seeThrough.ts).
   */
  *layers(sc: CanvasRenderingContext2D, ec: CanvasRenderingContext2D, camX: number, camY: number): Generator<{ y: number; f: () => void; whole: () => void }> {
    for (const l of this.view) {
      if (l.k >= 1) continue;
      const x = l.h.x * TS - camX, y = l.h.y * TS - WALL_RISE - camY;
      // (after whoever stands on its floor, before what hangs on its front)
      const { w, h } = l.shell, part = (from: number, rows: number) => { sc.drawImage(l.pic.c, 0, from, w, rows, x, y + from, w, rows); ec.drawImage(l.ink.c, 0, from, w, rows, x, y + from, w, rows); };
      yield {
        y: (l.h.y + l.h.h - 1) * TS + 1.5, whole: () => part(0, h),
        f: () => { if (!this.shown) { part(0, h); return; } sc.globalAlpha = ec.globalAlpha = VEIL; part(0, WALL_RISE); sc.globalAlpha = ec.globalAlpha = 1; part(WALL_RISE, h - WALL_RISE); },
      };
    }
  }

  private zone = new Uint8Array(0);
  /**
   * What each pixel of the frame is under (light.ts: ZONE), or null with no house in view. `cls`: the ground's receiver
   * classes (view/shadows.ts), where the outsides of the houses are written in as well.
   */
  zones(area: Area, camX: number, camY: number, W: number, H: number, cls: Uint8Array | null): { zone: Uint8Array; house: House | null } | null {
    if (!this.view.length) return null;
    if (this.zone.length !== W * H) this.zone = new Uint8Array(W * H); else this.zone.fill(0);
    const zone = this.zone, LIT = TS + WALL_RISE - 8; // (the row of a wall's face, from the top of all of it, that its tile's middle is at)
    for (const l of this.view) {
      const { h, shell, what } = l, X0 = h.x * TS - camX, Y0 = h.y * TS - WALL_RISE - camY, xa = Math.max(0, -X0), xb = Math.min(shell.w, W - X0);
      const inX0 = TS, inX1 = shell.w - TS, inY1 = shell.front;
      for (let y = Math.max(0, -Y0), ye = Math.min(shell.h, H - Y0); y < ye; y++) {
        const row = (Y0 + y) * W + X0;
        // the north wall's face, seen from inside, all the way up it
        const wall = y < TS + WALL_RISE, lift = y < LIT ? (LIT - y) << 3 : 0;
        const f = y - shell.front, down = f >= 0 && f < LIT ? (LIT - f) << 3 : 0;
        for (let x = xa; x < xb; x++) {
          const v = what[y * shell.w + x], i = row + x;
          if (!this.shown) {
            // its walls are lit as any wall out of doors is, but for the side of the north one that is in the room
            if (y < WALL_RISE) continue;
            if (f >= WALL_RISE) { if (!open(area.grid[(h.y + h.h - 1) * area.w + h.x + (x >> 4)])) zone[i] = down; continue; }
            if (v) { zone[i] = ZONE.roof; if (cls && v === RECV.top) cls[i] = v; continue; }
          }
          if (v) { zone[i] = v === RECV.top ? ZONE.roof : down; if (cls) cls[i] = v; continue; }
          if (x < inX0 || x >= inX1) continue;
          if (y < inY1) { zone[i] = ZONE.room | (wall ? lift : 0); if (wall && cls) cls[i] = y < WALL_RISE ? RECV.top : RECV.face; }
          // (under an open door's lintel, or a gap in the south wall, the floor runs on to the wall's own row)
          else if (y < inY1 + WALL_RISE && open(area.grid[(h.y + h.h - 1) * area.w + h.x + (x >> 4)])) zone[i] = ZONE.room;
        }
      }
    }
    return { zone, house: this.lit };
  }
}
const open = (t: number) => t === T.FLOOR || isOpenDoorT(t);
