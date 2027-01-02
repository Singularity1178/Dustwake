// The event-reaction layer, split out of game.ts (Phase 0.6): the World's events
// drained each tick and turned into sound, particles, notes, what was gained, screen shakes
// and screens. Audience rules (view/audience.ts) decide what is the player's, what
// is nearby, and what stays silent; every event also passes the notification feed
// (Game.noteEvent). Presentation only: it never changes the World except through
// the sim's own entry points.
import { wildSite } from "../content/wildSites";
import { isTribal } from "../sim/tribes";
import { questDef } from "../content/quests";
import { ITEMS, ITEM_NAMES } from "../content/items";
import { coreCheck } from "../sim/power";
import { isStation } from "../content/crafting";
import { reactToEvents, playerThinks } from "../sim/monologue";
import { learnedText } from "../content/flags";
import { portalById } from "../sim/portals";
import { houseById } from "../world/houses";
import { isHome } from "../content/homes";
import { homeLabel } from "../sim/homes";
import { wallsOf } from "../sim/breaking";
import { SLAM_RADIUS } from "../content/tasks";
import { SLAM_FALL } from "../golemSlam";
import { SURGE_DUR } from "./coreSocket";
import { RUNE_NODES } from "../content/runes";
import { actorById, type SimEvent } from "../world/world";
import { actorDef } from "../content/actors";
import { coreLook } from "../content/power";
import { type AnimCue } from "../workerAnim";
import { coreRamp } from "../workerArt";
import { eventAudience } from "./audience";
import { npcActor } from "../sim/dialogue";
import type { Actor } from "../world/world";
import { tendedAt, zoneById } from "../world/zones";
import { sayTime } from "../sim/folk";
import { type DayPhase } from "../content/daycycle";
import type { Game } from "../game";
import { propDef } from "../content/props";
import { LODES } from "../content/geology";
import { kindName } from "./buildUi";
import { hitFrom } from "./hitFx";

/** How near the golem must be to read townsfolk's own talk as words (px), and how many such lines show at once besides a talk already going. */
const FOLK_EARSHOT = 170, FOLK_MAX_LINES = 3;

/** What a buildable sounds like struck, and what flies off it (view only). Anything not listed is wood. */
const MADE_OF: Record<string, "stone" | "crystal" | "cloth"> = {
  brazier: "stone", forge: "stone", anvil: "stone", torch: "stone", conduit: "stone", banner: "cloth", collector: "crystal", manacrystal: "crystal", manacharger: "crystal",
};
const CHIPS = { wood: ["#5b3d24", "#7a5634", "#96703f"], stone: ["#8a8392", "#6a6372", "#4b4552"], crystal: ["#9474e4", "#6b4eb6", "#bfa6ff", "#4c4760"], cloth: ["#8a2430", "#6a1a26", "#c9a45a"] } as const;

export class EventReactions {
  /** One chime per analyzed prop, however many plans it held. */
  lastAnalyzed = { prop: "", t: -1 };

  constructor(private g: Game) {}

  drainEvents() {
    // Monologue triggers must see events from paused-world commands (the pack, a bench) before they are drained.
    reactToEvents(this.g.world);
    const evs = this.g.world.events;
    if (!evs.length) return;
    this.g.world.events = [];
    for (const e of evs) {
      this.g.noteEvent(e); // the notification feed hears everything first (ui/notify.ts)
      if (e.t === "travelled" && e.actor !== this.g.world.playerId) { this.workerTravelled(e); continue; }
      if (e.t === "portal" && actorById(this.g.world, e.actor)?.kind === "folk") continue; // townsfolk come and go quietly
      if (e.t === "portal" && e.actor !== this.g.world.playerId) { this.workerWalked(e); continue; }
      const aud = eventAudience(this.g.world, e);
      if (aud === "player") this.onEvent(e);
      else if (aud === "nearby") this.onNearby(e);
    }
  }

  /** Another actor in the player's area did something: world-space feedback only. */
  onNearby(e: SimEvent) {
    if (e.t === "step") {
      const a = actorById(this.g.world, e.actor);
      if (a) for (let i = 0; i < 2; i++)
        this.g.spawn({ x: a.x + (Math.random() - 0.5) * 8, y: a.y, z: 1, vx: (Math.random() - 0.5) * 12, vz: 6, life: 0.5, kind: "dust", col: "#8a8478", g: 20 });
    } else if (e.t === "houseHit" || e.t === "animalHit" || e.t === "animalCall" || e.t === "materialPlaced" || e.t === "built" || e.t === "deconstructed" || e.t === "buildableHurt" || e.t === "buildableRepaired") {
      this.onEvent(e); // heard and seen the same whoever it is: no shake, nothing on screen
    } else if (e.t === "harvestHit") {
      if (e.kind === "tree" || e.kind === "towntree" || e.kind === "log" || e.kind === "stump") this.g.sfx.thud(); else this.g.sfx.clink();
      for (let i = 0; i < (e.depleted ? 14 : 6); i++)
        this.g.spawn({ x: e.x + (Math.random() - 0.5) * 10, y: e.y, z: 6 + Math.random() * 8, vx: (Math.random() - 0.5) * 40, vy: (Math.random() - 0.5) * 14, vz: 10 + Math.random() * 20, life: 0.8, kind: "debris", col: e.kind === "rock" ? "#6a6372" : "#6a5034", g: 120 });
    } else if (e.t === "cue") {
      // Cues are local sound/particles for the worker that made them: no screen
      // shake or fizz timer, because those belong to the player.
      if (e.cue === "clank") this.g.sfx.clank();
      else if (e.cue === "scrape") this.g.sfx.scrape();
      else if (e.cue === "dud" || e.cue === "runeDud") this.g.sfx.fizzle();
      else if (e.cue === "scrapeDust") {
        this.g.sfx.scrape();
        for (let i = 0; i < 4; i++) this.g.spawn({ x: e.x, y: e.y, z: 2, vx: (Math.random() - 0.5) * 20, vz: 8, life: 0.8, kind: "dust", col: "#9a96a0", g: 20 });
      } else if (e.cue === "push") {
        this.g.sfx.thud();
        for (let i = 0; i < 6; i++) this.g.spawn({ x: e.x + (Math.random() - 0.5) * 16, y: e.y + 2, z: 20 + Math.random() * 10, vx: (Math.random() - 0.5) * 10, life: 1.5, kind: "debris", col: "#6a6372", g: 80 });
      }
    }
  }

  /** A buildable was hit (sim/durability.ts): the sound of what it is made of, and bits of it flying; many more, and a crash, as it breaks or falls to pieces. */
  private wrecked(e: Extract<SimEvent, { t: "buildableHurt" }>) {
    const g = this.g, near = g.volAt(e.x, e.y), of = MADE_OF[e.kind] ?? "wood", over = e.result !== "held", mine = e.actor === g.world.playerId;
    if (near > 0.08) {
      if (of === "crystal") { g.sfx.tone(1240, 0.1, "triangle", 0.05 * near, 900); g.sfx.noise(0.07, 0.1 * near, "bandpass", 4200, 5); }
      else if (of === "stone") { g.sfx.noise(0.08, 0.14 * near, "bandpass", 1800, 3); g.sfx.tone(180, 0.09, "square", 0.04 * near, 110); }
      else if (of === "cloth") g.sfx.noise(0.14, 0.09 * near, "lowpass", 1500, 1.5);
      else { g.sfx.noise(0.08, 0.16 * near, "lowpass", 900, 2); g.sfx.tone(150, 0.09, "triangle", 0.08 * near, 90); }
      if (over && of !== "cloth") g.sfx.smash();
    }
    if (mine) g.shake(over ? 0.3 : 0.1, over ? 2 : 1);
    const cols = CHIPS[of], high = propDef(e.kind).wallMounted ? 10 : 3;
    for (let i = 0; i < (over ? 22 : 7); i++)
      g.spawn({ x: e.x + (Math.random() - 0.5) * 14, y: e.y, z: high + Math.random() * 10, vx: (Math.random() - 0.5) * 54, vy: (Math.random() - 0.5) * 20, vz: 10 + Math.random() * 28, life: 0.6 + Math.random() * 0.6, kind: "debris", col: cols[(Math.random() * cols.length) | 0], g: 130 });
    if (e.result === "broke" && mine) g.say(`THE ${kindName(e.kind)} IS BROKEN. RIGHT-CLICK IT TO REPAIR IT`);
  }

