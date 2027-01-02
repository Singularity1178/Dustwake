import type { Arrest, Custody } from "../content/justice";
import type { Explored } from "./explored";
import type { Ledger } from "../sim/renown";
import type { WordState } from "../sim/word";
import type { Corpse } from "../sim/corpses";
import type { QuestRecord } from "../sim/quests";
import { newGuild, type GuildState } from "../sim/guild";
import type { Breach } from "../sim/breach";
import type { Punch } from "../sim/punch";
// The World: everything that is simulated and saved. No DOM, no audio, no
// canvas. Presentation reads it and drains `events`.
import { SeededRng } from "../core/rng";
import type { Facing } from "../golem";
import type { GearSlot, ItemId } from "../content/items";
import type { Effect, Task, Cue } from "../content/tasks";
import type { MessClass, MessKind } from "../content/mess";
import { Area } from "./area";
import type { NpcSpawn } from "../map";
import { AREAS } from "./areas";
import { ACTORS } from "../content/actors";
import { TS } from "../content/tiles";
import { NPCS } from "../content/npcs";
import type { Job } from "./jobs";
import type { Slot } from "../content/inventory";
export type { Slot } from "../content/inventory";
import { START_HOUR, type DayPhase } from "../content/daycycle";
import type { ChatIcon } from "../content/folk";
import type { LodeId } from "../content/geology";
import type { FolkMood } from "../content/talk";
import { populateFolk, type Person, type Life } from "../sim/folk";
import type { ReactionState, Recall } from "../sim/reactions";
import { populateHaulers, type Hauler } from "../sim/haulers";
import { populateSlimes, type Slime } from "../sim/slimes";
import { populateSkeletons, type Skeleton } from "../sim/skeletons";
import { populateWildlife, type Animal } from "../sim/wildlife";
import type { EnergyState } from "../sim/energy";
import type { Beast, Rig, TravelState } from "../sim/travel";
import { populateKeepers, type KeeperState } from "../sim/shops";
import { buildFromSpec, attachLinks, nextSpecId, type AreaSpec } from "./areaSpec";
import type { LodState } from "../sim/lod";
import { actorNamed, presenceChanged } from "./presence";
import { discoverAt, type Discovered } from "./discovery";
import { newZoning, type Zoning } from "./playerZones";
import { newWorkLists, type WorkLists } from "./workLists";
import { newSchedules, type Schedules } from "./schedules";

/** Gear worn on the body, by slot (Actor.gear). */
export type Gear = Partial<Record<GearSlot, ItemId>>;

