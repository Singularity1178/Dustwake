// Prop sprites: the PROP_ART registry (kind -> draw function) and the cached
// lookup the renderer and the build menu use. The draw functions live with the
// rest of their family: art/propsSurface.ts (the wilds above) and
// art/propsDungeon.ts (the halls below). Presentation only.
import { makeSprite, Sprite, Pen, Rng } from "../util";
import { spriteCache, type PropArt } from "./common";
import { SURFACE_PROP_ART } from "./propsSurface";
import { DUNGEON_PROP_ART } from "./propsDungeon";
import { TOWN_PROP_ART } from "./propsTown";
import { FOLK_PROP_ART } from "./propsFolk";
import { GOBLIN_PROP_ART } from "./propsGoblin";
import { WAY_PROP_ART } from "./propsWay";
import { VILLAGE_ART } from "./propsVillage";
import { HOME_ART } from "./homeFittings";
import { propDef } from "../content/props";
import type { Side } from "../content/facing";
import { turnedSprite } from "./propsTurned";
import { wallSprite } from "./wallSprite";
export type { PropArt } from "./common";

/** `dir`: which way it is turned (content/facing.ts). */
export function propSprite(kind: string, v: number, alt: boolean, dir?: Side): Sprite | null {
  kind = propDef(kind).art ?? kind;
  const key = `${kind}|${v}|${alt}${dir ? `|${dir}` : ""}`;
  const c = spriteCache.get(key);
  if (c) return c;
  const s = (dir && turnedSprite(kind, v, alt, dir)) || makeProp(kind, v, alt);
  if (s) spriteCache.set(key, s);
  return s;
}

/** Prop sprite registry: kind -> draw function. Adding a prop kind = adding an entry (surface kinds first, then dungeon, then the town). */
export const PROP_ART: Record<string, PropArt> = {
  // (a wall is cut from the ground's own bake, by its style: art/wallSprite.ts)
  stonewall: (v) => wallSprite(v),
  ...SURFACE_PROP_ART, ...DUNGEON_PROP_ART, ...TOWN_PROP_ART, ...FOLK_PROP_ART, ...GOBLIN_PROP_ART, ...WAY_PROP_ART, ...VILLAGE_ART, ...HOME_ART };

function makeProp(kind: string, v: number, alt: boolean): Sprite | null {
  const seed = kind.length * 101 + v * 13 + (alt ? 7 : 0);
  const M = (w: number, h: number, fn: (p: Pen, r: Rng) => void, ay = h) => makeSprite(w, h, Math.floor(w / 2), ay, seed, fn);
  const art = PROP_ART[kind];
  return art ? art(v, alt, M) : null;
}
