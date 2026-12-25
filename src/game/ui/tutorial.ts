// The tutorial: short tips that come up as the player meets each mechanic, never before and never in the way. It only
// watches. No tip pauses the game, takes input or gates anything, and a player who already knows a thing (they did it
// before its tip came up, or while it showed) is not told about it again.
//
// TIPS is the content, most urgent first: of the tips whose `when` holds, the first in the list is shown. A tip is
// finished with once its `done` holds, or once it has been on screen for `max` seconds. Which are finished is kept as
// world flags (`tutorial.tip.<id>`), so a save resumes the tutorial where it was; `tutorial.on` is the player's answer
// at the start of a new game (screens/tutorialPrompt.ts). A world without it (older saves, debug worlds) has no tips.
// Leaving the dungeon through its rune (FLAGS.tutorialDone) ends the tutorial.
//
// No DOM here: the host draws `Tutorial.tip` (ui/tipBox.ts).
import { isHostile } from "../sim/tribes";
import { FLAGS } from "../content/flags";
import { ITEMS, isGlyph, type ItemId } from "../content/items";
import { SPRINT } from "../content/sprint";
import type { Interactable } from "../sim/interact";
import { hasItem } from "../sim/inventory";
import { burnOf, feedOf, manaOf } from "../sim/energy";
import { golemDead, golemHp } from "../sim/combat";
import { GOLEM_MAX_HP } from "../content/combat";
import { clearLine } from "../sim/senses";
import { actorsIn } from "../world/presence";
import { clearFlag, currentArea, hasFlag, player, setFlag, type Actor, type SimEvent, type World } from "../world/world";
import type { Action } from "./settings";

export const tipFlag = (id: string) => `${FLAGS.tutorialTip}${id}`;

/** What the player is looking at: the world, or a tab of their pack. Tips show nowhere else. */
export type TipPlace = "play" | "gear" | "core";

/** What the host tells the tutorial each frame. */
export interface TutorialView {
  world: World;
  place: TipPlace | null;
  /** What E would act on (the arrow is over it). */
  target: Interactable | null;
  /** Is sprint a toggle rather than held (settings)? */
  sprintToggles: boolean;
}

/** What a tip's conditions read. */
interface Ctx extends TutorialView {
  pl: Actor;
  /** Things that have happened since the session began, by name (`Tutorial.note`). */
  did: ReadonlySet<string>;
  /** Pixels walked since the session began. */
  walked: number;
  /** Seconds sprinted since the session began. */
  sprinted: number;
  /** Is this tip finished with? */
  past(id: string): boolean;
}

export interface Tip {
  id: string;
  where: TipPlace;
  /**
   * `{action}` is that action's key as the player has it set, `[X]` a fixed key: both are drawn as key caps. `{magic}`
   * is the magical item being carried. A function when the words depend on something.
   */
  text: string | ((c: Ctx) => string);
  when(c: Ctx): boolean;
  /** The player has done it (whether or not they were ever told). */
  done?(c: Ctx): boolean;
  /** Seconds on screen before it is let go. Absent: as long as `when` holds. */
  max?: number;
  /** Seconds it stays up at least, once shown (TIP_MIN), unless a more urgent tip needs the place. */
  min?: number;
}

/** How near a creature is to be worth a word (px): well inside the view, and before a skeleton is in reach. */
const NEAR_FOE = 96;
/** How near the circle's middle counts as being at the circle (px). */
const NEAR_CIRCLE = 100;
/** Once up, a tip stays this long whatever happens (unless a more urgent one needs the place), so it can be read. */
export const TIP_MIN = 2.5;
const FADE = 0.25;

const ritual = (c: Ctx) => currentArea(c.world).ritual;
function atCircle(c: Ctx): boolean {
  const area = currentArea(c.world);
  if (!area.ritual) return false;
  const p = area.ritualPos;
  return Math.hypot(c.pl.x - p.x, c.pl.y - p.y) < NEAR_CIRCLE;
}
/** A slime or skeleton (or any animal), or a goblin that means it harm, close by and in plain view. */
const foeNear = (c: Ctx) => actorsIn(c.world, c.pl.area).some((a) => (a.slime || a.skeleton || a.animal || isHostile(c.world, a)) && a.area === c.pl.area
  && Math.hypot(a.x - c.pl.x, a.y - c.pl.y) < NEAR_FOE && clearLine(currentArea(c.world), c.pl.x, c.pl.y, a.x, a.y));
