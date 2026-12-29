// Underground floor 2: the ground under the whole land, and the old quarry in it (docs/world/levels.md, docs/world/quarry.md).
// Pure data builder (no DOM), deterministic.
//
// It is one level as wide as the surface and tile for tile under it (content/levels.ts), and nearly all of it is solid
// rock, to be mined (sim/mining.ts): veins strewn through it (content/geology.ts), and here and there a hollow nobody has
// ever seen. What people made down here is the quarry, which lies where it has to: under the head of its shaft, in the
// halls. Everything of the quarry is laid out in THE HALLS' OWN TILES (the dungeon's, map.ts), so that what is under
// what can be read straight off: the crystals grow under the reserve, the water stands under the garden.
//
// Nobody has been here for twenty years. The quarry was left in the middle of a day's work, and since then the roof has
// come down in places, the damp has got in, and mana has soaked through from the lines that parted overhead.
//
// Only the ground the quarry lies in is laid here. The rest is laid as somebody digs toward it (ground.ts).
import { mulberry, hash2 } from "./core/rng";
import { blocksIn } from "./core/blocks";
import { makeGround } from "./ground";
import { TS, T } from "./content/tiles";
import { propDef } from "./content/props";
import { HF, HW } from "./content/halls";
import { LODES, vein, type LodeId } from "./content/geology";
import { LEVELS, UNDER2_ID, underHalls } from "./content/levels";
import { PIT, WAY } from "./content/quarry";
import { CLUSTER, PARTED } from "./works";
import { vnoise } from "./surface";
import type { AreaData, DecalDef, LightDef, LooseItem, PropDef } from "./map";

export const DEEP_SEED = 20260;
type At = readonly [number, number];

/** The quarry's ground, for its zone (the halls' tiles). */
export const QUARRY_RECT = { x: 2, y: -31, w: 76, h: 55 } as const;

/** Where the roof has come down across the workings: every one can be broken up with a pick (sim/rubble.ts). The halls' tiles. */
export const QUARRY_FALLS: readonly At[] = [
  // the great cut: the pillar that was robbed, and what it held up
  [40, -5], [41, -5], [40, -4], [41, -4], [42, -4], [40, -3], [41, -3], [42, -3], [43, -3], [40, -2], [41, -2], [42, -2], [39, -1], [40, -1], [41, -1],
  // the west drift, shut
  [26, 16], [27, 16], [26, 17], [27, 17], [26, 18],
  // the cave the quarrymen broke into, and shut again themselves
  [21, -10], [22, -10], [21, -9], [22, -9], [21, -8], [22, -8],
  // the long drift, short of its end
  [53, -23], [54, -23], [53, -22], [54, -22], [55, -22], [53, -21], [54, -21],
  // the shaft floor, a corner
  [30, 20], [30, 19], [31, 20],
];

/** Pillars of rock left standing to hold the roof of the great cut: x, y, w, h. */
const PILLARS = [[28, -12, 4, 4], [36, -12, 4, 4], [44, -12, 4, 4], [28, -4, 4, 4], [36, -4, 2, 3], [44, -4, 4, 4], [28, 3, 3, 3], [45, 3, 3, 3]] as const;

