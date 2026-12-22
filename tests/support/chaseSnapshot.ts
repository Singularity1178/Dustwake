// Developer tool (not a test): a chase through Westwake as a storyboard, drawn by the real host (a Game on a pixel
// canvas, stepped as the browser would). One frame at each thing worth seeing: the watch at a run, people getting clear,
// a guard asking the way, the shop, the door kept, a knock at a house, and what is said the next time the golem walks in.
//
//   node scripts/chasePreview.mjs        -> .preview/chase/*.png
import { writeFileSync, mkdirSync } from "node:fs";
import { OVERWORLD_ID } from "../../src/game/content/places";
import { getArea, player, type Actor } from "../../src/game/world/world";
import { doorstep } from "../../src/game/sim/doors";
import { portalsOf, walkThrough } from "../../src/game/sim/portals";
import { sawItLeave } from "../../src/game/sim/awareness";
import { noteSighting } from "../../src/game/sim/memory";
import { REACTION_PROFILES } from "../../src/game/content/reactions";
import { turnHostile } from "../../src/game/sim/folk";
import { FLAGS } from "../../src/game/content/flags";
import { setFlag } from "../../src/game/world/world";
import type { Game } from "../../src/game/game";
import { RCanvas, png } from "./uiSnapshot";
import { installDom, newGame, shot, tick } from "./folkSnapshot";
import { AT, chaser, dist, stage, type Stage } from "./stage";

/** The stage's world on the real host. */
function onHost(t: Stage): Game {
  const g = newGame();
  setFlag(t.w, FLAGS.tutorialDone);
  g.resume(t.w);
  tick(g, 2);
  return g;
}
/** Drawn a few times over, as a screen would be: the bubbles fade in as they are drawn. */
const still = (g: Game) => { for (let i = 0; i < 9; i++) g.render(); return shot(g); };
const wait = (g: Game, s: number, done: () => boolean) => { for (let i = 0; i < s * 60 && !done(); i++) tick(g, 1); return done(); };

export function run(dir: string, only = "") {
  installDom();
  mkdirSync(dir, { recursive: true });
  const save = (name: string, img: RCanvas) => { if (!only || only.split(",").some((o) => name.startsWith(o))) { writeFileSync(`${dir}/${name}.png`, png(img, 3)); console.log(name); } };
  for (const p of Object.values(REACTION_PROFILES)) if (p.helpful) p.helpful = 1;

  // the chase, and those in its way
  {
    const t = stage(), g = onHost(t);
    const guards = [chaser(t, 74, 6), chaser(t, 104, -4)];
    for (const [k, dx, dy] of [["resident", -34, 18], ["elder", -70, 8], ["labourer", -20, 30], ["apprentice", 30, 26]] as const) t.add(k, dx, dy, "right").life!.duty = null;
    t.pl.vx = -48;
    tick(g, 34);
    save("1_chase", still(g));
    // round the corner and gone
    t.pl.x -= 900; tick(g, 30);
    t.pl.x = guards[0].x - 120; t.pl.y = guards[0].y - 60;
    save("2_running_on", still(g));
  }
  // asking
  {
    const t = stage(), g = onHost(t), guard = chaser(t, 40), by = t.add("resident", 4, 24, "up");
    tick(g, 4);
    const eye = { x: t.pl.x, y: t.pl.y };
    guard.life!.fight!.unseen = 4; guard.life!.fight!.news = 4;
    Object.assign(t.pl, { x: AT.x + 60, vx: 80 }); noteSighting(t.w, by);
    by.recall = { calledAt: 1e9 };
    const view = () => { const at = { x: t.pl.x, y: t.pl.y }; Object.assign(t.pl, { x: eye.x + 6, y: eye.y - 8 }); g.cam.x = eye.x - g.vw / 2; g.cam.y = eye.y - g.vh / 2; const img = still(g); Object.assign(t.pl, at); return img; };
    t.put(AT.x - 700, AT.y);
    wait(g, 14, () => !!guard.life!.fight?.ask?.asked); tick(g, 14); save("3_asking", view());
    wait(g, 4, () => !!by.reaction?.told); tick(g, 14); save("4_pointing", view());
  }
  // into the shop after it, and somebody left on the door
  {
    const t = stage(), g = onHost(t), area = getArea(t.w, OVERWORLD_ID), door = portalsOf(area).find((p) => p.to.area === "town_armory")!, at = doorstep(door);
    t.put(at.x, at.y + 6);
    const guards: Actor[] = [t.add("watch", 60, 16, "left"), t.add("watch", 84, 20, "left"), t.add("watch", 150, 18, "left")];
    for (const a of guards) turnHostile(t.w, a);
    tick(g, 3);
    const from = { x: t.pl.x, y: t.pl.y };
    walkThrough(t.w, t.pl, area, door); sawItLeave(t.w, area, door, from);
    t.pl.hp = 1e5;
    t.put(t.pl.x + 30, t.pl.y - 60, "down");
    wait(g, 8, () => guards.filter((a) => a.area === "town_armory").length >= 2); tick(g, 30);
    save("5_in_the_shop", still(g));
    const keeper = guards.find((a) => a.life!.fight?.phase === "hold");
    if (keeper) {
      wait(g, 4, () => dist(keeper, at) < 34 && !keeper.moving);
      const out = portalsOf(getArea(t.w, "town_armory"))[0], o = { x: t.pl.x, y: t.pl.y };
      walkThrough(t.w, t.pl, getArea(t.w, "town_armory"), out); sawItLeave(t.w, getArea(t.w, "town_armory"), out, o);
      tick(g, 24);
      save("6_the_door_was_kept", still(g));
    }
  }
  // somebody hit in the street, and everyone who saw it
  {
    const t = stage(), g = onHost(t);
    for (const [k, dx, dy, f] of [["resident", 20, 0, "left"], ["elder", 70, 10, "left"], ["labourer", -50, 16, "right"], ["apprentice", 44, 26, "left"], ["adventurer", -76, -6, "right"]] as const) t.add(k, dx, dy, f).life!.duty = null;
    g.keyDown("x"); // (no key does this here: the blow is thrown through the sim, as a click would)
    t.w.actors.forEach((a) => { if (a.life) a.life.wait = 1e9; });
    t.pl.facing = "right"; t.pl.punch = { t: 0.2, arm: 0, ax: 1, ay: 0, fired: false };
    tick(g, 40);
    save("7_struck", still(g));
    tick(g, 60);
    save("8_getting_clear", still(g));
  }
  void player;
}