/** Anything that exists in the world and can perform work: the golem today; NPCs and animals later. */
export interface Actor {
  id: string;
  kind: string;
  definition: string;
  upgrades: string[];
  powerCore: ItemId | null;
  mode: "normal" | "scan";
  job: Job | null;
  jobSeq: number;
  area: string;
  x: number; y: number; vx: number; vy: number;
  facing: Facing;
  /** The way it last walked under input (sim/step.ts: move). A punch turns `facing` to its aim; the legs keep to this. */
  stride?: Facing;
  /** Locomotion: gait phase drives the limp, `steps` counts footfalls. */
  phase: number; moving: boolean; steps: number;
  /** The golem is sprinting (sim/step.ts). Absent or false: walking. */
  sprinting?: boolean;
  task: Task | null;
  /** The golem's punch in progress or just thrown (sim/punch.ts). Absent: none. Saved with the actor. */
  punch?: Punch;
  /** Work waiting to be performed after the current task. */
  queue: Task[];
  /** Ordered slots. Length tracks derived capacity (sim/inventory.ts). Actor-owned so any actor can carry things. */
  inventory: Slot[];
  /** Gear worn on the body, by slot (the basket on the back; sim/gear.ts). Actor-owned like the pack; worn items are not in it. */
  gear: Gear;
  /** The schedule this body is on (World.schedules). Absent: the first. Saved with the actor. */
  schedule?: number;
  /** Optional dialogue identity. The body and art always come from definition. */
  npc?: string;
  /** A name the player gave this body (orderable workers): shown ahead of its kind, "BOB - WORKER GOLEM". Saved with the actor. */
  name?: string;
  /** A generic NPC's identity (townsfolk, sim/folk.ts): name, archetype, traits, look. Generated once, saved. */
  person?: Person;
  /** What a townsperson is doing right now (sim/folk.ts). Saved, so a load resumes mid-stride. */
  life?: Life;
  /** A labour golem's colour and place in its run (sim/haulers.ts). Saved (v29). */
  hauler?: Hauler;
  /** A forest slime's health and hop (sim/slimes.ts). Saved (v33). */
  slime?: Slime;
  /** A dungeon skeleton's behaviour: wander, chase, swing (sim/skeletons.ts). Saved (v41). */
  skeleton?: Skeleton;
  /** A deer or wolf's behaviour (sim/wildlife.ts). Saved (v38). */
  animal?: Animal;
  /** Somebody's horse, ox or ewe, and what goes on wheels behind one: on the road with a party (sim/travel.ts). Saved (v63). */
  beast?: Beast;
  rig?: Rig;
  /** On a journey: which (sim/journeys.ts), and so whose party they are one of. The rest of their day is sim/travel.ts's. Saved (v63). */
  journey?: string;
  /** Up on this actor's back or bench (sim/riding.ts). Saved (v63). */
  riding?: string;
  /** Out of sight in something: a carriage, a tent, an inn. Nobody sees, hears, hits or talks to them. Saved (v63). */
  offstage?: boolean;
  /** A shopkeeper's record (sim/shops.ts): which shop, their name, what they are doing. Saved. */
  keeper?: KeeperState;
  /** Health left (sim/combat.ts). Absent: full. Saved (the golem's since v32, everyone's since v34). */
  hp?: number;
  /** The energy a body with a core that stores it has (sim/energy.ts). Absent: none, nothing waiting to be absorbed. Saved (v35). */
  energy?: EnergyState;
  /** Money on it, in copper (content/money.ts, sim/money.ts). Absent: none. Saved (v49). */
  coins?: number;
  /** An NPC reacting to something the golem did, and what stays with them after (sim/reactions.ts). Saved (v47). */
  reaction?: ReactionState | null;
  recall?: Recall | null;
  /** Hunting the golem, and breaking into a house to get at it (sim/breach.ts). Absent: not. Saved (v62). */
  breach?: Breach;
}

/** A delayed effect. `area` is where it was scheduled: it always applies there, even if the actor has travelled. */
export interface Scheduled { at: number; actor: string; area: string; effect: Effect }

