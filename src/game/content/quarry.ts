// The way between the old quarry and the halls that came with the place (data): the pit in the quarry's head. Pure; no
// builder is imported here, so both levels' builders can read it. (Any other way is a ladder somebody builds: sim/shafts.ts.)
//
// It is one place said once, in the halls' tiles, and set down on both levels it joins through content/levels.ts:
// nothing here can come up anywhere but straight above where it went down. docs/world/quarry.md.
import { UNDER2_ID } from "./levels";
import { DUNGEON_AT } from "./geography";
import { TS } from "./tiles";
import type { Portal } from "../map";

/** The shaft: its pit in the halls (works.ts puts it there), and the ladder under it. `at`: both, in px of the dungeon's drawing. */
export const PIT = { at: { x: 576, y: 288 }, prop: "w.quarrypit@35.5,17", ladder: "q.quarryladder" } as const;
/** What is left of the pit's hoist and ladder when the game begins: broken, and to be mended (content/durability.ts). */
export const PIT_LEFT = 0.1;

const pit = { x: PIT.at.x + DUNGEON_AT.x * TS, y: PIT.at.y + DUNGEON_AT.y * TS };
/** Climbed from the south, on every level: a strip in front of the thing, to be walked north into. */
const front = (x: number, y: number, w: number) => ({ x: x - w / 2, y, w, h: 13, dir: "up" as const, arrive: { x, y: y + 9 } });
const both = [{ area: "dungeon", prop: PIT.prop }, { area: UNDER2_ID, prop: PIT.ladder }] as const;

/** `pitDown` is in the drawing's px, like all the works; `pitUp` in the world's. */
export const WAY = {
  pitDown: { id: "pit", ...front(PIT.at.x, PIT.at.y, 30), to: { area: UNDER2_ID, portal: "pit" }, needs: both, label: "THE QUARRY HEAD" },
  pitUp: { id: "pit", ...front(pit.x, pit.y, 30), to: { area: "dungeon", portal: "pit" }, needs: both, label: "THE OLD QUARRY, UNDERGROUND FLOOR 2" },
} satisfies Record<string, Portal>;
