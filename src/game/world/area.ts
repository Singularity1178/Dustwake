// Runtime state of one area. Pure (no DOM): the simulation and tests use it
// directly; presentation subscribes to its change notifications.
//
// Invariant: every mutation goes through a method here. Methods bump
// `revision`, plus the dependency-specific layout/interaction/storage revision.
// Tile/decal changes also publish a dirty tile rectangle
// so views can re-bake background and re-trace light visibility locally.
import type { AreaData, DecalDef, LightDef, LooseItem, PropDef } from "../map";
import { TS, T, TILE_INTERACT, isDoorT, isOpenDoorT, swungDoor } from "../content/tiles";
import { houseOn, housesOf } from "./houses";
import { BLOCK, blocksIn } from "../core/blocks";
import { boxOf, propDef } from "../content/props";
import { mountTile, type Side } from "../content/facing";
import { damageAt } from "../content/durability";
import { RECIPES, planOf, type Cost } from "../content/build";
import { REGROWING, type Growth } from "../content/regrowth";
import { maxStack, type ItemId } from "../content/items";
import type { Slot } from "./world";
import { Messes } from "./messes";

export interface PropInst extends Omit<PropDef, "startHp"> {
  open: boolean;
  taken: boolean;
  /** Damage taken: a buildable's lost hit points (content/durability.ts), a tree's or a dig's progress. Lives on the target so any actor's hits accumulate and it saves. */
  dmg: number;
  /** Storage prop slots; never mutate these outside Area.setInventory. */
  inventory?: Slot[];
  /** Created during play (built), not by the area builder. */
  dyn?: boolean;
  /** Collision box [x0, y0, x1, y1] in px, or null. Derived from the prop kind. */
  box: [number, number, number, number] | null;
}
export interface LooseInst extends LooseItem { taken: boolean; dyn?: boolean; toss?: Toss }
/** Where a fresh drop was thrown from (z: height above the ground there) and when (world time): view/toss.ts. Never saved. */
export interface Toss { x: number; y: number; z: number; at: number; /** It landed on a stack already lying there. */ merged?: boolean }

/** How far the translocation circle has been put right (sim/ritual.ts). */
export interface RitualState {
  core: boolean;
  /** The core has gone into the socket in the middle (the first jump's opening); it stays there. Absent until then. */
  seated?: boolean;
  carved: boolean;
  /** It works: core in, gap carved, and as much mana as it draws. Goes out when the mana does. */
  active: boolean;
  actT: number;
}

export interface TileRect { x0: number; y0: number; x1: number; y1: number }
type Listener = (r: TileRect) => void;

/** How far round somebody the ground is laid (tiles): past the edge of the widest view. */
const LAY_REACH = 48;
/** Tiles of context re-baked around a change (AO, wall rims and decals reach this far). */
const DIRTY_PAD = 3;
/**
 * Side of a navigation sector, in tiles. Layout changes are recorded per sector (`sectorRev`), so path data is
 * thrown away only where the layout changed (sim/navigation.ts), however large the area.
 */
export const SECTOR = 16;
/** Side of a collision bucket (px). A collision query looks only at the props whose boxes reach the buckets it touches. */
const BUCKET = 64;
/** Side of a cell of the index of every prop by where it stands (px): what a view, or anything else that looks at one part of an area, asks. */
const NEAR = 128;
/** A layout change can alter where a body may stand this far beyond what changed (px): a body's size and a step. */
const LAYOUT_PAD = 2 * TS;

const NO_PROPS: readonly PropInst[] = [];

/** Does something hang on the wall of tile (tx, ty), on any side of it? What does is anchored at the foot of that side (content/facing.ts). */
export const hangsOn = (p: { kind: string; x: number; y: number; dir?: Side }, tx: number, ty: number) => {
  if (!propDef(p.kind).wallMounted) return false;
  const t = mountTile(p);
  return t.tx === tx && t.ty === ty;
};