/** Things that happened in the sim this frame, for presentation (audio, particles, UI). */
export type SimEvent =
  /** `byHand`: taken across on a screen (out of a chest, off a body, from a worker), rather than picked up or given. */
  | { t: "itemGained"; actor: string; item: ItemId; stored: boolean; n?: number; byHand?: boolean }
  | { t: "itemDropped"; actor: string; item: ItemId; n: number; x: number; y: number; reason: "drop" | "full" | "overflow" }
  | { t: "packFull"; actor: string; item: ItemId }
  | { t: "message"; text: string; actor?: string }
  | { t: "step"; actor: string; heavy: boolean }
  | { t: "taskTick"; actor: string; task: Task; dt: number }
  | { t: "cue"; cue: Cue; x: number; y: number; actor?: string }
  | { t: "equipped"; actor: string; item: ItemId }
  /** `actor` put gear on (the basket onto its back) / took it off into its pack. */
  | { t: "gearOn"; actor: string; item: ItemId; slot: GearSlot }
  | { t: "gearOff"; actor: string; item: ItemId; slot: GearSlot }
  /** `actor`'s slam landed at (x, y). `hit`: on something slammable (its own event follows: wallBroken / withstood). */
  | { t: "slam"; actor: string; x: number; y: number; hit: boolean }
  /** `actor` threw a punch with arm `arm` (0 stone, 1 iron). */
  | { t: "punchSwing"; actor: string; arm: 0 | 1 }
  /** `actor`'s fist arrived at (x, y). `hit`: on something (that thing's own event follows). */
  | { t: "punch"; actor: string; x: number; y: number; hit: boolean }
  /** A blow landed on something that held (cracked debris without the iron arm). The world is unchanged. */
  | { t: "withstood"; actor: string; x: number; y: number; tx?: number; ty?: number }
  /** A pick head bit into a tile of fallen stone; `cleared`: it broke up and the tile is floor. */
  | { t: "rubbleHit"; actor: string; x: number; y: number; tx: number; ty: number; cleared: boolean }
  /** A pick head bit into a wall underground (sim/mining.ts); `cleared`: it gave, and the tile is floor. `lode`: what was in it (content/geology.ts). */
  /** A blow on a house's wall, door or window (sim/breaking.ts). `opened`: there is a hole there now. */
  | { t: "houseHit"; actor: string; area: string; house: string; what: "wall" | "door" | "window" | "glass"; x: number; y: number; tx: number; ty: number; opened: boolean }
  | { t: "rockHit"; actor: string; x: number; y: number; tx: number; ty: number; cleared: boolean; lode?: LodeId }
  /** `actor`'s blow landed on the slime `slime` at (x, y); `dead`: that killed it. */
  | { t: "slimeHit"; actor: string; slime: string; x: number; y: number; dead: boolean; rock: boolean }
  /** `actor`'s blow landed on the skeleton `skeleton` at (x, y); `dead`: that broke it. */
  | { t: "skeletonHit"; actor: string; skeleton: string; x: number; y: number; dead: boolean }
  /** `actor` (the golem or a wolf) struck the animal `animal` at (x, y); `dead`: that killed it. */
  | { t: "animalHit"; actor: string; animal: string; x: number; y: number; dead: boolean }
  /** An animal made itself heard (sim/wildlife.ts). */
  | { t: "animalCall"; actor: string; call: "snort" | "bark" | "howl"; x: number; y: number }
  /** `actor`'s slam landed on the NPC `npc` at (x, y). `immune`: it did them no harm; `dead`: that killed them. */
  | { t: "npcHit"; actor: string; npc: string; x: number; y: number; immune: boolean; dead: boolean }
  | { t: "containerOpened"; x: number; y: number }
  | { t: "doorUnlocked"; x: number; y: number }
  | { t: "wallBroken"; x: number; y: number }
  | { t: "corePlaced" }
  /** The first jump opens: the aether core rises over the socket at (x, y), then goes home in it. */
  | { t: "coreStirred"; x: number; y: number }
  | { t: "coreSeated"; x: number; y: number }
  | { t: "carved" }
  /** `actor` had to do with the halls' circle, and it did not work: the golem thinks what it is short of (content/monologue.ts: rune.*). */
  | { t: "runeTried"; actor: string }
  /** The halls' circle has all it needs, and is lit; it has lost some of it (the mana ran short), and has gone out. */
  | { t: "runeActivated" }
  | { t: "runeDeactivated" }
  | { t: "teleport"; actor: string; first: boolean; x: number; y: number }
  | { t: "runeAwakened"; rune: string; actor: string }
  | { t: "travelled"; actor: string; from: string; to: string; rune: string }
  | { t: "harvestHit"; actor: string; prop: string; kind: string; x: number; y: number; depleted: boolean; stump?: boolean }
  /** A dig stroke landed (sim/digging.ts): `material` is what it cut, `next` the material now exposed (a layer was cleared), `opened` the column is through. */
  | { t: "dug"; actor: string; prop: string; x: number; y: number; material: string; n: number; next?: string; opened: boolean }
  /** An entrance (content/geography.ts) has been opened: both its ends are passable from now on. */
  | { t: "entranceOpened"; actor: string; entrance: string }
  /** `actor` set down a blueprint of `recipe` (the prop `prop`) at (x, y). */
  | { t: "blueprintPlaced"; actor: string; prop: string; recipe: string; x: number; y: number }
  /** A blueprint was called off (what had been put into it lies beside it). */
  | { t: "blueprintGone"; actor: string; prop: string; x: number; y: number }
  /** `actor` put one unit of `item` into the blueprint `prop` at (x, y). `share` of it stands now; at 1 it is finished, and `built` follows. */
  | { t: "materialPlaced"; actor: string; prop: string; recipe: string; item: ItemId; x: number; y: number; share: number }
  /** `actor` finished a blueprint: `prop` is the thing itself, `from` the blueprint whose place it took. */
  | { t: "built"; actor: string; prop: string; from: string; recipe: string; x: number; y: number }
  /** A buildable took damage, whoever did it (sim/durability.ts). `broke`: it is broken from now on; `destroyed`: there is nothing left of it. */
  | { t: "buildableHurt"; actor?: string; prop: string; kind: string; x: number; y: number; result: "held" | "broke" | "destroyed" }
  /** One stroke of repair on a buildable. `works`: it was broken, and is not any more; `done`: it is whole. */
  | { t: "buildableRepaired"; actor: string; prop: string; kind: string; x: number; y: number; works: boolean; done: boolean }
  /** `actor` cleaned a mess away (sim/mess.ts). */
  | { t: "messCleaned"; actor: string; kind: MessKind; cls: MessClass; x: number; y: number }
  /** A prop was taken apart (its refund went through giveItem). */
  | { t: "deconstructed"; actor: string; prop: string; kind: string; x: number; y: number }
  /** `actor` finished crafting `n` of `item` at a bench (recipe id from content/crafting.ts). */
  | { t: "crafted"; actor: string; recipe: string; item: ItemId; n: number }
  /** `actor` used a work station; presentation opens the station's UI (player only). */
  | { t: "openStation"; actor: string; prop: string; station: string }
  /** `actor` stepped up to a mana charger (sim/charger.ts); presentation opens its screen (player only). */
  | { t: "openCharger"; actor: string; prop: string }
  | { t: "learned"; flag: string }
  | { t: "areaEntered"; actor: string; area: string }
  /**
   * The player came into zone `zone` of `area` (world/zones.ts). `walked`: across the zone's edge, on foot, within the
   * same area (then `from` is the zone left, or null for open country); else they arrived in the area there.
   */
  /** Underground, `actor` has come to be under something that has a name (world/overhead.ts). */
  | { t: "cameUnder"; actor: string; name: string }
  /** The player walked in at a house's door (or through a hole in its wall), or out into the open: `room` is the house's id, or the area's. */
  | { t: "roomEntered"; actor: string; area: string; room: string; from: string }
  /** A house's front door swung open, or fell to (sim/doors.ts). */
  | { t: "door"; area: string; house: string; open: boolean; x: number; y: number }
  | { t: "zoneEntered"; actor: string; area: string; zone: string; from: string | null; walked: boolean }
  /** `actor` walked through portal `from` of `fromArea` (a road, a doorway) and came out of `to` in `toArea`. */
  | { t: "portal"; actor: string; fromArea: string; from: string; toArea: string; to: string }
  /** `actor` addressed NPC actor `npc`; presentation opens `segment` of `script`. */
  | { t: "dialogue"; actor: string; npc: string; script: string; segment: string }
  /** An NPC woke or went dormant (reversible state). */
  | { t: "npcState"; npc: string; awake: boolean }
  /** The golem's eye was mended (by NPC `by`). */
  | { t: "eyeRepaired"; actor: string; by?: string }
  | { t: "powerChanged"; actor: string; powered: boolean }
  /** `actor` slotted `item` into `target`'s body (inserted) or took it out; `powered`: target's state after. The player's event (powerChanged is the target's). */
  | { t: "coreSlotted"; actor: string; target: string; item: ItemId; inserted: boolean; powered: boolean }
  /** `actor` talked to NPC actor `npc`: every time, whether a segment plays (then `dialogue` follows) or only the idle line. */
  | { t: "talkedTo"; actor: string; npc: string }
  | { t: "jobChanged"; actor: string; status: string; reason?: string }
  | { t: "manageActor"; actor: string; target: string }
  /** `actor` used a body that needs power and has never held a core: its management screen stays shut (sim/power.ts: canManage). */
  | { t: "dormantTouched"; actor: string; target: string }
  | { t: "openStorage"; actor: string; prop: string }
  /** `actor` stooped over the body `corpse` (sim/corpses.ts); presentation opens its screen. */
  | { t: "openCorpse"; actor: string; corpse: string }
  /** `keeper` laid out what they sell for `actor` (sim/trade.ts); presentation opens the counter. */
  | { t: "openShop"; actor: string; keeper: string }
  /** `n` of `item` changed hands between `actor` and `keeper` for `coins` coppers: less than nothing, and `actor` paid them (it bought it). */
  | { t: "traded"; actor: string; keeper: string; item: ItemId; n: number; coins: number }
  /** `actor` stepped up to the guild's board (sim/guild.ts); presentation opens its screen. */
  | { t: "openBoard"; actor: string }
  /** `actor` signed up as an adventurer. */
  | { t: "joinedGuild"; actor: string }
  /** `actor` took a quest on, has everything it asks for, handed it in (sim/quests.ts). `quest`: which (content/quests.ts). */
  | { t: "questTaken"; actor: string; quest: string }
  | { t: "questReady"; actor: string; quest: string }
  | { t: "questDone"; actor: string; quest: string }
  /** `actor` came by `n` coppers (or parted with them: negative). */
  | { t: "coins"; actor: string; n: number }
  | { t: "analyzed"; actor: string; prop: string; flag: string }
  /** Golem vision was asked for, and the eye is still broken (sim/analysis.ts: toggleScan). */
  | { t: "scanRefused"; actor: string }
  /** `actor` thought line `line` (content/monologue.ts). Presentation shows it; nothing else reacts. */
  | { t: "thought"; actor: string; line: string }
  /** The calendar clock crossed into another part of the day (sim/daytime.ts). `day`: the day count it happened on. */
  | { t: "dayPhase"; phase: DayPhase; day: number }
  /** `actor` came up to `folk` (a townsperson or a shopkeeper), who had `line` to say about it. Presentation: the dialogue window (sim/folk.ts: folkTalk, sim/shops.ts: keeperTalk). */
  | { t: "folkSpoke"; actor: string; folk: string; line: string; mood: FolkMood }
  /** Townsperson `folk` said something about `icon` to whoever they are talking to (presentation: a speech bubble). */
  | { t: "folkChat"; folk: string; icon: ChatIcon }
  /**
   * `folk` (a townsperson or a shopkeeper) said `line` aloud: to `to` in a conversation of their own, or to nobody (a
   * mutter). Presentation: a speech bubble over the speaker, never the dialogue window (sim/folk.ts, sim/shops.ts).
   */
  | { t: "folkSay"; folk: string; to?: string; line: string; /** A reaction to the golem: shown however full the street is of talk. */ urgent?: boolean }
  /** The picture goes dark, with `lines` to say what goes on meanwhile; `interludeTurn`: it has gone on (sim/interlude.ts). */
  | { t: "interlude"; lines: string[] }
  | { t: "interludeTurn" }
  /** `actor` has been locked up for `hours`; it has served them, and the door stands open (sim/justice.ts). */
  | { t: "jailed"; actor: string; hours: number }
  | { t: "released"; actor: string }
  /** A member of the watch began a spear thrust at the golem (sim/folk.ts). */
  | { t: "guardSwing"; folk: string }
  /** The goblin `folk` let fly with its sling, standing at (x, y); and a stone came down there (`hit`: on the golem). */
  | { t: "stoneThrown"; folk: string; x: number; y: number }
  | { t: "stoneLanded"; x: number; y: number; hit: boolean }
  /** The golem walked through an alarm of bones on a string (the prop `prop`). */
  | { t: "rattle"; prop: string; x: number; y: number }
  /** The last of the camp `site` (content/wildSites.ts) is dead or gone. */
  | { t: "campCleared"; actor: string; site: string; x: number; y: number }
  /** One of the watch is knocking at the door at (x, y) (sim/pursuit.ts). */
  | { t: "knock"; folk: string; x: number; y: number }
  /** The golem lost `amount` health to a blow from (x, y) (sim/combat.ts). */
  | { t: "golemHurt"; actor: string; amount: number; x: number; y: number }
  /** The golem's health reached 0. */
  | { t: "golemDied"; actor: string };