  /** Sound, particles and UI reactions to the player's (and world) simulation events. */
  onEvent(e: SimEvent) {
    const pl = this.g.pl;
    switch (e.t) {
      case "itemGained": {
        // (always shown at the top right: ui/gains.ts. `byHand`: moved across on a screen, which makes its own sound)
        this.g.gains.item(e.item, e.n ?? 1);
        if (e.byHand) break;
        this.g.sfx.pickup();
        if (e.stored) for (let i = 0; i < 10; i++) this.g.spawn({ x: pl.x, y: pl.y - 4, z: 14, vx: (Math.random() - 0.5) * 30, vy: (Math.random() - 0.5) * 20, vz: 20 + Math.random() * 20, life: 0.6, kind: "glint", col: "#fff0c0", emit: true, g: 40 });
        const def = ITEMS[e.item], id = e.item;
        if (def.opensOnPickup) this.g.later(0.5, () => { if (this.g.screens.is("play")) this.g.read(id); });
        break;
      }
      case "itemDropped":
        this.g.sfx.thud();
        for (let i = 0; i < 6; i++) this.g.spawn({ x: e.x + (Math.random() - 0.5) * 8, y: e.y, z: 2, vx: (Math.random() - 0.5) * 14, vz: 8, life: 0.6, kind: "dust", col: "#8a8478", g: 20 });
        if (e.reason !== "drop") this.g.say(e.reason === "full" ? "PACK FULL - LEFT ON THE GROUND" : "NO ROOM - DROPPED ON THE GROUND");
        break;
      case "packFull": this.g.say("YOUR PACK IS FULL"); this.g.sfx.tone(180, 0.1, "square", 0.04); break;
      case "message": this.g.say(e.text); break;
      case "folkSpoke":
        // The golem came up to somebody: what they have to say about it, in the dialogue window. (Bubbles are for what
        // is said round about: folkSay.) Whatever they were in the middle of saying is broken off.
        if (!this.g.screens.is("play")) break;
        this.g.bubbles.delete(e.folk);
        this.g.dialogueUi.say(e.folk, [{ text: e.line }], e.mood);
        break;
      case "folkSay": {
        // Their own talk (to each other, to a keeper, to themselves): the words in a bubble when it is near and the
        // street is not already full of words; otherwise the pictogram from `folkChat` stands. Never the dialogue window.
        const a = actorById(this.g.world, e.folk);
        if (!a || a.area !== this.g.pl.area) break;
        const cur = this.g.bubbles.get(a.id);
        if (e.urgent) { // a reaction to the golem: always put up
          this.g.bubbles.set(a.id, { text: e.line, t: 0, dur: sayTime(e.line), talk: true });
          break;
        }
        const near = Math.hypot(a.x - this.g.pl.x, a.y - this.g.pl.y) < FOLK_EARSHOT;
        const partner = e.to ? this.g.bubbles.get(e.to) : undefined;
        let others = 0;
        for (const [id, b] of this.g.bubbles) if (b.text && id !== a.id && id !== e.to && b.t < b.dur - 0.3) others++;
        if (!near || (others >= FOLK_MAX_LINES && !partner?.talk && !cur?.talk)) break;
        if (partner?.talk && e.to) this.g.bubbles.delete(e.to); // in turn: one side of a talk at a time
        this.g.bubbles.set(a.id, { text: e.line, t: 0, dur: sayTime(e.line), talk: true });
        break;
      }
      case "folkChat": {
        const a = actorById(this.g.world, e.folk);
        if (a && a.area === this.g.pl.area && !this.g.bubbles.get(a.id)?.text) this.g.bubbles.set(a.id, { icon: e.icon, t: 0, dur: 1.5 });
        break;
      }
      case "analyzed":
        // one chime per prop, however many plans it held
        if (this.lastAnalyzed.prop !== e.prop || this.g.t - this.lastAnalyzed.t > 0.2) this.g.sfx.analyzed();
        this.lastAnalyzed = { prop: e.prop, t: this.g.t };
        break;
      case "learned":
        this.g.sfx.insight(); this.g.eyeBoost = 1.5;
        this.g.say(learnedText(e.flag));
        break;
      case "thought":
        this.g.monologue.push(e.line);
        break;
      case "harvestHit": {
        const tree = e.kind === "tree" || e.kind === "towntree" || e.kind === "log" || e.kind === "stump";
        const hide = e.kind.startsWith("goblin_"); // (sticks and skins)
        if (tree || hide) this.g.sfx.thud(); else this.g.sfx.clink();
        this.g.shake(e.depleted ? 0.35 : 0.12, e.depleted ? 2 : 1);
        if (e.depleted && !tree) this.g.sfx.smash();
        // a stump has no crown: only chips of wood, thrown from low down
        const crown = tree && !e.stump;
        const cols = e.stump ? ["#5b3d24", "#7a5634"] : tree ? ["#5b3d24", "#7a5634", "#3e6a30", "#5a8a40"] : hide ? ["#7a5a3c", "#553c28", "#96754f"] : ["#8a8392", "#6a6372", "#4b4552"];
        for (let i = 0; i < (e.depleted ? 26 : 10); i++)
          this.g.spawn({ x: e.x + (Math.random() - 0.5) * 12, y: e.y, z: crown && i % 2 ? 20 + Math.random() * 14 : 6 + Math.random() * 6, vx: (Math.random() - 0.5) * 50, vy: (Math.random() - 0.5) * 20, vz: 10 + Math.random() * 30, life: 1 + Math.random(), kind: "debris", col: cols[(Math.random() * cols.length) | 0], g: crown && i % 2 ? 30 : 120 });
        break;
      }
      case "npcHit": {
        // No health is ever shown: a blow is heard, the body flashes (view/hitFx.ts) and raises dust. A death drops the
        // body where it stood (view/fallen.ts), with a heavier thud and a little more dust along its length.
        const theirs = actorById(this.g.world, e.npc);
        // (somebody's horse or wagon: a slap and a tuft of hair, or a knock on wood with a few splinters off it. Neither comes to harm)
        if (theirs?.beast || theirs?.rig) {
          const wood = !!theirs.rig && theirs.rig.what !== "tent";
          this.g.sfx.thud();
          if (theirs.beast) this.struck(e.npc, e, e.actor); else if (wood) this.g.sfx.noise(0.06, 0.1, "bandpass", 1300, 3);
          for (let i = 0; i < 5; i++)
            this.g.spawn({ x: e.x + (Math.random() - 0.5) * 16, y: e.y + 1, z: 5 + Math.random() * 10, vx: (Math.random() - 0.5) * 44, vy: (Math.random() - 0.5) * 18, vz: 8 + Math.random() * 20, life: 0.5 + Math.random() * 0.3, kind: wood ? "debris" : "dust", col: wood ? (Math.random() < 0.5 ? "#7a5634" : "#9a6c3e") : Math.random() < 0.5 ? "#8a7458" : "#b09c80", g: wood ? 120 : 70 });
          break;
        }
        if (e.immune) { this.g.sfx.clink(); break; }
        this.g.sfx.thud();
        this.struck(e.npc, e, e.actor);
        if (e.dead) { this.g.bubbles.delete(e.npc); this.g.sfx.noise(0.18, 0.16, "lowpass", 420, 1, 0.12); this.g.shake(0.25, 1.8); }
        for (let i = 0; i < (e.dead ? 9 : 6); i++)
          this.g.spawn({ x: e.x + (Math.random() - 0.5) * (e.dead ? 24 : 10), y: e.y + 1, z: 4 + Math.random() * 12, vx: (Math.random() - 0.5) * 50, vy: (Math.random() - 0.5) * 20, vz: 8 + Math.random() * 28, life: 0.5 + Math.random() * (e.dead ? 1 : 0.3), kind: "dust", col: Math.random() < 0.5 ? "#8a8478" : "#a09a8c", g: 40, size: e.dead && Math.random() < 0.4 ? 2 : 1 });
        break;
      }
      case "slimeHit": {
        // a wet slap and droplets of its ooze (with grit from a rock slime); many more when it bursts
        this.struck(e.slime, e, e.actor);
        this.g.sfx.noise(0.12, 0.12, "lowpass", 900, 4, 0, 250);
        this.g.sfx.tone(e.dead ? 260 : 340, e.dead ? 0.22 : 0.1, "sine", 0.12, e.dead ? 70 : 180);
        const cols = e.rock ? ["#b5b0a4", "#8b877e", "#66625c", "#8fe6d8"] : ["#8fdc6a", "#58b348", "#37823a"];
        for (let i = 0; i < (e.dead ? 18 : 6); i++)
          this.g.spawn({ x: e.x + (Math.random() - 0.5) * 8, y: e.y, z: 2 + Math.random() * 5, vx: (Math.random() - 0.5) * 50, vy: (Math.random() - 0.5) * 20, vz: 14 + Math.random() * 28, life: 0.5 + Math.random() * 0.4, kind: "debris", col: cols[(Math.random() * cols.length) | 0], g: 130 });
        break;
      }
      case "skeletonHit": {
        // a dry crack, and chips of bone thrown off; a broken one comes apart in a spray of them
        this.struck(e.skeleton, e, e.actor);
        this.g.sfx.noise(0.08, e.dead ? 0.16 : 0.1, "bandpass", 2400, 3, 0, 700);
        this.g.sfx.tone(e.dead ? 180 : 240, e.dead ? 0.2 : 0.08, "square", 0.05, e.dead ? 60 : 120);
        if (e.dead) this.g.shake(0.2, 1.4);
        const cols = ["#f3efe6", "#d8cfb8", "#a69d86", "#7a7360"];
        for (let i = 0; i < (e.dead ? 22 : 7); i++)
          this.g.spawn({ x: e.x + (Math.random() - 0.5) * 8, y: e.y, z: 4 + Math.random() * (e.dead ? 16 : 10), vx: (Math.random() - 0.5) * 54, vy: (Math.random() - 0.5) * 22, vz: 12 + Math.random() * 30, life: 0.5 + Math.random() * (e.dead ? 0.8 : 0.4), kind: "debris", col: cols[(Math.random() * cols.length) | 0], g: 130 });
        break;
      }
      case "animalHit": {
        // a thud and a tuft of hair; the golem's blows flash the body as they do anyone's
        this.struck(e.animal, e, e.actor);
        this.g.sfx.thud();
        if (e.dead) this.g.sfx.noise(0.2, 0.08, "lowpass", 500, 2, 0.05, 200);
        for (let i = 0; i < (e.dead ? 14 : 5); i++)
          this.g.spawn({ x: e.x + (Math.random() - 0.5) * 10, y: e.y + 1, z: 3 + Math.random() * 9, vx: (Math.random() - 0.5) * 44, vy: (Math.random() - 0.5) * 18, vz: 8 + Math.random() * 22, life: 0.5 + Math.random() * 0.4, kind: "dust", col: Math.random() < 0.5 ? "#8a7458" : "#b09c80", g: 70 });
        break;
      }
      case "animalCall":
        // quieter with distance; a howl carries further than the rest
        this.animalCall(e.call, Math.hypot(e.x - this.g.pl.x, e.y - this.g.pl.y));
        break;
      case "buildableHurt": this.wrecked(e); break;
      case "buildableRepaired": {
        // a knock for each stroke, and a brighter one when it can be used again or is whole
        const near = this.g.volAt(e.x, e.y);
        if (near > 0.08) {
          this.g.sfx.noise(0.05, 0.1 * near, "bandpass", 1500, 3); this.g.sfx.tone(240, 0.06, "square", 0.025 * near, 170);
          if (e.works || e.done) { this.g.sfx.tone(520, 0.18, "triangle", 0.05 * near); this.g.sfx.tone(780, 0.24, "triangle", 0.035 * near, undefined, 0.07); }
        }
        for (let i = 0; i < (e.works || e.done ? 12 : 3); i++) this.g.spawn({ x: e.x + (Math.random() - 0.5) * 16, y: e.y + 1, z: 2 + Math.random() * 14, vx: (Math.random() - 0.5) * 26, vz: 8 + Math.random() * 16, life: 0.45, kind: "spark", col: "#ffd890", emit: true, g: 60 });
        break;
      }
      case "messCleaned":
        for (let i = 0; i < 4; i++) this.g.spawn({ x: e.x + (Math.random() - 0.5) * 12, y: e.y + (Math.random() - 0.5) * 6, z: 1, vx: (Math.random() - 0.5) * 22, vy: (Math.random() - 0.5) * 8, vz: 6 + Math.random() * 8, life: 0.6, kind: "dust", col: Math.random() < 0.5 ? "#8a8478" : "#a39c8c", g: 20 });
        break;
      case "deconstructed":
        this.g.sfx.clink(); this.g.sfx.noise(0.2, 0.1, "bandpass", 900, 2);
        for (let i = 0; i < 12; i++) this.g.spawn({ x: e.x + (Math.random() - 0.5) * 10, y: e.y, z: e.kind === "torch" || e.kind === "banner" ? 10 : 4, vx: (Math.random() - 0.5) * 40, vy: (Math.random() - 0.5) * 16, vz: 10 + Math.random() * 20, life: 0.7, kind: "debris", col: Math.random() < 0.5 ? "#7a5634" : "#6a6372", g: 120 });
        break;
      case "openStation":
        // E on a station: the bench, the smelter, the anvil or the core bench, each the same screen under its own name (content/crafting.ts).
        if (e.actor === this.g.world.playerId && this.g.screens.is("play") && isStation(e.station)) this.g.craftUi.open(e.station, e.prop);
        break;
      case "openCharger":
        if (e.actor === this.g.world.playerId && this.g.screens.is("play")) this.g.chargerUi.open(e.prop);
        break;
      case "dug": {
        // A dig stroke: earth thuds and flies brown, stone rings and flies grey. A layer giving out, and the
        // stair coming open, are said in words (the sim only reports what happened).
        const stone = e.material === "stone";
        if (stone) this.g.sfx.clink(); else this.g.sfx.thud();
        this.g.shake(e.opened ? 0.6 : 0.12, e.opened ? 3 : 1);
        const cols = stone ? ["#8a8392", "#6a6372", "#4b4552"] : ["#4e3c2a", "#5a4630", "#3e2e20"];
        for (let i = 0; i < (e.opened ? 32 : 12); i++)
          this.g.spawn({ x: e.x + (Math.random() - 0.5) * 30, y: e.y + (Math.random() - 0.5) * 20, z: 2 + Math.random() * 6, vx: (Math.random() - 0.5) * 50, vy: (Math.random() - 0.5) * 20, vz: 14 + Math.random() * 30, life: 0.8 + Math.random() * 0.6, kind: "debris", col: cols[(Math.random() * cols.length) | 0], g: 120 });
        if (e.actor !== this.g.world.playerId) break;
        if (e.opened) { this.g.sfx.smash(); this.g.say("THE VAULT GIVES WAY. THE OLD STAIR IS OPEN: WALK DOWN INTO IT FROM ITS SOUTH END"); }
        else if (e.next === "stone") this.g.say("THE EARTH IS OUT. FALLEN STONE LIES UNDER IT: THAT NEEDS A PICKAXE HEAD");
        break;
      }
      case "openStorage":
        // E on a storage prop: its screen (pack beside chest). Only the player's own use, from the play screen.
        if (e.actor === this.g.world.playerId && this.g.screens.is("play")) this.g.storageUi.open(e.prop);
        break;
      case "openCorpse":
        if (e.actor === this.g.world.playerId && this.g.screens.is("play")) this.g.lootUi.open(e.corpse);
        break;
      case "openShop":
        // (the keeper's window makes way for what they have laid out)
        if (e.actor !== this.g.world.playerId) break;
        this.g.dialogueUi.close();
        if (this.g.screens.is("play")) this.g.shopUi.open(e.keeper);
        break;
      case "openBoard":
        if (e.actor === this.g.world.playerId && this.g.screens.is("play")) this.g.boardUi.open();
        break;
      case "joinedGuild":
        this.g.sfx.pickup();
        this.g.say("YOU ARE NOW A MEMBER OF THE ADVENTURER'S GUILD");
        break;
      case "questTaken":
        this.g.sfx.pickup();
        this.g.say(`QUEST ACCEPTED: ${questDef(e.quest)?.name ?? ""}`);
        break;
      case "questReady":
        this.g.sfx.tone(660, 0.12, "triangle", 0.05); this.g.sfx.tone(880, 0.2, "triangle", 0.05, undefined, 0.1);
        this.g.say(`${questDef(e.quest)?.name ?? ""}: READY TO HAND IN`);
        break;
      case "coins":
        // money come by, or handed over: a chink of coin, and how much
        if (e.actor !== this.g.world.playerId) break;
        this.g.sfx.coins();
        // (over a shop's counter both purses are there to be seen: screens/shop.ts)
        if (!this.g.screens.has("shop")) this.g.gains.coins(e.n);
        break;
      case "manageActor":
        // E on a worker: its management screen (state, core, orders). The golem's thought about a body with no
        // core (content/monologue.ts) still fires from this event.
        if (e.actor === this.g.world.playerId && this.g.screens.is("play") && actorById(this.g.world, e.target)) this.g.manageUi.open(e.target);
        break;
      case "coreSlotted": {
        // The core seam's feedback (sim/power.ts), both ways. In: the latch, a hum, embers, the core flaring as it
        // boots before it settles to its faint idle glow. Out: the latch, the hum falling, a puff of dust.
        const a = actorById(this.g.world, e.target);
        if (!a) break;
        const L = this.g.npcLook(a), name = ITEM_NAMES[e.item];
        if (e.inserted) {
          this.g.sfx.coreIn(e.powered);
          if (e.powered) L.flare = 1;
          this.coreSparks(a, e.powered ? 6 : 5, e.powered); // the latch; the boot animation sparks it again as it lights
          this.g.say(e.powered ? `${name} SLOTTED - IT POWERS ON` : `${name} SLOTTED`);
        } else {
          const ran = coreCheck(a, e.item).sufficient;
          this.g.sfx.coreOut(ran);
          L.flare = 0;
          for (let i = 0; i < 6; i++) this.g.spawn({ x: a.x + (Math.random() - 0.5) * 10, y: a.y, z: 6 + Math.random() * 6, vx: (Math.random() - 0.5) * 14, vz: 4 + Math.random() * 6, life: 0.8, kind: "dust", col: "#8a8478", g: 10 });
          this.g.say(ran ? `${name} TAKEN OUT - IT POWERS DOWN` : `${name} TAKEN OUT`);
        }
        break;
      }
      case "blueprintPlaced":
        // a plan goes down: two quick strokes of chalk, and its ink scattering over the ground
        this.g.sfx.tone(720, 0.04, "triangle", 0.045); this.g.sfx.tone(960, 0.05, "triangle", 0.04, undefined, 0.05);
        for (let i = 0; i < 8; i++) this.g.spawn({ x: e.x + (Math.random() - 0.5) * 18, y: e.y - Math.random() * 6, z: 1, vx: (Math.random() - 0.5) * 16, vz: 6 + Math.random() * 10, life: 0.4 + Math.random() * 0.2, kind: "rune", col: Math.random() < 0.5 ? "#b0daff" : "#5a90e0", emit: true, g: 10 });
        break;
      case "blueprintGone":
        this.g.sites.onGone(e.prop);
        this.g.sfx.tone(420, 0.09, "triangle", 0.045, 260);
        for (let i = 0; i < 8; i++) this.g.spawn({ x: e.x + (Math.random() - 0.5) * 16, y: e.y, z: 2 + Math.random() * 12, vx: (Math.random() - 0.5) * 20, vz: 4 + Math.random() * 8, life: 0.4, kind: "rune", col: "#5a90e0", emit: true, g: 20 });
        break;
      // (the flight, the sound and the sparks of building are all view/buildSites.ts: they follow what is seen)
      case "materialPlaced": this.g.sites.onPlaced(e); break;
      case "built": this.g.sites.onBuilt(e); break;
      case "runeAwakened":
        this.g.tele.travelled = true;
        break;
      case "travelled":
        this.g.tele.travelled = true;
        // a short hop changes places under a flash, and the old place's motes stay behind; the first jump cuts to its cutscene
        if (!this.g.tele.first) { this.g.arriveFade = 0.75; this.g.particles = []; }
        break;
      case "step":
        this.g.sfx.step(e.heavy);
        for (let i = 0; i < (e.heavy ? 4 : 2); i++)
          this.g.spawn({ x: pl.x + (Math.random() - 0.5) * 10, y: pl.y, z: 1, vx: (Math.random() - 0.5) * 16, vy: (Math.random() - 0.5) * 6, vz: 8, life: 0.6, kind: "dust", col: "#8a8478", g: 20 });
        if (!e.heavy && !this.g.hasArm) this.g.sfx.scrape();
        break;
      case "taskTick": {
        const a = e.task;
        if (a.kind === "attach") { if (Math.random() < 0.5) this.g.sparkBurst(2); }
        else if (a.kind === "slam") {
          // both arms heave up (a low grind), then swing down (a whoosh) just before the blow lands
          const k0 = (a.t - e.dt) / a.dur, k1 = a.t / a.dur, down = SLAM_FALL;
          if (k0 <= 0.02 && k1 > 0.02) this.g.sfx.slamWindup();
          if (k0 < down && k1 >= down) this.g.sfx.slamSwing();
        }
        else if (a.kind === "clean" && a.target) {
          // a soft brushing, there and back, and a little of it raised
          for (const at of [0.1, 0.6]) if ((a.t - e.dt) / a.dur < at && a.t / a.dur >= at) {
            this.g.sfx.noise(0.13, 0.035, "bandpass", at < 0.5 ? 2100 : 2700, 0.8);
            this.g.spawn({ x: a.target.x + (Math.random() - 0.5) * 8, y: a.target.y + 1, z: 1, vx: (Math.random() - 0.5) * 24, vy: (Math.random() - 0.5) * 8, vz: 6 + Math.random() * 6, life: 0.5, kind: "dust", col: "#8a8478", g: 20 });
          }
        }
        else if (a.kind === "dismantle" && a.target) {
          if (Math.floor(a.t / 0.3) !== Math.floor((a.t - e.dt) / 0.3)) this.g.sfx.clink();
          if (Math.random() < 0.3) this.g.spawn({ x: a.target.x + (Math.random() - 0.5) * 10, y: a.target.y, z: 4 + Math.random() * 8, vx: (Math.random() - 0.5) * 20, vz: 8, life: 0.5, kind: "dust", col: "#8a8478", g: 30 });
        }
        else if (a.kind === "scan" && e.actor === pl.id) {
          // the eye reads the pattern: a rising run of data chirps up to the fire point
          const fire = a.dur * 0.85, k0 = (a.t - e.dt) / fire, k1 = a.t / fire;
          if (k0 <= 0 && k1 > 0) this.g.sfx.scanStart();
          if (k1 < 1 && Math.floor(k1 * 9) !== Math.floor(k0 * 9)) this.g.sfx.scanTick(k1);
        }
        else if (a.kind === "craft") {
          if (Math.floor(a.t / 0.25) !== Math.floor((a.t - e.dt) / 0.25)) {
            this.g.sfx.clink();
            if (a.target) for (let i = 0; i < 2; i++) this.g.spawn({ x: a.target.x + (Math.random() - 0.5) * 14, y: a.target.y - 6, z: 8, vx: (Math.random() - 0.5) * 30, vz: 12 + Math.random() * 14, life: 0.4, kind: "spark", col: "#e8d8a0", emit: true, g: 120 });
          }
        }
        else if (a.kind === "carve") {
          const c = this.g.area.ritualPos;
          const k = Math.floor(a.t / 0.22), kp = Math.floor((a.t - e.dt) / 0.22);
          if (k !== kp && a.t < a.dur - 0.3) {
            this.g.sfx.clink();
            const ang = 0.26 + Math.random() * 1.05, r = 44 + Math.random() * 13;
            for (let i = 0; i < 4; i++) this.g.spawn({ x: c.x + Math.cos(ang) * r, y: c.y + Math.sin(ang) * r, z: 1, vx: (Math.random() - 0.5) * 40, vy: (Math.random() - 0.5) * 30, vz: 20 + Math.random() * 20, life: 0.4, kind: "spark", col: "#d0c0ff", emit: true, g: 120 });
            this.g.spawn({ x: c.x + Math.cos(ang) * r, y: c.y + Math.sin(ang) * r, z: 1, vz: 6, life: 1, kind: "dust", col: "#8a8690", g: 4 });
          }
        }
        break;
      }
      case "cue":
        if (e.cue === "clank") { this.g.sfx.clank(); this.g.shake(0.1, 1); }
        else if (e.cue === "scrape") this.g.sfx.scrape();
        else if (e.cue === "dud") this.g.sfx.fizzle();
        else if (e.cue === "runeDud") this.runeRefused(e.x, e.y);
        else if (e.cue === "scrapeDust") {
          this.g.sfx.scrape();
          for (let i = 0; i < 4; i++) this.g.spawn({ x: e.x, y: e.y, z: 2, vx: (Math.random() - 0.5) * 20, vz: 8, life: 0.8, kind: "dust", col: "#9a96a0", g: 20 });
        } else if (e.cue === "push") {
          this.g.sfx.thud();
          this.g.shake(0.2, 1);
          for (let i = 0; i < 6; i++) this.g.spawn({ x: e.x + (Math.random() - 0.5) * 16, y: e.y + 2, z: 20 + Math.random() * 10, vx: (Math.random() - 0.5) * 10, life: 1.5, kind: "debris", col: "#6a6372", g: 80 });
        }
        break;
      case "equipped":
        this.g.sfx.clank();
        this.g.shake(0.15, 1);
        this.g.sparkBurst(14);
        break;
      case "gearOn": case "gearOff":
        // Gear is light: a soft wicker creak and a quiet line (nothing like the iron arm's clank, sparks and shake).
        if (e.actor !== this.g.world.playerId) break;
        if (ITEMS[e.item].worn) this.g.sfx.tone(e.t === "gearOn" ? 700 : 420, 0.14, "triangle", 0.05); // a rune: a soft chime
        else if (e.t === "gearOn") this.g.sfx.strap(); else this.g.sfx.unstrap();
        this.g.say(e.t === "gearOn" ? (e.slot === "back" ? `${ITEM_NAMES[e.item]} ON YOUR BACK` : `${ITEM_NAMES[e.item]} EQUIPPED`) : `${ITEM_NAMES[e.item]} TAKEN OFF`);
        break;
      case "crafted":
        if (e.actor === this.g.world.playerId) { this.g.sfx.place(); this.g.say(`MADE ${e.n} ${ITEM_NAMES[e.item]}`); }
        break;
      case "containerOpened":
        this.g.sfx.open();
        for (let i = 0; i < 8; i++) this.g.spawn({ x: e.x + (Math.random() - 0.5) * 12, y: e.y, z: 6, vx: (Math.random() - 0.5) * 20, vz: 10, life: 1, kind: "dust", col: "#7a7468", g: 10 });
        break;
      case "doorUnlocked": this.g.sfx.unlock(); break;
      case "wallBroken": {
        this.g.sfx.smash();
        this.g.shake(0.7, 3.5);
        const cx = e.x, cy = e.y;
        for (let i = 0; i < 40; i++)
          this.g.spawn({ x: cx + (Math.random() - 0.5) * 16, y: cy + (Math.random() - 0.5) * 20, z: 4 + Math.random() * 18, vx: (Math.random() - 0.5) * 120, vy: (Math.random() - 0.5) * 60, vz: 20 + Math.random() * 60, life: 1.6 + Math.random(), kind: "debris", col: ["#8a8392", "#6a6372", "#4b4552"][(Math.random() * 3) | 0], g: 160, size: Math.random() < 0.4 ? 2 : 1 });
        for (let i = 0; i < 40; i++)
          this.g.spawn({ x: cx + (Math.random() - 0.5) * 24, y: cy + (Math.random() - 0.5) * 24, z: Math.random() * 20, vx: (Math.random() - 0.5) * 40, vy: (Math.random() - 0.5) * 30, vz: Math.random() * 10, life: 2 + Math.random() * 2, kind: "smoke", col: "#7a7470", g: -2, size: 2 });
        break;
      }
      case "knock": {
        const a = actorById(this.g.world, e.folk);
        if (a && a.area === this.g.pl.area && this.g.volAt(e.x, e.y) >= 0.15) this.g.sfx.thud();
        break;
      }
      case "guardSwing": {
        const a = actorById(this.g.world, e.folk);
        if (a && a.area === this.g.pl.area) { if (isTribal(a)) this.g.sfx.clubSwing(); else this.g.sfx.slamSwing(); }
        break;
      }
      case "stoneThrown":
        this.g.sfx.sling(this.g.volAt(e.x, e.y));
        break;
      case "stoneLanded":
        // (on the golem it is `golemHurt` that is heard) a tick on the ground, and grit
        if (!e.hit) this.g.sfx.pebble(this.g.volAt(e.x, e.y));
        for (let i = 0; i < 5; i++)
          this.g.spawn({ x: e.x + (Math.random() - 0.5) * 4, y: e.y, z: e.hit ? 9 : 1, vx: (Math.random() - 0.5) * 34, vy: (Math.random() - 0.5) * 16, vz: 8 + Math.random() * 14, life: 0.3 + Math.random() * 0.25, kind: "dust", col: Math.random() < 0.5 ? "#8b877e" : "#6a5a44", size: 1 });
        break;
      case "rattle":
        this.g.sfx.bones();
        for (let i = 0; i < 6; i++)
          this.g.spawn({ x: e.x + (Math.random() - 0.5) * 24, y: e.y, z: 6 + Math.random() * 5, vx: (Math.random() - 0.5) * 20, vy: 0, vz: 6 + Math.random() * 8, life: 0.35 + Math.random() * 0.25, kind: "dust", col: "#d8cfb8", size: 1 });
        break;
      case "campCleared": {
        const site = wildSite(e.site);
        if (site) this.g.say(`${site.name} IS EMPTY`);
        this.g.sfx.insight();
        this.g.autosave.soon = 2;
        break;
      }
      case "golemHurt": {
        const pl = this.g.pl, dx = pl.x - e.x;
        this.g.hits.set(pl.id, hitFrom(pl, e));
        this.g.sfx.impact();
        this.g.shake(0.2, 1.6);
        for (let i = 0; i < 10; i++)
          this.g.spawn({ x: pl.x - Math.sign(dx) * 5 + (Math.random() - 0.5) * 4, y: pl.y + 1, z: 8 + Math.random() * 8, vx: Math.sign(dx) * 20 + (Math.random() - 0.5) * 50, vy: (Math.random() - 0.5) * 20, vz: 10 + Math.random() * 30, life: 0.5 + Math.random() * 0.4, kind: "debris", col: Math.random() < 0.5 ? "#8a8392" : "#ffb060", g: 150 });
        break;
      }
      case "golemDied":
        this.g.onGolemDied();
        break;
      case "punchSwing":
        this.g.sfx.slamSwing();
        break;
      case "punch": {
        // The fist arrives. On something: a short knock, a small shake and grit off it. On air, only the whoosh.
        if (!e.hit) break;
        this.g.sfx.thud();
        this.g.shake(0.1, 0.8);
        for (let i = 0; i < 7; i++) {
          const ang = Math.random() * Math.PI * 2, v = 12 + Math.random() * 26;
          this.g.spawn({ x: e.x, y: e.y + 2, z: 8 + Math.random() * 5, vx: Math.cos(ang) * v, vy: Math.sin(ang) * v * 0.5, vz: 8 + Math.random() * 14, life: 0.3 + Math.random() * 0.3, kind: "dust", col: Math.random() < 0.5 ? "#8a8478" : "#c0b8a8", g: 60 });
        }
        break;
      }
      case "slam": {
        // Both fists hit the ground: a deep thud, a jolt, a ring of dust driven out as far as the blow reaches
        // (SLAM_RADIUS), and grit thrown up. Whatever was hit adds its own feedback (wallBroken / withstood).
        this.g.sfx.slam();
        this.g.shake(0.28, 2.2);
        for (let i = 0; i < 28; i++) {
          const ang = ((i + Math.random()) / 28) * Math.PI * 2, life = 0.5 + Math.random() * 0.35, v = (SLAM_RADIUS * (0.75 + Math.random() * 0.35)) / life;
          this.g.spawn({ x: e.x + Math.cos(ang) * 4, y: e.y + Math.sin(ang) * 2, z: 1, vx: Math.cos(ang) * v, vy: Math.sin(ang) * v * 0.6, vz: 6 + Math.random() * 10, life, kind: "dust", col: Math.random() < 0.5 ? "#8a8478" : "#a09a8c", g: 20, size: Math.random() < 0.35 ? 2 : 1 });
        }
        for (let i = 0; i < 12; i++)
          this.g.spawn({ x: e.x + (Math.random() - 0.5) * 12, y: e.y + (Math.random() - 0.5) * 4, z: 1, vx: (Math.random() - 0.5) * 50, vy: (Math.random() - 0.5) * 24, vz: 30 + Math.random() * 40, life: 0.5 + Math.random() * 0.4, kind: "debris", col: Math.random() < 0.5 ? "#6a6372" : "#8a8478", g: 150 });
        break;
      }
      case "rubbleHit": {
        // The pick rings on the stone: chips fly and the heap jolts; when the tile gives, a bigger burst and dust.
        this.g.sfx.clink();
        if (e.cleared) this.g.sfx.thud();
        this.g.shake(e.cleared ? 0.4 : 0.15, e.cleared ? 2.5 : 1.2);
        if (!e.cleared) this.g.shudder = { tx: e.tx, ty: e.ty, t: 0.35 };
        for (let i = 0; i < (e.cleared ? 28 : 10); i++)
          this.g.spawn({ x: e.x + (Math.random() - 0.5) * 14, y: e.y + (Math.random() - 0.5) * 10, z: 2 + Math.random() * 10, vx: (Math.random() - 0.5) * 70, vy: (Math.random() - 0.5) * 30, vz: 14 + Math.random() * 40, life: 0.8 + Math.random() * 0.8, kind: "debris", col: ["#8a8392", "#6a6372", "#4c3522"][(Math.random() * 3) | 0], g: 150 });
        for (let i = 0; i < (e.cleared ? 16 : 5); i++)
          this.g.spawn({ x: e.x + (Math.random() - 0.5) * 18, y: e.y + 4, z: Math.random() * 8, vx: (Math.random() - 0.5) * 24, vy: Math.random() * 8, vz: 2 + Math.random() * 6, life: 1 + Math.random(), kind: "dust", col: "#8a8478", g: 6, size: Math.random() < 0.4 ? 2 : 1 });
        break;
      }
      case "rockHit": {
        // The pick goes into the wall: it rings, and chips fly out of the face towards whoever swings; then the rock lets go all at once.
        const a = actorById(this.g.world, e.actor), dx = a ? Math.sign(Math.round((a.x - e.x) / 10)) : 0, dy = a ? Math.sign(Math.round((a.y - e.y) / 10)) : 1;
        const look = e.lode ? LODES[e.lode].look : null, stone = ["#8b858c", "#6a6470", "#a49da6"];
        this.g.sfx.clink();
        if (e.cleared) { this.g.sfx.thud(); if (e.lode && e.lode !== "iron") this.g.sfx.tone(1180, 0.5, "sine", 0.05); }
        this.g.shake(e.cleared ? 0.35 : 0.12, e.cleared ? 2.2 : 1);
        for (let i = 0; i < (e.cleared ? 26 : 9); i++)
          this.g.spawn({ x: e.x + dx * 7 + (Math.random() - 0.5) * 12, y: e.y + dy * 7 + (Math.random() - 0.5) * 8, z: 3 + Math.random() * 12, vx: dx * 22 + (Math.random() - 0.5) * 56, vy: dy * 14 + (Math.random() - 0.5) * 26, vz: 12 + Math.random() * 38, life: 0.7 + Math.random() * 0.6, kind: "debris", col: look && Math.random() < 0.45 ? look[1 + (i % 2)] : stone[i % 3] });
        for (let i = 0; i < (e.cleared ? 14 : 4); i++)
          this.g.spawn({ x: e.x + dx * 8 + (Math.random() - 0.5) * 16, y: e.y + dy * 8 + 2, z: Math.random() * 8, vx: dx * 8 + (Math.random() - 0.5) * 20, vy: Math.random() * 8, vz: 2 + Math.random() * 6, life: 1 + Math.random(), kind: "dust", col: "#8a848c" });
        break;
      }
      case "houseHit": {
        // Somebody at a house's wall (sim/breaking.ts): timber cracks, stone rings, glass goes all over the floor.
        const g = this.g, near = g.volAt(e.x, e.y), mine = e.actor === g.world.playerId, h = houseById(g.area, e.house), a = actorById(g.world, e.actor);
        const dx = a ? Math.sign(Math.round((a.x - e.x) / 10)) : 0, dy = a ? Math.sign(Math.round((a.y - e.y) / 10)) : 1, pane = e.what === "window" || e.what === "glass";
        const m = h && wallsOf(h), hard = e.what === "wall" && m?.gives.item === "stone";
        if (near > 0.08) {
          if (pane) { g.sfx.noise(0.3, 0.2 * near, "highpass", 4200, 1); g.sfx.tone(2100, 0.12, "triangle", 0.05 * near, 1400); g.sfx.tone(2700, 0.2, "sine", 0.03 * near, 1900); }
          else if (hard) { g.sfx.noise(0.08, 0.15 * near, "bandpass", 1700, 3); g.sfx.tone(150, 0.1, "square", 0.05 * near, 90); }
          else { g.sfx.noise(0.09, 0.18 * near, "lowpass", 1000, 2); g.sfx.tone(130, 0.1, "triangle", 0.09 * near, 80); }
          if (e.opened && !pane) { g.sfx.noise(0.45, 0.16 * near, "lowpass", 520, 1); g.sfx.tone(68, 0.3, "sine", 0.12 * near, 40); }
        }
        if (mine) g.shake(e.opened ? 0.35 : 0.14, e.opened ? 2.4 : 1.2);
        const chips = pane ? ["#cfe6ee", "#9fc6d4", "#eef8fb"] : e.what === "door" ? CHIPS.wood : m ? [m.face, m.edge] : CHIPS.stone;
        for (let i = 0; i < (e.opened ? 26 : 9); i++)
          g.spawn({ x: e.x + dx * 7 + (Math.random() - 0.5) * 12, y: e.y + dy * 7 + (Math.random() - 0.5) * 8, z: 3 + Math.random() * 14, vx: dx * 22 + (Math.random() - 0.5) * 56, vy: dy * 14 + (Math.random() - 0.5) * 24, vz: 10 + Math.random() * 34, life: 0.8 + Math.random() * 0.8, kind: "debris", col: chips[(Math.random() * chips.length) | 0], g: 150 });
        if (!pane) for (let i = 0; i < (e.opened ? 14 : 4); i++)
          g.spawn({ x: e.x + dx * 8 + (Math.random() - 0.5) * 16, y: e.y + dy * 8 + 2, z: Math.random() * 8, vx: dx * 8 + (Math.random() - 0.5) * 20, vy: Math.random() * 8, vz: 2 + Math.random() * 6, life: 1 + Math.random(), kind: "dust", col: "#a89c88", g: 4 });
        break;
      }
      case "cameUnder": if (e.actor === this.g.world.playerId) this.g.say(`YOU ARE UNDER ${e.name}`); break;
      case "withstood": {
        // The debris takes the blow and holds: a heavy impact, a smaller shake than a break, chips and
        // dust off its face, and the debris itself jolts. Nothing in the world changes.
        this.g.sfx.impact();
        this.g.shake(0.3, 2);
        if (e.tx !== undefined && e.ty !== undefined) this.g.shudder = { tx: e.tx, ty: e.ty, t: 0.45 };
        for (let i = 0; i < 14; i++)
          this.g.spawn({ x: e.x + (Math.random() - 0.5) * 16, y: e.y + 2, z: 4 + Math.random() * 20, vx: (Math.random() - 0.5) * 60, vy: Math.random() * 24, vz: 10 + Math.random() * 30, life: 0.9 + Math.random() * 0.6, kind: "debris", col: ["#8a8392", "#6a6372", "#4b4552"][(Math.random() * 3) | 0], g: 140 });
        for (let i = 0; i < 16; i++)
          this.g.spawn({ x: e.x + (Math.random() - 0.5) * 20, y: e.y + 3, z: Math.random() * 14, vx: (Math.random() - 0.5) * 24, vy: Math.random() * 10, vz: 2 + Math.random() * 6, life: 1 + Math.random(), kind: "dust", col: "#8a8478", g: 6, size: Math.random() < 0.4 ? 2 : 1 });
        break;
      }
      case "corePlaced": this.g.sfx.place(); this.g.sfx.tone(660, 1, "sine", 0.06); break;
      case "coreStirred": this.g.sfx.coreStir(); break;
      case "coreSeated": {
        this.g.coreSurge = SURGE_DUR;
        this.g.sfx.coreSeat();
        this.g.shake(0.45, 2.2);
        for (let i = 0; i < 46; i++) {
          const a = Math.random() * Math.PI * 2, v = 20 + Math.random() * 62;
          this.g.spawn({ x: e.x + Math.cos(a) * 3, y: e.y + Math.sin(a) * 2, z: 1, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.6, vz: 10 + Math.random() * 36, life: 0.35 + Math.random() * 0.55, kind: "spark", col: Math.random() < 0.6 ? "#8aeeff" : "#ffffff", emit: true, g: 90 });
        }
        break;
      }
      case "carved": this.g.sfx.tone(392, 1.2, "sine", 0.07); break;
      case "runeActivated": this.g.sfx.activate(); this.g.shake(1.5, 1.5); break;
      case "runeDeactivated": this.g.sfx.setHum(0); break;
      case "teleport":
        this.g.tele = { x: e.x, y: e.y, dur: pl.task?.dur ?? 4.6, first: e.first, travelled: false };
        this.g.screens.set(this.g.S.tele);
        // The first jump opens the crossing (screens/crossing.ts): bars in, and the golem's own account of it begins.
        if (e.first) { this.g.letterbox(true); this.g.monologue.pinned = true; playerThinks(this.g.world, "cross.engage"); }
        break;
      case "areaEntered": break;
      case "zoneEntered": {
        // Walked across into another part of the same area (world/zones.ts): no fade, nothing stops; only its name.
        // (Arriving in an area by a door, a stair or a rune is already named by the way taken.)
        const z = e.walked && e.actor === this.g.world.playerId ? zoneById(this.g.area, e.zone) : undefined;
        if (z?.label) this.g.say(z.label);
        // reaching a settlement on foot is an arrival like any other: autosave shortly
        if (z?.kind === "settlement") this.g.autosave.soon = 2;
        break;
      }
      case "dayPhase": this.onDayPhase(e.phase); break;
      case "portal": {
        // Gone by a ladder or a stair (sim/portals.ts): a latch or a footfall, a short fade up from dark, and the name of
        // the place arrived in. The old area's particles stay behind.
        const dest = this.g.world.areas.get(e.toArea), out = dest && portalById(dest, e.to);
        this.g.doorFade = 1; this.g.particles = [];
        if (out?.door) this.g.sfx.open(); else this.g.sfx.step(true);
        if (out?.label) this.g.say(out.label);
        break;
      }
      case "roomEntered": {
        // In at a house's door, or through its wall (sim/step.ts). There is no fade: it is all one place, and the roof
        // lifts (view/roofs.ts). Somebody's home says whose it is, and that this is not a shop (content/homes.ts).
        const h = houseById(this.g.area, e.room);
        if (isHome(e.room)) this.g.say(`${homeLabel(this.g.world, e.room)}. NOBODY ASKED YOU IN`);
        else if (h?.name) this.g.say(h.name);
        this.g.autosaveSoon();
        break;
      }
      case "door":
        // (a leaf swinging near by, whoever it was for)
        if (this.g.volAt(e.x, e.y) >= 0.15) this.g.sfx.latch(this.g.volAt(e.x, e.y), e.open);
        break;
      case "interlude":
        this.g.interlude.begin(e.lines);
        break;
      case "interludeTurn":
        this.g.interlude.turn(); this.g.particles = []; this.g.bubbles.clear();
        break;
      case "jailed":
        this.g.sfx.clank();
        this.g.say("LIE ON THE COT TO SERVE YOUR TIME. OR WAIT");
        break;
      case "released":
        this.g.sfx.open();
        this.g.say("YOUR TIME IS SERVED. THE CELL IS OPEN");
        break;
      case "dialogue":
        this.g.bubbles.delete(e.npc); // (what they were saying to somebody else)
        if (this.g.screens.is("play")) this.g.dialogueUi.open(e.npc, e.script, e.segment);
        break;
      case "npcState": {
        const a = npcActor(this.g.world, e.npc);
        if (!a) break;
        const L = this.g.npcLook(a);
        if (e.awake) {
          L.wakeT = 0;
          this.g.sfx.wakeSputter();
          this.npcSparks(a, 10);
          this.g.later(0.5, () => this.npcSparks(a, 6));
        } else {
          L.sleepT = 0;
          this.g.sfx.powerDown();
          this.g.later(1.1, () => { this.g.shake(0.2, 1); this.npcDust(a); });
        }
        break;
      }
      case "eyeRepaired": {
        const lk = this.g.look;
        lk.sputter = 0; lk.eye = 1;
        this.g.eyeBoost = 2.2;
        this.g.sfx.eyeRepair();
        this.g.shake(0.25, 1);
        this.g.sparkBurst(10);
        for (let i = 0; i < 24; i++)
          this.g.spawn({ x: pl.x + (Math.random() - 0.5) * 4, y: pl.y, z: 18, vx: (Math.random() - 0.5) * 60, vy: (Math.random() - 0.5) * 24, vz: 10 + Math.random() * 40, life: 0.4 + Math.random() * 0.5, kind: "spark", col: Math.random() < 0.5 ? "#bff4ff" : "#7fe8ff", emit: true, g: 110 });
        const by = e.by ? npcActor(this.g.world, e.by) : undefined;
        if (by) this.g.npcLook(by).mendT = 0;
        // (what it is for is said once more as the talk ends: there is nothing on the screen to find it by)
        this.g.dialogueUi.visionHint = true;
        break;
      }
      case "scanRefused":
        // the broken eye tries, and gutters (the golem's own thought says why: content/monologue.ts)
        this.g.look.sputter = 0.35;
        this.g.sfx.spark();
        this.g.sparkBurst(3);
        break;
    }
  }

