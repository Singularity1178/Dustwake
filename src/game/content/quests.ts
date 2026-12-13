// Quests (data). PLACEHOLDER content for the golem menu's QUESTS tab (ui/questLog.ts): there is no quest system in the
// sim yet, so nothing here is tracked, saved or paid out. Requirements are read live where the world already knows the
// answer (items carried, a world flag); the rest are words only.
//
// Text is written in capitals like the rest of the content (the interface cases it).
import { FLAGS } from "./flags";
import type { ItemId } from "./items";

export interface QuestNeed {
  text: string;
  /** Met by carrying `n` of `item` (the live count is shown). */
  item?: ItemId;
  n?: number;
  /** Met once this world flag is set. */
  flag?: string;
}
export interface QuestReward { text: string; item?: ItemId; n?: number }
export interface QuestDef {
  id: string;
  name: string;
  /** Who asks. */
  giver: string;
  desc: string[];
  needs: QuestNeed[];
  rewards: QuestReward[];
  /** On the list as already taken on. */
  accepted?: boolean;
  /** Completed once this world flag is set. */
  doneWhen?: string;
}

export const QUESTS: readonly QuestDef[] = [
  {
    id: "second_arm", name: "A SECOND ARM", giver: "YOURSELF", accepted: true, doneWhen: FLAGS.golemArm,
    desc: ["YOUR LEFT ARM IS A BROKEN STUB.", "SOMEWHERE IN THE RUINS THERE", "MUST BE IRON THAT WOULD FIT."],
    needs: [{ text: "FIND THE IRON ARM", flag: FLAGS.golemArm }],
    rewards: [{ text: "LEFT ARM SLOT" }, { text: "A BIGGER PACK" }],
  },
  {
    id: "flicker", name: "THE FLICKERING EYE", giver: "YOURSELF", accepted: true, doneWhen: FLAGS.golemEye,
    desc: ["YOUR SIGHT GUTTERS. THE ONE WHO", "GUARDS THE TREASURY MAY KNOW", "HOW TO MEND IT."],
    needs: [{ text: "HAVE YOUR EYE MENDED", flag: FLAGS.golemEye }],
    rewards: [{ text: "SIGHT AND ZOOM" }],
  },
  {
    id: "builder", name: "A ROOF OF YOUR OWN", giver: "YOURSELF", doneWhen: FLAGS.knowBuild,
    desc: ["SOMEONE ONCE KNEW HOW TO RAISE", "WALLS. A BOOK MAY HAVE KEPT IT."],
    needs: [{ text: "LEARN TO BUILD", flag: FLAGS.knowBuild }],
    rewards: [{ text: "BUILDING PLANS" }],
  },
  {
    id: "forge_ore", name: "ORE FOR THE FORGE", giver: "THE SMITH", accepted: true,
    desc: ["THE FORGE IS COLD FOR WANT OF", "ORE. BRING SOME DOWN FROM THE", "ROCKS."],
    needs: [{ text: "BRING IRON ORE", item: "iron_ore", n: 6 }],
    rewards: [{ text: "INGOTS X2", item: "iron_ingot", n: 2 }],
  },
  {
    id: "timber", name: "TIMBER FOR WESTWAKE", giver: "CONTRACT BOARD",
    desc: ["THE TOWN IS PATCHING ITS ROOFS", "BEFORE THE COLD. TIMBER AND", "PLANKS ARE WANTED."],
    needs: [{ text: "BRING WOOD", item: "wood", n: 10 }, { text: "BRING PLANKS", item: "planks", n: 4 }],
    rewards: [{ text: "COINS X3", item: "coin", n: 3 }],
  },
  {
    id: "gel", name: "SLIME TROUBLE", giver: "CONTRACT BOARD",
    desc: ["SLIMES ARE FOULING THE FOREST", "PATH. BRING THEIR GEL AS PROOF."],
    needs: [{ text: "COLLECT SLIME GEL", item: "slime_gel", n: 5 }],
    rewards: [{ text: "GLOW RUNE", item: "rune_glow", n: 1 }],
  },
  {
    id: "rats", name: "A CELLAR OF RATS", giver: "CONTRACT BOARD",
    desc: ["SOMETHING SCRATCHES UNDER THE", "FLOORBOARDS. A HEAVY FOOT WOULD", "SETTLE IT."],
    needs: [{ text: "CLEAR THE CELLAR" }],
    rewards: [{ text: "COIN", item: "coin", n: 1 }],
  },
  {
    id: "wolves", name: "WOLF BOUNTY", giver: "CONTRACT BOARD",
    desc: ["WOLVES HAVE TAKEN TO THE ROAD", "AFTER DARK. TRAVELLERS WANT IT", "SAFE AGAIN."],
    needs: [{ text: "DRIVE OFF THE PACK" }, { text: "REPORT BACK TO THE BOARD" }],
    rewards: [{ text: "COINS X5", item: "coin", n: 5 }],
  },
  {
    id: "keep", name: "THE SUNKEN KEEP", giver: "CONTRACT BOARD",
    desc: ["ONE SHEET HAS YELLOWED UNCLAIMED:", "SURVEY THE SUNKEN KEEP."],
    needs: [{ text: "FIND THE KEEP" }, { text: "SURVEY IT AND RETURN" }],
    rewards: [{ text: "RUBY CORE", item: "ruby_core", n: 1 }],
  },
];
