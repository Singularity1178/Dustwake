// What a script may ask of the world, and the words it may have filled in (content/dialogue.ts: `if`, `barred`, {NAMES}).
// A leaf: whoever knows the answer registers it here (sim/renown.ts, sim/justice.ts), so the dialogue engine knows of
// neither, and a new system brings its own terms.
import type { Actor, World } from "../world/world";

type Term<T> = (w: World, listener: Actor, speaker: Actor) => T;
export const TERMS = new Map<string, Term<boolean>>();
export const WORDS = new Map<string, Term<string>>();
/** Things there may be any number of, to have an answer each (content/dialogue.ts: `each`): what tells one from another, and what the answer calls it. */
export const LISTS = new Map<string, Term<{ key: string; text: string }[]>>();

/** Does a term hold? "!" before its name: does it not. One nobody has registered never does. */
export function holds(w: World, listener: Actor, speaker: Actor | undefined, term: string | undefined): boolean {
  if (!term) return true;
  const not = term.startsWith("!"), is = !!speaker && !!TERMS.get(not ? term.slice(1) : term)?.(w, listener, speaker);
  return not ? !is : is;
}
/** `text` with every {NAME} somebody has registered filled in. */
export const filled = (w: World, listener: Actor, speaker: Actor | undefined, text: string) =>
  !speaker || !text.includes("{") ? text : text.replace(/\{([A-Z]+)\}/g, (all, n: string) => WORDS.get(n)?.(w, listener, speaker) ?? all);
/** What somebody may be spoken to by besides their own script, while it lasts: script ids, by whoever has a say in it. */
export const SCRIPTS: ((w: World, speaker: Actor) => string | undefined)[] = [];