/** The first thing carried that a core can absorb. Read from the item's row, so new drops need nothing here. */
const magic = (c: Ctx): ItemId | null => c.pl.inventory.find((s) => s && ITEMS[s.item].mana)?.item ?? null;
const absorbing = (c: Ctx) => !!feedOf(c.pl) || !!burnOf(c.pl);
const glyphsHeld = (c: Ctx) => c.pl.inventory.filter((s) => s && isGlyph(s.item)).length;
const glyphsFound = (c: Ctx) => glyphsHeld(c) + (ritual(c)?.sockets.filter((s) => s >= 0).length ?? 0);
const hasArm = (c: Ctx) => hasFlag(c.world, FLAGS.golemArm);
const readPlan = (c: Ctx) => hasFlag(c.world, FLAGS.knowSchematic);

export const TIPS: readonly Tip[] = [
  // ---------------------------------------------------------------- in the pack
  {
    id: "inventory", where: "gear", max: 9,
    text: "This is your inventory: what you carry, and the gear you wear.",
    when: () => true,
  },
  {
    id: "coreTab", where: "gear", max: 15,
    text: "Press [R] for the Core tab, where magical items become energy.",
    when: (c) => !!magic(c), done: (c) => absorbing(c) || c.place === "core",
  },
  {
    id: "feed", where: "core", max: 20,
    text: "Select the {magic} and press [E] to absorb it.",
    when: (c) => !!magic(c), done: absorbing,
  },
  {
    id: "absorbing", where: "core", max: 9,
    text: "Your core gains energy faster until the item is used up. It keeps working while you explore.",
    when: absorbing,
  },
  // ---------------------------------------------------------------- in the world: what is pressing
  {
    id: "attack", where: "play", max: 12,
    text: "Use [LMB] to attack.",
    when: foeNear, done: (c) => c.did.has("struck"),
  },
  {
    id: "leave", where: "play",
    text: "The rune is awake. Step into the middle of the circle to leave the dungeon.",
    when: (c) => !!ritual(c)?.active,
  },
  {
    id: "interact", where: "play",
    text: "Press {interact} to interact or pick up items.",
    when: (c) => !!c.target, done: (c) => c.did.has("used"),
  },
  // ---------------------------------------------------------------- what is right in front of the golem
  {
    id: "wrongRune", where: "play", max: 12,
    text: "The marked runes are on the wrong pedestals. Press {interact} to take one back.",
    when: (c) => atCircle(c) && !!ritual(c)?.wrong.some(Boolean),
  },
  {
    id: "talk", where: "play", max: 8,
    text: "Press {interact} to talk.",
    when: (c) => c.target?.kind === "npc", done: (c) => c.did.has("talked"),
  },
  {
    id: "door", where: "play", max: 8,
    text: "This door is locked. Its key must be somewhere in the dungeon.",
    when: (c) => c.target?.kind === "door" && !hasItem(c.pl, "key"), done: (c) => hasItem(c.pl, "key") || c.did.has("unlocked"),
  },
  {
    id: "smash", where: "play", max: 14,
    text: "Your iron arm can break this. Hold [LMB]: it throws every second punch.",
    when: (c) => c.target?.kind === "cracked" && hasArm(c), done: (c) => c.did.has("broke"),
  },
  {
    id: "crack", where: "play", max: 8,
    text: "This wall is cracked, but your stone arm is too weak to break it.",
    when: (c) => c.target?.kind === "cracked" && !hasArm(c), done: hasArm,
  },
  // ---------------------------------------------------------------- what has just been found, and what it is for
  {
    id: "pack", where: "play", max: 15,
    text: "Press {pack} to access your Inventory.",
    when: (c) => c.pl.inventory.some(Boolean), done: (c) => c.did.has("pack"),
  },
  {
    id: "remains", where: "play", max: 8,
    text: "Slimes leave gel and skeletons leave bones. Your core can absorb both.",
    when: (c) => c.did.has("slew"), done: (c) => !!magic(c) || absorbing(c),
  },
  {
    id: "absorb", where: "play", max: 14,
    text: "Your core can turn {magic} into energy. Press {pack}, then [R] for the Core tab.",
    when: (c) => !!magic(c), done: absorbing,
  },
  {
    id: "arm", where: "play", max: 9,
    text: "Two arms punch twice as fast, and the iron one can break cracked walls.",
    when: hasArm, done: (c) => c.did.has("broke"),
  },
  {
    id: "slam", where: "play", max: 14,
    text: "Press {slam} to slam the ground with both arms. It hits everything near, and people mind it.",
    when: (c) => hasArm(c) && c.past("arm"), done: (c) => c.did.has("slammed"),
  },
  {
    id: "key", where: "play", max: 8,
    text: "A key. It must fit a locked door somewhere in the dungeon.",
    when: (c) => hasItem(c.pl, "key"), done: (c) => c.did.has("unlocked"),
  },
  {
    id: "allGlyphs", where: "play", max: 10,
    text: "You have all four runes. Take them to the circle in the north-west of the dungeon.",
    when: (c) => glyphsFound(c) === 4 && !atCircle(c), done: (c) => glyphsFound(c) === 4 && glyphsHeld(c) < 4,
  },
  {
    id: "glyph", where: "play", max: 8,
    text: "You found a rune. There are four, and together they mend the circle that leads out.",
    when: (c) => glyphsHeld(c) > 0, done: (c) => glyphsFound(c) === 4,
  },
  {
    id: "energy", where: "play", max: 10,
    text: "The blue bar is your energy. It slowly refills, mends your damage and lets you sprint.",
    when: (c) => absorbing(c) || golemHp(c.pl) < GOLEM_MAX_HP || manaOf(c.pl) >= 2,
  },
  {
    id: "sprint", where: "play", max: 14,
    text: (c) => (c.sprintToggles ? "Press {sprint} to start or stop sprinting. It burns energy." : "Hold {sprint} while moving to sprint. It burns energy."),
    when: (c) => c.past("energy") && manaOf(c.pl) >= SPRINT.minStart + 2, done: (c) => c.sprinted > 0.6,
  },
  // ---------------------------------------------------------------- the circle, one part at a time
  {
    id: "carve", where: "play", max: 14,
    text: "A piece of the circle is missing. Face the gap at its edge and press {interact} to carve it back.",
    when: (c) => atCircle(c) && !ritual(c)!.carved && readPlan(c) && hasItem(c.pl, "chisel"), done: (c) => !!ritual(c)?.carved,
  },
  {
    id: "power", where: "play", max: 14,
    text: "Press {interact} in the middle of the circle to place the Aether Core.",
    when: (c) => atCircle(c) && !ritual(c)!.core && hasItem(c.pl, "core"), done: (c) => !!ritual(c)?.core,
  },
  {
    id: "place", where: "play", max: 14,
    text: (c) => `Press {interact} at a pedestal to place a rune.${hasItem(c.pl, "schematic") ? " The schematic ({schematic}) shows which goes where." : ""}`,
    when: (c) => atCircle(c) && glyphsHeld(c) > 0 && !ritual(c)!.active, done: (c) => !!ritual(c)?.sockets.some((s) => s >= 0),
  },
  {
    id: "circle", where: "play", max: 12,
    text: "This circle is the way out. It needs four runes, a power core and its gap carved.",
    when: (c) => atCircle(c) && !ritual(c)!.active,
  },
  {
    id: "schematic", where: "play", max: 9,
    text: "Press {schematic} to look at the schematic again. It shows how the circle fits together.",
    when: (c) => readPlan(c) && hasItem(c.pl, "schematic"),
  },
  // ---------------------------------------------------------------- the first thing of all, when nothing else is up
  {
    id: "move", where: "play", min: 4,
    text: "Press {move} to move forward.",
    when: () => true, done: (c) => c.walked > 40,
  },
];