  /** The day turned (sim/daytime.ts). Under the open sky it is said; where people live, the town answers it. */
  onDayPhase(phase: DayPhase) {
    const a = this.g.area;
    if (!a.base.outdoor || !this.g.screens.is("play")) return;
    const town = tendedAt(a, this.g.pl.x, this.g.pl.y);
    if (phase === "dawn") { this.g.say(town ? "DAWN. THE TOWN PUTS OUT ITS LAMPS." : "DAWN BREAKS."); if (town) this.g.sfx.bell(); }
    else if (phase === "dusk") { this.g.say(town ? "DUSK. THE TOWN LIGHTS ITS LAMPS." : "DUSK. THE LIGHT IS GOING."); if (town) this.g.sfx.bell(); }
    else if (phase === "night") this.g.say("NIGHT FALLS.");
  }

  /** The sounds and dust of a worker's animation cues (workerAnim.ts), quiet when it is far off. */
  workerCue(a: Actor, cue: AnimCue) {
    const near = this.g.volAt(a.x, a.y) > 0.15;
    const dust = (n: number) => { for (let i = 0; i < n; i++) this.g.spawn({ x: a.x + (Math.random() - 0.5) * 12, y: a.y + 1, z: 1, vx: (Math.random() - 0.5) * 22, vy: (Math.random() - 0.5) * 8, vz: 6 + Math.random() * 6, life: 0.6, kind: "dust", col: "#8a7a68", g: 20 }); };
    switch (cue) {
      case "spark": this.coreSparks(a, 9, true); if (near) this.g.sfx.spark(); break;
      case "creak": if (near) this.g.sfx.scrape(); break;
      case "lamp": this.coreSparks(a, 3, true); if (near) this.g.sfx.wakeSputter(); break;
      case "plant": dust(7); if (near) this.g.sfx.thud(); break;
      case "jolt": this.coreSparks(a, 8, false); dust(3); if (near) this.g.sfx.clank(); break;
      case "lampOut": if (near) this.g.sfx.tone(420, 0.25, "sine", 0.03, 110); break;
      case "settle": if (near) this.g.sfx.tone(190, 0.7, "sine", 0.035, 70); break;
    }
  }