/**
 * Inner-monologue state (saved, sim/monologue.ts). `said`: one-shot lines already
 * thought, in order. `ready`: sim time at which a recurring line may fire again.
 */
export interface MonologueState { said: string[]; ready: Record<string, number> }

export interface World {
  seed: number;
  rng: SeededRng;
  /** Simulation clock (seconds). Advances only while the world simulates. */
  time: number;
  /** Seconds spent in active play (shown on the chapter card that closes the first crossing). */
  playTime: number;
  /**
   * The calendar clock: days since the world began. The fraction is the time of
   * day (0 = midnight, 0.5 = noon). Advances with `time` (sim/daytime.ts); what an
   * hour means is content/daycycle.ts.
   */
  day: number;
  flags: Set<string>;
  areas: Map<string, Area>;
  actors: Actor[];
  /** The dead, where they fell (sim/corpses.ts). Saved (v49). */
  corpses: Corpse[];
  playerId: string;
  scheduled: Scheduled[];
  /** The player golem's inner monologue (saved). */
  monologue: MonologueState;
  events: SimEvent[];
  /** Areas made at runtime (world/areaSpec.ts: floors, caves, outposts), by id. Saved (v20). */
  specs: Map<string, AreaSpec>;
  /** Simulation level of detail (sim/lod.ts). Null: everything is stepped every tick. A host policy, never saved. */
  lod: LodState | null;
  /**
   * Where the golem has been: areas, and the zones of them it has walked into (world/discovery.ts). Saved (v22). What
   * an order screen may name is read from this, never from which areas happen to be loaded.
   */
  discovered: Discovered;
  /** The tiles the golem has seen, for the discovery fog (world/explored.ts). Saved (v56). */
  explored: Explored;
  /** The zones the keeper has painted, and their type labels (world/playerZones.ts). Saved (v25). */
  zoning: Zoning;
  /** The work priority lists Auto-Work goes by (world/workLists.ts). Saved (v26). */
  work: WorkLists;
  /** The schedules a worker can be put on (world/schedules.ts). Saved (v30). */
  schedules: Schedules;
  /** What each settlement knows of the golem, and has written down of it, by zone id (sim/renown.ts). Saved (v45). */
  renown: Record<string, Ledger>;
  /** Word of it going round out of sight, and on the roads (sim/word.ts). Saved (v48). */
  word: WordState;
  /** Locked up, or on its way out of the cell (sim/justice.ts). Saved (v45). */
  custody: Custody | null;
  /** The golem being arrested (sim/justice.ts). Saved (v47). */
  arrest: Arrest;
  /** Every quest the golem has taken on, the finished ones with them (sim/quests.ts). Saved (v50). */
  quests: QuestRecord[];
  /** The adventurers' guild's board, and the papers taken off it (sim/guild.ts). Saved (v50). */
  guild: GuildState;
  /** The parties on the roads near the golem (sim/travel.ts). Null: nobody travels. The host's to turn on, as `lod` is; saved (v63). */
  travel: TravelState | null;
  /** Where the player was last tick: the area and the zone of it (sim/step.ts emits `zoneEntered` on a change). Transient, never saved. */
  focus?: { area: string; zone: string | null; over?: string | null };
}

