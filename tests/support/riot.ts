// A golem gone wrong in a town full of people (not a test: tests/pursuit.test.ts and the profiler drive it). It walks,
// runs and hits out at random, and goes in and out of shops, for as long as it is asked; then it is gone. Everything it
// does comes from a seed, so a run that goes wrong can be run again.
import { createWorld, getArea, player, type Actor, type World } from "../../src/game/world/world";
import { teleportTo } from "../../src/game/sim/debug";
import { advanceDayTo } from "../../src/game/sim/daytime";
import { enableLod } from "../../src/game/sim/lod";
import { doorstep } from "../../src/game/sim/doors";
import { portalsOf } from "../../src/game/sim/portals";
import { stepPlayer, stepWorld } from "../../src/game/sim/step";
import { folkPresent, isFolk } from "../../src/game/sim/folk";
import { navGrid } from "../../src/game/sim/navigation";
import { hash01 } from "../../src/game/content/daycycle";
import { OVER, TOWN_AT } from "./places";

const DT = 1 / 60;
const PUSH = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] } as const;

export interface RiotReport {
  w: World;
  /** The longest anyone spent standing where a body cannot stand (s), and who. */
  walled: { who: string; s: number };
  /** Of a tick of the world: the mean and the worst (ms). */
  mean: number; worst: number;
  /** What was seen to happen, by name, and how often. */
  seen: Map<string, number>;
  doors: number;
}

export function riot(seed: number, seconds: number, hour = 10, each?: (w: World) => void): RiotReport {
  const w = createWorld(seed), pl = player(w);
  getArea(w, OVER);
  advanceDayTo(w, hour);
  teleportTo(w, pl, OVER, TOWN_AT.x + 750, TOWN_AT.y + 510);
  enableLod(w);
  const roll = (k: number, salt: number) => hash01(`riot:${seed}:${k}`, salt), seen = new Map<string, number>(), bad = new Map<string, number>();
  const count = (k: string) => seen.set(k, (seen.get(k) ?? 0) + 1);
  const was = new Map<string, string>();
  let walled = { who: "", s: 0 }, total = 0, worst = 0, doors = 0, k = 0, left = 0, ix = 0, iy = 0, sprint = false, inside = 0;
  for (let i = 0; i < seconds * 60; i++) {
    pl.hp = undefined; pl.energy = { feed: null, burn: null, mana: 60 };
    if (left-- <= 0) {
      k++;
      const a = roll(k, 1) * Math.PI * 2;
      ix = Math.cos(a); iy = Math.sin(a); sprint = roll(k, 2) < 0.4; left = 20 + Math.floor(roll(k, 3) * 90);
      const area = getArea(w, pl.area), ways = portalsOf(area).filter((p) => p.door && (area.base.interior || Math.hypot(p.x - pl.x, p.y - pl.y) < 420));
      if (ways.length && (area.base.interior ? inside > 60 * 6 : roll(k, 4) < 0.22)) {
        const p = ways[Math.floor(roll(k, 5) * ways.length)], at = doorstep(p);
        Object.assign(pl, { x: at.x, y: at.y }); [ix, iy] = PUSH[p.dir]; left = 12; sprint = false;
      }
    }
    const from = pl.area;
    stepPlayer(w, DT, { ix, iy, use: false, sprint, attack: roll(i, 6) < 0.012, aim: { x: roll(i, 7) - 0.5, y: roll(i, 8) - 0.5 } });
    if (pl.area !== from) { doors++; inside = 0; }
    inside++;
    const t0 = performance.now();
    stepWorld(w, DT);
    const ms = performance.now() - t0;
    total += ms; worst = Math.max(worst, ms);
    for (const e of w.events) if (e.t === "portal" && e.actor !== pl.id) count(`door:${w.actors.find((x) => x.id === e.actor)?.life?.fight ? "watch" : "folk"}`); else if (e.t === "knock" || e.t === "npcHit") count(e.t);
    w.events = [];
    for (const a of w.actors) if (isFolk(a)) check(a);
    each?.(w);
  }
  return { w, walled, mean: total / (seconds * 60), worst, seen, doors };

  function check(a: Actor) {
    if (!Number.isFinite(a.x) || !Number.isFinite(a.y) || !w.areas.has(a.area)) throw new Error(`${a.id} is nowhere: ${a.area} ${a.x},${a.y}`);
    const step = a.life!.fight ? `hunt:${a.life!.fight.unseen === 0 ? "sight" : a.life!.fight.phase}` : a.reaction ? `do:${a.reaction.steps[0]}` : "";
    if (step && was.get(a.id) !== step) count(step);
    was.set(a.id, step);
    if (!step || !folkPresent(a) || a.life!.pose === "lie" || navGrid(getArea(w, a.area), a).free(a.x, a.y)) { bad.delete(a.id); return; }
    const s = (bad.get(a.id) ?? 0) + DT;
    bad.set(a.id, s);
    if (s > walled.s) walled = { who: `${a.id} ${step} ${a.area} ${a.x.toFixed(0)},${a.y.toFixed(0)}`, s };
  }
}

/** The golem gone, a long way off, and the town left to itself for a while. Who is still at it? */
export function aftermath(w: World, seconds: number): string[] {
  const pl = player(w);
  teleportTo(w, pl, "dungeon", getArea(w, "dungeon").start.x, getArea(w, "dungeon").start.y);
  for (let i = 0; i < seconds * 60; i++) { stepWorld(w, DT); w.events = []; }
  return w.actors.filter((a) => a.life?.fight || a.reaction).map((a) => `${a.id} ${a.area} ${a.life?.fight ? `fight ${a.life.fight.phase} door ${a.life.fight.door} news ${a.life.fight.news.toFixed(0)}` : `${a.reaction!.stimulus} ${a.reaction!.steps} ${a.reaction!.t.toFixed(0)}`}`);
}
