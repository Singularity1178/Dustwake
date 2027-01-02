// What golem vision marks things with (data). Pure; no DOM, no World. What a thing is marked with is worked out by
// sim/analysis.ts (visionTargets); how the marks look is view/vision.ts.
//
// A thing is marked for what it lets the golem DO with it, not for what it is, and one thing can have several marks at
// once: a crafting bench opens a menu and holds a plan, and shows both. Somebody is marked for how they stand towards the
// golem instead. Every mark has a colour AND a shape of its own, so none of them needs the colour to be told.
import { RULES } from "./interactions";
import type { ItemTag } from "./items";

/**
 * What can be done with a thing:
 * - `relic` it matters to the story or to the golem's own body: runes, cores, parts, documents
 * - `menu`  using it opens a screen: a bench, a chest, a board, a body to go through
 * - `plan`  it can be analyzed (and, from its AnalysisState, whether it has been)
 * - `lore`  using it only has the golem say something about it
 * - `use`   anything else that can be used or picked up
 */
export type VisionTrait = "relic" | "menu" | "plan" | "lore" | "use";
/** In the order they are shown. The first is the one a thing goes by where there is only room for one. */
export const TRAITS: readonly VisionTrait[] = ["relic", "menu", "plan", "lore", "use"];
/** How an NPC stands towards the golem now (sim/regard.ts). */
export type Regard = "friendly" | "neutral" | "hostile";
/** Everything that has a colour of its own. `creature`: an animal or the like, which has no opinion to show. */
export type VisionMark = VisionTrait | Regard | "creature";

/** The colours (settings, Overlay colours, recolours them: ui/settings.ts). */
export const VISION_MARKS: Record<VisionMark, { color: string }> = {
  relic: { color: "#ffc650" }, menu: { color: "#5fdcea" }, plan: { color: "#c5a0ff" }, lore: { color: "#f2e2b8" }, use: { color: "#9fb9c2" },
  friendly: { color: "#7be58a" }, neutral: { color: "#e6ebee" }, hostile: { color: "#ff6252" }, creature: { color: "#dfa468" },
};
export const VISION_MARK_IDS = Object.keys(VISION_MARKS) as VisionMark[];

/** Items that make whatever they lie on, or are, a `relic`. */
export const RELIC_TAGS: readonly ItemTag[] = ["rune", "part", "document", "relic", "power"];

/** Effects that put a screen up. */
const MENU_OPS: ReadonlySet<string> = new Set(["useStation", "openCharger", "useStorage", "manageActor", "lootBody", "readBoard"]);
/** Does using something by this row of RULES (content/interactions.ts) open a screen? */
export const opensMenu = (rule: string): boolean => !!RULES[rule]?.some((r) => r.task.effect && MENU_OPS.has(r.task.effect.op));

export const SCAN_DURATION = 0.9;
/**
 * Effects that take the golem's attention elsewhere (a conversation, a rune jump,
 * a work/storage/management screen). Starting a task with one of these ends vision
 * mode on its own, so the overlay plays its normal switch-off.
 */
export const VISION_OFF_OPS: readonly string[] = ["talk", "folkTalk", "keeperTalk", "travel", ...MENU_OPS];
export const analysisFlag = (key: string) => `analysis.${key}`;