export class Area {
  readonly id: string;
  readonly base: AreaData;
  readonly w: number;
  readonly h: number;
  grid: Uint8Array;
  /** Pick damage on fallen stone and on walls underground, by tile index (work units: content/digging.ts RUBBLE_HP, content/geology.ts). */
  readonly tileDmg = new Map<number, number>();
  readonly plan: Uint8Array;
  readonly style: Uint8Array;
  readonly tvar: Uint8Array;
  /** Paths worn into the ground (looks only; from the builder). */
  readonly trails: AreaData["trails"];
  /** The tile its art counts from (looks only; from the builder). */
  readonly artAt: AreaData["artAt"];
  readonly houses: AreaData["houses"];
  props: PropInst[];
  loose: LooseInst[];
  /** base.decals followed by decals added during play (append-only). */
  decals: DecalDef[];
  /** What lies on the floors that can be cleaned off them: which of `decals` have been, and what has come since (content/mess.ts). Saved (v64). */
  readonly mess: Messes;
  readonly lights: LightDef[];
  ritual: RitualState | null = null;
  revision = 0;
  layoutRevision = 0;
  interactionRevision = 0;
  storageRevision = 0;
  /** Bumped whenever a buildable takes damage or is repaired (what a mana part is worth goes by it: sim/mana.ts). */
  wearRevision = 0;
  /** Id counters for things created during play (saved, so ids are never reused). */
  looseSeq = 0;
  propSeq = 0;
  /** World time this area's own features (the ritual's charge) were last ticked: LOD catches it up from here (sim/lod.ts). */
  lastTicked = 0;
  /** Navigation sectors across and down (SECTOR tiles each). */
  readonly sw: number;
  readonly sh: number;
  /** Per sector: how many layout changes have touched it. Only ever grows. */
  readonly sectorRev: Uint32Array;
  private listeners: Listener[] = [];
  private interactiveCells?: number[];
  /** Row-major, shared by interaction and vision. Prop and inventory edits leave the grid alone. */
  interactiveTiles(): readonly number[] {
    if (!this.interactiveCells) {
      const cells: number[] = [];
      this.eachTile((i) => { if (TILE_INTERACT[this.grid[i]]) cells.push(i); });
      this.interactiveCells = cells;
    }
    return this.interactiveCells;
  }
  /** Every tile there is anything to, in order: all of them, or on a level laid as it is dug those of the blocks laid. */
  eachTile(f: (i: number) => void) {
    const g = this.base.ground;
    if (!g) { for (let i = 0; i < this.grid.length; i++) f(i); return; }
    const rows = new Map<number, number[]>();
    for (const b of [...g.laid].sort((p, q) => p - q)) { const by = Math.floor(b / g.across), row = rows.get(by); if (row) row.push(b % g.across); else rows.set(by, [b % g.across]); }
    for (const [by, across] of rows) for (let y = by * BLOCK; y < Math.min(this.h, (by + 1) * BLOCK); y++)
      for (const bx of across) for (let x = bx * BLOCK; x < Math.min(this.w, (bx + 1) * BLOCK); x++) f(y * this.w + x);
  }
  /** Blocks of ground laid during play, beyond what the builder laid (saved, v60). */
  readonly opened: number[] = [];
  /** On a level laid as it is dug (ground.ts): lay the ground round a tile, as far as anybody there can see. */
  layAround(tx: number, ty: number) {
    const g = this.base.ground;
    if (g) for (const b of blocksIn(g, tx - LAY_REACH, ty - LAY_REACH, tx + LAY_REACH, ty + LAY_REACH)) if (!g.laid.has(b)) this.layBlock(b);
  }
  /** Lay one block. It changes nothing anybody has seen or done: only rock was there. */
  layBlock(b: number) {
    const g = this.base.ground;
    if (!g || g.laid.has(b)) return;
    const got = g.lay(b), x0 = (b % g.across) * BLOCK, y0 = Math.floor(b / g.across) * BLOCK, x1 = Math.min(this.w, x0 + BLOCK), y1 = Math.min(this.h, y0 + BLOCK);
    for (let y = y0; y < y1; y++) this.grid.set(this.base.grid.subarray(y * this.w + x0, y * this.w + x1), y * this.w + x0);
    this.opened.push(b);
    this.base.props.push(...got.props); this.base.lights.push(...got.lights);
    for (const p of got.props) this.props.push(this.instProp(p));
    this.markDirty(x0, y0, x1 - 1, y1 - 1);
  }
  private boxMargin = 0;
  /** Upper bound on the distance a prop footprint extends from its anchor along either axis. */
  get propMargin() { return this.boxMargin; }
  private propIndex = new Map<string, PropInst>();
  /** Props with a collision box, by the buckets their box reaches. */
  private buckets = new Map<number, PropInst[]>();
  private bw: number;
  private bh: number;
  /** Every prop, by the NEAR cell its (x, y) is in; and the order each was added in (the order of `props`). */
  private near = new Map<number, PropInst[]>();
  private order = new Map<PropInst, number>();
  private orderSeq = 0;
  private kinds = new Map<string, PropInst[]>();
  private nw: number;
  /** Props marked to be taken apart (`PropDef.decon`), in the order they were marked. */
  private marks = new Set<PropInst>();
  /** Trees on their way back (content/regrowth.ts, sim/regrowth.ts), by the id of the builder's tree. Saved (v52). */
  readonly growth = new Map<string, Growth>();
  /** Trees of the builder's that have just been taken (stump or gone) and are yet to be given a day to come back. */
  readonly vacated = new Set<string>();
  /** The earliest day anything in `growth` is due (Infinity: nothing), so a tick with nothing to do costs one comparison. */
  growthDue = Infinity;
  private trees?: Map<string, PropDef>;
  /** The builder's tree with this id, standing or not. Undefined: no tree was planted under it, so none grows there. */
  treeSlot(id: string): PropDef | undefined {
    this.trees ??= new Map(this.base.props.filter((p) => REGROWING.has(p.kind)).map((p) => [p.id, p]));
    return this.trees.get(id);
  }
  /** A slot's tree was taken (however: felled, broken up, cleared away): it is to grow back. */
  private vacate(id: string) { if (this.treeSlot(id) && !this.growth.has(id)) this.vacated.add(id); }
  private earliest() { this.growthDue = Infinity; for (const g of this.growth.values()) if (g.due < this.growthDue) this.growthDue = g.due; }

