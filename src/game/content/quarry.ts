// The two ways between the old quarry and the world that came with the place (data): the pit in the quarry's head, in the
// halls, and the hole in the north country where the quarry's last chamber fell in. Pure; no builder is imported here, so
// all three levels' builders can read it. (The third way is any ladder somebody builds: sim/shafts.ts.)
//
// Each way is one place said once, in the halls' tiles, and set down on both levels it joins through content/levels.ts:
// nothing here can come up anywhere but straight above where it went down. docs/world/quarry.md.
import { OVERWORLD_ID } from "./places";
import { UNDER2_ID, pxOn, underHalls } from "./levels";
import type { Portal } from "../map";

/** The shaft: its pit in the halls (works.ts puts it there), and the ladder under it. `at`: both, in the dungeon's px. */
export const PIT = { at: { x: 576, y: 288 }, prop: "w.quarrypit@35.5,17", ladder: "q.quarryladder" } as const;
/** What is left of the pit's hoist and ladder when the game begins: broken, and to be mended (content/durability.ts). */
export const PIT_LEFT = 0.1;
/** The chamber that fell in: its middle (the halls' tiles), the hole over it, and the slope of earth under it. */
export const SINK = { x: 68, y: -28, prop: "sinkhole", foot: "q.sinkslope" } as const;

const pit = pxOn("dungeon", UNDER2_ID, PIT.at.x, PIT.at.y);
const deepSink = underHalls(SINK.x, SINK.y);
/** The foot of the hole, in world px: the same number on the surface and in the deep, which share their origin. */
export const SINK_PX = { x: deepSink.x * 16 + 8, y: deepSink.y * 16 + 16 } as const;

/** Climbed from the south, on every level: a strip in front of the thing, to be walked north into. */
const front = (x: number, y: number, w: number) => ({ x: x - w / 2, y, w, h: 13, dir: "up" as const, arrive: { x, y: y + 9 } });
const both = [{ area: "dungeon", prop: PIT.prop }, { area: UNDER2_ID, prop: PIT.ladder }] as const;

export const WAY = {
  pitDown: { id: "pit", ...front(PIT.at.x, PIT.at.y, 30), to: { area: UNDER2_ID, portal: "pit" }, needs: both, label: "THE QUARRY HEAD" },
  pitUp: { id: "pit", ...front(pit.x, pit.y, 30), to: { area: "dungeon", portal: "pit" }, needs: both, label: "THE OLD QUARRY, UNDERGROUND FLOOR 2" },
  sinkDown: { id: "sinkhole", ...front(SINK_PX.x, SINK_PX.y, 34), to: { area: UNDER2_ID, portal: "sinkhole" }, label: "THE OLD WOODS, UNDER OPEN SKY" },
  sinkUp: { id: "sinkhole", ...front(SINK_PX.x, SINK_PX.y, 34), to: { area: OVERWORLD_ID, portal: "sinkhole" }, label: "THE OLD QUARRY, UNDERGROUND FLOOR 2" },
} satisfies Record<string, Portal>;
