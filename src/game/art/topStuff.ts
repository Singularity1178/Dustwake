// Tops laid in the wall's own material, seen from above, for the walls whose face the plain coping (halls/walls.ts) or
// the oak plate (rooms.ts: cutPix) did not match. The edges are shaded here too, so a top still reads as a top.
// Presentation only, a pure function of the map px.
import { hash2 } from "../util";
import { type C3, add, cobbles, course, mix, mod, vn } from "./halls/noise";
import type { Rim } from "./wallTop";

export type TopStuff = "stonebrick" | "firebrick" | "fieldstone" | "wetstone" | "rocks" | "boards" | "daub";

/** Small blocks laid along the run of the wall, 4 px a course. */
function bricks(along: number, across: number, long: number, base: C3, joint: C3, spread: number): C3 {
  const s = course(along, across, 4, long, long >> 1, 911);
  if (s.v === 3 || s.u === s.w - 1) return joint;
  return add(base, (hash2(s.id, 2, 912) - 0.5) * spread + (s.v === 0 ? 9 : 0) + (s.u === 0 ? 5 : 0));
}
/** Stones of no particular shape bedded together, each lit from the north-west. */
function stones(wx: number, wy: number, size: number, base: C3, joint: C3, spread: number): C3 {
  const k = cobbles(wx, wy, size, 913);
  if (k.d2 - k.d1 < 1.1) return joint;
  return add(base, (hash2(k.id, 1, 914) - 0.5) * spread - (k.dx + k.dy) * 3);
}

/** `d`: px in from the nearest edge. `upright`: the run here goes north-south. */
function paint(stuff: TopStuff, wx: number, wy: number, d: number, upright: boolean): C3 {
  const along = upright ? wy : wx, across = upright ? wx : wy;
  switch (stuff) {
    case "stonebrick": return bricks(along, across, 8, [112, 101, 94], [42, 36, 35], 28);
    case "firebrick": return bricks(along, across, 7, [126, 82, 63], [48, 36, 32], 32);
    case "fieldstone": return stones(wx, wy, 6, [180, 172, 152], [108, 99, 85], 30);
    case "wetstone": {
      const c = stones(wx, wy, 6, [97, 94, 97], [32, 30, 33], 28);
      return vn(wx, wy, 7, 915) > 0.68 ? mix(c, [46, 72, 48], 0.6) : c;
    }
    case "rocks": {
      const c = stones(wx, wy, 8, [96, 101, 93], [30, 34, 29], 30);
      return vn(wx, wy, 6, 916) > 0.57 && hash2(wx, wy, 917) < 0.75 ? add([66, 92, 48], (hash2(wx, wy, 918) - 0.5) * 30) : c;
    }
    case "boards": {
      // the sawn ends of the upright boards, in step with the face's own (houses/street.ts)
      const u = mod(along, 6), k = Math.floor(along / 6);
      if (u === 5) return [48, 33, 22];
      const ring = (u === 1 || u === 3) && d > 1 && d < 6 ? -22 : 0;
      return add([154, 116, 76], (hash2(k, 3, 551) - 0.5) * 30 + ring + (u === 0 ? 10 : 0));
    }
    case "daub": {
      // clay and straw, with the heads of the woven stakes standing in it
      const u = mod(along, 8);
      if (d >= 3 && d <= 4 && (u === 3 || u === 4)) return d === 3 ? [132, 98, 62] : [82, 58, 38];
      const c = add([174, 152, 113], (vn(wx, wy, 5, 919) - 0.5) * 34);
      return hash2(upright ? wx : wx >> 1, upright ? wy >> 1 : wy, 920) < 0.09 ? add(c, 30) : c;
    }
  }
}

/** A pixel of such a top. `d` is the depth in from the edge that the caller shades by (less than its own `q.d` on a thin wall). */
export function stuffTopPix(stuff: TopStuff, wx: number, wy: number, d: number, q: Rim): C3 {
  const { side } = q, lit = side === "u" || side === "l";
  const shade = d === 0 ? (lit ? 20 : -8) : d === 1 ? (lit ? 10 : 2) : d === 2 ? 0 : -7;
  return add(paint(stuff, wx, wy, d, side === "l" || side === "r"), shade + (hash2(wx, wy, 9) - 0.5) * 7);
}
