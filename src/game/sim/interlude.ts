// Time that nobody needs to sit through (sim). The picture goes dark, a few words say what went on, and it comes back
// with it done: a guard gone to fetch somebody, a walk under guard, a night in a cell. No DOM.
//
// `interlude(w, lines, then)` starts one. The world runs on for RULES.fade seconds while the host darkens the picture
// (view/interlude.ts), and the golem can do nothing; then `then` is applied, all at once and out of sight, and the
// `interludeTurn` event tells the host it may put up the words and then bring the picture back. With no host nothing
// waits, so tests see the same thing a second later. Not saved: a load in that second is one before it.
import { emit, type World } from "../world/world";
import { advanceDay } from "./daytime";
import { STALE } from "./folk";

/** Seconds the picture takes to go dark. */
export const INTERLUDE_FADE = 0.55;
interface Running { t: number; then: (w: World) => void }
const running = new WeakMap<World, Running>();

/** Is one going dark now? (stepPlayer: nothing the player does counts.) */
export const interluding = (w: World) => running.has(w);

export function interlude(w: World, lines: readonly string[], then: (w: World) => void) {
  if (running.has(w)) return;
  running.set(w, { t: 0, then });
  emit(w, { t: "interlude", lines: [...lines] });
}

/** stepWorld calls this last. */
export function tickInterlude(w: World, dt: number) {
  const R = running.get(w);
  if (!R || (R.t += dt) < INTERLUDE_FADE) return;
  running.delete(w);
  R.then(w);
  emit(w, { t: "interludeTurn" });
}

/** `hours` go by at once: everyone is wherever the new hour has them, not where they were left (sim/folk.ts: settle). `keep`: but not these. */
export function passTime(w: World, hours: number, keep: readonly (string | null)[] = []) {
  advanceDay(w, hours);
  if (hours < 0.5) return; // (a few minutes: they are about where they were)
  for (const a of w.actors) if (a.life && !a.life.fight && !keep.includes(a.id)) a.life.seen = Math.min(a.life.seen, w.time - STALE - 1);
}
