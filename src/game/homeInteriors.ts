// The rooms behind people's own front doors, as area definitions: one per home (content/homes.ts says which houses those
// are). Pure, deterministic builders (no DOM, no rng). Nothing is placed by hand here, unlike the shops
// (townInteriors.ts): a room is laid out from the building's own row and from who lives in it, so a new cottage is a row
// in content/town.ts or content/villages.ts and a tenant in the census, and there is a furnished room behind its door.
//
// The inside answers to the outside:
//   - the walls are what the house is built of, the floor what its sort is laid with;
//   - the fire is at the end the chimney is, and a house with no chimney cooks on a pan of charcoal;
//   - the way out is where the front door is, and daylight falls in where its front windows are;
//   - light runes burn where they burn on its front; candles and tallow everywhere else;
//   - there is a bed for everyone who lives there (`bed.<i>`), a place at the table for each and one to spare, and a
//     corner given over to whatever they do for a living.
//
// Everything is written with the fire at the right hand end and the beds at the left; `flip` mirrors the lot. Columns and
// rows are the floor's, tile-centred as `Q` in townInteriors.ts: a prop at row r stands with its foot on r's bottom edge.
//
// `spots` are where its people go (sim/homes.ts): most stand beside the thing they use, and a bed or a chair has a place
// `on` it that they take once they are there. tests/homes.test.ts builds every home and holds it to all of this.
import { hash01 } from "./content/daycycle";
import { HOMES, pegsOf, type Home } from "./content/homes";
import { propDef } from "./content/props";
import { T, TS, WS } from "./content/tiles";
import type { AreaData, PropDef, Spot } from "./map";
import { INTERIOR_H, INTERIOR_W, roomShell } from "./townInteriors";

interface Size { w: number; h: number; /** Columns of the sleeping end. */ sleep: number; /** Is it walled off? */ walled: boolean }

function sizeOf(h: Home): Size {
  const b = h.building, two = h.people.length > 1;
  switch (h.kind) {
    case "cottage": return { w: Math.min(10, Math.max(8, b.w + 4)), h: 7, sleep: 3, walled: false };
    case "house": return { w: Math.max(11, b.w * 2), h: 8, sleep: two || b.w > 5 ? 4 : 3, walled: true };
    case "townhouse": return { w: b.w * 2 + 1, h: 9, sleep: 5, walled: true };
    case "barracks": return { w: 18, h: 9, sleep: 9, walled: true };
    case "barn": return { w: 17, h: 9, sleep: 4, walled: true };
  }
}

/** The bed people sleep in, by where they live and what they do (art/homeFittings.ts: homebed). */
function bedOf(h: Home, i: number): number {
  if (h.kind === "barracks" || h.trade === "watch") return 4;
  switch (h.zone) {
    case "bracken": return 5;
    case "dale": return 6;
    case "marshend": return 7;
  }
  if (h.building.light === "none") return 1;
  return h.trade === "labourer" || h.trade === "apprentice" ? 1 + (i & 1) : h.kind === "cottage" ? 0 : 2 + ((hash01(h.id, 40 + i) * 2) | 0);
}

type Facing = Spot["facing"];

