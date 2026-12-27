// The watch's roster (sim): who stands which gate and who walks which beat. Pure; no DOM, no saved state of its own.
//
// Two companies of seven (content/folk.ts: WATCH) hold the town between them, twelve hours each. A company on watch
// always has two sentries at each gate and three guards on the beats. Every WATCH.turnHours one gate is relieved:
// the two who have walked longest take its posts, and the sentries they relieve take over their beats. So the
// roster is a function of the company and the clock alone, and nobody needs catching up.
//
// The handover itself (a sentry never leaves a gate until the relief is standing there) is a matter of where people
// are, not of the clock: sim/folk.ts does that.
import { CENSUS, WATCH } from "../content/folk";

export interface WatchOrder { post?: string; route?: string }
export interface Roster { gates: string[][]; beats: string[] }

/** A company's members, in census order. (Kept: every guard asks at every step, and the census is every place's people and never changes.) */
export function companyOf(routine: string): readonly string[] {
  let c = companies.get(routine);
  if (!c) companies.set(routine, (c = CENSUS.filter((r) => r.archetype === "watch" && r.routine === routine).map((r) => r.id)));
  return c;
}
const companies = new Map<string, readonly string[]>();

const POSTS = WATCH.gates.flat().length;

/** Who is where in the `turn`-th turn of a company's `watch`-th watch. */
export function rosterAt(members: readonly string[], watch: number, turn: number): Roster {
  const n = members.length, order = members.map((_, i) => members[(((i + watch * 3) % n) + n) % n]);
  let at = 0;
  const gates = WATCH.gates.map((posts) => posts.map(() => order[at++]));
  const beats = order.slice(POSTS), since = beats.map(() => 0);
  for (let t = 1; t <= turn; t++) {
    const g = (((t + watch) % gates.length) + gates.length) % gates.length;
    const longest = beats.map((_, i) => i).sort((a, b) => since[a] - since[b] || a - b).slice(0, gates[g].length);
    longest.forEach((b, k) => { const relieved = gates[g][k]; gates[g][k] = beats[b]; beats[b] = relieved; since[b] = t; });
  }
  return { gates, beats };
}

/** Which of a company's watches the moment falls in (or the last one before it), and the hours since it began. */
function watchAt(routine: string, day: number, hour: number): { watch: number; since: number } {
  const from = WATCH.start[routine];
  return hour >= from ? { watch: day, since: hour - from } : { watch: day - 1, since: hour + 24 - from };
}

/**
 * The orders of one guard on watch at (day, hour), with the turn it belongs to. Null for a guard who is on no
 * company's roll (a clone made by the soak, a recruit to come): they simply walk their own round.
 */
export function watchOrder(id: string, routine: string, day: number, hour: number): (WatchOrder & { turn: number }) | null {
  const members = companyOf(routine);
  if (!members.includes(id)) return null;
  const { watch, since } = watchAt(routine, day, hour);
  const turn = Math.min(Math.floor(since / WATCH.turnHours), Math.ceil(WATCH.length / WATCH.turnHours) - 1);
  const r = rosterAt(members, watch, turn);
  for (let g = 0; g < r.gates.length; g++) {
    const k = r.gates[g].indexOf(id);
    if (k >= 0) return { post: WATCH.gates[g][k], turn };
  }
  return { route: WATCH.beats[r.beats.indexOf(id)], turn };
}

/**
 * The lamp round falls to two of those who ended their watch on the beats (a beat is left at once; a gate only when
 * relieved). Returns the side of town they take, or null for everyone else.
 */
export function lampDuty(id: string, routine: string, day: number, hour: number): string | null {
  const members = companyOf(routine), { watch } = watchAt(routine, day, hour);
  const last = rosterAt(members, watch, Math.ceil(WATCH.length / WATCH.turnHours) - 1);
  return WATCH.lamps[last.beats.indexOf(id)] ?? null;
}
