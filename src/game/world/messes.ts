// The mess lying in one area (content/mess.ts): what the builder strewed that has not been cleaned, and what has come since.
// Pure state, one of these to an Area (`area.mess`); what makes and cleans it is sim/mess.ts.
//
// The builder's messes stay where they are in the area's list of decals, which only ever grows: one that is cleaned is
// `swept`, and the background is baked without it. So nothing about a floor nobody has touched is any different for its
// being mess. What appears in play is `live`, drawn over them.
import type { DecalDef } from "../map";
import { TS } from "../content/tiles";
import { MESS_PLACES, messBox, messDef, messOfDecal, messOfProp, messWork, type MessBox, type MessClass, type MessKind, type MessPlace } from "../content/mess";
import type { Area } from "./area";

/** A mess that has appeared in play. */
export interface LiveMess extends DecalDef { mess: MessKind }

/** One mess, wherever it is kept. */
export interface Mess {
  /** What it is known by, for as long as it lies there. */
  id: string;
  kind: MessKind;
  cls: MessClass;
  /** What it covers, and the middle of that (area px). */
  box: MessBox;
  x: number; y: number;
  /** Strokes to clean it. */
  work: number;
  from: "decal" | "live" | "prop";
}
/** What a save keeps of it. */
export interface MessSave { swept?: string[]; live?: LiveMess[]; due?: [number, number][] }

const CELL = 128;
const cellKey = (cx: number, cy: number) => cy * 0x10000 + cx;
const keyOf = (d: DecalDef) => `${d.kind}@${Math.round(d.x)},${Math.round(d.y)}`;
const meets = (b: MessBox, x0: number, y0: number, x1: number, y1: number) => b[2] >= x0 && b[0] <= x1 && b[3] >= y0 && b[1] <= y1;
const middle = (b: MessBox) => ({ x: (b[0] + b[2]) / 2, y: (b[1] + b[3]) / 2 });

export class Messes {
  /** The parts of this area whose floors can be cleaned. */
  readonly places: readonly MessPlace[];
  /** The area's decals that have been cleaned away, by index. They never come back. */
  readonly swept = new Set<number>();
  /** What has appeared in play. A new list whenever it changes (art/decals.ts indexes a list once). */
  live: readonly LiveMess[] = [];
  /** The day each room gathers its next mess, by its number. None for a room that is not gathering. */
  readonly due = new Map<number, number>();
  /** No later than the earliest of them (Infinity: none), so that a tick with nothing to do costs one comparison. */
  next: number;
  /** How far down the area's list of decals has been looked through; the messes in it by cell and by id. */
  private seen = 0;
  private cells = new Map<number, number[]>();
  private keys = new Map<string, number[]>();

  constructor(private area: Area) {
    this.places = MESS_PLACES.filter((p) => p.area === area.id);
    // (the rooms of a place that gathers from the start are given their days on the first tick)
    this.next = this.places.some((p) => !p.settled) ? -Infinity : Infinity;
  }

  /** The place a tile belongs to. Undefined: what lies there is only painted on. */
  placeAt(tx: number, ty: number): MessPlace | undefined {
    return this.places.find(({ rect: r }) => tx >= r.x && ty >= r.y && tx < r.x + r.w && ty < r.y + r.h);
  }
  private placeOf(b: MessBox) { const m = middle(b); return this.placeAt(Math.floor(m.x / TS), Math.floor(m.y / TS)); }

  private look() {
    const ds = this.area.decals;
    for (; this.seen < ds.length; this.seen++) {
      const i = this.seen, d = ds[i];
      if (!messOfDecal(d)) continue;
      const b = messBox(d);
      if (!this.placeOf(b)) continue;
      const k = keyOf(d), same = this.keys.get(k);
      if (same) same.push(i); else this.keys.set(k, [i]);
      for (let cy = Math.floor(b[1] / CELL); cy <= Math.floor(b[3] / CELL); cy++) for (let cx = Math.floor(b[0] / CELL); cx <= Math.floor(b[2] / CELL); cx++) {
        const c = this.cells.get(cellKey(cx, cy));
        if (c) c.push(i); else this.cells.set(cellKey(cx, cy), [i]);
      }
    }
  }