export class Tutorial {
  /** The tip on screen, its words (key names still in braces: `tipParts`), and how opaque it is. */
  tip: { id: string; where: TipPlace; text: string; alpha: number } | null = null;
  private cur: Tip | null = null;
  /** Seconds each tip has been on screen. */
  private shown = new Map<string, number>();
  private did = new Set<string>();
  private walked = 0;
  private sprinted = 0;
  private at: { x: number; y: number; area: string } | null = null;

  /** Another world is being presented. What was finished with is in its flags. */
  reset() {
    this.tip = null; this.cur = null; this.shown.clear(); this.did.clear();
    this.walked = 0; this.sprinted = 0; this.at = null;
  }

  static on(w: World) { return hasFlag(w, FLAGS.tutorialOn) && !hasFlag(w, FLAGS.tutorialDone); }

  /** Every sim event passes here (Game.noteEvent): what the player has shown they can do. */
  note(w: World, e: SimEvent) {
    if (!Tutorial.on(w)) return;
    // (these two do not say whose doing it was: in the dungeon it is the player's)
    if (e.t === "doorUnlocked") this.did.add("unlocked");
    else if (e.t === "wallBroken") this.did.add("broke");
    if (!("actor" in e) || e.actor !== w.playerId) return;
    if (e.t === "slimeHit" || e.t === "skeletonHit" || e.t === "animalHit") { this.did.add("struck"); if (e.dead && e.t !== "animalHit") this.did.add("slew"); }
    else if (e.t === "talkedTo") this.did.add("talked");
    else if (e.t === "slam") this.did.add("slammed");
  }