  constructor(base: AreaData) {
    this.base = base;
    this.id = base.id;
    this.w = base.w;
    this.h = base.h;
    this.sw = Math.ceil(base.w / SECTOR); this.sh = Math.ceil(base.h / SECTOR);
    this.sectorRev = new Uint32Array(this.sw * this.sh);
    this.bw = Math.max(1, Math.ceil(base.w * TS / BUCKET)); this.bh = Math.max(1, Math.ceil(base.h * TS / BUCKET));
    this.nw = Math.max(1, Math.ceil(base.w * TS / NEAR)) + 2;
    // (a level laid as it is dug is not copied whole: what is not laid is rock, which is what a new grid holds)
    this.grid = base.ground ? new Uint8Array(base.grid.length) : base.grid.slice();
    if (base.ground) this.eachTile((i) => { this.grid[i] = base.grid[i]; });
    this.plan = base.plan;
    this.style = base.style;
    this.tvar = base.tvar;
    this.trails = base.trails;
    this.artAt = base.artAt; this.houses = base.houses;
    this.decals = base.decals.slice();
    this.lights = base.lights;
    this.props = base.props.map((p) => this.instProp(p));
    this.loose = base.loose.map((l) => ({ ...l, taken: false }));
    this.mess = new Messes(this);
  }

  /** Doors standing open now, by tile index, and when they were last wanted open (sim/doors.ts). Never saved. */
  readonly openDoors = new Map<number, number>();
  /**
   * Open or shut a door (sim/doors.ts). It lets light and sight through or stops them, and it is drawn afresh, but the way
   * through it is a way through it either way: nothing anybody has worked out about where they can walk is thrown away.
   */
  setDoor(tx: number, ty: number, open: boolean) {
    const i = ty * this.w + tx;
    if (!isDoorT(this.grid[i]) || isOpenDoorT(this.grid[i]) === open) return;
    this.grid[i] = swungDoor(this.grid[i], open);
    this.markDirty(tx - DIRTY_PAD, ty - DIRTY_PAD, tx + DIRTY_PAD, ty + DIRTY_PAD, false);
  }
  /** The tiles of houses' walls that have been knocked through, and the style each had as wall. Derived: never saved. */
  private breached = new Map<number, number>();
  private breach(i: number, floor: number) { if (!this.breached.has(i)) this.breached.set(i, this.style[i]); this.style[i] = floor; }
  /** Where a house's wall has gone, its floor shows: the ground's own style there was the wall's. (After a load, and as each one falls.) */
  floorBreaches() {
    for (const h of housesOf(this.base)) for (let y = h.y; y < h.y + h.h; y++) for (let x = h.x; x < h.x + h.w; x++) {
      const i = y * this.w + x;
      if (this.grid[i] === T.FLOOR && this.base.grid[i] !== T.FLOOR) this.breach(i, h.floor);
    }
  }
  /** Has this tile of a house's wall been knocked through? */
  isBreach(tx: number, ty: number) { return this.breached.has(ty * this.w + tx); }
  /** Put back the wall that stood on a tile, and what the builder had hung on it (sim/breaking.ts: rebuild). */
  closeBreach(tx: number, ty: number) {
    const i = ty * this.w + tx, was = this.breached.get(i);
    if (was === undefined) return;
    this.breached.delete(i);
    this.style[i] = was;
    this.setTile(tx, ty, this.base.grid[i]);
    for (const def of this.base.props) if (hangsOn(def, tx, ty) && !this.propIndex.has(def.id)) this.stand(def);
  }

