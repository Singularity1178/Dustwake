// The hand-authored NPCs answering for themselves (sim). The Treasury Guardian cannot be hurt by the golem's fists
// (content/combat.ts: immune) and cannot leave its post, but it is no piece of furniture: struck, or with somebody
// breaking things beside it, it says so. Only while it is awake (sim/dialogue.ts), and not at every blow. No DOM, no
// Math.random; nothing saved.
import { NPCS } from "../content/npcs";
import { hash01 } from "../content/daycycle";
import { emit, getArea, type Actor, type World } from "../world/world";
import { actorsIn } from "../world/presence";
import { isAwake } from "./dialogue";
import { registerListener } from "./reactors";
import { clearLine } from "./senses";

/** Seconds before the same one has anything more to say about it: to a blow, and to a noise. */
const PATIENCE = 5, QUIET = 24;
/** How near a noise has to be to be remarked on (px). */
const NEAR = 150;

const spoke = new WeakMap<World, Map<string, number>>();

function say(w: World, a: Actor, lines: readonly string[] | undefined, wait: number) {
  let last = spoke.get(w);
  if (!last) spoke.set(w, (last = new Map()));
  if (!lines?.length || !isAwake(w, a.id) || w.time - (last.get(a.id) ?? -1e9) < wait) return;
  last.set(a.id, w.time);
  emit(w, { t: "folkSay", folk: a.id, line: lines[Math.floor(hash01(`${w.seed}:${a.id}:rebuke`, Math.floor(w.time * 60)) * lines.length)], urgent: true });
}

/** `by` has struck it, to no effect. */
export function rebuke(w: World, a: Actor, _by: Actor) {
  say(w, a, a.npc ? NPCS[a.npc]?.struck : undefined, PATIENCE);
}

registerListener((w, area, at) => {
  for (const a of actorsIn(w, area)) {
    if (!a.npc || a.area !== area || Math.hypot(a.x - at.x, a.y - at.y) > NEAR || !clearLine(getArea(w, area), a.x, a.y, at.x, at.y)) continue;
    say(w, a, NPCS[a.npc]?.disturbed, QUIET);
  }
});
