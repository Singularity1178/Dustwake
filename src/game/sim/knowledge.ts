// What the golem knows about the people it meets (sim). No DOM. The facts there are, and how they are come by:
// content/knowledge.ts.
//
// What it knows of somebody is a flag of theirs for each fact (`<actor id>.known.<fact>`), so it is saved with the rest,
// and holds for them alone: another labourer is another stranger. It outlives them (a body is named if they were).
//
// Creatures are what they look like, and so are a labour golem, which nobody ever named, and a wagon: what they are is known
// from the start. Nothing else about them is.
import { ENERGY } from "../content/energy";
import { PLAN_BY_DEFINITION } from "../content/corpses";
import { FACTS, LEARNED_BY, RACES, type Fact } from "../content/knowledge";
import { ARCHETYPES } from "../content/folk";
import { ALLIES } from "../content/npcs";
import { npcFlag } from "../content/flags";
import { emit, type Actor, type World } from "../world/world";
import { actorLabel } from "./actorStats";
import { golemHp, hpOf, maxHp } from "./combat";
import { GOLEM_MAX_HP } from "../content/combat";
import type { Corpse } from "./corpses";
import { hasEnergy, manaOf } from "./energy";
import { isAlly, isCreature } from "./regard";

const factFlag = (id: string, f: Fact) => npcFlag(id, `known.${f}`);

/** The golem has found `f` out about somebody. */
export function learnFact(w: World, id: string, f: Fact) { w.flags.add(factFlag(id, f)); }

/** `by` has had words with `a`: said to everything that listens (`talkedTo`), and the golem has their name from then on. */
export function spokenTo(w: World, by: Actor, a: Actor) {
  emit(w, { t: "talkedTo", actor: by.id, npc: a.id });
  if (by.id === w.playerId) for (const f of LEARNED_BY.talk) learnFact(w, a.id, f);
}

/** Nobody has a name for it but what it is. */
const isPlain = (a: Actor) => isCreature(a) || !!a.hauler || !!a.rig;

/** Does the golem know `f` about `a`? */
export function knows(w: World, a: Actor, f: Fact): boolean {
  if (a.id === w.playerId || w.flags.has(factFlag(a.id, f))) return true;
  if (f === "name" && isPlain(a)) return true;
  // a body of its own, woken: the golem looks after it
  if (ALLIES[a.definition] === "woken" && isAlly(w, a)) return LEARNED_BY.waking.includes(f);
  // (somebody it had talked to before any of this was kept)
  return LEARNED_BY.talk.includes(f) && (!!a.life?.talks || w.flags.has(npcFlag(a.id, "met")));
}

/** One fact, read off. `of`: how much there is of how much there could be, where it is an amount. */
export interface FactReading { fact: Fact; label: string; text: string; of?: [number, number] }

const amount = (have: number, most: number) => ({ text: `${Math.ceil(have - 1e-6)} / ${Math.round(most)}`, of: [have, most] as [number, number] });
/** How each fact is read. Undefined: there is none of it to know (nobody but the golem has mana yet, and nobody an opinion that can be told). */
const READ: Record<Fact, (w: World, a: Actor) => Omit<FactReading, "fact" | "label"> | undefined> = {
  name: (_w, a) => ({ text: a.person?.name ?? a.keeper?.name ?? actorLabel(a) }),
  race: (_w, a) => (isPlain(a) ? undefined : { text: RACES[ARCHETYPES[a.person?.archetype ?? ""]?.construct ? "golem" : PLAN_BY_DEFINITION[a.definition] ?? "human"] }),
  health: (w, a) => (a.id === w.playerId ? amount(golemHp(a), GOLEM_MAX_HP) : amount(hpOf(w, a), maxHp(w, a))),
  mana: (_w, a) => (hasEnergy(a) ? amount(Math.floor(manaOf(a)), ENERGY.max) : undefined),
  opinion: () => undefined,
};

/** All the golem knows about somebody, in the order it is shown. No `name` in it: they are a stranger. */
export function knownAbout(w: World, a: Actor): FactReading[] {
  const out: FactReading[] = [];
  for (const { id, label } of FACTS) {
    const r = knows(w, a, id) ? READ[id](w, a) : undefined;
    if (r) out.push({ fact: id, label, ...r });
  }
  return out;
}

/** The name of a body, if the golem knew whose it is. */
export function knownDead(w: World, c: Corpse): string | undefined {
  const somebody = c.person || c.keeper || (PLAN_BY_DEFINITION[c.definition] && !c.clay);
  return !somebody || w.flags.has(factFlag(c.id, "name")) ? c.name : undefined;
}