  /** A soft rune chime and a burst of motes at (x, y): a worker leaving or arriving through a rune. */
  runeBlip(x: number, y: number, k = 1) {
    const v = this.g.volAt(x, y) * k;
    if (v > 0.05) { this.g.sfx.tone(520, 0.35, "sine", 0.06 * v, 1040); this.g.sfx.tone(780, 0.5, "triangle", 0.04 * v, undefined, 0.07); }
  }

  /**
   * E on a rune that will not carry (dark, or lit with nothing answering it): the fizzle, a jolt, sparks thrown off
   * its ring, and the rune's own sputter (view/runeFx.ts), which updateWorldFx runs and surfaceRuneState reads. (Never
   * the halls' circle: dark, it only ever shows what mana it has, and the golem says what it is short of.)
   */
  runeRefused(x: number, y: number) {
    this.g.sfx.fizzle();
    this.g.runeDud = { x, y, t: 0 };
    this.g.shake(0.25, 1.2);
    for (let i = 0; i < 18; i++) {
      const a = Math.random() * Math.PI * 2, rr = 44 + Math.random() * 13;
      this.g.spawn({ x: x + Math.cos(a) * rr, y: y + Math.sin(a) * rr, z: 1, vx: (Math.random() - 0.5) * 60, vy: (Math.random() - 0.5) * 40, vz: 30 + Math.random() * 30, life: 0.5, kind: "spark", col: Math.random() < 0.5 ? "#ff6a8a" : "#a070ff", emit: true, g: 120 });
    }
  }

