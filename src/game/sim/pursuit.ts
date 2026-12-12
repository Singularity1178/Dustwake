// What a hostile guard knows of where the golem is, and what they do about it (sim). No DOM, no Math.random,
// nothing saved. sim/folk.ts: tickFight does the walking and the thrusting.
//
// A guard never reads the golem's position unless they can see it. Otherwise they work from a LEAD: where they last
// saw it, where a comrade's shout puts it, or the spot somebody reported. With it out of sight they
//   1. go     run to the lead;
//   2. follow run on the way it was heading when last seen (only if anyone saw which way);
//   3. search check places round about, looking each way at every one, sharing them out with whoever else has lost
//             it there (sim/search.ts);
// and after that they have lost it.
import { PURSUIT } from "../content/combat";
import { SOUNDS } from "../content/reactions";
import type { Facing } from "../golem";
import { getArea, player, type Actor, type World } from "../world/world";
import { actorsIn } from "../world/presence";
import type { Area } from "../world/area";
import { nearestFree } from "./collision";
import type { Lead } from "./reactors";
import { enlist, nextSpot, teamNear, type Spot, type Team } from "./search";
import { clearLine, inSight } from "./senses";
import { natureOf, sayFor } from "./reactions";

type Point = { x: number; y: number };

export interface Hunt {
  /** The lead, and the way the golem was going (0, 0: nobody saw). */
  at: Point; dx: number; dy: number;
  /** Seconds since they last had eyes on it (PURSUIT.cold: they never have). */
  unseen: number;
  phase: "go" | "follow" | "search";
  /** Where they are making for, and the seconds spent on it. */
  to: Point | null; t: number;
  /** Searching: who with, the spot of theirs being checked, seconds left looking about, and seconds spent in all. */
  team: Team | null; spot: Spot | null; looking: number; spent: number;
  /** Their place in a party sent together, so that they spread out. */
  slot: number; party: number;
}

/** `seen`: they saw it for themselves just now (else they were told). */
export function newHunt(lead: Lead, seen: boolean): Hunt {
  return {
    at: { x: lead.x, y: lead.y }, dx: lead.dx ?? 0, dy: lead.dy ?? 0, unseen: seen ? 0 : PURSUIT.cold,
    phase: "go", to: null, t: 0, team: null, spot: null, looking: 0, spent: 0, slot: lead.slot ?? 0, party: Math.max(1, lead.party ?? 1),
  };
}

/** A fresh lead: drop whatever they were checking and make for it. */
function redirect(H: Hunt, at: Point, dx: number, dy: number) {
  H.at = { x: at.x, y: at.y }; H.dx = dx; H.dy = dy;
  H.phase = "go"; H.to = null; H.t = 0; H.team = null; H.spot = null; H.looking = 0; H.spent = 0;
}

/**
 * One look for the golem. While they have hold of it their eyes follow it anywhere in range and in the open; once it
 * is lost they must catch it in their view again. "again": found after losing it.
 */
export function watchFor(w: World, a: Actor, H: Hunt, dt: number): "no" | "yes" | "again" {
  const pl = player(w), area = getArea(w, a.area), sight = natureOf(a)!.sight;
  const seen = H.unseen <= PURSUIT.grip
    ? Math.hypot(pl.x - a.x, pl.y - a.y) <= sight.range && clearLine(area, a.x, a.y, pl.x, pl.y)
    : inSight(area, a, a.life!.head ?? a.facing, sight, pl.x, pl.y);
  if (!seen) { H.unseen += dt; return "no"; }
  const again = H.unseen > PURSUIT.grip;
  const v = Math.hypot(pl.vx, pl.vy);
  redirect(H, pl, v > 6 ? pl.vx / v : H.dx, v > 6 ? pl.vy / v : H.dy);
  H.unseen = 0;
  return again ? "again" : "yes";
}

/** Whoever has it in view calls out where it is: comrades in earshot who cannot see it make for there. */
export function callOut(w: World, a: Actor, H: Hunt) {
  for (const g of actorsIn(w, a.area)) {
    const G = g === a || g.area !== a.area ? null : g.life?.fight;
    if (!G || G.unseen <= PURSUIT.grip || Math.hypot(g.x - a.x, g.y - a.y) > SOUNDS.shout) continue;
    if (G.phase !== "go" || Math.hypot(G.at.x - H.at.x, G.at.y - H.at.y) > PURSUIT.stale) redirect(G, H.at, H.dx, H.dy);
  }
}