export function buildHome(h: Home): AreaData {
  const b = h.building, { w: W, h: H, sleep: S, walled } = sizeOf(h), roll = (salt: number) => hash01(h.id, salt);
  const kind = b.door!.kind ?? "plain", doorRel = (b.door!.col + (kind === "hauler" ? 1 : 0.5)) / b.w, doorW = kind === "plain" ? 1 : 2;
  // the chimney says which end the fire is; without one, the living end is the end the door is
  const flip = b.chimney !== undefined ? (b.chimney + 0.5) / b.w < 0.5 : doorRel < 0.5;
  const m0 = walled ? S + 1 : S, m1 = W - 1, barn = h.kind === "barn";
  /** The last column people live in: past it, a barn is all work. */
  const l1 = barn ? m0 + 6 : m1;
  const lo = flip ? W - 1 - m1 : m0, hi = flip ? W - 1 - m0 : m1;
  const door = Math.min(hi - doorW, Math.max(lo + 1, Math.round(doorRel * W - doorW / 2)));
  const { k, rx, ry, mid, dy, room } = roomShell({ zone: h.zone, building: b, w: W, h: H, floor: h.floor, wall: h.wall, door, doorW, label: h.label });

  // ---- placing things, mirrored or not
  const X = (c: number) => (flip ? W - 1 - c : c);
  const turn = (f: Facing): Facing => (!flip ? f : f === "left" ? "right" : f === "right" ? "left" : f);
  const Q = (what: string, c: number, r: number, o: Partial<PropDef> = {}) => room.Q(what, X(c), r, o);
  /** A decal `w` x `h2` px whose left edge is at column edge `c`. */
  const D = (what: string, c: number, r: number, w: number, h2: number, v = 0) => room.D(what, flip ? W - c - w / TS : c, r, v, w, h2);
  /** A decal that is given by its middle. */
  const spill = (what: string, c: number, r: number, w: number, h2 = w / 2, v = 0) => room.D(what, X(c) + 0.5, r, v, w, h2);
  const px = (c: number, r: number) => ({ x: Math.round((rx + X(c)) * TS + 8), y: Math.round((ry + r) * TS + 16) });
  /** Can someone stand at a point: clear of the walls and of everything placed so far? */
  const clear = (x: number, y: number) => {
    for (const [i, j] of [[-5, -5], [4.9, -5], [-5, -0.1], [4.9, -0.1]]) if (k.grid[Math.floor((y + j) / TS) * INTERIOR_W + Math.floor((x + i) / TS)] !== T.FLOOR) return false;
    return !k.props.some((p) => { const q = propDef(p.kind).box; return q && x + 5 > p.x - q[0] / 2 && x - 5 < p.x + q[0] / 2 && y > p.y - q[1] && y - 5 < p.y; });
  };
  const place = (id: string, what: Spot["kind"], c: number, r: number, facing: Facing, on?: { x: number; y: number }) => {
    const at = px(c, r);
    if (!clear(at.x, at.y)) return false;
    k.spot(id, what, at.x, at.y, turn(facing));
    if (on) k.spots[k.spots.length - 1].on = on;
    return true;
  };
  /** The first of these places somebody can stand at. */
  const placeAt = (id: string, what: Spot["kind"], facing: Facing, ...tries: [number, number][]) => tries.some(([c, r]) => place(id, what, c, r, facing));

  // ---- a wall between the beds and the kitchen, with a way through it opposite the table
  if (walled) for (let r = -2; r < H; r++) if (r < 3 || r > 4) k.set(rx + X(S), ry + r, T.WALL, h.wall);

  // ---------------------------------------------------------------- where they sleep
  const lit = (what: string) => (h.rich ? "homerune" : what), lamp = lit("homelamp");
  const bed = (i: number, c: number, r: number, side: 1 | -1) => {
    const p = Q("homebed", c, r, { v: bedOf(h, i) });
    beds.push({ i, c: c + side * 1.2, r: r - 0.15, on: { x: p.x, y: p.y - 3 } });
  };
  /** (their places are set once the room is furnished, so that each is known to be clear) */
  const beds: { i: number; c: number; r: number; on: { x: number; y: number } }[] = [];
  const n = h.people.length;
  if (h.kind === "barracks") {
    h.people.forEach((_, i) => {
      const c = 0.1 + i * 1.5;
      bed(i, c, 7.2, 1); Q("footlocker", c, 7.98);
      // (they stand shoulder to shoulder: got into from the head, not from the side)
      Object.assign(beds[i], { c, r: 5.45 });
    });
    cell();
    Q(lamp, 6.3, -1);
    D("rushmat", 0.6, 4.05, 116, 12);
    Q("washstand", 7.9, 0.1); placeAt("wash", "chore", "up", [7.9, 0.85]);
  } else if (n > 1 && h.kind === "townhouse" && h.archetypes[0] === h.archetypes[1]) {
    // a couple, in the one big bed
    const p = Q("doublebed", 1.3, 1.2, { v: roll(1) < 0.5 ? 0 : 1 });
    beds.push({ i: 0, c: -0.12, r: 1.1, on: { x: p.x + (flip ? 7 : -7), y: p.y - 4 } }, { i: 1, c: 2.72, r: 1.1, on: { x: p.x + (flip ? -7 : 7), y: p.y - 4 } });
    Q("nightstand", 2.75, -0.3); Q("wardrobe", 3.78, 0.05, { v: 2 }); Q("mirror", 2.75, -1.05);
    D("rug", 0.6, 2.7, 58, 26, 3); Q("trunk", 1.3, 2.1, { v: 2 });
  } else {
    bed(0, 0.1, 0.95, 1);
    if (n > 1) bed(1, S - 1.1, 0.95, -1);
    // (the more so if there is only the one bed: somewhere to put clothes, and room for them)
    const two = n > 1, mid2 = two ? (S - 1) / 2 : 1.35;
    Q("nightstand", mid2, -0.32);
    if (walled && !two && S > 3) Q("wardrobe", S - 1.2, 0.05, { v: h.rich ? 2 : roll(2) < 0.5 ? 1 : 0 });
    if (walled) {
      Q("tradepegs", two ? 0.72 : 0.7, -1, { v: pegsOf(h) });
      if (two) room.window(X(S - 1.25), h.wall === WS.STONE || h.wall === WS.RUBBLE ? 1 : 0);
    } else if (h.trade === "elder") Q("keepshelf", 1.7, -1);
    else Q("tradepegs", 1.66, -1, { v: pegsOf(h) });
    Q("trunk", 0.12, 1.78, { v: (roll(3) * 4) | 0 });
    if (two) Q("trunk", S - 1.12, 1.78, { v: (roll(4) * 4) | 0 });
    if (h.zone === "dale") D("fleecerug", 1.25, 2.1, 30, 17); else if (h.zone === "marshend") D("rushmat", 1.3, 2.2, 32, 16); else D(h.rich ? "rug" : "ragrug", 1.25, 2.2, 32, 18, (roll(5) * 4) | 0);
  }
  if (h.kind !== "barracks") {
    // a basin against the outside wall, below the beds
    const r = walled ? H - 3.4 : 3.5;
    Q("washstand", 0.08, r); placeAt("wash", "chore", "up", [0.12, r + 0.62], [0.9, r + 0.62]);
    placeAt("press", "chore", "left", [1.35, 1.95], [1.5, 2.2]);
  }

  // ---------------------------------------------------------------- the kitchen
  const oven = h.trade === "baker", brick = h.zone === "westwake" && h.wall !== WS.STONE, chimney = b.chimney !== undefined;
  /** The fire's middle column, and how far left it reaches (tiles). */
  let fc: number, left: number, cookR: number;
  if (oven) {
    fc = l1 - 2.1; left = fc - 1; cookR = 1.45;
    Q("chimneybreast", fc, -1.25, { v: 1 }); Q("bakeoven", fc, 0.75, { lit: true });
  } else if (chimney) {
    fc = l1 - 2; left = fc - 0.95; cookR = 1.12;
    Q("chimneybreast", fc, -1.25, { v: brick ? 1 : 0 }); Q("homehearth", fc, 0.55, { v: brick ? 1 : 0, lit: true });
    if (l1 === m1) Q("logbasket", l1 + 0.02, -0.15);
  } else {
    fc = l1 - 1.2; left = fc - 0.45; cookR = 1.4;
    Q("firepan", fc, 0.85, { lit: true }); spill("scorch", fc, 1.2, 20);
    Q(lamp, fc, -1);
  }
  place("cook", "work", fc - 0.3, cookR, "up");
  // along the wall from the beds to the fire: plates, then somewhere to chop under a window
  const board = h.trade === "eeler" || h.trade === "nets" ? 1 : h.trade === "mutton" ? 2 : h.trade === "apiarist" ? 3 : 0;
  let c = m0 + 0.62, larder = c;
  const room4 = (w: number) => c - 0.55 + w <= left;
  if (h.kind === "barracks") {
    Q("shoprack", c + 0.2, 0.25); Q("dutyboard", c + 2.45, -1); Q("armordisplay", c + 3, 0.2, { v: 1 });
    larder = c + 1.6; c = left;
  } else {
    if (h.rich) { Q("homedesk", c + 0.05, 0.2); place("seat.desk", "seat", c + 1.05, 1.32, "up", { x: px(c, 1).x, y: px(c, 1.18).y - 1 }); Q("homechair", c, 1.18, { v: 5 }); c += 2.15; larder = c; }
    if (room4(4.3) || h.rich) { Q("dresser", c, 0.05, { v: h.rich ? 1 : 0 }); larder = c; c += 2.25; }
    if (room4(2.1)) { room.window(X(c), h.wall === WS.STONE || h.wall === WS.RUBBLE ? 1 : 0); Q("worktop", c, 0.1, { v: board }); larder = c; c += 2.2; }
    if (room4(2.1) && walled) { Q("goodshelf", c, -1); c += 2.2; }
    else if (room4(0.8)) Q("broom", c - 0.35, -0.2);
  }
  placeAt("larder", "browse", "up", [larder, 1], [larder + 0.4, 1.1], [larder - 0.4, 1.1]);

  // ---------------------------------------------------------------- the table, and who sits at it
  const chairs = h.rich ? 4 : 0, tr = h.kind === "barracks" ? 5 : H - 3.55, tc = barn ? m0 + 2.7 : (m0 + m1) / 2 - (h.kind === "cottage" ? 0.35 : 0.1);
  const seat = (id: string, sc: number, sr: number, facing: Facing, standC: number, standR: number) => {
    const at = px(sc, sr), dir = { down: 0, up: 1, right: 2, left: 3 }[turn(facing)];
    k.P("homechair", at.x, at.y, { v: dir + chairs });
    seats.push({ id, c: sc + standC, r: sr + standR, facing, on: { x: at.x, y: at.y + (facing === "up" ? -1 : 1) } });
  };
  const seats: { id: string; c: number; r: number; facing: Facing; on: { x: number; y: number } }[] = [];
  if (h.kind === "barracks") {
    Q("longtable", tc, tr); Q("bench", tc, tr - 0.72); Q("bench", tc, tr + 0.72);
    for (const [i, dc] of [-1, 0, 1].entries()) {
      const up = px(tc + dc, tr - 0.72), dn = px(tc + dc, tr + 0.72);
      seats.push({ id: `table.${i * 2}`, c: tc + dc, r: tr - 1.2, facing: "down", on: { x: up.x, y: up.y + 1 } }, { id: `table.${i * 2 + 1}`, c: tc + dc, r: tr + 1.25, facing: "up", on: { x: dn.x, y: dn.y - 1 } });
    }
  } else {
    if (h.rich) D("rug", tc - 1.75, tr - 0.75, 72, 42, (roll(6) * 3) | 0);
    Q("hometable", tc, tr, { v: h.rich ? 1 : roll(7) < 0.5 ? 0 : 2 });
    seat("table.0", tc - 1.4, tr - 0.2, "right", -0.72, 0.05); seat("table.1", tc + 1.4, tr - 0.2, "left", 0.72, 0.05);
    if (n > 1) seat("table.2", tc, tr - 0.72, "down", 0, -0.5);
  }
  // a chair pulled up to the fire: a rocker for those with time to rock
  const rocks = h.archetypes.some((a) => a === "elder" || a === "resident" || a === "wool" || a === "apiarist") || h.rich;
  const fireC = chimney || oven ? l1 - 0.1 : l1 - 0.05, fireR = oven ? 2.9 : 2.45;
  if (h.kind !== "barracks") {
    if (rocks) {
      const at = px(fireC, fireR);
      k.P("rocker", at.x, at.y, { v: (flip ? 1 : 0) + (roll(8) < 0.5 ? 2 : 0) });
      seats.push({ id: "fire", c: fireC - 0.1, r: fireR + 0.6, facing: "left", on: { x: at.x, y: at.y + 1 } });
    } else seat("fire", fireC, fireR, "left", 0, 0.58);
    if (h.rich) D("rug", fc - 1.1, 1.75, 50, 22, 2); else if (h.zone === "dale") D("fleecerug", fc - 0.9, 1.7, 38, 20); else D("ragrug", fc - 1, 1.75, 44, 22, (roll(9) * 4) | 0);
    if (h.trade === "elder" || (h.trade === "resident" && roll(10) < 0.4)) Q("cat", fc + 0.15, 1.95, { v: (roll(11) * 4) | 0 });
  }

  // ---------------------------------------------------------------- the corner that is work, away from the door
  const dc = flip ? W - 1 - (door + (doorW - 1) / 2) : door + (doorW - 1) / 2, right = barn || dc <= (m0 + m1) / 2 || !walled;
  const near = right ? m1 : m0, into = right ? -1 : 1, foot = H - 1;
  /** Something `i` columns in from the corner. */
  const W_ = (what: string, i: number, r = foot, o: Partial<PropDef> = {}) => Q(what, near + into * i, r, o);
  const work = (i: number, r: number, facing: Facing, id = "trade.0") => placeAt(id, "work", facing === "left" || facing === "right" ? (right ? facing : facing === "left" ? "right" : "left") : facing, [near + into * i, r], [near + into * (i + 0.4), r - 0.2], [near + into * (i + 0.8), r]);
  if (barn) bay();
  else switch (h.trade) {
    case "coaler": W_("charsacks", 0.45); W_("coalbin", 2.05); spill("stain", near + into * 1.4, H - 0.6, 56, 24, 2); work(0.7, foot - 0.95, "down"); break;
    case "apiarist": W_("honeybench", 0.4); W_("skep", 1.95, foot - 0.05); work(0.5, foot - 0.95, "down"); break;
    case "shepherd": W_("lambpen", 0.6); spill("straw", near + into * 1.8, H - 0.8, 40, 20); work(0.6, foot - 1.1, "down"); break;
    case "wool": W_("clip", 0.25); W_("clip", 1.75); work(0.8, foot - 1.05, "down"); break;
    case "spinner": W_("clip", 0.25); W_("spinwheel", 1.9, foot - 0.1); work(1.7, foot - 0.85, "down"); break;
    case "dyer": W_("dyevat", 0.3, foot, { v: 1 }); W_("clip", 1.95); spill("stain", near + into * 0.8, H - 0.6, 44, 20, 1); work(0.4, foot - 1, "down"); break;
    case "mutton": W_("barrel", -0.05); W_("worktop", 1.5, foot, { v: 2 }); work(1.4, foot - 0.95, "down"); break;
    case "eeler": W_("eelpot", 0.2); W_("barrel", 1.35); work(0.7, foot - 0.95, "down"); break;
    case "nets": W_("eelpot", 0.2); W_("eelpot", 1.55); work(0.8, foot - 0.95, "down"); break;
    case "reed": W_("reedshock", 0); W_("reedshock", 1.05); spill("straw", near + into * 1.6, H - 0.7, 44, 20); work(0.5, foot - 0.95, "down"); break;
    case "baker": W_("doughtrough", 0.62, foot - 0.2); W_("sack", 2.1); W_("sack", 2.7, foot - 0.12); work(0.6, foot - 1.15, "down"); Q("breadrack", m0 + 0.3, 5.7); break;
    case "cooper": W_("shavehorse", 0.6); W_("barrel", 2.1); work(0.5, foot - 0.95, "down"); break;
    case "labourer": W_("crate", 0); W_("sack", 0.95); W_("bucket", 1.6); work(0.4, foot - 1, "down"); break;
    case "apprentice": W_("townanvil", 0.1); W_("crate", 1.25, foot, { v: 1 }); work(0.1, foot - 0.85, "down"); break;
    case "watch": if (h.kind !== "barracks") { W_("armordisplay", -0.1, foot, { v: 1 }); W_("crate", 0.95); work(0.4, foot - 0.95, "down"); } else { W_("barrel", 0); W_("barrel", 0.9); place("trade.0", "work", m0 + 1, 1.05, "up"); } break;
    case "resident": W_("planter", 0.05, foot, { v: (roll(12) * 4) | 0 }); W_("trunk", 1.3, foot, { v: 1 }); work(0.5, foot - 0.95, "down"); break;
    case "elder": W_("planter", 0.05, foot, { v: (roll(12) * 4) | 0 }); W_("sack", 1.1); work(0.4, foot - 0.95, "down"); break;
  }
  // water, and what there was no other place for, in the corner across from it
  const far = right ? (walled ? m0 : 0) : m1, out = right ? 1 : -1;
  if (!oven && !h.rich && h.kind !== "barracks") { Q("barrel", far + out * 0, foot); if (Math.abs(far + out * 0.9 - dc) > 1.2) Q("sack", far + out * 0.9, foot); }
  // (books keep better in the bedchamber, away from the pot)
  if (h.rich) { Q("homebooks", 2.2, foot, { v: (roll(13) * 5) | 0 }); Q("planter", 0.6, foot, { v: (roll(14) * 4) | 0 }); }

  /**
   * The cell, in the corner by the beds (sim/justice.ts): under the window, behind a run of bars with a door in it. The
   * door stands open while there is nobody to keep in. `cell.in`: where a prisoner is put; `cell.guard`: whoever minds it.
   */
  function cell() {
    const foot2 = 3.2;
    room.window(X(1.9), 1);
    D("rushmat", 0.15, 0.75, 34, 16); spill("straw", 3.1, 1.6, 40, 20);
    Q("cellcot", 0.5, 0.7); Q("slopbucket", 4.1, 0.05);
    for (const c of [0, 1, 3.15, 4.15]) Q("cellbars", c, foot2);
    Q("celldoor", 2.075, foot2, { open: true });
    Q("cellrail", 4.78, foot2);
    place("cell.in", "idle", 2.4, 1.5, "down");
    place("cell.guard", "idle", 6.2, 3.1, "left");
  }

  /** The working end of a barn. */
  function bay() {
    const c0 = l1 + 1.3;
    Q(lamp, c0 + 0.9, -1); Q(lamp, m1 - 0.6, -1); spill("straw", c0 + 1, 3.4, 60, 34); spill("straw", c0 + 2, 6.6, 70, 34, 1);
    if (h.trade === "coaler") {
      Q("cordwood", c0 + 0.6, 0.3); Q("cordwood", c0 + 2.8, 0.3); Q("cordwood", c0 + 0.6, 1.6); Q("sawbuck", c0 + 1.2, 4.3); Q("charsacks", m1 - 0.5, 4.1); Q("charsacks", m1 - 0.5, foot); Q("coalbin", m1 - 2.2, foot);
      spill("stain", m1 - 1, 7, 70, 40, 2); place("trade.0", "work", c0 + 1.2, 3.4, "down"); place("trade.1", "work", m1 - 0.8, 5.2, "up");
    } else if (h.trade === "wool") {
      room.window(X(c0 + 1.2)); Q("loom", c0 + 1.2, 0.4); Q("clothrack", m1 - 0.5, 0.2); Q("clip", c0 + 0.6, 4.4); Q("clip", c0 + 2.1, 4.4); Q("clip", m1 - 0.2, 4.4); Q("clip", m1 - 0.2, foot); Q("clip", m1 - 1.7, foot);
      place("trade.0", "work", c0 + 1.2, 1.5, "up"); place("trade.1", "work", c0 + 1.3, 3.4, "down");
    } else if (h.trade === "reed") {
      for (const [i, r] of [[0, 0.3], [1.05, 0.3], [2.1, 0.3], [3.15, 0.3], [0.5, 1.4], [1.6, 1.4]]) Q("reedshock", c0 + i, r);
      Q("reedshock", m1, foot); Q("reedshock", m1 - 1.05, foot); Q("trunk", c0 + 1.6, 4.4); place("trade.0", "work", c0 + 1.1, 2.4, "up"); place("trade.1", "work", m1 - 1.3, foot - 1.1, "down");
    } else {
      // a byre: hay, a trough, and whoever is poorly
      Q("haybale", c0 + 0.1, 0.4); Q("haybale", c0 + 1.2, 0.4, { v: 1 }); Q("haybale", m1, 0.4); Q("lambpen", c0 + 1.4, 4.3); Q("trough", m1 - 0.4, 4.2); Q("haybale", m1, foot); Q("haybale", m1 - 1.15, foot, { v: 1 });
      place("trade.0", "work", c0 + 1.4, 3.2, "down"); place("trade.1", "work", c0 + 0.9, 1.4, "up");
    }
  }

  // ---------------------------------------------------------------- where everyone stands
  for (const q of seats) place(`seat.${q.id}`, "seat", q.c, q.r, q.facing, q.on) || placeSeat(q);
  /** (a chair hemmed in on its own side is got into from whichever side there is) */
  function placeSeat(q: (typeof seats)[number]) {
    const at = { c: flip ? W - 1 - ((q.on.x - 8) / TS - rx) : (q.on.x - 8) / TS - rx, r: (q.on.y - 16) / TS - ry };
    for (const [i, j] of [[0, 0.7], [0, -0.7], [0.8, 0], [-0.8, 0], [0.7, 0.7], [-0.7, 0.7]]) if (place(`seat.${q.id}`, "seat", at.c + i, at.r + j, q.facing, q.on)) return true;
    return false;
  }
  for (const q of beds) if (!place(`bed.${q.i}`, "bed", q.c, q.r, "down", q.on)) for (const [i, j] of [[0, 0.5], [0, 0.9], [0.3, 0.5], [-0.3, 0.5]]) if (place(`bed.${q.i}`, "bed", q.c + i, q.r + j, "down", q.on)) break;
  placeAt("warm", "idle", "up", [fc + 0.75, cookR + 0.05], [fc - 1, cookR + 0.2]);
  placeAt("pegs", "idle", "up", ...(walled && h.kind !== "barracks" ? [[n > 1 ? 1.5 : 1.35, 0.95], [1.5, 1.4]] : h.kind === "barracks" ? [[m0 + 3.1, 1.2]] : [[2.35, 0.35], [2.4, 1]]) as [number, number][]);
  placeAt("window", "idle", "up", [c - 2.2 + 0.7, 1.05], [m0 + 0.5, 1.2]);
  let brooms = 0;
  for (const [i, j] of [[tc - 1.9, foot - 0.5], [tc + 1.9, foot - 0.6], [dc, foot - 0.4], [tc, foot - 0.1], [1.6, H - 2.6], [2, foot], [m1 - 2.4, 3.2]]) if (brooms < 4 && place(`sweep.${brooms}`, "wander", i, j, brooms & 1 ? "left" : "right")) brooms++;

  // daylight through the front windows, on the floor inside the street wall
  for (const col of b.win ?? []) k.lights.push({ x: (rx + ((col + 0.5) / b.w) * W) * TS, y: (ry + H) * TS - 6, rad: 48, col: [0.5, 0.6, 0.95], int: 0.2, flick: 0, sky: true });

  return {
    id: h.id, w: INTERIOR_W, h: INTERIOR_H, grid: k.grid, plan: k.grid.slice(), style: k.style, tvar: k.tvar,
    rooms: [{ num: 1, name: "ROOM", x: rx, y: ry, w: W, h: H }],
    props: k.props, decals: k.decals, lights: k.lights, loose: k.loose, drips: [], exits: [],
    // (`tended`: its lamps and its fire are kept by whoever is in: content/daycycle.ts, sim/homes.ts)
    start: { x: mid, y: dy * TS - 3 }, interior: true, tended: true, ambient: h.rich ? [0.27, 0.3, 0.38] : [0.27, 0.23, 0.22],
    portals: k.portals, spots: k.spots,
  };
}

/** Area registry rows (world/areas.ts): a home's area id -> builder. */
export const HOME_BUILDERS: Record<string, () => AreaData> = Object.fromEntries(Object.values(HOMES).map((h) => [h.id, () => buildHome(h)]));
