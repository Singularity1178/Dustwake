// What golem vision says about the thing under the pointer (presentation; no DOM): a name, and a line for each thing there
// is to say. Nothing is listed that does not apply: a bench is not said to be unbroken, a collector not said to store nothing.
// view/hudHi.ts finds what is under the pointer and draws the card.
//
// About a person it says only what the golem has found out (sim/knowledge.ts): a stranger is "???" and nothing more.
import { isBlueprint } from "../content/build";
import { hpLeft, isBroken, maxHpOf } from "../content/durability";
import { harvestDefOf } from "../content/harvest";
import { ITEM_NAMES } from "../content/items";
import { UNKNOWN_NAME } from "../content/knowledge";
import { manaRole } from "../content/mana";
import { propDef } from "../content/props";
import { TS, wallRises } from "../content/tiles";
import type { VisionMark } from "../content/vision";
import { analysisState, markOf, propTraits } from "../sim/analysis";
import type { Corpse } from "../sim/corpses";
import { knownAbout, knownDead } from "../sim/knowledge";
import { manaReading } from "../sim/mana";
import { isCreature, regardOf } from "../sim/regard";
import { carrying } from "../sim/travel";
import { HP_PER_BLOW, structureAt } from "../sim/structure";
import { sentence, titled } from "../ui/text";
import type { Area, LooseInst, PropInst } from "../world/area";
import type { Actor, World } from "../world/world";
import { propName } from "./buildUi";

export interface CardRow {
  label: string;
  /** Absent: the label says it all ("Broken"). */
  value?: string;
  /** An amount, of how much there could be: drawn as a bar as well. */
  of?: [number, number];
  tone?: "alert" | "plan" | "read";
}
export interface Card {
  /** What it is a card of: another one is a card of its own. */
  id: string;
  title: string;
  /** The mark its edge takes its colour from. None: nothing golem vision marks. */
  mark?: VisionMark;
  rows: CardRow[];
}

const whole = (n: number) => String(Math.ceil(n - 1e-6));
const health = ([have, most]: [number, number]): CardRow => ({ label: "Health", value: `${whole(have)} / ${whole(most)}`, of: [have, most] });
/** An amount of mana a second, to two places. */
const rate = (n: number) => `${Math.round(n * 100) / 100} / s`;

/** What a prop can take, and has left: its hit points, or the work it would be to break up. Null: nothing can be done to it. */
function healthOf(p: PropInst): [number, number] | null {
  const max = maxHpOf(p.kind) || propDef(p.kind).strength;
  if (max) return [maxHpOf(p.kind) ? hpLeft(p) : Math.max(0, max - p.dmg), max];
  const h = harvestDefOf(p);
  return h ? [Math.max(0, h.hp - (p.taken ? 0 : p.dmg)) * HP_PER_BLOW, h.hp * HP_PER_BLOW] : null;
}

export function propCard(w: World, area: Area, p: PropInst): Card {
  const plan = isBlueprint(p), traits = propTraits(p), rows: CardRow[] = [];
  const name = p.name ?? (p.taken && harvestDefOf(p) ? "STUMP" : propName(p));
  const card: Card = { id: p.id, title: titled(name) + (plan ? " (blueprint)" : ""), mark: traits[0], rows };
  if (plan) return card;
  const read = analysisState(w, p), hp = healthOf(p);
  if (read) rows.push(read === "done" ? { label: "Analyzed", tone: "read" } : { label: "Not analyzed", tone: "plan" });
  if (hp) rows.push(health(hp));
  if (isBroken(p)) rows.push({ label: "Broken", tone: "alert" });
  // (by what it is for, so that a collector that makes nothing today still says so)
  const role = manaRole(p.kind), m = role && manaReading(area, p.id);
  if (m) {
    if (role.makes) rows.push({ label: "Creates mana", value: rate(m.makes) });
    if (role.draws) rows.push({ label: "Uses mana", value: rate(m.draws) });
    if (role.holds) rows.push({ label: "Stores mana", value: `${Math.floor(m.held + 1e-6)} / ${whole(m.holds || role.holds)}`, of: [m.held, m.holds || role.holds] });
  }
  return card;
}

export function actorCard(w: World, a: Actor): Card {
  const self = a.id === w.playerId, known = knownAbout(w, a), name = known.find((f) => f.fact === "name"), load = carrying(w, a);
  return {
    id: a.id, title: self ? "You (the maintainer)" : name ? titled(name.text) : UNKNOWN_NAME,
    // (a wagon is a thing, and has no mind about the golem)
    mark: self || a.rig ? undefined : markOf({ traits: [], regard: regardOf(w, a), creature: isCreature(a) }),
    rows: [...known.filter((f) => f !== name).map((f) => ({ label: sentence(f.label), value: sentence(f.text), of: f.of })), ...(load ? [{ label: "Carries", value: sentence(load) }] : [])],
  };
}

export function corpseCard(w: World, c: Corpse): Card {
  const name = knownDead(w, c);
  return { id: c.id, title: name ? titled(name) : UNKNOWN_NAME, mark: "menu", rows: [{ label: "Dead" }] };
}

export function looseCard(l: LooseInst): Card {
  return { id: l.id, title: titled(ITEM_NAMES[l.item] ?? l.item) + ((l.n ?? 1) > 1 ? ` x${l.n}` : ""), mark: "use", rows: [] };
}

/** The wall under a point of the area. Its top stands over the ground behind it, and is part of it. */
export function wallCard(area: Area, x: number, y: number): Card | null {
  const tx = Math.floor(x / TS);
  let ty = Math.floor(y / TS), s = structureAt(area, tx, ty);
  if (!s && y - ty * TS >= TS / 2 && wallRises(area, tx, ty + 1)) s = structureAt(area, tx, ++ty);
  return s && { id: `wall:${tx},${ty}`, title: titled(s.name), rows: [s.hp ? health(s.hp) : { label: "Health", value: sentence(s.state ?? "") }] };
}