  /**
   * Another body walked through a door or off along a road (a worker under orders: sim/jobs.ts). It is only heard:
   * the latch or a footfall where it left, if that was here, else where it came out, if that is here. The view, the
   * fade and the place's name are the player's own (onEvent, "portal").
   */
  workerWalked(e: Extract<SimEvent, { t: "portal" }>) {
    const here = this.g.pl.area, a = actorById(this.g.world, e.actor);
    const from = e.fromArea === here ? portalById(this.g.area, e.from) : undefined;
    const out = !from && a && e.toArea === here ? portalById(this.g.area, e.to) : undefined;
    const at = from ? { x: from.x + from.w / 2, y: from.y + from.h / 2, door: !!from.door } : out && a ? { x: a.x, y: a.y, door: !!out.door } : null;
    if (!at || this.g.volAt(at.x, at.y) < 0.15) return;
    if (at.door) this.g.sfx.open(); else this.g.sfx.step(true);
  }

  /** Another body went through a rune: a chime where it left, if that was in the player's area (its motes are drawn: view/runeBodies.ts). */
  workerTravelled(e: Extract<SimEvent, { t: "travelled" }>) {
    const from = RUNE_NODES[e.from], p = from && from.area === this.g.pl.area ? this.g.area.prop(from.prop) : null;
    if (p) this.runeBlip(p.x, p.y);
  }