export function createWorld(seed: number): World {
  const w: World = {
    seed, rng: new SeededRng(seed), time: 0, playTime: 0, day: START_HOUR / 24, flags: new Set(),
    areas: new Map(), actors: [], corpses: [], playerId: "golem", scheduled: [], monologue: { said: [], ready: {} }, events: [],
    specs: new Map(), lod: null, discovered: new Map(), explored: new Map(), zoning: newZoning(), work: newWorkLists(), schedules: newSchedules(),
    renown: {}, word: { step: START_HOUR * 20, road: [] }, custody: null, arrest: { stop: null, halt: null },
    quests: [], guild: newGuild(), travel: null,
  };
  const dungeon = getArea(w, "dungeon");
  // the golem wakes here: the one place it knows
  discoverAt(w, dungeon, dungeon.start.x, dungeon.start.y);
  // The player first; the dungeon's NPCs were spawned by getArea.
  w.actors.unshift(makeActor("golem", "golem", dungeon.id, dungeon.start.x, dungeon.start.y));
  return w;
}

export function makeActor(id: string, kind: string, area: string, x: number, y: number): Actor {
  return {
    id, kind, definition: ACTORS[kind] ? kind : "golem", area, x, y, vx: 0, vy: 0,
    facing: "down", phase: 0, moving: false, steps: 0, task: null, queue: [], inventory: [], gear: {},
    upgrades: [], powerCore: null, mode: "normal", job: null, jobSeq: 0,
  };
}

