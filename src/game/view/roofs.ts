// What is inside the houses, and whether it is seen (presentation). docs/world/buildings.md: what is seen of a house, and when.
//
// A house's walls are part of the ground and always there to see, the same from the street as from the room. Over the floor
// inside them, where the golem does not see it, lies a haze (view/haze.ts). How well each place is seen is a RoomSight
// (view/roomSight.ts), which goes on from what is shown, whatever changes:
//   - the house the golem is in is seen, all of it;
//   - through a hole in a wall, a pane of glass, or a window or an open door the golem stands at, just the floor it has a
//     line to is (sim/explore.ts: seenInto);
//   - everywhere else it is whole, and nothing in there shows: not who it is, nor their words, nor their lamps.
//
// The haze is laid once in a frame, in the depth order, at the house's south wall, over whoever is inside. It can be half
// clear, and over a lit room that comes out right, because it is put down as light: the room under it is darkened by as much as
// there is of it, and its own colour goes to the glow layer, which no lamp and no shadow touches. The shadow pass tells
// floor from sprite by what the ground looks like bare, so there it is laid over that as well (`stain`).
//
// THE ROOFS (art/houses/shell.ts) are not shown. They are kept, whole and at full size, and `shown` lays them over the houses
// in place of the haze (the debug menu: VIEW > ROOFS). What is seen goes the same way for them, but they dissolve a pixel at a time,
// in the pattern the light bands are cut with: half of a roof over a lit room would be neither in the sun nor in the lamplight.
//
// It is also what tells the light engines what is indoors (light.ts: ZONE): a room has its own ambient, by its own
// windows; the haze where it is whole, and the top of a roof, take no lamplight.
import { TS, T, WALL_RISE, isOpenDoorT } from "../content/tiles";
import { VEIL } from "./seeThrough";
import { ALL_BUILDINGS } from "../content/villages";
import { doorRect, houseShell, type HouseShell } from "../art/houses/shell";
import { SEEN_PER, seenInto } from "../sim/explore";
import { HAZE, Haze } from "./haze";
import { RoomSight } from "./roomSight";
import { fittedIn, houseUnder, isInner, footTile, houseOn, housesOf, ringOf, type House } from "../world/houses";
import type { Area } from "../world/area";
import { BAYER, ZONE, type Light } from "../light";
import { makeCanvas } from "../util";
import { RECV } from "./shadows";

/** How far the edge of the haze is dithered, at its middle, with the pattern of the light bands. */
const GRAIN = 0.2;
/** How far up the inner face of the north wall the haze reaches (px), thinning to nothing. */
const CLIMB = 9;
/** How far above the top of that wall something against it may stand up (px). */
const OVER_WALL = 24;
type Canvas = ReturnType<typeof makeCanvas>;
type Ctx = CanvasRenderingContext2D;
interface Look {
  h: House; shell: HouseShell; sight: RoomSight;
  /**
   * What the pictures were last made from, and the pictures: the colours of what lies over the house, the same in black, and
   * what each pixel of it is to the light (0: nothing lies there, or not all of it).
   */
  key: string; pic: Canvas; ink: Canvas; what: Uint8Array;
  /** How thick the haze is on each pixel (0..255), and what its picture was last coloured from. */
  thick: Uint8Array; hue: string; img: ImageData;
  /** The frame about its north wall, and its glow, as they were before what is in the room (northWall). */
  wall?: { a: Canvas; e: Canvas };
}

export class Roofs {
  private looks = new Map<string, Look>();
  private area: Area | null = null;
  private seenKey = "";
  /** The houses of which something is to be seen, by looking in or by being in. */
  private aimed = new Set<Look>();
  private haze = new Haze();
  /** The house the golem is in, or on its threshold. */
  inside: House | null = null;
  /** The house whose room lights what is seen indoors in this frame. */
  private lit: House | null = null;
  private view: Look[] = [];
  /** On: every room is hidden or seen at once (the snapshots). */
  instant = false;
  /** Debug: the roofs are on, over the walls and all. */
  shown = false;

