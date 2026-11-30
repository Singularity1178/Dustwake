// Rasterises the surface rune (runeReveal.ts) into the engine's two layers:
// albedo (`scene`: the fused centre, written last, and scorched grooves) and emissive (`emit`:
// the carvings' glow). Before it has been drawn there is nothing there at all.
// The bare (t = 0) and finished (t = 1) renders are cached; only an in-between
// progress re-rasterises, straight into ImageData (one pass over the
// precomputed pixels, no per-pixel canvas calls).
import { makeCanvas } from "./util";
import { RUNE_HALF, STROKES, runeModel, carvingVisible, underPen, type RuneModel } from "./runeReveal";

const S = RUNE_HALF * 2;
type RGBA = [number, number, number, number];
const hexA = (c: string, a = 255): RGBA => { const n = parseInt(c.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255, a]; };

// fresh work: grooves burnt into the earth, their lips baked red-brown, a faint scorch about them
const GROOVE = hexA("#140d12"), LIP = hexA("#6e4c40"), SCORCH = hexA("#1c120e", 110);
const GLOW = hexA("#a070ff"), FRONT = hexA("#f4eeff");
/** The centre plate, the base travellers stand on, is fused out of the ground last, spreading out between these. */
const PLATE_FROM = STROKES.core[0], PLATE_BY = 0.97;
const PLATE_R = 10;

export interface RuneLayers { scene: HTMLCanvasElement; emit: HTMLCanvasElement }

export class SurfaceRuneArt {
  readonly model: RuneModel;
  private plate: { pos: number; d: number; c: RGBA }[] = [];
  private carved: { pos: number; lip: number; halo: number[]; i: number }[] = [];
  private cache = new Map<string, RuneLayers>();
  private dyn: { scene: ReturnType<typeof makeCanvas>; emit: ReturnType<typeof makeCanvas> } | null = null;
  private dynKey = "";

  constructor(carvedPixels: { x: number; y: number }[]) {
    this.model = runeModel(carvedPixels);
    // the centre: earth fused to a dark glassy stone, lit from the upper left (the dungeon dais's shape, but whole:
    // no socket in it, since nothing powers this one from its middle)
    for (let y = -PLATE_R - 1; y <= PLATE_R + 1; y++) for (let x = -PLATE_R - 1; x <= PLATE_R + 1; x++) {
      const d = x * x + y * y;
      if (d > PLATE_R * PLATE_R) continue;
      const c = hexA(d > 72 ? "#3a2c34" : x + y < -4 ? "#776478" : "#574656");
      this.plate.push({ pos: (y + RUNE_HALF) * S + x + RUNE_HALF, d: Math.sqrt(d), c });
    }
    const at = (x: number, y: number) => (y + RUNE_HALF) * S + x + RUNE_HALF;
    const has = new Set(this.model.pixels.map((p) => at(p.x, p.y)));
    this.model.pixels.forEach((p, i) => {
      const pos = at(p.x, p.y);
      const halo = [-1, 1, -S, S * 2].map((d) => pos + d).filter((q) => q >= 0 && q < S * S && !has.has(q));
      this.carved.push({ pos, lip: !has.has(pos + S) && p.y + 1 < RUNE_HALF ? pos + S : -1, halo, i });
    });
  }

  /** Layers at drawing progress t (0 bare .. 1 finished). Cached at the ends. */
  layers(t: number): RuneLayers {
    t = t <= 0 ? 0 : t >= 1 ? 1 : t;
    if (t === 0 || t === 1) {
      const k = String(t);
      let l = this.cache.get(k);
      if (!l) { const sc = makeCanvas(S, S), em = makeCanvas(S, S); this.raster(t, sc.ctx, em.ctx); l = { scene: sc.c, emit: em.c }; this.cache.set(k, l); }
      return l;
    }
    this.dyn ??= { scene: makeCanvas(S, S), emit: makeCanvas(S, S) };
    const key = t.toFixed(4);
    if (key !== this.dynKey) { this.raster(t, this.dyn.scene.ctx, this.dyn.emit.ctx); this.dynKey = key; }
    return { scene: this.dyn.scene.c, emit: this.dyn.emit.c };
  }

  private raster(t: number, sc: CanvasRenderingContext2D, ec: CanvasRenderingContext2D) {
    const m = this.model;
    const si = sc.createImageData(S, S), ei = ec.createImageData(S, S);
    const s = si.data, e = ei.data;
    if (t > 0) {
      for (const c of this.carved) if (carvingVisible(m.pixels[c.i], t)) for (const q of c.halo) s.set(SCORCH, q * 4);
      const reach = t <= PLATE_FROM ? -1 : PLATE_R * Math.min(1, (t - PLATE_FROM) / (PLATE_BY - PLATE_FROM));
      for (const p of this.plate) if (p.d <= reach) {
        s.set(p.c, p.pos * 4);
        // its spreading edge is white-hot
        if (reach < PLATE_R && p.d > reach - 1.4) e.set(FRONT, p.pos * 4);
      }
      for (const c of this.carved) {
        const p = m.pixels[c.i];
        if (!carvingVisible(p, t)) continue;
        s.set(GROOVE, c.pos * 4);
        if (c.lip >= 0) s.set(LIP, c.lip * 4);
        e.set(underPen(p, t) ? FRONT : GLOW, c.pos * 4);
      }
    }
    sc.putImageData(si, 0, 0);
    ec.putImageData(ei, 0, 0);
  }
}