  /** Every mess with any part of it in the px rect, whether or not it can be got at: the builder's, then what came since, then props. */
  in(x0: number, y0: number, x1: number, y1: number): Mess[] {
    if (!this.places.length) return [];
    this.look();
    const out: Mess[] = [], had = new Set<number>(), { area } = this;
    const put = (id: string, kind: MessKind, box: MessBox, work: number, from: Mess["from"]) => out.push({ id, kind, cls: messDef(kind).cls, box, ...middle(box), work, from });
    for (let cy = Math.floor(y0 / CELL); cy <= Math.floor(y1 / CELL); cy++) for (let cx = Math.floor(x0 / CELL); cx <= Math.floor(x1 / CELL); cx++)
      for (const i of this.cells.get(cellKey(cx, cy)) ?? []) if (!this.swept.has(i)) had.add(i);
    for (const i of [...had].sort((a, b) => a - b)) {
      const d = area.decals[i], b = messBox(d), kind = messOfDecal(d)!;
      if (meets(b, x0, y0, x1, y1)) put(keyOf(d), kind, b, messWork(kind, d), "decal");
    }
    for (const d of this.live) { const b = messBox(d); if (meets(b, x0, y0, x1, y1)) put(keyOf(d), d.mess, b, messWork(d.mess, d), "live"); }
    for (const p of area.propsIn(x0 - 8, y0, x1 + 8, y1 + 12)) {
      const kind = messOfProp(p.kind);
      // (not while there is something to be had from it)
      if (!kind || (p.container && !p.open) || (p.item && !p.taken)) continue;
      const b: MessBox = [p.x - 7, p.y - 9, p.x + 7, p.y];
      if (meets(b, x0, y0, x1, y1) && this.placeOf(b)) put(p.id, kind, b, messDef(kind).work, "prop");
    }
    return out;
  }

  /** It is gone. */
  clean(m: Mess) {
    if (m.from === "prop") { this.area.removeProp(m.id); return; }
    if (m.from === "live") this.live = this.live.filter((d) => keyOf(d) !== m.id);
    else for (const i of this.keys.get(m.id) ?? []) this.swept.add(i);
    this.area.repaint(m.box);
  }
  /** It lies there from now on. False: one just like it already does. */
  add(d: LiveMess): boolean {
    if (this.live.some((q) => keyOf(q) === keyOf(d))) return false;
    this.live = [...this.live, { ...d }];
    this.area.repaint(messBox(d));
    return true;
  }

  setDue(room: number, day: number) {
    this.due.set(room, day);
    this.next = Math.min(this.next, day);
    this.area.touch("state");
  }
  /** Look up the earliest again, once every room has been seen to. */
  reckon() { this.next = Math.min(Infinity, ...this.due.values()); }

  save(): MessSave | undefined {
    const swept = [...new Set([...this.swept].sort((a, b) => a - b).map((i) => keyOf(this.area.decals[i])))];
    if (!swept.length && !this.live.length && !this.due.size) return undefined;
    return {
      ...(swept.length ? { swept } : {}), ...(this.live.length ? { live: this.live.map((d) => ({ ...d })) } : {}),
      ...(this.due.size ? { due: [...this.due].sort((a, b) => a[0] - b[0]) } : {}),
    };
  }
  /** Put back what a save kept. What was cleaned and is not in the builder's plans any more is nothing to remember. */
  restore(s: MessSave | undefined) {
    if (!s) return;
    this.look();
    for (const k of s.swept ?? []) for (const i of this.keys.get(k) ?? []) { this.swept.add(i); this.area.repaint(messBox(this.area.decals[i])); }
    for (const d of s.live ?? []) this.add(d);
    for (const [room, day] of s.due ?? []) this.setDue(room, day);
  }
}
