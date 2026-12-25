// The adventurers' guild (data): its board and where the papers hang on it. Pure; no DOM, no World. What becomes of a
// paper is sim/guild.ts, the board itself is screens/board.ts, what the clerk says is content/dialogue.ts (guild_clerk).
import { FLAGS } from "./flags";
import { QUESTS } from "./quests";

/** Every job the guild has anybody asking for (content/quests.ts). The board shows as many of them as it has pins. */
export const JOBS = QUESTS.filter((q) => q.from === "guild");

export const GUILD_FLAGS = {
  /** The golem has signed the form: it may take jobs. */
  member: FLAGS.guildMember,
  /** The clerk has said who they are and what this is, once. */
  welcomed: FLAGS.guildWelcomed,
  /** The clerk has seen it nod, and worked out that it cannot speak. */
  understood: FLAGS.guildUnderstood,
} as const;

/**
 * A place for a paper on the board, in px of the 320 x 180 screen the board fills, and how big the paper there is. They
 * hang in clusters, one over another: a later row lies on top of an earlier one. `in`: how much of its left and right
 * the papers over it cover, so that what it says stands clear of them. What is hidden under a neighbour is only ever
 * the small print (tests/guild.test.ts holds this for every job on every pin).
 */
export interface Pin { x: number; y: number; w: number; h: number; in: readonly [left: number, right: number] }
export const PINS: readonly Pin[] = [
  // two at the top left, one over the other's edge
  { x: 13, y: 13, w: 74, h: 66, in: [0, 11] },
  { x: 76, y: 24, w: 58, h: 68, in: [0, 0] },
  // a tall one, and one half behind it
  { x: 188, y: 12, w: 60, h: 68, in: [9, 0] },
  { x: 140, y: 14, w: 56, h: 80, in: [0, 0] },
  // the right side: a big one in the middle of three
  { x: 251, y: 13, w: 57, h: 80, in: [0, 0] },
  { x: 252, y: 90, w: 57, h: 74, in: [8, 0] },
  { x: 182, y: 78, w: 78, h: 78, in: [8, 0] },
  // the bottom left
  { x: 12, y: 88, w: 62, h: 68, in: [0, 9] },
  { x: 66, y: 100, w: 60, h: 68, in: [0, 0] },
  // and one hung so low that it is off the bottom of the board
  { x: 130, y: 112, w: 60, h: 72, in: [0, 0] },
];