  private look(h: House): Look {
    let l = this.looks.get(h.id);
    if (!l) {
      const shell = houseShell(ALL_BUILDINGS[h.art]);
      const pic = makeCanvas(shell.w, shell.h);
      l = { h, shell, sight: new RoomSight(h), key: "", pic, ink: makeCanvas(shell.w, shell.h), what: new Uint8Array(shell.w * shell.h), thick: new Uint8Array(shell.w * shell.h), hue: "", img: pic.ctx.createImageData(shell.w, shell.h) };
      this.looks.set(h.id, l);
    }
    return l;
  }

  /** Once a frame: whose room is seen, and what is seen into. (x, y): the golem's feet. */
  update(area: Area, x: number, y: number, dt: number) {
    const fresh = area !== this.area;
    if (fresh) { this.area = area; this.looks.clear(); this.aimed.clear(); this.seenKey = ""; }
    if (!housesOf(area).length) { this.inside = this.lit = null; return; }
    const was = this.inside;
    this.inside = houseUnder(area, x, y);
    if (this.inside !== was) this.seenKey = "";
    // what is seen into goes by where the golem is, to a cell, and by what has become of the walls about it
    const t = footTile(x, y), c = TS / SEEN_PER, key = `${Math.floor(x / c)},${Math.floor(y / c)},${area.layoutRevision},${[...area.openDoors.keys()].join()}`;
    if (key !== this.seenKey) {
      this.seenKey = key;
      const now = new Set<Look>();
      for (const h of housesOf(area)) {
        if (h.x > t.tx + 12 || h.x + h.w < t.tx - 12 || h.y > t.ty + 12 || h.y + h.h < t.ty - 12) continue;
        const seen = h === this.inside ? "all" : seenInto(area, h, x, y - 4);
        if (!seen) continue;
        const l = this.look(h);
        l.sight.aim(area, seen); now.add(l);
      }
      for (const l of this.aimed) if (!now.has(l)) l.sight.aim(area, null);
      this.aimed = now;
    }
    // one room's light at a time: the golem's, or the nearest it is looking into (or has just left)
    this.lit = this.inside;
    let best = Infinity;
    for (const [id, l] of this.looks) {
      l.sight.ease(dt, x, y, fresh || this.instant);
      const d = Math.hypot((l.h.x + l.h.w / 2) * TS - x, (l.h.y + l.h.h / 2) * TS - y);
      if (l.sight.any) { if (!this.inside && d < best) { best = d; this.lit = l.h; } }
      // (what is far off and shut is forgotten: its picture is made again when it comes into view)
      else if (d > 900 && !this.aimed.has(l)) this.looks.delete(id);
    }
  }