export function buildDeep(): AreaData {
  const { w: W, h: H } = LEVELS[UNDER2_ID], n = W * H, O = underHalls(0, 0);
  const grid = new Uint8Array(n), style = new Uint8Array(n), tvar = new Uint8Array(n);
  const props: PropDef[] = [], decals: DecalDef[] = [], lights: LightDef[] = [], loose: LooseItem[] = [], drips: { x: number; y: number }[] = [];
  const g = { w: W, h: H, grid, tvar }, I = (x: number, y: number) => y * W + x;

  // ---------------------------------------------------------------- the ground itself
  const Q = { x: O.x + QUARRY_RECT.x, y: O.y + QUARRY_RECT.y, w: QUARRY_RECT.w, h: QUARRY_RECT.h };
  // (the strewn veins stop short of the workings: what is there was put there, so that each part of the quarry has a face
  // worth walking to)
  const ground = makeGround({ w: W, h: H, grid, style, tvar }, { seed: DEEP_SEED, bare: Q, hollows: { keep: { x: Q.x - 14, y: Q.y - 14, w: Q.w + 28, h: Q.h + 28 } } });
  for (const b of blocksIn(ground, Q.x - 2, Q.y - 2, Q.x + Q.w + 2, Q.y + Q.h + 2)) { const got = ground.lay(b); props.push(...got.props); lights.push(...got.lights); }
  /** The halls' tiles from here on. */
  const J = (x: number, y: number) => I(x + O.x, y + O.y), G = (x: number, y: number) => grid[J(x, y)];
  const cut = new Set<number>();
  const open = (x: number, y: number, s: number) => { const i = J(x, y); grid[i] = T.FLOOR; style[i] = s; tvar[i] = 0; cut.add(i); };
  const rock = (x: number, y: number, s: number = HW.CUT) => { const i = J(x, y); grid[i] = T.WALL; style[i] = s; cut.delete(i); };
  const rect = (x: number, y: number, w: number, h: number, s: number = HF.HEWN) => { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) open(i, j, s); };
  /** Ground nobody squared off: an oval with a ragged edge. */
  const cave = (cx: number, cy: number, rx: number, ry: number, s: number = HF.DUG) => {
    for (let y = Math.floor(cy - ry * 1.4); y <= cy + ry * 1.4; y++) for (let x = Math.floor(cx - rx * 1.4); x <= cx + rx * 1.4; x++) {
      if (Math.hypot((x - cx) / rx, (y - cy) / ry) < 0.72 + 0.56 * vnoise(x + 900, y + 900, 3, 711)) open(x, y, s);
    }
  };

  // ---------------------------------------------------------------- the quarry's workings
  // the foot of the shaft, straight under its head, and the road blocks were dragged along to it
  rect(30, 12, 12, 10); for (const [x, y] of [[30, 12], [41, 12], [41, 13], [30, 21], [31, 21], [41, 21], [40, 21]]) rock(x, y);
  rect(34, 9, 4, 3);
  // the great cut: one floor the size of a hall, its roof held up on pillars of the rock itself
  rect(24, -16, 27, 25);
  for (const [x, y, w, h] of PILLARS) for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) rock(i, j);
  // (its faces, as the last day's work left them: benches part cut away)
  for (const [x, y, w, h] of [[24, -16, 3, 2], [24, -14, 1, 2], [31, -16, 5, 1], [43, -16, 8, 1], [50, -13, 1, 4], [24, 6, 3, 3], [27, 8, 2, 1], [48, 7, 3, 2], [24, -2, 1, 5], [39, 8, 5, 1]] as const)
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) rock(i, j);
  // the west drift, driven for good stone until the walls began to shine: under the reserve
  rect(25, 16, 5, 3); cave(16, 11, 9, 6.4); rect(22, 15, 4, 3, HF.DUG);
  // the wet drift: they cut into water, under the garden, and gave it up
  rect(51, 2, 4, 3); cave(62, 10, 8.6, 6.6); rect(54, 3, 3, 4, HF.DUG);
  // the iron gallery: narrow, crooked, after the seam and nothing else
  rect(51, -8, 5, 3); rect(55, -12, 3, 6); rect(58, -12, 6, 3); rect(61, -9, 2, 4); rect(55, -14, 2, 2);
  // the long drift out to the north-east, after amethyst. It stops at the face they were cutting on the last day
  rect(47, -21, 3, 6); rect(47, -23, 13, 3); rect(57, -27, 3, 4); rect(59, -28, 4, 3);
  // the cave behind the great cut's west face. It was here before anybody
  rect(20, -10, 4, 3, HF.DUG); cave(13, -14, 8.4, 6.2); cave(7, -8, 4.2, 3.6);
  // the way out of the shaft floor to the west drift, and a siding for the sledges
  rect(28, 16, 3, 3); rect(42, 15, 3, 3);

  // ---- all of it is one place: a pocket the ragged edges cut off from the rest is rock again
  {
    const seen = new Set([J(35, 19)]), q = [J(35, 19)];
    for (let i = q.pop(); i !== undefined; i = q.pop()) for (const j of [i - 1, i + 1, i - W, i + W]) if (cut.has(j) && !seen.has(j)) { seen.add(j); q.push(j); }
    for (const i of [...cut]) if (!seen.has(i)) { grid[i] = T.WALL; style[i] = HW.ROCK; cut.delete(i); }
  }
  // ---- water stands in the wet drift
  for (let y = 5; y <= 15; y++) for (let x = 54; x <= 70; x++) if (cut.has(J(x, y)) && Math.hypot((x - 63) / 5.2, (y - 10.6) / 3.1) < 0.7 + 0.5 * vnoise(x + 40, y + 40, 3, 713)) { const i = J(x, y); grid[i] = T.WATER; cut.delete(i); }

  // ---- worked faces round what was quarried; the rest is rock as it lay
  for (const i of cut) for (const d of [-1, 1, -W, W, -W - 1, -W + 1, W - 1, W + 1]) if (grid[i + d] === T.WALL && style[i] === HF.HEWN) style[i + d] = HW.CUT;
  for (const [x, y] of QUARRY_FALLS) { const i = J(x, y); if (grid[i] !== T.FLOOR) throw new Error(`a fall in the quarry at ${x},${y} is not on open floor`); grid[i] = T.RUBBLE; }

  // ---------------------------------------------------------------- what is in its walls
  {
    const rng = mulberry(DEEP_SEED ^ 0x51), V = (lode: LodeId, x: number, y: number, n: number) => vein(g, lode, x + O.x, y + O.y, n, rng);
    // iron: the gallery's own seam, along both sides of it, and a thread of it in the great cut
    for (const [x, y, k] of [[53, -9, 8], [57, -13, 9], [54, -5, 7], [60, -8, 6], [64, -11, 9], [63, -7, 7], [60, -13, 6], [54, -14, 5], [38, -17, 6], [51, -3, 7], [23, 1, 5], [33, -17, 4]] as const) V("iron", x, y, k);
    // common stones, in the faces of the cut and in the long drift
    for (const [lode, x, y, k] of [["quartz", 29, -17, 3], ["garnet", 51, -11, 3], ["agate", 23, -5, 3], ["quartz", 46, -19, 3], ["amethyst", 53, -24, 3], ["agate", 60, -24, 3], ["garnet", 33, 11, 2], ["quartz", 42, 19, 3]] as const) V(lode, x, y, k);
    // the cave: pockets all round it, and the best of them at the back
    for (const [lode, x, y, k] of [
      ["amethyst", 8, -20, 6], ["amethyst", 13, -21, 5], ["quartz", 18, -19, 5], ["quartz", 21, -15, 4], ["agate", 4, -16, 4], ["garnet", 3, -11, 4], ["agate", 11, -7, 4],
      ["garnet", 17, -8, 3], ["sapphire", 2, -7, 2], ["emerald", 6, -4, 2], ["quartz", 11, -5, 3], ["diamond", 5, -17, 1],
    ] as const) V(lode, x, y, k);
    // mana has soaked down out of the reserve, and out of every line that parted: it sets where it stops
    for (let k = 0; k < 26; k++) { const a = (k / 26) * Math.PI * 2, r = 1.02 + 0.2 * rng(); V("mana", Math.round(16 + Math.cos(a) * 9.4 * r), Math.round(11 + Math.sin(a) * 6.8 * r), 2); }
    // and what the long drift was driven for, in the face at its end
    V("amethyst", 63, -27, 4);
    for (const [x, y] of PARTED) { const i = J(x, y); if (grid[i] === T.WALL) tvar[i] = LODES.mana.tv; }
  }

  // ---------------------------------------------------------------- what is standing in it
  const ids = new Set<string>();
  const wx = (hx: number) => Math.round((hx + O.x) * TS), wy = (hy: number) => Math.round((hy + O.y) * TS);
  const place = (id: string, kind: string, x: number, y: number, o: Partial<PropDef> = {}) => {
    if (ids.has(id)) throw new Error(`two things in the quarry are called "${id}"`);
    ids.add(id);
    const p: PropDef = { v: 0, ...o, id, kind, x, y };
    props.push(p);
    const L = propDef(kind).light;
    if (L && (L.when === "always" || p.lit)) lights.push({ x: x + L.dx, y: y + L.dy, rad: L.rad, col: L.col, int: L.int, flick: L.flick, owner: id });
  };
  // (the works' own shorthand: the middle of a tile, its foot on the tile's south edge)
  const P = (kind: string, tx: number, ty: number, o: Partial<PropDef> = {}) => place(`q.${kind}@${tx},${ty}`, kind, wx(tx) + 8, wy(ty) + 16, o);
  const D = (kind: string, tx: number, ty: number, v = 0, w?: number, h?: number) => decals.push({ kind, x: wx(tx), y: wy(ty), v, w, h });
  const DD = (kind: string, at: readonly (readonly [number, number, number?])[]) => { for (const [x, y, v] of at) D(kind, x, y, v ?? 0); };
  const L = (id: string, item: LooseItem["item"], tx: number, ty: number, n: number) => loose.push({ id: `q.${id}`, item, x: wx(tx) + 8, y: wy(ty) + 11, n });
  const DAMP = 0, ALGAE = 2, RUST = 3, DUST = 4, WORN = 6;

  // ---- the foot of the shaft. The ladder is where it always was; the rope came down when it rotted through, on the
  // sledge that stood waiting to be loaded. The blocks beside it were cut, squared and counted, and never went up.
  place(PIT.ladder, "quarryladder", wx(0) + PIT.at.x, wy(0) + PIT.at.y);
  P("blocksledge", 38.6, 15.2, { v: 0 }); P("stonestack", 39.6, 17.4); P("stonestack", 39.6, 18.6); P("stonestack", 32.2, 13.1); P("cart", 32.2, 15.4);
  P("toolboard", 31, 11); P("quarrytally", 39, 11); P("torch", 33, 11, { startHp: 0.4 }); P("torch", 38, 11);
  P("crate", 40.2, 13.6, { v: 1 }); P("barrel", 40, 19.8, { v: 1 }); P("bench", 35.4, 20.6);
  P("pitprop", 34, 11.2); P("pitprop", 37, 11.2, { v: 1 });
  D("h_ruts", 35.4, 8.2, 0, 21, 72); D("h_ruts", 36.6, 14.6, 0, 60, 15); D("h_chain", 37.6, 16.2, 0); D("h_straw", 37.0, 15.6, 0);
  D("h_grime", 35.6, 15.0, DUST, 150, 90); D("h_grime", 32.6, 18.4, DUST, 60, 50); D("h_rubble", 31.2, 19.8, 0, 50, 40);
  DD("stones", [[33.6, 14.2, 1], [38.2, 19.4, 2], [36.0, 19.0, 0], [40.0, 15.4, 3]]); DD("h_page", [[36.6, 20.4, 1], [34.1, 20.2, 2]]);
  // the siding
  P("blocksledge", 43.4, 16.6, { v: 1 }); D("h_ruts", 42.4, 15.6, 0, 50, 15);

  // ---- the great cut. Blocks part cut out of the floor, wedges still in the lines; a road worn down the middle of it.
  D("h_ruts", 34.4, -8.4, 0, 21, 150); D("h_ruts", 34.4, 1.2, 0, 21, 100);
  for (const [x, y, v] of [[26, -10.5, 0], [33.5, -14.4, 1], [41.5, -13.2, 0], [49.2, -6.4, 1], [26.2, 1.2, 1], [41.6, 2.4, 0], [49, 1, 0], [33, 6.4, 1]] as const) P("cutblock", x, y, { v });
  for (const [x, y] of [[32.6, -7.4], [47.6, -14.2], [27, 5], [43.4, 6.6]] as const) P("stonestack", x, y);
  for (const [x, y] of [[25.2, -7], [40.6, -7.2], [48.6, -8.6], [42.6, 0.4], [26.2, -13], [39.2, 1.6], [32.4, 1.4], [46.6, 0.6]] as const) P("rock", x, y, { v: Math.floor(hash2(x * 10, y * 10, 5) * 3) });
  for (const [x, y] of [[49.4, -3.4], [33.4, -15.2], [25.4, -1.6]] as const) P("ironore", x, y);
  for (const [x, y, v] of [[24.6, -8, 0], [50, -9.4, 0], [47.4, -16.2, 1], [50.2, 2.2, 0], [50.2, 4.4, 1]] as const) P("pitprop", x, y, { v });
  P("cart", 33.6, -5.2, { v: 1 }); P("scaffold", 45.6, -13.6); P("barrel", 49, -10.6, { v: 1 }); P("crate", 25.4, 3.8, { v: 1 });
  P("bedroll", 25.2, 4.9); P("campfire", 27.2, 6.6); P("seatlog", 28.8, 7.4);
  D("h_rubble", 41.0, -2.8, 0, 110, 90); D("h_rubble", 38.6, -2.2, 1, 50, 40); D("h_beam", 43.2, -1.4, 1, 48, 6); D("h_beam", 40.2, -6.0, 2, 40, 6);
  D("bones", 42.9, -1.0, 1); D("bones", 27.6, -6.8, 0);
  // (kept to the aisles: a stain does not climb a pillar)
  for (const [x, y, v, w, h] of [[34, -6.4, DUST, 150, 46], [40, -14.6, DUST, 170, 34], [48, -6.2, DUST, 70, 44], [31, 1.4, DUST, 130, 40], [41, 5.4, DUST, 90, 60], [34.2, -1.6, WORN, 40, 110], [49.8, -2.4, RUST, 34, 70], [26, -5, DAMP, 50, 110]] as const) D("h_grime", x, y, v, w, h);
  DD("stones", [[29, -7, 0], [35.5, -11, 1], [42, -10, 2], [48, -5.6, 3], [33.2, 3.4, 1], [43, 5.2, 0], [26, 0, 2], [37, 6.4, 3]]);
  DD("crack", [[34.4, -13.8], [41.6, -8.6, 1], [27, -14, 2], [49, 5.8, 3], [37.6, 3.6, 1]]);
  D("puddle", 47.4, 1.6, 1, 44, 20); D("puddle", 26.4, -6.4, 0, 40, 18);
  L("stone.1", "stone", 33, -9, 4); L("cut_stone.1", "cut_stone", 38, 6, 2); L("stone.2", "stone", 42, -7, 3);

  // ---- the west drift. They stopped when the walls began to shine, and left a sledge; the crystals have grown over it.
  // What drips from a crystal of the reserve sets on the floor straight under it: these stand where those stand.
  for (const [x, y, left] of CLUSTER) if (left < 0.36) P("crystalspur", x, y, { v: left < 0.2 ? 0 : 1 });
  for (const [x, y, v] of [[9.4, 9, 1], [23.4, 9.6, 1], [11, 15, 0], [21.6, 14.6, 1], [9.6, 13, 1]] as const) if (G(Math.floor(x), Math.floor(y)) === T.FLOOR) P("crystalspur", x, y, { v });
  P("blocksledge", 23.2, 16, { v: 2 }); P("pitprop", 25, 15.4, { v: 1 });
  D("h_grime", 16, 11, ALGAE, 200, 120); D("h_rubble", 26.8, 17, 1, 60, 46); DD("h_shards", [[15.4, 13.4, 4], [18.6, 9.2, 4], [12.4, 11.6, 4], [20.8, 12.4, 4]]);
  lights.push({ x: wx(17), y: wy(10), rad: 170, col: [0.62, 0.45, 1], int: 0.42, flick: 0.03 });

  // ---- the wet drift: the garden's water has found its way down, and the garden with it
  for (const [x, y, v] of [[56, 6.4, 0], [69, 8, 1], [57, 13.6, 1], [68, 14, 0], [61, 5, 0]] as const) if (G(Math.floor(x), Math.floor(y)) === T.FLOOR) P("bigcap", x, y, { v });
  for (const [x, y] of [[55, 8], [59, 5], [66, 6], [58, 14], [64, 15], [69, 11], [56, 11]] as const) if (G(x, y) === T.FLOOR) P("mushrooms", x, y);
  P("bucket", 54.4, 4.6); P("pitprop", 53, 1.4); D("h_grime", 58, 7, ALGAE, 90, 60); D("h_grime", 66, 13, DAMP, 90, 70); D("h_grime", 52.6, 3.2, DAMP, 60, 40);
  D("puddle", 55.6, 4.8, 0, 44, 18); D("puddle", 57.2, 12.2, 1, 40, 20); DD("rootfall", [[60.2, 3.1, 0]]); DD("h_sprout", [[57.4, 8.4], [67, 7.2, 1], [65.4, 14.4]]);

  // ---- the iron gallery
  for (const [x, y] of [[56, -7.4], [62, -10], [61.6, -6.1]] as const) P("ironore", x, y);
  P("pitprop", 52, -8.6); P("pitprop", 57.3, -9, { v: 1 }); P("pitprop", 60, -12.6); P("cart", 53.2, -6.4); P("rock", 56, -12.6, { v: 1 }); P("rockpile", 62.6, -11.4, { v: 1 });
  D("h_ruts", 51.4, -7.2, 0, 60, 15); D("h_grime", 57, -10, RUST, 90, 70); D("h_grime", 62, -7.6, RUST, 40, 60); DD("stones", [[55.4, -10.2, 1], [60.2, -10.6, 2]]);
  L("ore.1", "iron_ore", 58, -10, 3);

  // ---- the long drift: a dead end, with the last day's cutting still at its face
  for (const [x, y, v] of [[47, -17.6, 0], [51, -23.6, 0], [57, -23.6, 1], [59.4, -28.4, 0]] as const) P("pitprop", x, y, { v });
  P("rock", 50.6, -21.4); P("cart", 58.6, -24.6, { v: 1 });
  P("stonestack", 60.6, -26.2); D("h_rubble", 54.2, -22, 0, 60, 50); D("h_grime", 61, -27, DAMP, 60, 50); DD("stones", [[59.6, -27.4, 1], [61.8, -26.6, 2]]);

  // ---- the cave. Two of them went in after the stones and the roof shut behind them. It is all still there.
  D("bones", 9.6, -10.6, 0); D("bones", 6.4, -7.4, 1); P("pitprop", 19.4, -10.4, { v: 1 }); P("bucket", 7.4, -8.6); P("bedroll", 11, -9.8);
  for (const [x, y] of [[13, -13], [16, -17], [6, -14.6], [18.4, -12.4]] as const) if (G(Math.floor(x), Math.floor(y)) === T.FLOOR) P("rock", x, y, { v: 1 });
  for (const [x, y] of [[10, -18], [17, -10], [5, -10]] as const) if (G(x, y) === T.FLOOR) P("mushrooms", x, y);
  D("h_rubble", 22, -8.8, 0, 50, 50); D("puddle", 12.4, -15.4, 0, 60, 26); D("h_grime", 12, -14, DAMP, 160, 110); DD("h_page", [[8.2, -9.4, 0]]);
  L("amethyst.1", "amethyst", 8, -10, 2); L("garnet.1", "garnet", 7, -8, 1);

  // ---- what time leaves over all of it: grit by the falls, webs in the corners, splits
  {
    const r = mulberry(DEEP_SEED ^ 0x3a91);
    for (const i of [...cut].sort((a, b) => a - b)) {
      if (grid[i] !== T.FLOOR) continue;
      const bx = (i % W) * TS, by = Math.floor(i / W) * TS, k = r(), at = (kind: string, x: number, y: number, v: number) => decals.push({ kind, x: Math.round(x), y: Math.round(y), v });
      if ([i - 1, i + 1, i - W, i + W].some((j) => grid[j] === T.RUBBLE)) for (let j = 0; j < 2; j++) at("debris", bx + r() * 10, by + r() * 10, Math.floor(r() * 4));
      if (k < 0.02) at("crack", bx + 2 + r() * 8, by + 2 + r() * 6, Math.floor(r() * 4));
      else if (k < 0.1) at("debris", bx + r() * 10, by + r() * 10, Math.floor(r() * 4));
      if (style[i] === HF.HEWN && grid[i - W] === T.WALL) { if (grid[i - 1] === T.WALL && r() < 0.6) at("cobweb", bx, by, 0); if (grid[i + 1] === T.WALL && r() < 0.6) at("cobweb", bx, by, 1); }
    }
  }
  for (const [x, y] of [[35, 14], [26, -9], [46, 2], [57, 7], [66, 12], [12, -15], [18, 8], [49, -22], [60, -10], [60, -26]] as const) drips.push({ x: wx(x) + 6, y: wy(y) + 9 });

  const start = { x: wx(0) + PIT.at.x, y: wy(0) + PIT.at.y + 22 }, q = QUARRY_RECT;
  return {
    id: UNDER2_ID, w: W, h: H, grid, plan: grid, style, tvar, ground, rooms: [], props, decals, lights, loose, drips, exits: [], start,
    // (the paving and the cut of the stone are counted from the quarry's own corner, as the halls' are from theirs)
    artAt: { x: O.x, y: O.y },
    portals: [WAY.pitUp],
    zones: [{
      id: "quarry", name: "THE OLD QUARRY", label: "THE OLD QUARRY", kind: "wild", wake: "bubble", ids: "q.",
      x: q.x + O.x, y: q.y + O.y, w: q.w, h: q.h, ox: wx(0), oy: wy(0), anchor: { x: start.x, y: start.y },
    }],
  };
}