  private instProp(p: PropDef, dyn = false): PropInst {
    // (`openBox`: a footprint that only blocks once the prop is open; sim/collision.ts: propBlocks decides.
    // A blueprint claims the footprint of the thing it is a plan of.)
    const of = planOf(p)?.prop ?? p.kind, shape = propDef(of), bx = boxOf(of, p.dir) ?? shape.openBox ?? shape.shutBox;
    const { startHp, ...def } = p;
    const inst: PropInst = { ...def, open: !!p.open, taken: false, dmg: startHp === undefined ? 0 : damageAt(p.kind, startHp), box: bx ? [p.x - bx[0] / 2, p.y - bx[1], p.x + bx[0] / 2, p.y] : null };
    const storage = propDef(p.kind).storage;
    if (storage) {
      if ((p.inventory?.length ?? 0) > storage.slots) throw new Error("authored storage exceeds capacity");
      inst.inventory = Array.from({ length: storage.slots }, (_, i) => p.inventory?.[i] ? { ...p.inventory[i]! } : null);
    }
    if (dyn) inst.dyn = true;
    if (bx) this.boxMargin = Math.max(this.boxMargin, bx[0] / 2, bx[1]);
    if (inst.decon) this.marks.add(inst);
    this.propIndex.set(p.id, inst);
    this.bucket(inst, true);
    this.index(inst, true);
    return inst;
  }