/** Open ground at (or right by) a point, or null. */
function open(area: Area, x: number, y: number, slack: number): Point | null {
  const f = nearestFree(area, x, y, [], [8, 4]);
  return f && Math.hypot(f.x - x, f.y - y) <= slack ? f : null;
}

/** Where it has probably got to: on along its heading, or turned off it where something is in the way. */
function guess(area: Area, H: Hunt): Point | null {
  if (!H.dx && !H.dy) return null;
  // (a party splits: the odd ones try one side first, the even ones the other)
  const base = Math.atan2(H.dy, H.dx), side = H.slot % 2 ? -1 : 1;
  for (const off of [0, 0.6, -0.6, 1.2, -1.2, 1.57, -1.57]) for (const far of [PURSUIT.ahead, PURSUIT.ahead * 0.6]) {
    const a = base + off * side, p = open(area, H.at.x + Math.cos(a) * far, H.at.y + Math.sin(a) * far, 16);
    if (p && clearLine(area, H.at.x, H.at.y, p.x, p.y)) return p;
  }
  return null;
}

const ROUND: Facing[] = ["left", "up", "right", "down"];

/**
 * One step of going after a golem that is out of sight. `run` moves them towards a point. False: they give it up.
 */
export function trail(w: World, a: Actor, H: Hunt, dt: number, run: (to: Point) => "arrived" | "moving" | "stuck"): boolean {
  const area = getArea(w, a.area);
  H.t += dt;
  // someone is already searching there: take a share of it rather than pile onto the same spot
  if (H.phase === "go" && H.unseen > PURSUIT.grip && teamNear(w, a, H.at)) { sayFor(w, a, "lost"); enlist(w, a, H); }
  if (H.phase === "search") {
    H.spent += dt;
    if (H.spent >= PURSUIT.searchMax) return false;
    if (H.looking > 0) {
      H.looking -= dt;
      a.moving = false; a.vx = 0; a.vy = 0; a.life!.pose = "stand";
      a.facing = ROUND[Math.floor((Math.max(0, H.looking) / PURSUIT.look) * ROUND.length + H.slot) % ROUND.length];
      if (H.looking <= 0) { if (H.spot) H.spot.done = true; H.spot = null; H.to = null; H.t = 0; }
      return true;
    }
    // (their share may have changed hands since they set off)
    if (!H.spot || H.spot.done || H.spot.by !== a.id) {
      const next = nextSpot(w, a, H.team!);
      if (!next) return false;
      if (next === "wait") { H.looking = PURSUIT.look; return true; }
      if (next !== H.spot) { H.spot = next; H.to = next; H.t = 0; }
    }
    if (run(H.to!) !== "moving" || H.t >= PURSUIT.placeMax) H.looking = PURSUIT.look;
    return true;
  }
  // (the first of a party goes to the very spot; the rest come at it from round about)
  if (!H.to) {
    const a2 = (H.slot / H.party) * Math.PI * 2;
    H.to = (H.slot ? open(area, H.at.x + Math.cos(a2) * 28, H.at.y + Math.sin(a2) * 28, 16) : null)
      ?? nearestFree(area, H.at.x, H.at.y, [], [8, 4]) ?? { x: H.at.x, y: H.at.y };
  }
  if (run(H.to) === "moving" && H.t < (H.phase === "go" ? PURSUIT.goMax : PURSUIT.followMax)) return true;
  // (one of them running on after it is enough: the others start looking round about)
  const taken = actorsIn(w, a.area).some((g) => g !== a && g.life?.fight?.phase === "follow" && Math.hypot(g.life.fight.at.x - H.at.x, g.life.fight.at.y - H.at.y) <= PURSUIT.share);
  const on = H.phase === "go" && !taken ? guess(area, H) : null;
  if (H.phase === "go") sayFor(w, a, "lost");
  if (on) { H.phase = "follow"; H.to = on; }
  else {
    if (H.phase === "follow" && H.to) H.at = H.to;
    enlist(w, a, H);
  }
  H.t = 0;
  return true;
}