/** An NPC actor from an area's spawn row. Its inventory starts empty (it is still per actor). */
export function makeNpc(s: NpcSpawn, area: string): Actor {
  const a = makeActor(s.id, NPCS[s.npc]?.actor ?? s.npc, area, s.x, s.y);
  a.kind = "npc";
  a.npc = s.npc;
  if (s.facing) a.facing = s.facing;
  return a;
}

/** Instantiate an area from its definition on first visit (and spawn its NPCs). */
export function getArea(w: World, id: string): Area {
  let a = w.areas.get(id);
  if (!a) {
    const spec = w.specs?.get(id);
    const build = spec ? () => buildFromSpec(spec) : AREAS[id];
    if (!build) throw new Error(`unknown area "${id}"`);
    a = new Area(build());
    a.lastTicked = w.time;
    // the ways down to runtime areas linked under this one (world/areaSpec.ts)
    if (w.specs?.size) attachLinks(w.specs.values(), a);
    if (a.base.ritual) a.initRitual();
    w.areas.set(id, a);
    for (const s of a.base.npcs ?? []) if (!actorById(w, s.id)) w.actors.push(makeNpc(s, id));
    // the people who live here (content/folk.ts: CENSUS), made once from the world seed (never from w.rng)
    populateFolk(w, id);
    // and the keeper of the shop, if this is a shop's room (sim/shops.ts)
    populateKeepers(w, id);
    // and Westwake's labour golems (sim/haulers.ts)
    populateHaulers(w, id);
    // and the slimes of the woods or the dungeon (sim/slimes.ts)
    populateSlimes(w, id);
    // and the skeletons of the dungeon (sim/skeletons.ts)
    populateSkeletons(w, id);
    // and the deer and wolves (sim/wildlife.ts)
    populateWildlife(w, id);
  }
  return a;
}