  /** Start the hit effect on the body `id`, struck at `at` by the actor `by`. */
  private animalCall(call: "snort" | "bark" | "howl", d: number) {
    const near = Math.max(0, 1 - d / (call === "howl" ? 900 : 320)), sfx = this.g.sfx;
    if (near <= 0) return;
    if (call === "snort") sfx.noise(0.09, 0.07 * near, "bandpass", 1100, 2, 0, 500);
    else if (call === "bark") { sfx.tone(260, 0.09, "sawtooth", 0.05 * near, 150); sfx.tone(240, 0.11, "sawtooth", 0.045 * near, 130, 0.14); }
    else { sfx.tone(300, 0.5, "triangle", 0.06 * near, 520); sfx.tone(520, 1.6, "triangle", 0.05 * near, 330, 0.45); }
  }

  private struck(id: string, at: { x: number; y: number }, by: string) {
    const from = actorById(this.g.world, by);
    if (from) this.g.hits.set(id, hitFrom(at, from));
  }

  /**
   * Embers from a golem's core hatch as a core seats: bright when it powers the body, a few dull ones when too weak.
   * They are the core's own colours (those of the one just taken out, if the socket is empty).
   */
  coreSparks(a: Actor, n: number, bright: boolean) {
    const [s1, s2, dying] = coreRamp(coreLook(a.powerCore) ?? this.g.npcLook(a).worker?.gem).sparks;
    const z = actorDef(a).body.height * 0.55;
    for (let i = 0; i < n; i++)
      this.g.spawn({ x: a.x + (Math.random() - 0.5) * 4, y: a.y + 1, z: z + Math.random() * 3, vx: (Math.random() - 0.5) * 40, vy: (Math.random() - 0.2) * 16, vz: 8 + Math.random() * 24, life: 0.3 + Math.random() * 0.4, kind: "spark", col: bright ? (Math.random() < 0.5 ? s1 : s2) : dying, emit: true, g: 110 });
  }

  npcSparks(a: Actor, n: number) {
    for (let i = 0; i < n; i++)
      this.g.spawn({ x: a.x + (Math.random() - 0.5) * 16, y: a.y - 2, z: 18 + Math.random() * 14, vx: (Math.random() - 0.5) * 50, vy: (Math.random() - 0.5) * 20, vz: 10 + Math.random() * 30, life: 0.3 + Math.random() * 0.4, kind: "spark", col: Math.random() < 0.5 ? "#fff2a0" : "#7fe8ff", emit: true, g: 120 });
  }

  npcDust(a: Actor) {
    for (let i = 0; i < 12; i++)
      this.g.spawn({ x: a.x + (Math.random() - 0.5) * 26, y: a.y, z: 2 + Math.random() * 6, vx: (Math.random() - 0.5) * 24, vz: 6 + Math.random() * 8, life: 1, kind: "dust", col: "#8a8478", g: 14 });
  }
}
