// Plant and rock slimes (sim), made from content/slimes.ts. No DOM, no Math.random.
//
// A slime is an Actor of kind "slime" carrying `slime` (saved, so a load resumes mid-hop). It sits, then hops to
// somewhere free near its home. It is neutral: nothing here ever harms the golem, but struck, or with something
// crashing down beside it, it hops away as fast as it can. Soft like townsfolk
// (sim/collision.ts: actorBox gives none), so it blocks nobody. A slain one is removed and a world flag keeps it
// from being made again. Only the player's area is stepped.
import { ROCK_SLIMES, SLIME, SLIMES } from "../content/slimes";
import { hash01 } from "../content/daycycle";
import { OVERWORLD_ID, SITE_AT } from "../content/places";
import { TS } from "../content/tiles";
import { emit, getArea, makeActor, player, type Actor, type World } from "../world/world";
import { actorsIn, actorsWho } from "../world/presence";
import { boxFree, nearestFree } from "./collision";
import { spawnLoose, tossFrom } from "./inventory";
import { lodDue, lodTier, stepIn } from "./lod";
import { damageNpc, slainFlag } from "./combat";
import { registerListener } from "./reactors";
import { golemBlow } from "../content/combat";

export interface Slime {
  home: { x: number; y: number };
  state: "rest" | "hop";
  /** Seconds into the state, and how long it lasts. */
  t: number;
  dur: number;
  from: { x: number; y: number };
  to: { x: number; y: number };
  /** Hops tried: seeds the next one. */
  n: number;
  /** Seconds of hurt flash left. */
  hurt: number;
  /** Frightened: what it is hopping away from, and how many more hops of it. */
  scare?: { x: number; y: number; hops: number } | null;
}

export const SLIME_KIND = "slime";
/** The plant slime. The id predates the other kinds and is in saves, so it keeps its name. */
export const SLIME_DEF = "slime";
export const ROCK_SLIME_DEF = "rock_slime";
export { slainFlag };

const roll = (w: World, a: Actor, k: number) => hash01(`${w.seed}:${a.id}:${a.slime!.n}`, k);
const between = ([lo, hi]: number[], r: number) => lo + (hi - lo) * r;
const BODY: [number, number] = [10, 5];

/** Make the slimes when their area is first instantiated (or for a save from before them). Idempotent. */
export function populateSlimes(w: World, areaId: string) {
  if (areaId === OVERWORLD_ID) {
    for (const row of SLIMES) {
      const o = SITE_AT[row.site];
      make(w, areaId, row.id, SLIME_DEF, o.x + row.tx, o.y + row.ty);
    }
  } else if (areaId === "dungeon") {
    for (const row of ROCK_SLIMES) make(w, areaId, row.id, ROCK_SLIME_DEF, row.tx, row.ty);
  }
}

function make(w: World, areaId: string, id: string, def: string, tx: number, ty: number) {
  if (w.flags.has(slainFlag(id)) || w.actors.some((a) => a.id === id)) return;
  const x = tx * TS + 8, y = ty * TS + 11;
  // (an older save may have something built on the spot)
  const at = nearestFree(w.areas.get(areaId)!, x, y, [], BODY) ?? { x, y };
  const a = makeActor(id, def, areaId, at.x, at.y);
  a.kind = SLIME_KIND;
  a.slime = { home: { ...at }, state: "rest", t: 0, dur: 0, from: { ...at }, to: { ...at }, n: 0, hurt: 0 };
  a.slime.dur = between(SLIME.rest, roll(w, a, 0));
  w.actors.push(a);
}

/** Somewhere to hop to: a free spot near home, with free ground on the way. Null: stay put this time. */
function pickHop(w: World, a: Actor): { x: number; y: number } | null {
  const S = a.slime!, area = getArea(w, a.area), pl = player(w);
  const away = Math.hypot(S.home.x - a.x, S.home.y - a.y);
  const angle = S.scare ? Math.atan2(a.y - S.scare.y, a.x - S.scare.x) + (roll(w, a, 1) - 0.5) * 1.1
    : away > SLIME.range ? Math.atan2(S.home.y - a.y, S.home.x - a.x) : roll(w, a, 1) * Math.PI * 2;
  const len = S.scare ? SLIME.hop[1] : between(SLIME.hop, roll(w, a, 2));
  const x = a.x + Math.cos(angle) * len, y = a.y + Math.sin(angle) * len;
  if (!S.scare && away <= SLIME.range && Math.hypot(x - S.home.x, y - S.home.y) > SLIME.range) return null;
  for (const k of [0.25, 0.5, 0.75, 1]) if (!boxFree(area, a.x + (x - a.x) * k, a.y + (y - a.y) * k, [], BODY)) return null;
  // not onto the golem
  if (pl.area === a.area && Math.hypot(x - pl.x, y - pl.y) < 10) return null;
  return { x, y };
}