/** Is there an area called `id`: authored (world/areas.ts) or made at runtime (a spec)? */
export const hasArea = (w: World, id: string) => !!AREAS[id] || !!w.specs?.has(id);

/**
 * Make an area at runtime from a spec (world/areaSpec.ts) and instantiate it. With a `link`, the parent gains its
 * way down at the link point (and keeps it across saves: the spec is saved, the link re-attached on load).
 */
export function createArea(w: World, spec: Omit<AreaSpec, "id"> & { id?: string }): Area {
  const id = spec.id ?? nextSpecId(w.specs, spec.kind, (x) => !!AREAS[x] || w.areas.has(x));
  if (hasArea(w, id)) throw new Error(`area "${id}" already exists`);
  const full: AreaSpec = { ...spec, id };
  w.specs.set(id, full);
  const area = getArea(w, id);
  const parent = full.link && w.areas.get(full.link.area);
  if (parent) attachLinks([full], parent);
  return area;
}

export const player = (w: World) => w.actors.find((a) => a.id === w.playerId)!;
export const actorById = (w: World, id: string) => actorNamed(w, id);
export const areaOf = (w: World, a: Actor) => getArea(w, a.area);
/** The area the player is in — what gets rendered. */
export const currentArea = (w: World) => areaOf(w, player(w));

/**
 * Move an actor to another area (travel). The current task ends; queued work
 * aimed at the area being left is dropped (it could only misfire elsewhere).
 * Inventory travels with the actor untouched.
 */
export function enterArea(w: World, a: Actor, areaId: string, x: number, y: number) {
  const area = getArea(w, areaId);
  area.layAround(Math.floor(x / TS), Math.floor(y / TS));
  a.area = areaId;
  presenceChanged();
  a.x = x; a.y = y; a.vx = 0; a.vy = 0;
  // the golem arriving somewhere is how it comes to know the place (world/discovery.ts); anyone else's travels tell it nothing
  if (a.id === w.playerId) discoverAt(w, area, x, y);
  a.task = null;
  delete a.punch;
  a.queue = a.queue.filter((t) => !t.area || t.area === areaId);
  if (a.job) a.job.nav = null;
  emit(w, { t: "areaEntered", actor: a.id, area: areaId });
}

export const emit = (w: World, e: SimEvent) => { w.events.push(e); };
export const isBodyFlag = (f: string) => f === "golem.arm" || f.startsWith("golem.slot.");
export const actorHasFlag = (a: Actor, f: string) => a.upgrades.includes(f);
export function setActorFlag(a: Actor, f: string, on = true) {
  if (on && !a.upgrades.includes(f)) a.upgrades.push(f);
  if (!on) a.upgrades = a.upgrades.filter((x) => x !== f);
}
// Compatibility for the tutorial and debug keys. Body state is stored only on
// the player actor; sim rules for other actors use actorFlags requirements.
export const hasFlag = (w: World, f: string) => isBodyFlag(f) ? !!player(w)?.upgrades.includes(f) : w.flags.has(f);
export const setFlag = (w: World, f: string) => { if (isBodyFlag(f)) setActorFlag(player(w), f); else w.flags.add(f); };
export const clearFlag = (w: World, f: string) => { if (isBodyFlag(f)) setActorFlag(player(w), f, false); else w.flags.delete(f); };

