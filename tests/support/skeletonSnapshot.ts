// Developer tool (not a test): rasterises the skeletons into a PNG sheet through the real art, albedo and emissive
// composited the way the engine lights them (no browser): standing in each view, the eight-frame walk from the side
// and from the front, and a swing from raising the hand to the recovery.
//   node scripts/skeletonPreview.mjs [dir]          -> .preview/skeleton/sheet.png
// For the skeleton in the dungeon as the player meets it: node scripts/dungeonPreview.mjs name=@30,26,4,dim
import { cell, save } from "./workerPreview";
import type { RCanvas } from "./uiSnapshot";
import { drawSkeleton, type SkeletonPose } from "../../src/game/skeletonArt";

const W = 40, H = 38, FY = 32;
const pose = (o: Partial<SkeletonPose>): SkeletonPose => ({ view: "side", flip: false, frame: -1, sway: 0, swing: -1, ...o });
const one = (o: Partial<SkeletonPose>): RCanvas => cell((p) => drawSkeleton(p, W / 2, FY, pose(o)), W, H, FY);

export function run(dir: string) {
  const rows: RCanvas[][] = [
    [one({ view: "front" }), one({ view: "front", sway: 1 }), one({ view: "back" }), one({}), one({ sway: 1 }), one({ flip: true })],
    Array.from({ length: 8 }, (_, i) => one({ frame: i })),
    Array.from({ length: 8 }, (_, i) => one({ frame: i, view: "front" })),
    [0, 2, 4, 5, 6, 8, 10, 11].map((swing) => one({ swing, frame: 3 })),
    [0, 3, 5, 6, 8, 11].map((swing) => one({ swing, view: "front", frame: 2 })),
  ];
  save(dir, "sheet", rows, 5);
  console.log(`${dir}/sheet.png`);
}