function tickSlime(w: World, a: Actor, dt: number) {
  const S = a.slime!;
  S.hurt = Math.max(0, S.hurt - dt);
  S.t += dt;
  a.moving = S.state === "hop";
  if (S.state === "hop") {
    const k = Math.min(1, S.t / S.dur);
    a.x = S.from.x + (S.to.x - S.from.x) * k;
    a.y = S.from.y + (S.to.y - S.from.y) * k;
    if (k >= 1) {
      S.state = "rest"; S.t = 0; a.moving = false;
      if (S.scare && --S.scare.hops <= 0) S.scare = null;
      S.dur = S.scare ? 0.1 : between(SLIME.rest, roll(w, a, 0));
    }
    return;
  }
  if (S.t < S.dur) return;
  S.n++;
  const to = pickHop(w, a);
  S.t = 0;
  if (!to) { S.dur = S.scare ? 0.05 : SLIME.rest[0]; if (S.scare && S.n % 6 === 0) S.scare = null; return; }
  S.state = "hop"; S.dur = SLIME.hopS; S.from = { x: a.x, y: a.y }; S.to = to;
  a.facing = Math.abs(to.x - a.x) > Math.abs(to.y - a.y) ? (to.x > a.x ? "right" : "left") : to.y > a.y ? "down" : "up";
}

/** Advance the slimes (stepWorld calls this): only those in the player's area and near enough to matter. */
const isSlime = (a: Actor) => !!a.slime;
export function tickSlimes(w: World, dt: number) {
  const pl = player(w);
  if (!pl) return;
  for (const a of actorsWho(w, isSlime)) {
    if (a.area !== pl.area) continue;
    if (!w.lod) { tickSlime(w, a, dt); continue; }
    const tier = lodTier(w, a, pl);
    if (tier === "far") { w.lod.counts.far++; continue; }
    const due = lodDue(w, a, tier, dt, true);
    if (due > 0) stepIn(w, due, (s) => tickSlime(w, a, s));
  }
}

/** Something to get away from: it sets off almost at once. */
function scare(a: Actor, from: { x: number; y: number }, hops: number) {
  const S = a.slime!;
  S.scare = { x: from.x, y: from.y, hops };
  if (S.state === "rest") { S.t = 0; S.dur = 0.12; }
}

/** How near a crash has to be to make one jump (px). */
const JUMPY = 52;
registerListener((w, area, at) => {
  for (const a of actorsIn(w, area)) if (a.slime && a.area === area && !a.slime.scare && Math.hypot(a.x - at.x, a.y - at.y) <= JUMPY) scare(a, at, 2);
});

/** The slimes a blow of `radius` landing at (x, y) reaches. */
export const slimeReach = (w: World, area: string, x: number, y: number, radius: number): Actor[] =>
  actorsIn(w, area).filter((a) => a.slime && a.area === area && Math.hypot(a.x - x, a.y - 3 - y) <= radius + SLIME.radius);

/** A slam from `by` (health and damage: content/combat.ts). A slain one leaves its gel where it was. */
export function strikeSlime(w: World, by: Actor, a: Actor) {
  const area = getArea(w, a.area);
  const { dead } = damageNpc(w, a, golemBlow(by));
  emit(w, { t: "slimeHit", actor: by.id, slime: a.id, x: a.x, y: a.y, dead, rock: a.definition === ROCK_SLIME_DEF });
  if (!dead) { a.slime!.hurt = SLIME.hurtS; scare(a, by, 4); return; }
  spawnLoose(area, SLIME.drop.item, SLIME.drop.n, Math.round(a.x), Math.round(a.y), tossFrom(w, a, 6));
}