  /** One frame. True when the tutorial has just ended (the golem left through the rune). */
  update(dt: number, view: TutorialView): boolean {
    const w = view.world;
    if (!Tutorial.on(w)) {
      this.tip = null; this.cur = null;
      if (!hasFlag(w, FLAGS.tutorialOn) || view.place !== "play") return false;
      // over: nothing of it is left in the save
      clearFlag(w, FLAGS.tutorialOn);
      for (const f of [...w.flags]) if (f.startsWith(FLAGS.tutorialTip)) w.flags.delete(f);
      return true;
    }
    const pl = player(w);
    this.watch(dt, view, pl);
    const c: Ctx = { ...view, pl, did: this.did, walked: this.walked, sprinted: this.sprinted, past: (id) => hasFlag(w, tipFlag(id)) };
    const { place } = view;
    // the dungeon's tutorial: silent in a cutscene, any other screen, or somewhere else
    if (!place || pl.area !== "dungeon" || golemDead(pl)) { this.leave(w); return false; }

    for (const t of TIPS) {
      if (c.past(t.id) || !(t.done?.(c) || (this.shown.get(t.id) ?? 0) >= (t.max ?? Infinity))) continue;
      // (one still being read is let finish: see `held`)
      setFlag(w, tipFlag(t.id));
    }
    const cur = this.cur, held = !!cur && cur.where === place && (this.shown.get(cur.id) ?? 0) < (cur.min ?? TIP_MIN);
    let next = TIPS.find((t) => t.where === place && !c.past(t.id) && t.when(c)) ?? null;
    // keep it up until it can be read, unless something more urgent has come along
    if (held && (!next || TIPS.indexOf(next) > TIPS.indexOf(cur!))) next = cur;
    if (next !== cur) {
      // the old one fades before the new one comes up (at once across a change of screen)
      if (this.tip && this.tip.where === place && (this.tip.alpha -= dt / FADE) > 0) return false;
      this.leave(w);
      this.cur = next;
      this.tip = next && { id: next.id, where: next.where, text: "", alpha: 0 };
    }
    if (!this.cur || !this.tip) return false;
    this.shown.set(this.cur.id, (this.shown.get(this.cur.id) ?? 0) + dt);
    this.tip.alpha = Math.min(1, this.tip.alpha + dt / FADE);
    // the words keep while it is held: what they name may just have been used up
    if (this.cur.when(c) || !this.tip.text) this.tip.text = this.words(this.cur, c);
    return false;
  }

  /** The tip on screen goes. The pack's first tip has done its work once the pack is closed on it. */
  private leave(w: World) {
    if (this.cur?.id === "inventory" && (this.shown.get("inventory") ?? 0) >= 1) setFlag(w, tipFlag("inventory"));
    this.cur = null; this.tip = null;
  }

  private words(t: Tip, c: Ctx) {
    const s = typeof t.text === "string" ? t.text : t.text(c), m = magic(c);
    return s.replace("{magic}", m ? ITEMS[m].name.toLowerCase() : "item");
  }

  /** What can be read off the world each frame, whether a tip asks yet or not. */
  private watch(dt: number, v: TutorialView, pl: Actor) {
    const a = this.at;
    // (a jump is not walking)
    if (a && a.area === pl.area && v.place === "play") { const d = Math.hypot(pl.x - a.x, pl.y - a.y); if (d < 40) this.walked += d; }
    this.at = { x: pl.x, y: pl.y, area: pl.area };
    if (pl.sprinting) this.sprinted += dt;
    if (v.place === "gear" || v.place === "core") this.did.add("pack");
    // E starts work on something: a task with a target
    if (pl.task?.target) this.did.add("used");
  }
}

/** A piece of a tip as it is drawn: a word, or a key cap. `glue`: no space before it. */
export interface TipPart { text: string; key: boolean; glue: boolean }

/** A tip's words split for drawing, its `{action}`s named by `keyOf`. */
export function tipParts(text: string, keyOf: (a: Action | "move") => string): TipPart[] {
  const out: TipPart[] = [];
  for (const word of text.split(" ")) {
    // "(M)" is three pieces: what comes before a key, the key, and what follows it
    const m = word.match(/^([^[{]*)(?:\{(\w+)\}|\[(\w+)\])(.*)$/);
    if (!m) { out.push({ text: word, key: false, glue: false }); continue; }
    if (m[1]) out.push({ text: m[1], key: false, glue: false });
    out.push({ text: m[2] ? keyOf(m[2] as Action | "move") : m[3], key: true, glue: !!m[1] });
    if (m[4]) out.push({ text: m[4], key: false, glue: true });
  }
  return out;
}
