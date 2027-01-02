// What the golem can come to know about somebody (data). Pure; no DOM, no World. sim/knowledge.ts says what it knows and
// reads it off; view/visionCard.ts shows it when the pointer is on them in golem vision.
//
// Nothing is known of an NPC to begin with, and only what is known is ever shown. To have the golem find something out (a
// spell, a book, a look through somebody's ledger) call `learnFact`. A new kind of fact is a row in FACTS, and a line in
// sim/knowledge.ts for what it reads.
import type { PlanId } from "./corpses";

export type Fact = "name" | "race" | "health" | "mana" | "opinion";
/** In the order they are shown. */
export const FACTS: readonly { id: Fact; label: string }[] = [
  { id: "name", label: "NAME" },
  { id: "race", label: "RACE" },
  { id: "health", label: "HEALTH" },
  { id: "mana", label: "MANA" },
  { id: "opinion", label: "OPINION OF YOU" },
];
/** Shown for the name of somebody whose name is not known. */
export const UNKNOWN_NAME = "???";

/** What the golem finds out by talking to somebody, and by waking a worker's body: that one is its own to look after. */
export const LEARNED_BY: Readonly<Record<"talk" | "waking", readonly Fact[]>> = {
  talk: ["name"],
  waking: ["name", "race", "health", "mana"],
};

/** What somebody is, by the plan of their body (content/corpses.ts). */
export const RACES: Readonly<Record<PlanId, string>> = { human: "HUMAN", goblin: "GOBLIN", golem: "GOLEM", worker: "GOLEM" };