  /** Is what stands at the px point (x, y) out of sight, in a room that is not seen into? */
  covers(area: Area, x: number, y: number): boolean {
    const t = footTile(x, y), h = houseOn(area, t.tx, t.ty);
    if (!h || !isInner(h, t.tx, t.ty)) return false;
    const l = this.looks.get(h.id);
    if (!l) return true;
    return l.sight.at(x, y - 1) < 0.5;
  }
  /** Is all of a house shut away: nothing in it need be drawn. */
  shut(h: House): boolean { const l = this.looks.get(h.id); return !l?.sight.any; }
  /**
   * Is what stands (or hangs) at (x, y) shut away with the house it is in? The street side of its south wall is out of
   * doors: a sign and a lamp hang there. So is the outside of its west wall. `body`: it is somebody, or something on the
   * ground, and so in plain sight if it is in a doorway or a gap in the wall.
   *
   * Of a house that is only looked into, what is well away from the floor that is seen is left out altogether: the haze
   * lies over the floor, and a tall thing against the wall would stand up out of it.
   */
  hides(area: Area, x: number, y: number, body = false): boolean {
    const h = fittedIn(area, x, y);
    if (!h) return false;
    const { tx, ty } = footTile(x, y), l = this.looks.get(h.id), cx = tx - h.x, cy = ty - h.y;
    if (!this.shown && !isInner(h, tx, ty) && (body || cx === 0)) return false;
    if (!l?.sight.any) return true;
    if (this.shown) return false;
    for (let j = Math.max(1, cy - 1); j <= Math.max(1, Math.min(h.h - 2, cy)); j++) for (let i = Math.max(1, cx - 1); i <= Math.min(h.w - 2, cx + 1); i++) if (l.sight.tile(i, j)) return false;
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
    const { h, shell, sight, what, thick } = l;
    let ring = "";
    for (const [x, y] of ringOf(h)) { const t = area.grid[y * area.w + x]; if (open(t)) ring += `${x},${y},${t};`; }
    const key = `${+this.shown}|${sight.ver}|${ring}`;
    if (key === l.key) return;
    l.key = key; l.hue = "";
    const { w, h: ph, front } = shell, X0 = h.x * TS, Y0 = h.y * TS - WALL_RISE, roof = this.shown;
    const gap = (row: number) => Uint8Array.from({ length: h.w }, (_, c) => +open(area.grid[row * area.w + h.x + c]));
    const south = gap(h.y + h.h - 1), north = gap(h.y);
    what.fill(0); thick.fill(0);
    if (roof) {
      for (let y = 0; y < ph; y++) for (let x = 0; x < w; x++) if (BAYER[((Y0 + y) & 3) * 4 + ((X0 + x) & 3)] >= sight.at(X0 + x + 0.5, Y0 + y + 0.5)) what[y * w + x] = y < front ? RECV.top : RECV.face;
      // the wall that is gone, and the door that stands open
      const cut = (x: number, y: number, cw: number, ch: number) => { for (let j = Math.max(0, y); j < Math.min(ph, y + ch); j++) what.fill(0, j * w + Math.max(0, x), j * w + Math.min(w, x + cw)); };
      for (const [tx, ty] of ringOf(h)) {
        const x = (tx - h.x) * TS, y = (ty - h.y) * TS + WALL_RISE, end = ty === h.y || ty === h.y + h.h - 1;
        if (area.grid[ty * area.w + tx] === T.FLOOR) cut(x, y - (end ? WALL_RISE : 0), TS, TS + (end ? WALL_RISE : 0));
      }
      const door = doorRect(ALL_BUILDINGS[h.art]);
      if (door && area.grid[h.door.y * area.w + h.door.x] === T.DOORWAY) cut(door.x, front + door.y, door.w, door.h);
    } else {
      // the floor, up to where the top of the south wall stands over it, and the foot of the north wall's face
      const floor = TS + WALL_RISE;
      for (let y = WALL_RISE; y < front + WALL_RISE; y++) for (let x = TS; x < w - TS; x++) {
        const c = x >> 4, i = y * w + x;
        if (y < floor ? north[c] : y >= front && !south[c]) continue;
        const s = sight.at(X0 + x + 0.5, Y0 + y + 0.5), b = BAYER[((Y0 + y) & 3) * 4 + ((X0 + x) & 3)];
        let a = 1 - (s + (b - 0.5) * GRAIN * 4 * s * (1 - s));
        if (y < floor) {
          // (the face is lit from the room or from the street, whichever it is seen from: it goes over from one to the other a pixel at a time)
          if (b >= s) what[i] = RECV.face;
          const up = Math.max(0, 1 - (floor - y) / CLIMB);
          a *= up * up * (3 - 2 * up);
        }
        thick[i] = Math.round(a * 255);
        if (y >= floor && thick[i] === 255) what[i] = RECV.top;
      }
    }
    const ink = l.ink.ctx.createImageData(w, ph);
    for (let i = 0; i < what.length; i++) ink.data[i * 4 + 3] = roof ? (what[i] ? 255 : 0) : thick[i];
    l.ink.ctx.putImageData(ink, 0, 0);
    if (!roof) return;
    const d = l.img.data;
    d.set(shell.d);
    for (let i = 0; i < what.length; i++) d[i * 4 + 3] = what[i] ? 255 : 0;
    l.pic.ctx.putImageData(l.img, 0, 0);
  }

  /** Colour the haze of a house: when it has drifted a little, when the light of the hour has changed, or when it has thinned. */
  private colour(l: Look) {
    const hue = `${this.haze.ver}`;
    if (hue === l.hue) return;
    l.hue = hue;
    const { w, h } = l.shell, X0 = l.h.x * TS, Y0 = l.h.y * TS - WALL_RISE, out = new Uint32Array(l.img.data.buffer), px = this.haze.px, M = HAZE - 1;
    for (let y = 0; y < h; y++) { const row = ((Y0 + y) & M) * HAZE; for (let x = 0; x < w; x++) { const i = y * w + x, a = l.thick[i]; out[i] = a ? (px[row + ((X0 + x) & M)] | (a << 24)) >>> 0 : 0; } }
    l.pic.ctx.putImageData(l.img, 0, 0);
  }