  // ---- props by place and by kind
  private nearKey(x: number, y: number) { return (Math.floor(y / NEAR) + 1) * this.nw + Math.min(this.nw - 1, Math.max(0, Math.floor(x / NEAR) + 1)); }
  private index(p: PropInst, add: boolean) {
    const k = this.nearKey(p.x, p.y), cell = this.near.get(k), kind = this.kinds.get(p.kind);
    if (add) {
      this.order.set(p, this.orderSeq++);
      if (cell) cell.push(p); else this.near.set(k, [p]);
      if (kind) kind.push(p); else this.kinds.set(p.kind, [p]);
      return;
    }
    this.order.delete(p);
    if (cell) { const i = cell.indexOf(p); if (i >= 0) cell.splice(i, 1); if (!cell.length) this.near.delete(k); }
    if (kind) { const i = kind.indexOf(p); if (i >= 0) kind.splice(i, 1); if (!kind.length) this.kinds.delete(p.kind); }
  }
  /**
   * The props standing in the px rect [x0, y0, x1, y1] (by their own point (x, y); pass the margin a sprite needs), in
   * the order `props` holds them. Looks at the cells the rect touches, not at every prop of the area: what a view
   * draws each frame, what a click picks, costs the neighbourhood, however much land there is. (A prop never moves.)
   */
  propsIn(x0: number, y0: number, x1: number, y1: number, retain?: Iterable<string>): PropInst[] {
    const out: PropInst[] = [];
    const cx0 = Math.max(-1, Math.floor(x0 / NEAR)), cx1 = Math.min(this.nw - 2, Math.floor(x1 / NEAR));
    const cy0 = Math.floor(y0 / NEAR), cy1 = Math.floor(y1 / NEAR);
    // For whole-map or unbounded requests, a linear pass is cheaper than walking and sorting all cells.
    if (cy1 - cy0 > this.h || (cy1 - cy0 + 1) * (cx1 - cx0 + 1) > this.props.length + 32) {
      const ids = retain && new Set(retain);
      return this.props.filter(p => (p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1) || ids?.has(p.id));
    }
    let cells = 0;
    for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) {
      const cell = this.near.get((cy + 1) * this.nw + cx + 1);
      if (!cell) continue;
      cells++;
      for (const p of cell) if (p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1) out.push(p);
    }
    // Include tracked objects outside the query (e.g. fading outlines), in the same stable order.
    if (retain) for (const id of retain) {
      const p = this.propIndex.get(id);
      if (p && (p.x < x0 || p.x > x1 || p.y < y0 || p.y > y1)) { out.push(p); cells = 2; }
    }
    if (cells > 1) { const o = this.order; out.sort((a, b) => o.get(a)! - o.get(b)!); }
    return out;
  }
  /** The props of one kind, in the order `props` holds them (kept as props come and go; never a walk of the area). */
  propsOfKind(kind: string): readonly PropInst[] { return this.kinds.get(kind) ?? NO_PROPS; }
  /** The props marked to be taken apart. */
  marked(): readonly PropInst[] { return this.marks.size ? [...this.marks] : NO_PROPS; }

  // ---- collision buckets and navigation sectors
  private bucketRange(x0: number, y0: number, x1: number, y1: number): [number, number, number, number] {
    const c = (v: number, hi: number) => Math.min(hi, Math.max(0, Math.floor(v / BUCKET)));
    return [c(x0, this.bw - 1), c(y0, this.bh - 1), c(x1, this.bw - 1), c(y1, this.bh - 1)];
  }
  private bucket(p: PropInst, add: boolean) {
    if (!p.box) return;
    const [bx0, by0, bx1, by1] = this.bucketRange(p.box[0], p.box[1], p.box[2], p.box[3]);
    for (let by = by0; by <= by1; by++) for (let bx = bx0; bx <= bx1; bx++) {
      const k = by * this.bw + bx, list = this.buckets.get(k);
      if (add) { if (list) list.push(p); else this.buckets.set(k, [p]); }
      else if (list) { const i = list.indexOf(p); if (i >= 0) list.splice(i, 1); }
    }
  }
  /**
   * Does the px box [x0, y0, x1, y1] overlap the collision box of a prop that `blocks`? Looks only at props near
   * the box. (`blocks` is sim/collision.ts: propBlocks; it is passed in because world does not import sim.)
   */
  blockedBy(x0: number, y0: number, x1: number, y1: number, blocks: (p: PropInst) => boolean): boolean {
    const [bx0, by0, bx1, by1] = this.bucketRange(x0, y0, x1, y1);
    for (let by = by0; by <= by1; by++) for (let bx = bx0; bx <= bx1; bx++) {
      const list = this.buckets.get(by * this.bw + bx);
      if (!list) continue;
      for (const p of list) { const b = p.box!; if (x1 > b[0] && x0 < b[2] && y1 > b[1] && y0 < b[3] && blocks(p)) return true; }
    }
    return false;
  }
  /** Record a layout change in the px rect: the sectors it can affect are bumped. */
  private bumpSectors(x0: number, y0: number, x1: number, y1: number) {
    const S = SECTOR * TS, c = (v: number, hi: number) => Math.min(hi, Math.max(0, Math.floor(v / S)));
    const sx0 = c(x0 - LAYOUT_PAD, this.sw - 1), sx1 = c(x1 + LAYOUT_PAD, this.sw - 1), sy0 = c(y0 - LAYOUT_PAD, this.sh - 1), sy1 = c(y1 + LAYOUT_PAD, this.sh - 1);
    for (let sy = sy0; sy <= sy1; sy++) for (let sx = sx0; sx <= sx1; sx++) this.sectorRev[sy * this.sw + sx]++;
  }
  private bumpBox(p: PropInst) { if (p.box) this.bumpSectors(p.box[0], p.box[1], p.box[2], p.box[3]); }

  // ---- static-ish accessors (pass-through so an Area is usable as AreaData)
  get rooms() { return this.base.rooms; }
  get exits() { return this.base.exits; }
  get drips() { return this.base.drips; }
  get start() { return this.base.start; }
  /** Translocation circle centre (only areas with a ritual). */
  get ritualPos() { return this.base.ritual!; }

  initRitual() { this.setRitual({ core: false, carved: false, active: false, actT: 0 }); }

  tile(tx: number, ty: number): number {
    if (tx < 0 || ty < 0 || tx >= this.w || ty >= this.h) return T.WALL;
    return this.grid[ty * this.w + tx];
  }
  tileAtPx(px: number, py: number) { return this.tile(Math.floor(px / TS), Math.floor(py / TS)); }
  prop(id: string) { return this.propIndex.get(id); }
  looseItem(id: string) { return this.loose.find((l) => l.id === id); }

  // ---- mutations
  setTile(tx: number, ty: number, t: number) {
    if (tx < 0 || ty < 0 || tx >= this.w || ty >= this.h) return;
    this.layAround(tx, ty);
    const i = ty * this.w + tx;
    // (the list is a walk of the whole area to make, so it is only thrown away when this tile comes into it or out of it)
    if (TILE_INTERACT[this.grid[i]] || TILE_INTERACT[t]) this.interactiveCells = undefined;
    const was = this.grid[i];
    this.grid[i] = t;
    // (what is left where a house's wall was knocked out is more of its floor)
    if (t === T.FLOOR && was !== T.FLOOR && this.base.houses) { const h = houseOn(this.base, tx, ty); if (h) this.breach(i, h.floor); }
    this.tileDmg.delete(ty * this.w + tx);
    this.markDirty(tx - DIRTY_PAD, ty - DIRTY_PAD, tx + DIRTY_PAD, ty + DIRTY_PAD);
  }
  /** A pick's blow on a rubble tile, or on rock (sim/mining.ts): the work done to it so far lives here and saves. */
  damageTile(tx: number, ty: number, n: number) {
    if (tx < 0 || ty < 0 || tx >= this.w || ty >= this.h) return;
    const i = ty * this.w + tx;
    this.tileDmg.set(i, (this.tileDmg.get(i) ?? 0) + n);
    this.touch("state");
  }
  /** The work done on a tile so far comes to nothing. */
  mendTile(tx: number, ty: number) { if (this.tileDmg.delete(ty * this.w + tx)) this.touch("state"); }
  addDecal(d: DecalDef) {
    this.decals.push(d);
    const tx = Math.floor(d.x / TS), ty = Math.floor(d.y / TS);
    this.markDirty(tx - DIRTY_PAD, ty - DIRTY_PAD, tx + DIRTY_PAD, ty + DIRTY_PAD, false);
  }
  /** What is painted on the ground in the px box, or up to half a tile outside it, has changed (world/messes.ts). */
  repaint(b: readonly [number, number, number, number]) { const o = TS / 2; this.markDirty(Math.floor((b[0] - o) / TS), Math.floor((b[1] - o) / TS), Math.floor((b[2] + o) / TS), Math.floor((b[3] + o) / TS), false); }
  setPropState(id: string, s: Partial<Pick<PropInst, "open" | "taken" | "lit" | "dmg" | "name">> & { item?: ItemId | null }) {
    const p = this.propIndex.get(id);
    if (!p) return;
    if (s.name !== undefined) { if (s.name) p.name = s.name; else delete p.name; }
    const layout = s.taken !== undefined && s.taken !== p.taken;
    // (whether a prop blocks can turn on `taken` and on `open`: sim/collision.ts propBlocks)
    if (layout || (s.open !== undefined && s.open !== p.open)) this.bumpBox(p);
    if (s.open !== undefined) p.open = s.open;
    if (s.taken !== undefined) p.taken = s.taken;
    if (layout && p.taken) this.vacate(id);
    else if (layout && this.treeSlot(id)) { this.vacated.delete(id); this.endGrowth(id); }
    if (s.lit !== undefined) p.lit = s.lit;
    if (s.dmg !== undefined) { p.dmg = s.dmg; this.wearRevision++; }
    if (s.item !== undefined) p.item = s.item ?? undefined;
    this.touch(layout ? "layout" : "interaction");
  }
  /** Give a prop a name of the player's own, or (`undefined`) take it back to its default label. */
  setPropName(id: string, name: string | undefined) {
    const p = this.propIndex.get(id);
    if (!p) return;
    if (name) p.name = name; else delete p.name;
    this.touch("state");
  }
  /**
   * What has been put into a blueprint so far, by material (sim/construct.ts). The first of it makes the blueprint
   * solid (sim/collision.ts: propBlocks), so that is a change of layout.
   */
  setPlaced(id: string, placed: readonly Cost[]) {
    const p = this.propIndex.get(id);
    if (!p) return;
    const begun = !p.placed?.length && placed.length > 0;
    p.placed = placed.map((c) => ({ ...c }));
    if (begun) this.bumpBox(p);
    this.touch(begun ? "layout" : "state");
  }
  /** What is in a thing that keeps mana (content/mana.ts: holds). It comes and goes as the works run (sim/mana.ts). */
  setMana(id: string, mana: number) {
    const p = this.propIndex.get(id);
    if (!p || (p.mana ?? 0) === mana) return;
    if (mana) p.mana = mana; else delete p.mana;
    this.touch("state");
  }
  /** Mark a prop to be taken apart, or take the mark off. */
  setDecon(id: string, on: boolean) {
    const p = this.propIndex.get(id);
    if (!p || !!p.decon === on) return;
    if (on) { p.decon = true; this.marks.add(p); } else { delete p.decon; this.marks.delete(p); }
    this.touch();
  }
  /** Harvest progress: add damage to a prop. */
  damageProp(id: string, n: number) {
    const p = this.propIndex.get(id);
    if (!p) return;
    p.dmg += n;
    this.touch("state");
  }
  /**
   * The damage a buildable has on it now (sim/durability.ts: hurt, repaired). Whether it can be used, and the light it
   * gives, turn on that.
   */
  setWear(id: string, dmg: number) {
    const p = this.propIndex.get(id);
    if (!p || p.dmg === dmg) return;
    p.dmg = dmg;
    this.wearRevision++;
    this.touch("interaction");
  }
  /** Create a prop during play (building). Ids are `kind#b<n>`, never reused. */
  addProp(kind: string, x: number, y: number, o: Partial<PropDef> = {}, id?: string): PropInst {
    const pid = id ?? `${kind}#b${this.propSeq++}`;
    if (this.propIndex.has(pid)) throw new Error(`duplicate prop id "${pid}"`);
    const inst = this.instProp({ v: 0, ...o, id: pid, kind, x, y }, true);
    this.props.push(inst);
    this.bumpBox(inst);
    if (propDef(kind).tile) this.raiseWall(inst);
    this.touch("layout");
    return inst;
  }
  // ---- walls built in play
  /** The walls that have been built, by tile: which prop each is, and the ground it stands on. The tile only follows the prop, so a save holds nothing else of it. */
  private walls = new Map<number, { p: PropInst; style: number; tvar: number; old: boolean }>();
  /** The built wall on a tile, if that is what stands there. */
  wallAt(tx: number, ty: number): PropInst | undefined { return this.walls.get(ty * this.w + tx)?.p; }
  /** Is that wall one put up in play, and not one that stood there from the first and was marked to come down? */
  raised(tx: number, ty: number): boolean { const t = this.walls.get(ty * this.w + tx); return !!t && !t.old; }
  /**
   * Is this the prop of a wall that stood there before the golem did, and was given one to be taken apart by (sim/commands.ts:
   * orderRemoveWall)? What was built knows what went into it (`refund`); such a wall never does, so a save tells them apart.
   */
  isOldWall(p: PropInst): boolean { const t = this.walls.get(Math.floor((p.y - 1) / TS) * this.w + Math.floor(p.x / TS)); return t?.p === p && t.old; }
  /** Such a wall is to be let be after all: it is only a tile again, as it was. */
  releaseWall(p: PropInst) {
    if (!this.isOldWall(p)) return;
    const i = Math.floor((p.y - 1) / TS) * this.w + Math.floor(p.x / TS), was = this.walls.get(i)!;
    this.walls.delete(i);
    this.style[i] = was.style; this.tvar[i] = was.tvar;
    this.removeProp(p.id);
  }
  private raiseWall(p: PropInst) {
    const tx = Math.floor(p.x / TS), ty = Math.floor((p.y - 1) / TS), i = ty * this.w + tx, old = this.grid[i] === T.WALL && !p.refund;
    this.walls.set(i, { p, style: this.style[i], tvar: this.tvar[i], old });
    this.style[i] = (p.recipe && RECIPES[p.recipe]?.wall) || p.v;
    if (!old) this.tvar[i] = 0;
    this.setTile(tx, ty, T.WALL);
  }
  private lowerWall(p: PropInst) {
    const tx = Math.floor(p.x / TS), ty = Math.floor((p.y - 1) / TS), i = ty * this.w + tx, was = this.walls.get(i);
    if (was?.p !== p) return;
    this.walls.delete(i);
    this.setTile(tx, ty, T.FLOOR);
    this.style[i] = was.style; this.tvar[i] = was.tvar;
  }
  /**
   * Remove a prop (deconstruction). Built props simply vanish; for authored
   * props the save diff records the removal (base ids missing from the area).
   * Lights a prop owns and cached interactables follow through `revision`.
   */
  removeProp(id: string): PropInst | undefined {
    const p = this.propIndex.get(id);
    if (!p) return undefined;
    this.propIndex.delete(id);
    this.props = this.props.filter((q) => q !== p);
    this.marks.delete(p);
    this.bucket(p, false);
    this.index(p, false);
    this.bumpBox(p);
    if (propDef(p.kind).tile) this.lowerWall(p);
    this.touch("layout");
    this.vacate(id);
    return p;
  }
  /** The builder's tree `id`, gone since, stands again as it was planted: whole, and the builder's (not built in play). */
  restoreSlot(id: string): PropInst | undefined {
    const def = this.treeSlot(id);
    if (!def || this.propIndex.has(id)) return undefined;
    this.vacated.delete(id);
    this.endGrowth(id);
    return this.stand(def);
  }
  /** One of the builder's props, gone since, stands where it was again. */
  private stand(def: PropDef): PropInst {
    const inst = this.instProp(def);
    this.props.push(inst);
    this.bumpBox(inst);
    this.touch("layout");
    return inst;
  }
  /** Where the tree of slot `id` has got to on its way back (sim/regrowth.ts). */
  setGrowth(id: string, g: Growth) {
    const was = this.growth.get(id);
    this.growth.set(id, { ...g });
    this.vacated.delete(id);
    if (was && was.due === this.growthDue) this.earliest();
    else if (g.due < this.growthDue) this.growthDue = g.due;
    this.touch("state");
  }
  private endGrowth(id: string) {
    if (this.growth.delete(id)) { this.earliest(); this.touch("state"); }
  }
  takeLoose(id: string) {
    const l = this.looseItem(id);
    if (l) { l.taken = true; this.touch(); }
  }
  /** A loose stack created during play (dropped / overflow). Ids are `drop<n>`, never reused. */
  addLoose(item: ItemId, n: number, x: number, y: number, id?: string): LooseInst {
    const l: LooseInst = { id: id ?? `drop${this.looseSeq++}`, item, x, y, taken: false, dyn: true };
    if (n !== 1) l.n = n;
    this.loose.push(l);
    this.touch();
    return l;
  }
  setLooseCount(id: string, n: number) {
    const l = this.looseItem(id);
    if (!l) return;
    if (n <= 0) l.taken = true;
    else if (n === 1) delete l.n;
    else l.n = n;
    this.touch();
  }
  /** Atomic replacement: callers never receive a mutable storage handle. */
  setInventory(id: string, slots: readonly Slot[]) {
    const p = this.prop(id), cap = p && propDef(p.kind).storage?.slots;
    if (!p || cap === undefined || slots.length > cap) throw new Error("invalid storage inventory");
    if (slots.some((s) => s && (!Number.isSafeInteger(s.n) || s.n <= 0 || s.n > maxStack(s.item)))) throw new Error("invalid storage stack");
    p.inventory = Array.from({ length: cap }, (_, i) => slots[i] ? { ...slots[i]! } : null);
    this.touch("storage");
  }

  setRitual(state: RitualState | null) {
    this.ritual = state ? { ...state } : null;
    this.touch();
  }
  updateRitual(state: Partial<RitualState>) {
    if (!this.ritual) return;
    Object.assign(this.ritual, state);
    this.touch();
  }
  advanceRitual(dt: number) {
    if (this.ritual?.active) { this.ritual.actT += dt; this.touch("state"); }
  }
  restoreCounters(loose: number, props: number) { this.looseSeq = loose; this.propSeq = props; }

  /** Revisions describe dependencies, not merely how often state changes. */
  touch(change: "state" | "storage" | "interaction" | "layout" = "interaction") {
    this.revision++;
    if (change === "storage") this.storageRevision++;
    if (change === "layout") this.layoutRevision++;
    if (change === "layout" || change === "interaction") this.interactionRevision++;
  }

  // ---- change propagation
  onChange(fn: Listener): () => void {
    this.listeners.push(fn);
    return () => { this.listeners = this.listeners.filter((l) => l !== fn); };
  }
  private markDirty(x0: number, y0: number, x1: number, y1: number, layout = true) {
    this.touch(layout ? "layout" : "state");
    if (layout) this.bumpSectors(x0 * TS, y0 * TS, (x1 + 1) * TS, (y1 + 1) * TS);
    const r = { x0: Math.max(0, x0), y0: Math.max(0, y0), x1: Math.min(this.w - 1, x1), y1: Math.min(this.h - 1, y1) };
    for (const l of this.listeners) l(r);
  }
}

export function unionRect(a: TileRect | null, b: TileRect): TileRect {
  if (!a) return { ...b };
  return { x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) };
}
