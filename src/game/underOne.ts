// Underground floor 1 everywhere but at the halls (docs/world/levels.md): solid rock as wide as the land, on the dungeon's
// own floor, so that a ladder from the surface always comes out one floor down, whether or not there is any dungeon there.
// Pure; no DOM.
//
// The halls are a map of their own (map.ts) set in it. Where they lie this level is never entered: content/levels.ts leads
// there instead, and the rock round them does not give (sim/mining.ts). Nothing here is laid until somebody digs (ground.ts).
import { LEVELS, UNDER1_ID } from "./content/levels";
import { TS } from "./content/tiles";
import { makeGround } from "./ground";
import type { AreaData } from "./map";

export const UNDER1_SEED = 10260;

export function buildUnderOne(): AreaData {
  const { w, h } = LEVELS[UNDER1_ID], halls = LEVELS.dungeon, n = w * h;
  const grid = new Uint8Array(n), style = new Uint8Array(n), tvar = new Uint8Array(n);
  return {
    id: UNDER1_ID, w, h, grid, plan: grid, style, tvar, rooms: [], props: [], decals: [], lights: [], loose: [], drips: [], exits: [], portals: [],
    // (nobody begins here: it is rock)
    start: { x: Math.floor(w / 2) * TS + 8, y: Math.floor(h / 2) * TS + 8 },
    ground: makeGround({ w, h, grid, style, tvar }, { seed: UNDER1_SEED, bare: { x: halls.x, y: halls.y, w: halls.w, h: halls.h } }),
  };
}