  /**
   * What to lay over the houses in this frame: `f`, at `y` in the depth order; `stain`, over a copy of the bare ground, for
   * the shadow pass; `behind`, also in the depth order; and `floor` (a roof only), with the ground. Behind a roof, what it stands over shows through it, as behind any
   * wall (view/seeThrough.ts). `t`: a clock (s) for the haze to drift by. `light`: the light of the hour out of doors.
   */
  *layers(area: Area, sc: Ctx, ec: Ctx, camX: number, camY: number, t: number, light: readonly number[]): Generator<{ y: number; f: () => void; behind?: { y: number; f: () => void }; stain?: (on: Ctx) => void; floor?: () => void }> {
    if (!this.shown && this.view.length) this.haze.update(t, light);
    for (const l of this.view) {
      const x = l.h.x * TS - camX, top = l.h.y * TS - WALL_RISE - camY, { w, h } = l.shell;
      // (after whoever stands on its floor, before what hangs on its front)
      const y = (l.h.y + l.h.h - 1) * TS + 1.5;
      if (this.shown) {
        const part = (from: number, rows: number) => { sc.drawImage(l.pic.c, 0, from, w, rows, x, top + from, w, rows); ec.drawImage(l.ink.c, 0, from, w, rows, x, top + from, w, rows); };
        yield { y, floor: () => part(0, h), f: () => { sc.globalAlpha = ec.globalAlpha = VEIL; part(0, WALL_RISE); sc.globalAlpha = ec.globalAlpha = 1; part(WALL_RISE, h - WALL_RISE); } };
        continue;
      }
      if (l.sight.all) continue;
      this.colour(l);
      const wall = l.sight.any ? this.northWall(l, area, sc, ec, x, top) : null;
      yield {
        y, behind: wall ? { y: l.h.y * TS + 1.5, f: wall.keep } : undefined,
        stain: (on) => { on.drawImage(l.ink.c, x, top); },
        f: () => { wall?.back(); sc.drawImage(l.ink.c, x, top); ec.drawImage(l.pic.c, x, top); },
      };
    }
  }
  /**
   * What stands or hangs against the north wall is taller than the floor the haze lies on, and is hidden and shown with the floor
   * at its foot all the same. So the frame there is kept before anything in the room is drawn (`keep`), with whoever is
   * behind the wall, and laid back over it by as much as that floor is hidden (`back`). (x, top): the house's place on the frame.
   */
  private northWall(l: Look, area: Area, sc: Ctx, ec: Ctx, x: number, top: number) {
    const { sight, h, shell } = l, step = TS / SEEN_PER, rows = OVER_WALL + WALL_RISE + TS, y = top - OVER_WALL;
    if (y >= sc.canvas.height || y + rows <= 0) return null;
    const k = (l.wall ??= { a: makeCanvas(shell.w, rows), e: makeCanvas(shell.w, rows) });
    return {
      keep: () => { for (const [to, from] of [[k.a, sc], [k.e, ec]] as const) { to.ctx.fillStyle = "#000"; to.ctx.fillRect(0, 0, shell.w, rows); to.ctx.drawImage(from.canvas, -x, -y); } },
      back: () => {
        for (let i = 0; i < sight.cw; i++) {
          const at = TS + i * step, a = 1 - sight.now[i];
          // (who stands in a doorway or a gap in the wall is in plain sight)
          if (a <= 0 || open(area.tile(h.x + (at >> 4), h.y))) continue;
          sc.globalAlpha = ec.globalAlpha = a;
          sc.drawImage(k.a.c, at, 0, step, rows, x + at, y, step, rows); ec.drawImage(k.e.c, at, 0, step, rows, x + at, y, step, rows);
        }
        sc.globalAlpha = ec.globalAlpha = 1;
      },
    };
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
