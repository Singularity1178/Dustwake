// Sample the game's animation tracks at 60 Hz. No separate poses for the sheet.
import { mkdirSync, writeFileSync } from "node:fs";
import { initNpcAnim, npcPose, stepNpcAnim, type NpcSpeech } from "../../src/game/npcAnim";
import { drawGuardian } from "../../src/game/npcArt";
import { sheet, type Cell } from "./workerSnapshot";
import { png } from "./uiSnapshot";

export function sheets(dir: string) {
  const a = initNpcAnim(false);
  let t = 0;
  const sample = (frames: number[], on: boolean, speech?: NpcSpeech) => {
    let elapsed = 0;
    return frames.map((frame): Cell => {
      while (elapsed < frame) {
        stepNpcAnim(a, 1 / 60, on, speech);
        elapsed++; t += 1 / 60;
      }
      const pose = npcPose("down", t, a);
      return (p, x, y) => drawGuardian(p, x, y, pose);
    });
  };

  a.wakeT = 0;
  const wake = sample([0, 6, 19, 36, 44, 52, 61, 84], true);
  const answer = [
    ...sample([15, 42], true, { dx: -10, voice: 1 }),
    ...sample([18, 45], true, { dx: -10, voice: 0, gesture: "bow" }),
    ...sample([40, 55], true, { dx: 10, voice: 0, gesture: "listen" }),
    ...sample([10, 35], true),
  ];
  const repair = sample([7, 14, 24], true, { dx: -10, voice: 0, gesture: "mend" });
  a.mendT = 0;
  repair.push(...sample([4, 12, 33, 68, 94], true, { dx: -10, voice: 0 }));
  const offer = [
    ...sample([9, 16, 22, 27, 40], true, { dx: 0, voice: 0, gesture: "offer" }),
    ...sample([5, 18, 40], true),
  ];
  const farewell = sample([12, 24, 66], true, { dx: 0, voice: 0, gesture: "salute" });
  a.sleepT = 0;
  farewell.push(...sample([18, 32, 44, 52, 76], false));
  const poses = sheet([wake, answer, repair, offer, farewell], 46, 51, 23, 47);
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${dir}/guardian.png`, png(poses, 4));
}
