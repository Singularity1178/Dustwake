// Which sprite a mana part shows (art/propsSanctum.ts), from the network it is part of (sim/mana.ts): a line turns and
// joins by its neighbours and shows what runs along it, and the crystals of the reserve stand taller the deeper they are
// in the clump. So a line or a crystal that is built finds its own shape, and none of it is saved. Presentation only.
import { isManaLine, isStore } from "../content/mana";
import { isBroken } from "../content/durability";
import { RECIPES } from "../content/build";
import { TS } from "../content/tiles";
import { propTile } from "../sim/build";
import { WAYS, joinsLine, manaWorks } from "../sim/mana";
import type { Area, PropInst } from "../world/area";

/** How fast what is in a line runs: steps of its sprite a second (four to a bead). */
const RUN = 5;

/** The `v` a mana part is drawn with at time `t`, or null for anything else. */
export function manaLook(area: Area, p: PropInst, t: number): number | null {
  if (isManaLine(p.kind)) {
    const l = manaWorks(area).lines.get(p.id);
    if (!l) return 0;
    if (isBroken(p)) return l.ways | (l.flow << 4);
    // (a piece under a fall passes nothing, but it is whole: what comes up to it still shows, running in under the stone)
    if (!l.live && !l.flow) return l.ways;
    const out = l.live ? l.flow : l.ways & ~l.flow, strong = l.live ? l.net?.strong : l.seepStrong;
    // (the art runs its beads north and west: the ways that run otherwise are turned about)
    const about = ((out ^ 0b1001) & l.ways);
    return l.ways | 16 | ((Math.floor(t * RUN) & 3) << 5) | (about << 7) | (strong ? 2048 : 0);
  }
  if (isStore(p.kind)) {
    const c = manaWorks(area).parts.get(p.id);
    return c ? (c.near >= 7 ? 4 : c.near >= 5 ? 2 : 0) + (c.side > 0 ? 1 : 0) : 0;
  }
  return null;
}

/**
 * The `v` the plan of a line is drawn with on this tile: the way it will run there, joined to what is beside it, plans
 * for more of it included. Undefined (alone on its tile, or no line at all): as the recipe has it.
 */
export function planLook(area: Area, recipe: string, tx: number, ty: number): number | undefined {
  if (!isManaLine(RECIPES[recipe]?.prop ?? "")) return undefined;
  let ways = 0;
  for (const w of WAYS) {
    const x = tx + w.dx, y = ty + w.dy;
    for (const p of area.propsIn(x * TS, y * TS, (x + 1) * TS, (y + 1) * TS + 1)) {
      const t = propTile(p);
      if (t.tx === x && t.ty === y && joinsLine(p.recipe && RECIPES[p.recipe] ? RECIPES[p.recipe].prop : p.kind)) ways |= w.bit;
    }
  }
  return ways || undefined;
}
