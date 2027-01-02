// Host + presentation. Owns the canvas, input, screens, camera, particles,
// audio and rendering. It never mutates the World directly except through sim
// entry points; it reacts to the World's events for sound and particles.
import { isTribal } from "./sim/tribes";
import { TS, WALL_RISE } from "./content/tiles";
import { ITEMS, ITEM_NAMES, type ItemId } from "./content/items";
import { hasItem } from "./sim/inventory";
import { golemGlow } from "./sim/gear";
import { SAMPLE_TALK, toggleGearKit, grantStoryKit, grantBuildKit, teleportTo, type DebugPlace } from "./sim/debug";
import { foundationDemo } from "./sim/debugFoundations";
import { GOLEM_LIGHT } from "./content/gear";
import { CraftingUi } from "./screens/crafting";
import { PackUi } from "./screens/pack";
import { StorageUi } from "./screens/storage";
import { DebugUi } from "./screens/debug";
import { readTouchPref, writeTouchPref } from "./view/touchPrefs";
import { ManageUi } from "./screens/manage";
import { TransferUi } from "./screens/transfer";
import { LootUi } from "./screens/loot";
import { BoardUi } from "./screens/board";
import { ShopUi, SHOP_GAINS_W } from "./screens/shop";
import { ChargerUi } from "./screens/charger";
import { SchematicUi } from "./screens/schematic";
import { DialogueUi } from "./screens/dialogue";
import { IntroCutscene } from "./screens/intro";
import { CrossingCutscene } from "./screens/crossing";
import { MonologueLog, MONO, drawMonologue } from "./ui/monologue";
import { MainMenu } from "./screens/mainMenu";
import { LoadingUi, stepOf, type LoadStep } from "./screens/loading";
import { overworldSteps } from "./overworld";
import { TutorialPromptUi } from "./screens/tutorialPrompt";
import { Tutorial, tipParts, type TipPlace } from "./ui/tutorial";
import { drawTip, layoutTip } from "./ui/tipBox";
import { propDef } from "./content/props";
import { glow } from "./content/mana";
import { VISION_MARKS } from "./content/vision";
import { FLAGS } from "./content/flags";
import { makeCanvas, Sprite, hash2, clamp, lerp, makeSprite } from "./util";
import { GolemPose, type Facing } from "./golem";
import { SPRINT } from "./content/sprint";
import { SprintBlend } from "./view/sprintBlend";
import { gfx, applyGfx } from "./view/gfx";
import { Light, makeLight, computeVis, followLight, applyGlow, Lighting, lightOpts } from "./light";
import { Sfx } from "./audio";
import { buildCircle, CircleArt, CR } from "./circle";
import { coreSeated, runePower } from "./sim/ritual";
import { CIRCLE_SWELL, circleLight, circleMotes } from "./view/circleGlow";
import { SURGE_DUR } from "./view/coreSocket";
import { SurfaceRuneArt } from "./surfaceRune";
import { RUNE_NODES } from "./content/runes";
import { runeState } from "./sim/runes";
import { RUNE_DUD, linkedGlow, runeDudGlow, severedGlow } from "./view/runeFx";
import { drawTextS } from "./font";
import { bindUiText, label, labelS, labelW, hints, inFrame, edge, learnNames, forgetNames } from "./ui/text";
import { uiMetrics, HI_W, HI_H } from "./ui/scale";
import { HotSpots, type UiMouse } from "./ui/spots";
import { createWorld, player, currentArea, hasFlag, setFlag, clearFlag, type World, type SimEvent } from "./world/world";
import type { Area, PropInst } from "./world/area";
import { stepPlayer, stepWorld, addPlayTime } from "./sim/step";
import { interactables, npcInteractables, type Interactable } from "./sim/interact";
import { AreaView } from "./view/areaView";
import { ScreenStack, FRAMED_SCREENS, type Screen } from "./ui/screens";
import { BASE_W, BASE_H, ZOOM_STEPS, ZOOM_DEFAULT, viewSize, nextZoomStep } from "./view/zoom";
import { npcDef } from "./content/npcs";
import { initNpcAnim, stepNpcAnim, type NpcAnim } from "./npcAnim";
import { actorDef } from "./content/actors";
import { workerInput } from "./view/actors";
import { coreRamp } from "./workerArt";
import { initWorkerAnim, stepWorkerAnim, drainCues, type WorkerAnim } from "./workerAnim";
import { VisionView, type VisionCue, type VisionArt } from "./view/vision";
import type { Target } from "./content/tasks";
import { isAwake } from "./sim/dialogue";
import type { Actor } from "./world/world";
import { isHome } from "./content/homes";
import { fireOf, knownIn, lampsOf } from "./sim/homes";
import { tendedAt } from "./world/zones";
import { housesOf, houseUnder } from "./world/houses";
import { archetypeOf, folkPresent, SEATED } from "./sim/folk";
import { profileOf, seesGolem } from "./sim/reactions";
import { sightOutline } from "./sim/senses";
import { folkLantern } from "./view/actors";
import { drawChatIcon, drawSpeech, type SpeechRect } from "./folkArt";
import type { ChatIcon } from "./content/folk";
import { hash01 } from "./content/daycycle";
import { DAY_SECONDS, skyLight, litLevel, sunLevel, clockText, phaseAt, hearthSmoke, type LightHabit } from "./content/daycycle";
import { worldHour, advanceDay, advanceDayTo } from "./sim/daytime";
import { Camera } from "./view/camera";
import { CrossingFx } from "./view/crossingFx";
import { RoadFx } from "./view/roadFx";
import { RuneBodies } from "./view/runeBodies";
import type { Body } from "./view/runeTransit";
import { fireflyPockets } from "./view/fireflies";
import { ParticleSystem, type Particle } from "./view/particles";
import { WorldRenderer } from "./view/worldRenderer";
import { Roofs } from "./view/roofs";
import { BuildSites } from "./view/buildSites";
import { EventReactions } from "./view/reactions";
import { Interpolator } from "./view/interp";
import { exploreFrom } from "./sim/explore";
import { fogArea, hiddenAt, SIGHT_PAST } from "./view/discoveryFog";
import { InterludeView } from "./view/interlude";
import { excused, hoursLeft } from "./sim/justice";
import { TimeFx } from "./view/timeFx";
import { HiHud } from "./view/hudHi";
import { HUD_LEFT } from "./view/menuRail";
import { downloadText, pickTextFile } from "./view/files";
import { SimClock, TICK, GAME_SPEEDS, stepSpeed, type GameSpeed } from "./core/clock";
import { enableLod } from "./sim/lod";
import { enableTravel } from "./sim/travel";
import { liftOf } from "./sim/riding";
import type { PlayerInput, PlayerStepResult } from "./sim/step";
import { Gui, type GuiInput } from "./ui/gui";
import { KeyRepeat } from "./ui/keyRepeat";
import { FLAME_AT } from "./art/propsTurned";
import { NotificationFeed, noteForEvent, type Note } from "./ui/notify";
import { GainFeed, drawGains } from "./ui/gains";
import { Settings, applyPalette, browserStorage, keyLabel, type Action } from "./ui/settings";
import { SaveStore, MemoryBackend, slotName, type LoadResult } from "./world/saveStore";
import { createArea } from "./world/world";
import { SystemMenu } from "./screens/system";
import { DeathUi } from "./screens/death";
import { golemDead, golemHp } from "./sim/combat";
import { DEATH_DUR, BREAK_AT } from "./view/golemDeath";
import { drawHealthBar, healthBarClearance, HealthBarState } from "./view/healthBar";
import { HIT, type Hit } from "./view/hitFx";
import { VitalsFx } from "./view/vitalsFx";
import { manaOf } from "./sim/energy";
import { isCleaning } from "./sim/mess";
import { isRepairing } from "./sim/durability";

/** The number keys that pick a game speed, in GAME_SPEEDS order (pause, 1x, 2x, 4x, 8x). */
const SPEED_KEYS = ["1", "2", "3", "4", "5"];

/** Debug super-speed multiplier. 200% faster = base + 2x base = 3x. */
const DEBUG_SPEED_MULT = 3;

/** Base logical size. HUD and overlay screens are laid out for it (they draw on a base-size UI layer). */
export const W = BASE_W, H = BASE_H;
export { ZOOM_STEPS, ZOOM_DEFAULT, viewSize };
/** Stop running ticks in a frame once the simulation has taken this long (ms): the game runs slow, never frozen. */
const SIM_BUDGET_MS = 12;
const perfNow = () => (globalThis.performance?.now?.() ?? Date.now());

/** Presentation state of one NPC (eased pose, eye, flare). Not saved: derived from flags on load. */
interface NpcLook extends NpcAnim {
  /** A worker body's animation sequencer (workerAnim.ts) and when it was last stepped. */
  worker?: WorkerAnim; seen: number;
}

/** Presentation-only state of the golem's body: boot-up, flicker, hover. */
interface GolemLook { eye: number; core: number; dormant: number; sparkT: number; sputter: number; z: number }

/** Edge actions waiting for a tick. `attack`: a left click on the world, with the aim it was made at. */
interface Latch { use: boolean; attack: { x: number; y: number } | null; slam: boolean; core: boolean; tend: boolean; toggleScan: boolean }
const emptyLatch = (): Latch => ({ use: false, attack: null, slam: false, core: false, tend: false, toggleScan: false });

const newSeed = () => (Math.random() * 4294967296) >>> 0;
/** The words items go by: never someone's name in the interface's casing (ui/text.ts: learnNames). */
const ITEM_WORDS: ReadonlySet<string> = new Set(Object.values(ITEM_NAMES).flatMap((n) => n.toLowerCase().split(/[^a-z']+/)));

/** Seconds the HUD takes to slide in after a cutscene. */
const HUD_SLIDE = 0.7;
/** Where the golem's thoughts start under a cutscene's letterbox (fixed-layer px). */
const CINEMA_TOP = MONO.y + 12;

export class Game {
  /** Base-size (W x H) UI layer: HUD, overlays and chapter cards. */
  ctx: CanvasRenderingContext2D;
  /** World layer: the lit scene, sized to the current view (vw x vh). */
  wctx: CanvasRenderingContext2D;
  /** Current view size in world pixels (W x H at 1x). */
  vw = W; vh = H;
  /** Current (possibly easing) zoom and its animation. */
  zoom = 1;
  zoomAnim: { from: number; to: number; t: number; dur: number } | null = null;
  /** Called when the view size changes (App refits the world canvas). */
  onView: ((w: number, h: number) => void) | null = null;
  scene = makeCanvas(W, H);
  emit = makeCanvas(W, H);
  lighting = new Lighting(W, H);
  npcLooks = new Map<string, NpcLook>();
  /** Speech bubbles over townsfolk (presentation only): what they say to each other or call out, or a pictogram of it. What the golem coming up to them gets is in the dialogue window. */
  bubbles = new Map<string, { text?: string; icon?: ChatIcon; t: number; dur: number; /** A line of talk (one is up at a time in a conversation). */ talk?: boolean }>();
  /** The golem's vision mode overlay (presentation of the sim's scan mode). */
  vision = new VisionView();
  sfx = new Sfx();
  circle: CircleArt = buildCircle();
  /** The sky through the throne room's broken roof: a shaft of moonlight, and the same shaft as a sunbeam. */
  shaft: Sprite;
  sunShaft: Sprite;

  world!: World;
  view!: AreaView;
  screens = new ScreenStack();
  /** Real (presentation) clock: animations run on it even while the world is paused. */
  t = 0;
  /** What it has just come by, at the top right (ui/gains.ts). */
  readonly gains = new GainFeed();
  /** Debug/testing state (not saved, not part of the sim). */
  debugSpeed = false;
  /** The multiplier super speed applies while on (Ctrl+3 uses the default; the debug menu cycles it). */
  debugSpeedMult = DEBUG_SPEED_MULT;
  debugNoclip = false;
  /** Corner readout of the area, position and active debug modes. */
  debugHud = false;
  /** Debug: outline every NPC's body box, and draw the path each one is following. Not saved. */
  debugNpcBoxes = false;
  debugNpcPaths = false;
  debugNpcSight = false;
  /** Debug: the roofs of houses are on (view/roofs.ts). Not saved. */
  get debugRoofs() { return this.roofs.shown; }
  set debugRoofs(on: boolean) { this.roofs.shown = on; }
  debugMsg: { text: string; t: number } | null = null;
  /** The PAD button at the top right of the page (MobileControls.tsx). The debug menu shows or hides it. */
  private touchButton = readTouchPref("button");
  onTouchButton: ((on: boolean) => void) | null = null;
  get debugTouchButton() { return this.touchButton; }
  set debugTouchButton(on: boolean) {
    this.touchButton = on;
    writeTouchPref("button", on);
    this.onTouchButton?.(on);
  }
  /** The camera and its shake (view/camera.ts). */
  cam = new Camera();
  rumbleT = 50;
  eyeBoost = 0;
  /** Cracked debris that took a slam and held shudders for a moment (presentation only). */
  shudder: { tx: number; ty: number; t: number } | null = null;
  /** How much of its mana the circle in view is shown to be getting: it swells to what it gets (sim/ritual.ts: runePower). `circleOf`: whose it is. */
  circlePower = 0;
  private circleOf: Area | null = null;
  look: GolemLook = { eye: 0, core: 0, dormant: 1, sparkT: 2, sputter: 0, z: 0 };
  glight!: Light;
  keys = new Set<string>();
  /** Sprint in Toggle mode (settings: Sprint): switched on, and whether it was the press still held that flipped it. */
  sprintOn = false;
  private sprintFlip = false;
  /** How far the golem's body is into its sprint (presentation: the sim only knows sprinting or not). */
  sprintBlend = new SprintBlend();
  /** A movement key was down at the last play frame. */
  private moveHeld = false;
  pressed = new Set<string>();
  dripT: number[] = [];
  target: Interactable | null = null;
  outImg: ImageData;
  uiTimers: { at: number; fn: () => void }[] = [];
  S!: Record<"title" | "loading" | "tutorialPrompt" | "intro" | "play" | "tele" | "crossing" | "inv" | "loot" | "board" | "shop" | "charger" | "schem" | "crafting" | "storage" | "manage" | "dialogue" | "debug" | "system" | "death", Screen>;
  /** Feedback line (blocked actions, pack full, rune dark...). */
  note: { text: string; t: number } | null = null;
  /** Current rune jump: where the effect plays, how long, and whether it's the first (cinematic) one. */
  tele = { x: 0, y: 0, dur: 4.6, first: true, travelled: false };
  /** The flash of a short rune hop as the view changes places (1 -> 0). */
  arriveFade = 0;
  /** Stepping through a doorway or along a road into the next area: a short fade up from dark. */
  doorFade = 0;
  /** The dark between two moments (sim/interlude.ts). */
  readonly interlude = new InterludeView();
  hideGolem = false;
  /** Blows being shown, by actor id: the golem's and NPCs' (view/hitFx.ts). */
  hits = new Map<string, Hit>();
  /** Presentation of the golem's health: the bar's draining chunk, seconds into its death. */
  healthBar = new HealthBarState();
  /** The look of mending and of energy gained and lost, on the golem and the bar (view/vitalsFx.ts). */
  vitals = new VitalsFx();
  deathT = 0;
  deathUi!: DeathUi;
  /** Seconds left of the surge through the halls' circle as the aether core lands in its socket (view/coreSocket.ts). */
  coreSurge = 0;
  /**
   * Surface rune override during the crossing cutscene (null: follow its flag).
   * t: drawing progress 0..1 (0: bare ground), glow: emissive level (>1 = overdriven pulse), 
   */
  runeAnim: { t: number; glow: number } | null = null;
  /** A rune that refused to carry (E on one that is dark or severed): where it is, and how long its sputter has run (view/runeFx.ts). */
  runeDud: { x: number; y: number; t: number } | null = null;
  runeArtCache: SurfaceRuneArt | null = null;
  /** The surface rune's layered art (not there / being written / written), built on first use. */
  get runeArt() { return (this.runeArtCache ??= new SurfaceRuneArt(this.circle.pixels)); }
  /** Crafting bench screen (screens/crafting.ts). */
  craftUi!: CraftingUi;
  /** Pack / inventory overlay (screens/pack.ts). */
  packUi!: PackUi;
  storageUi!: StorageUi;
  manageUi!: ManageUi;
  transferUi!: TransferUi;
  /** Going through a dead body (screens/loot.ts). */
  lootUi!: LootUi;
  boardUi!: BoardUi;
  shopUi!: ShopUi;
  /** The mana charger's screen (screens/charger.ts). */
  chargerUi!: ChargerUi;
  /** The Ctrl+0 debug menu (screens/debug.ts). */
  debugUi!: DebugUi;
  /** Schematic overlay (screens/schematic.ts). */
  schemUi!: SchematicUi;
  /** Dialogue box overlay (screens/dialogue.ts). */
  dialogueUi!: DialogueUi;
  /** The opening cutscene (screens/intro.ts, script in content/cutscenes.ts). */
  introUi!: IntroCutscene;
  /** The main menu (screens/mainMenu.ts) and the loading screen (screens/loading.ts). */
  mainMenu!: MainMenu;
  loadingUi!: LoadingUi;
  /** The question before it (screens/tutorialPrompt.ts), and the tips themselves (ui/tutorial.ts). */
  tutorialPrompt!: TutorialPromptUi;
  tutorial = new Tutorial();
  /** The golem's inner monologue as shown (ui/monologue.ts); the sim emits `thought` events into it. */
  monologue = new MonologueLog();
  /** Cutscene letterbox: current amount 0..1 and where it is easing to. */
  bars = { v: 0, to: 0 };
  /** How far the HUD has slid into place, 0..1: away under a letterbox, sliding in once control is handed over. */
  hudIn = 1;
  get hudReveal() { return this.hudIn * this.hudIn * (3 - 2 * this.hudIn); }
  /** The first crossing to the surface (screens/crossing.ts, script in content/cutscenes.ts). */
  crossingUi!: CrossingCutscene;
  /** Which way a cutscene has the golem drawn facing (null: as the sim says). Presentation only. */
  gaze: Facing | null = null;
  /** Debug: the calendar clock runs this many times faster (1: normal). Not saved. */
  debugClock = 1;
  /** Under the open sky: seconds until the next bird or cricket. */
  skyT = 3;
  /** Printable characters typed this frame (raw case) and "\b" for Backspace: text fields read these. */
  typed: string[] = [];

  // ---------------------------------------------------------------- Phase 0: engine and UI shell
  /** The particle system (view/particles.ts); `particles` reads and replaces its list. */
  fx = new ParticleSystem();
  get particles(): Particle[] { return this.fx.list; }
  set particles(v: Particle[]) { this.fx.list = v; }
  get shakeT() { return this.cam.shakeT; }
  set shakeT(v: number) { this.cam.shakeT = v; }
  get shakeMag() { return this.cam.shakeMag; }
  set shakeMag(v: number) { this.cam.shakeMag = v; }
  /** The world renderer (view/worldRenderer.ts) and the event-reaction layer (view/reactions.ts). */
  renderer = new WorldRenderer(this);
  /** What is inside the houses: whose room is seen, and what is seen into (view/roofs.ts). */
  roofs = new Roofs();
  reactions = new EventReactions(this);
  /** Bodies going through runes (view/runeBodies.ts), and the staging of the first crossing (view/crossingFx.ts). */
  bodies = new RuneBodies(this);
  crossingFx = new CrossingFx(this);
  /** People on the road: their hooves, wheels, lanterns and fires (view/roadFx.ts). */
  roadFx = new RoadFx(this);
  /** Blueprints going up: the pieces in the air, and how much of each thing stands to the eye (view/buildSites.ts). */
  sites = new BuildSites(this);
  /** The fixed-timestep clock (core/clock.ts), the play screen's game speed, and render interpolation (view/interp.ts). */
  clock = new SimClock(TICK);
  speed: GameSpeed = 1;
  lastSpeed: GameSpeed = 1;
  interp = new Interpolator();
  /** The look of the game speed (view/timeFx.ts: a hush when paused, warm streaks and a vignette as time speeds up). Presentation only. */
  timeFx = new TimeFx();
  /** Edge actions waiting for the next tick: a press on a frame that runs no tick is not lost. */
  latch: Latch = emptyLatch();
  /** The way the golem was being walked when F was pressed: that key, still down, does not call the work off again. Null: none is. */
  private braced: { ix: number; iy: number } | null = null;
  /** A click on what E would use (view/hudHi.ts) uses it on the next tick. */
  mouseUse = false;
  /** The left button went down as an attack (view/hudHi.ts): while it stays down the golem keeps punching. */
  attackHeld = false;
  /** Settings (ui/settings.ts), the notification feed (ui/notify.ts) and the save slots (world/saveStore.ts). */
  settings = new Settings(browserStorage());
  notes = new NotificationFeed();
  store = new SaveStore(new MemoryBackend());
  autosave = { t: 0, soon: -1 };
  /** The high-resolution UI layer (2x the base), its context, and the widget kit that draws on it. */
  hiCanvas!: HTMLCanvasElement;
  /** The fixed 320x180 layer: what is not interface and never scales (cutscene cards, the dialogue box, the letterbox, the main menu). */
  fixedCanvas!: HTMLCanvasElement;
  fctx!: CanvasRenderingContext2D;
  hctx!: CanvasRenderingContext2D;
  gui = new Gui();
  hud!: HiHud;
  systemMenu!: SystemMenu;
  /** The mouse (App.tsx): base-layer px (NaN off the canvas), buttons held, and this frame's edges. */
  mouse = { x: NaN, y: NaN, down: false, rdown: false, pressed: false, released: false, rpressed: false, wheel: 0 };
  /** The mouse as the base-grid screens see it (ui/spots.ts). */
  get uiMouse(): UiMouse {
    const m = this.mouse, L = this.hiLayout();
    return { x: (m.x * L.uw) / W, y: (m.y * L.uh) / H, bx: m.x, by: m.y, down: m.down, pressed: m.pressed, released: m.released, rpressed: m.rpressed, wheel: m.wheel };
  }
  /** The clickable hint on the fixed layer: the cutscenes' "Esc Skip". */
  private skipSpots = new HotSpots();
  /** Keys pressed this frame, kept for the UI layer (it reads them while drawing, after update has cleared `pressed`). */
  uiPressed = new Set<string>();
  /** Menu key auto-repeat (ui/keyRepeat.ts): the held key that repeats, and the key that repeated this frame (the UI layer keeps its copy, as with `uiPressed`). */
  readonly repeat = new KeyRepeat();
  uiRepeat: string | null = null;
  private repeatScreen: Screen | undefined;
  /** Frame and simulation timing (the performance readout and graphs). */
  perf = { fps: 60, ticks: 0, simMs: 0, history: [] as number[], tickHistory: [] as number[], dropped: 0 };

  constructor(public canvas: HTMLCanvasElement, public uiCanvas: HTMLCanvasElement, hiCanvas?: HTMLCanvasElement, fixedCanvas?: HTMLCanvasElement) {
    this.wctx = canvas.getContext("2d")!;
    this.wctx.imageSmoothingEnabled = false;
    this.ctx = uiCanvas.getContext("2d")!;
    this.ctx.imageSmoothingEnabled = false;
    this.fixedCanvas = fixedCanvas ?? makeCanvas(W, H).c;
    this.fctx = this.fixedCanvas.getContext("2d")!;
    this.fctx.imageSmoothingEnabled = false;
    this.outImg = this.wctx.createImageData(W, H);
    this.shaft = this.buildShaft(["#1c2638", "#121a28", "#26324a"]);
    this.sunShaft = this.buildShaft(["#4a3a1c", "#33280f", "#5e4a22"]);
    this.hiCanvas = hiCanvas ?? makeCanvas(HI_W, HI_H).c;
    this.hctx = this.hiCanvas.getContext("2d")!;
    this.fx.onDrip = (p) => this.sfx.drip(this.volAt(p.x, p.y));
    this.notes.onAlert = (n) => this.onAlert(n);
    this.store.onError = (m) => this.notes.push(m, "warn", "store");
    this.settings.onChange(() => this.applySettings());
    this.makeScreens();
    this.reset();
    this.applySettings();
    this.mainMenu.open();
  }

  // ---------------------------------------------------------------- session
  /** Start presenting a world (a fresh session by default, or a loaded one). */
  reset(world: World = createWorld(newSeed())) {
    this.sprintBlend.reset(); this.moveHeld = false;
    this.world = world;
    this.applyLod();
    this.clock.reset(); this.interp.clear(); this.mouseUse = false; this.attackHeld = false;
    this.hits.clear(); this.deathT = 0; this.healthBar.reset(); this.vitals.reset();
    this.latch = emptyLatch();
    this.hud?.reset();
    this.hud?.rail.reset();
    this.view?.dispose();
    const area = currentArea(world);
    this.view = new AreaView(area);
    // The schematic is of the dungeon, wherever the golem is.
    this.schemUi.reset(world);
    const pl = player(world);
    this.glight = makeLight(pl.x, pl.y - 6, GOLEM_LIGHT.rad, GOLEM_LIGHT.col, 0, 0.05, "golem");
    this.dripT = area.drips.map(() => Math.random() * 4);
    this.look = { eye: 0, core: 0, dormant: 1, sparkT: 1.5, sputter: 0, z: 0 };
    // Zoom is not saved: play always starts at the default view (the opening is framed closer: startIntro).
    this.zoomAnim = null;
    this.setZoom(ZOOM_DEFAULT);
    this.cam.x = pl.x - this.vw / 2; this.cam.y = pl.y - this.vh / 2 - 10;
    this.npcLooks.clear(); this.bubbles.clear(); this.sites.reset();
    this.vision.reset(pl.mode === "scan");
    this.tutorial.reset();
    this.dialogueUi.reset();
    this.packUi.reset();
    this.storageUi.reset();
    this.manageUi.reset();
    this.transferUi.reset();
    this.lootUi.reset();
    this.boardUi.reset();
    this.shopUi.reset();
    this.chargerUi.reset();
    this.particles = [];
    this.gains.clear();
    this.circleOf = null;
    this.coreSurge = 0;
    this.shudder = null;
    this.uiTimers = [];
    this.rumbleT = 45 + Math.random() * 30;
    this.note = null; this.arriveFade = 0; this.doorFade = 0; this.interlude.reset(); this.hideGolem = false; this.runeAnim = null; this.runeDud = null; this.gaze = null; this.skyT = 3;
    this.crossingFx.reset();
    this.roadFx.reset();
    this.monologue.reset();
    this.bars = { v: 0, to: 0 };
    this.hudIn = 1;
  }

  /** Present a saved world, resuming straight into play. */
  resume(world: World) {
    this.sprintBlend.reset(); this.moveHeld = false;
    this.sprintOn = false;
    this.reset(world);
    this.look.dormant = 0;
    this.screens.set(this.S.play);
  }

  /** Save the world into a slot of the save store (K: the quick slot). True if it was written. */
  saveGame(slot = "quick"): boolean {
    // never write over a save with a fallen golem
    if (golemDead(this.pl)) return false;
    try {
      const m = this.store.save(slot, this.world);
      this.say("GAME SAVED"); this.sfx.tone(520, 0.1, "triangle", 0.05);
      this.notes.push(`Saved to ${m.label}`, "info", "saved");
      return true;
    } catch { this.say("COULD NOT SAVE"); this.sfx.tone(180, 0.1, "square", 0.04); return false; }
  }
  /** Load a slot (falling back to its backups), or the newest save of all (L: Continue). False if nothing loads. */
  loadGame(slot?: string): boolean {
    let r: LoadResult | null = null;
    try { r = slot ? this.store.load(slot) : this.store.loadLatest(); } catch { r = null; }
    if (!r) { this.say("NO SAVED GAME"); this.sfx.tone(180, 0.1, "square", 0.04); return false; }
    this.resume(r.world);
    this.say("GAME LOADED");
    this.notes.push(`Loaded ${slotName(r.from)}`, "info", "loaded");
    if (r.recovered) this.notes.push(r.recovered, "warn", "recovered");
    return true;
  }

  /** Rebuild the area view when the player has travelled to another area. */
  syncView() {
    const area = currentArea(this.world);
    if (this.view.area === area) return;
    this.view.dispose();
    this.view = new AreaView(area);
    this.sites.reset();
    this.dripT = area.drips.map(() => Math.random() * 4);
    this.glight.vx = -999;
    // new area: snap the camera instead of panning across the map
    const pl = this.pl;
    this.cam.x = clamp(pl.x - this.vw / 2, 0, area.w * TS - this.vw); this.cam.y = clamp(pl.y - 12 - this.vh / 2, 0, area.h * TS - this.vh);
    this.onAreaChanged();
  }

  // ---------------------------------------------------------------- zoom
  /** Apply a zoom level now: resize the world canvas and the scene/emissive/lighting buffers if the view size changes. */
  setZoom(z: number) {
    this.zoom = z;
    const { w, h } = viewSize(z);
    if (w === this.vw && h === this.vh) return;
    // keep the view centred on the same point while it grows/shrinks
    this.cam.x -= (w - this.vw) / 2; this.cam.y -= (h - this.vh) / 2;
    this.vw = w; this.vh = h;
    this.scene = makeCanvas(w, h);
    this.emit = makeCanvas(w, h);
    this.lighting = new Lighting(w, h);
    this.canvas.width = w; this.canvas.height = h;
    this.wctx.imageSmoothingEnabled = false;
    this.outImg = this.wctx.createImageData(w, h);
    if (this.view) {
      const a = this.area;
      this.cam.x = clamp(this.cam.x, 0, a.w * TS - w); this.cam.y = clamp(this.cam.y, 0, a.h * TS - h);
    }
    this.onView?.(w, h);
  }
  /** Ease to a zoom level over `dur` seconds (presentation clock). */
  zoomTo(z: number, dur: number) {
    if (z === this.zoom && !this.zoomAnim) return;
    this.zoomAnim = { from: this.zoom, to: z, t: 0, dur };
  }
  stepZoom(dt: number) {
    const a = this.zoomAnim;
    if (!a) return;
    a.t += dt;
    const k = clamp(a.t / a.dur, 0, 1), e = k * k * (3 - 2 * k);
    this.setZoom(lerp(a.from, a.to, e));
    if (k >= 1) this.zoomAnim = null;
  }
  /** Mouse wheel (App.tsx): discrete zoom steps, on the play screen only. */
  wheel(deltaY: number) {
    this.mouse.wheel += deltaY;
    if (this.gui.wantsWheel || this.gui.modal) return; // a list or slider under the pointer takes the wheel
    if (!this.screens.is("play") || deltaY === 0) return;
    const cur = this.zoomAnim?.to ?? this.zoom;
    const next = nextZoomStep(cur, deltaY);
    if (next === cur) return;
    this.zoomTo(next, 0.25);
    this.sfx.tone(next > cur ? 420 : 560, 0.05, "triangle", 0.03);
  }

  buildShaft(cols: [string, string, string]): Sprite {
    // The shaft has no top. The roof it falls through is out of sight above the view, so the beam must never
    // end on an edge: it keeps the same lean and taper as it climbs, and over its upper half it thins out
    // pixel by pixel until nothing is left of it (FOOT is where it meets the floor: the pool lies below that).
    const FOOT = 150, FADE = 0.55;
    return makeSprite(80, FOOT + 10, 40, FOOT, 1, (p) => {
      for (let y = 0; y < FOOT + 10; y++) {
        const t = y / FOOT;
        const cx = lerp(22, 40, t), hw = lerp(7, 24, t);
        // how much of the beam is there at this height: none at the top, all of it below the fade
        const k = clamp(t / FADE, 0, 1), dens = k * k * (3 - 2 * k);
        for (let x = 0; x < 80; x++) {
          const d = Math.abs(x - cx) / hw;
          if (y > FOOT) {
            const e = ((x - 40) / 26) ** 2 + ((y - FOOT - 2) / 7) ** 2;
            if (e < 1 && (x + y) % 2 === 0) p.g(x, y, 1, 1, cols[2]);
            continue;
          }
          if (d < 1 && (x + y) % 2 === 0 && hash2(x, y, 2) > d * 0.8 && hash2(x, y, 5) < dens) p.g(x, y, 1, 1, d < 0.5 ? cols[0] : cols[1]);
        }
      }
    });
  }

  // ---------------------------------------------------------------- input
  keyDown(k: string) {
    const raw = k;
    k = k.toLowerCase();
    if (!this.keys.has(k)) {
      this.pressed.add(k);
      this.repeat.press(k);
      if (this.repeat.key === k) this.repeatScreen = this.screens.top; // it repeats on the screen it was pressed on
    }
    this.keys.add(k);
    if (raw.length === 1) this.typed.push(raw);
    else if (k === "backspace") this.typed.push("\b");
  }
  keyUp(k: string) { k = k.toLowerCase(); this.keys.delete(k); this.repeat.release(k); }
  pointer() { this.pressed.add("click"); }

  /** Debug keybinds (Ctrl+0..6), wired up in App.tsx. Ctrl+0 opens (or closes) the debug menu. */
  debugKey(n: number) {
    const w = this.world, pl = this.pl;
    const say = (text: string) => { this.debugMsg = { text, t: 0 }; };
    if (n === 0) {
      this.debugUi.toggle();
    } else if (n === 1) {
      // Toggle the iron arm.
      if (this.hasArm) { clearFlag(w, FLAGS.golemArm); say("DEBUG: IRON ARM OFF"); }
      else { setFlag(w, FLAGS.golemArm); say("DEBUG: IRON ARM ON"); }
    } else if (n === 2) {
      // Give the aether core, the rune chisel and the schematic (skipping any
      // already held or already placed).
      const given = grantStoryKit(w, pl);
      this.sfx.tone(520, 0.1, "triangle", 0.05);
      say(given ? "DEBUG: CORE + TOOLS GRANTED" : "DEBUG: ALREADY HAVE CORE + TOOLS");
    } else if (n === 3) {
      this.debugSpeed = !this.debugSpeed;
      say(this.debugSpeed ? "DEBUG: SUPER SPEED ON" : "DEBUG: SUPER SPEED OFF");
    } else if (n === 4) {
      // Building tests: every build knowledge flag (incl. masonry for the brazier),
      // the basket worn on the back (the one in the pack if there is one, else a
      // new one), and enough materials to build one of everything several times.
      grantBuildKit(w, pl);
      say("DEBUG: BUILD + MASONRY + PLANS + BASKET + MATERIALS");
    } else if (n === 6) {
      // Gear and crafting tests (sim/debug.ts): ON grants the crafted and raw materials, the chisel and both runes,
      // wears the basket and unlocks every locked gear slot; OFF locks them again (what they hold returns to the pack).
      const on = toggleGearKit(w, pl);
      this.sfx.tone(on ? 560 : 380, 0.1, "triangle", 0.05);
      say(on ? "DEBUG: GEAR KIT ON - ALL SLOTS UNLOCKED" : "DEBUG: GEAR KIT OFF - SLOTS LOCKED AGAIN");
    } else if (n === 5) {
      // Toggle the mended eye (golem.eye) and the golem vision it unlocks.
      const on = !hasFlag(w, FLAGS.golemEye);
      this.debugSetFlag(FLAGS.golemEye, on);
      say(on ? "DEBUG: EYE REPAIR ON (Z FOR GOLEM VISION)" : "DEBUG: EYE REPAIR OFF");
    }
  }
  has(...k: string[]) { return k.some((x) => this.keys.has(x)); }
  hit(...k: string[]) { return k.some((x) => this.pressed.has(x)); }
  /**
   * Pressed this frame, or a held key repeating (ui/keyRepeat.ts): for moving a cursor through a menu. Actions keep
   * `hit`, so holding a key never uses, crafts or travels twice.
   */
  navHit(...k: string[]) { return this.hit(...k) || (this.repeat.fired !== null && k.includes(this.repeat.fired)); }
  /** Nothing repeats until the next key press (the key was spent on something else, as a remap). */
  stopRepeat() { this.repeat.stop(); this.uiRepeat = null; }

  // ---------------------------------------------------------------- debug menu host (screens/debug.ts)
  /** Set or clear a flag from the debug menu. The mended eye flares as it is, and golem vision goes with it (sim/step.ts). */
  debugSetFlag(flag: string, on: boolean) {
    const w = this.world;
    if (on) setFlag(w, flag); else clearFlag(w, flag);
    if (flag === FLAGS.golemEye && on) this.eyeBoost = 1.5;
  }
  /** Put the player at a debug place (any area): the view and camera follow at once. False if no free spot is near. */
  debugTeleport(p: DebugPlace): boolean {
    const pl = this.pl;
    if (!teleportTo(this.world, pl, p.area, p.x, p.y)) return false;
    this.syncView();
    const a = this.area;
    this.cam.x = clamp(pl.x - this.vw / 2, 0, Math.max(0, a.w * TS - this.vw));
    this.cam.y = clamp(pl.y - 12 - this.vh / 2, 0, Math.max(0, a.h * TS - this.vh));
    this.glight.vx = -999;
    this.particles = [];
    this.drainEvents();
    return true;
  }
  /** A fresh world straight in the dungeon, no intro. */
  debugNewGame() { this.resume(createWorld(newSeed())); this.say("NEW GAME (DEBUG)"); }
  /** The two-area worker fixture (what window.dustwake.foundations() does). */
  debugFoundations() { this.resume(foundationDemo()); this.say("FOUNDATION FIXTURE: A WORKER GATHERS THROUGH THE RUNES."); }
  /** Debug: whoever is nearest says the sample conversation, with answers to pick from (sim/debug.ts). False if nobody is about. */
  debugTalk(): boolean {
    const near = npcInteractables(this.world, this.area).filter((i) => i.actorId && i.kind !== "worker").sort((a, b) => this.dist2(a.x, a.y) - this.dist2(b.x, b.y))[0];
    if (!near?.actorId) return false;
    this.screens.popToBase();
    this.dialogueUi.say(near.actorId, SAMPLE_TALK);
    return true;
  }
  /** Step the view zoom through ZOOM_STEPS (ascending order, wrapping). */
  debugZoom() {
    const cur = this.zoomAnim?.to ?? this.zoom;
    const steps = [...ZOOM_STEPS].sort((x, y) => x - y);
    const next = steps.find((z) => z > cur + 1e-6) ?? steps[0];
    this.zoomTo(next, 0.3);
  }

  // ---------------------------------------------------------------- helpers
  get pl() { return player(this.world); }
  get area() { return currentArea(this.world); }
  get hasArm() { return hasFlag(this.world, FLAGS.golemArm); }
  spawn(p: Partial<Particle> & { x: number; y: number }) { this.fx.spawn(p); }
  shake(t: number, m: number) { this.cam.shake(t, m); }
  dist2(x: number, y: number) { const pl = this.pl, dx = x - pl.x, dy = y - pl.y; return dx * dx + dy * dy; }
  volAt(x: number, y: number) { return clamp(1 - Math.sqrt(this.dist2(x, y)) / 220, 0, 1); }
  later(delay: number, fn: () => void) { this.uiTimers.push({ at: this.t + delay, fn }); }

  sparkBurst(n: number) {
    const pl = this.pl;
    const right = pl.facing === "down" || pl.facing === "left";
    const arm = 6;
    const sx = pl.x + (pl.facing === "up" ? -arm : pl.facing === "down" ? arm : right ? -1 : 1), sy = pl.y - 9 + Math.round(this.look.dormant * 4);
    for (let i = 0; i < n; i++)
      this.spawn({ x: sx, y: sy + 9, z: 13, vx: (Math.random() - 0.5) * 50, vy: (Math.random() - 0.3) * 20, vz: 10 + Math.random() * 30, life: 0.3 + Math.random() * 0.4, kind: "spark", col: Math.random() < 0.5 ? "#fff2a0" : "#ffb040", emit: true, g: 120 });
  }

  // ---------------------------------------------------------------- screens
  makeScreens() {
    const g = this;
    const scr = (id: string, opaque: boolean, update: (dt: number) => void, render: () => void): Screen => ({ id, opaque, t: 0, update, render });
    this.craftUi = new CraftingUi(this);
    this.packUi = new PackUi(this);
    this.storageUi = new StorageUi(this);
    this.manageUi = new ManageUi(this);
    this.transferUi = new TransferUi(this, (id) => this.manageUi.open(id));
    this.manageUi.openTransfer = (id) => this.transferUi.open(id);
    this.lootUi = new LootUi(this);
    this.boardUi = new BoardUi(this);
    this.shopUi = new ShopUi(this);
    this.chargerUi = new ChargerUi(this);
    this.debugUi = new DebugUi(this);
    this.schemUi = new SchematicUi(this);
    this.dialogueUi = new DialogueUi(this);
    this.introUi = new IntroCutscene(this);
    this.mainMenu = new MainMenu(this);
    this.loadingUi = new LoadingUi(this);
    this.tutorialPrompt = new TutorialPromptUi(this);
    this.crossingUi = new CrossingCutscene(this);
    this.systemMenu = new SystemMenu(this);
    this.deathUi = new DeathUi(this);
    this.hud = new HiHud(this);
    // the overlay screens are laid out as a 320x180 box: centred on the scaled UI canvas
    this.screens.drawWith = (sc, draw) => (FRAMED_SCREENS.has(sc.id) ? inFrame(this.ctx, draw) : draw());
    this.S = {
      title: this.mainMenu.screen,
      loading: this.loadingUi.screen,
      tutorialPrompt: this.tutorialPrompt.screen,
      intro: this.introUi.screen,
      play: scr("play", true, (dt) => g.updatePlay(dt), () => g.renderWorldScene()),
      tele: scr("tele", true, (dt) => {
        // the first jump is a cutscene (it runs on into the crossing): Esc skips the whole of it
        if (g.tele.first && g.S.tele.t > 0.2 && (g.hit("escape") || g.skipClicked())) { g.skipCrossing(); return; }
        if (g.teleOver()) return;
        g.teleEffects();
        g.simulate(dt, 1, () => ({ ix: 0, iy: 0, use: false }));
        if (g.teleOver()) return; // the jump may have just happened
        g.presentFrame(dt);
      }, () => {
        g.renderWorldScene();
        const w = g.teleFlash();
        if (w > 0) { g.fctx.fillStyle = `rgba(235,240,255,${w * g.flashK})`; g.fctx.fillRect(0, 0, W, H); }
        if (g.tele.first) g.renderSkipHint(g.S.tele.t);
      }),
      crossing: this.crossingUi.screen,
      crafting: this.craftUi.screen,
      storage: this.storageUi.screen,
      manage: this.manageUi.screen,
      loot: this.lootUi.screen,
      board: this.boardUi.screen,
      shop: this.shopUi.screen,
      charger: this.chargerUi.screen,
      debug: this.debugUi.screen,
      dialogue: this.dialogueUi.screen,
      inv: this.packUi.screen,
      schem: this.schemUi.screen,
      system: this.systemMenu.screen,
      death: this.deathUi.screen,
    };
  }

  // ---------------------------------------------------------------- update
  /** The last update's dt (the folk bubbles age on it while drawing). */
  frameDt = 0;
  /**
   * The environment's clock (presentation only). The world around the golem (drifting motes and leaves, embers, smoke,
   * drips, lamp flicker, foliage sway, rune pulses, worker animation) runs on this, not on the real clock, so it keeps
   * step with the game speed: frozen while paused, twice as fast at 2x, eight times at 8x. `envScale` eases toward the
   * speed in force so a change of speed reads as a change of pace rather than a jump.
   */
  envScale = 1;
  /** Environment seconds this frame (real dt x envScale) and the running total (the env's `t`). */
  envDt = 0;
  envT = 0;
  private stepEnv(dt: number) {
    // Only the play screen has a game speed; under a cutscene or the main menu the scenery keeps its usual 1x.
    const play = this.screens.is("play") || this.worldRunsUnderMenu();
    // Debug super speed is the player's walking speed only, so it must not speed up the scenery.
    const target = play ? this.speed : 1;
    const d = target - this.envScale;
    if (Math.abs(d) < 0.01) this.envScale = target;
    else this.envScale += d * (1 - Math.exp(-dt * 12));
    this.envDt = dt * this.envScale;
    this.envT += this.envDt;
  }
  /** How many things a Poisson process of `perSecond` x env time spawns this frame (at 8x that can be more than one a frame). */
  private rolls(perSecond: number): number {
    const x = perSecond * this.envDt, n = Math.floor(x);
    return n + (Math.random() < x - n ? 1 : 0);
  }
  update(dt: number) {
    this.frameDt = dt;
    this.t += dt;
    this.stepEnv(dt);
    if (this.uiTimers.length) {
      const due = this.uiTimers.filter((u) => u.at <= this.t);
      this.uiTimers = this.uiTimers.filter((u) => u.at > this.t);
      for (const u of due) u.fn();
    }
    this.stepZoom(dt);
    // The speed's look shows over the play screen only (a menu or cutscene over the world puts it away), and only if the setting is on.
    this.timeFx.update(dt, this.speed, this.screens.is("play") && this.settings.bool("timeFx"));
    this.notes.update(dt);
    if (!this.interlude.holding) this.gains.update(dt);
    for (const [id, h] of this.hits) if ((h.t += dt) >= HIT.dur) this.hits.delete(id);
    this.vitals.update(dt, golemHp(this.pl), manaOf(this.pl));
    this.healthBar.update(dt, this.pl, this.vitals);
    if (dt > 0) this.perf.fps += (1 / dt - this.perf.fps) * 0.1;
    // A key held across a change of screen does not carry on repeating into the new one.
    if (this.screens.top !== this.repeatScreen) this.repeat.stop();
    this.repeat.tick(dt, this.keys);
    this.uiPressed = new Set(this.pressed);
    this.uiRepeat = this.repeat.fired;
    this.stepUnderMenu(dt);
    this.screens.update(dt);
    this.stepTutorial(dt);
    this.pressed.clear();
    this.typed.length = 0;
  }

  /**
   * Is the pack, a work station's screen or the Esc menu the screen on top? These overlay the play screen and leave the
   * persistent HUD (health and energy, the hour, the speed bar, the rail) in view, out of reach.
   */
  menuOverPlay(): boolean {
    const top = this.screens.top?.id;
    return (top === "inv" || top === "crafting" || top === "system") && this.screens.has("play");
  }
  /**
   * At the Large UI size the golem menu fills the screen and the HUD would lie over it, so it is put away (the menu
   * shows health and energy itself). At Normal and Compact there is room round the menu and the HUD stays in view.
   */
  hudPutAway(): boolean { return this.screens.top?.id === "inv" && this.settings.str("uiScale") === "large"; }
  /** Does the world go on behind that menu? Yes unless Settings > Game > Pause on menu is on. */
  worldRunsUnderMenu(): boolean { return this.menuOverPlay() && !this.settings.bool("pauseOnMenu"); }

  /**
   * The world's frame while a menu is up and Pause on menu is off: the game speed's ticks with the golem standing
   * (the menu has the keys), and the world's presentation. With it on the world is frozen behind the menu, as the
   * overlay screens always did (the Esc menu only animates it).
   */
  private stepUnderMenu(dt: number) {
    if (!this.menuOverPlay()) return;
    if (this.settings.bool("pauseOnMenu")) { if (this.screens.is("system")) this.animate(dt); return; }
    this.worldFrame(dt, this.speed, () => ({ ix: 0, iy: 0, use: false }), true);
    // the golem fell while the menu was up: the play screen plays out its death
    if (golemDead(this.pl)) { this.systemMenu.close(); this.screens.popToBase(); }
  }

  /** The health bar and the hour, drawn over the menu in front of the world (their place on the play screen is under the overlay). */
  private renderMenuHud() {
    if (this.hudPutAway() || !this.menuOverPlay() || golemDead(this.pl) || this.hudIn <= 0) return;
    this.drawHealth();
    this.renderClock();
    this.renderTrespass();
  }

  /** The health bar, top left; it drops in from above the screen's edge as the HUD arrives. */
  private drawHealth() {
    const e = edge();
    drawHealthBar(this.ctx, this.healthBar, this.pl, this.t, e.l, e.t - Math.round((1 - this.hudReveal) * 26));
  }

  /** One frame of world simulation (whole fixed ticks: at 1x unless told, so cutscenes keep their timing) plus its presentation. */
  worldFrame(dt: number, speed = 1, input: (() => PlayerInput) | null = null, play = false) {
    this.simulate(dt, speed, input, play);
    this.presentFrame(dt);
  }

  /** Presentation that follows the world once a frame, however many ticks ran (none, at a high refresh rate or paused). */
  presentFrame(dt: number) {
    this.syncView();
    if (this.view.flush()) this.glight.vx = -999;
    this.updateWorldFx(dt);
  }

  /**
   * Run the whole fixed ticks (core/clock.ts) owed for `dt` real seconds at `speed`. Each tick: the player's input (if
   * `input` is given: the play screen and the rune jump), the world, then its events. Stops early when another screen
   * comes up over the one simulating, or when the frame's simulation budget is spent (the game runs slow, never frozen).
   */
  simulate(dt: number, speed: number, input: (() => PlayerInput) | null = null, play = false): PlayerStepResult | null {
    const base = this.screens.top, w = this.world, n = this.clock.advance(dt, speed), t0 = perfNow();
    let res: PlayerStepResult | null = null, ran = 0;
    for (let i = 0; i < n; i++) {
      this.interp.capture(w, this.pl.area, { x0: this.cam.x - 96, y0: this.cam.y - 96, x1: this.cam.x + this.vw + 96, y1: this.cam.y + this.vh + 96 });
      if (input) { res = stepPlayer(w, TICK, input()); if (play) addPlayTime(w, TICK); }
      stepWorld(w, TICK);
      if (this.debugClock > 1) advanceDay(w, ((this.debugClock - 1) * TICK * 24) / DAY_SECONDS);
      this.drainEvents();
      ran++;
      if (this.screens.top !== base) { this.clock.reset(); break; }
      if (i < n - 1 && perfNow() - t0 > SIM_BUDGET_MS) { this.perf.dropped += n - 1 - i; this.clock.reset(); break; }
    }
    const p = this.perf;
    p.ticks = ran; p.simMs = perfNow() - t0;
    p.history.push(p.simMs); p.tickHistory.push(ran);
    if (p.history.length > 120) p.history.shift();
    if (p.tickHistory.length > 120) p.tickHistory.shift();
    this.interp.alpha = this.clock.alpha;
    return res;
  }

  updatePlay(dt: number) {
    const w = this.world, pl = this.pl, lk = this.look;
    if (golemDead(pl)) return this.updateDeath(dt);
    // gone dark, with a word on what goes on meanwhile: the world waits, and so do the keys
    if (this.interlude.active) {
      const held = this.interlude.holding;
      this.interlude.update(dt, held && (this.hit("e", "enter", " ", "escape") || this.mouse.pressed));
      if (held) { this.latch = emptyLatch(); return this.presentFrame(dt); }
    }
    // save / load: the quick slot, and Continue (the newest save: world/saveStore.ts)
    // Typing in the build menu's search (view/buildUi.ts), a zone field (view/zoneUi.ts) or a work list's or schedule's name (view/workUi.ts, view/scheduleUi.ts): the keyboard is the field's, so no key moves the golem or does anything else.
    const field = this.hud.build.typing ? this.hud.build : this.hud.zones.typing ? this.hud.zones : this.hud.work.typing ? this.hud.work : this.hud.schedule.typing ? this.hud.schedule : null, typing = !!field;
    if (field) {
      field.keys(this.typed, this.hit("enter"), this.hit("escape"));
      this.pressed.clear(); this.uiPressed = new Set();
    }
    if (this.act("save")) this.saveGame();
    if (this.act("load") && this.loadGame()) return;
    // Esc: the HUD's context menu, the plan or tool in hand, management window, inspector or selection closes first; else the system menu (screens/system.ts)
    if (this.hit("escape") && !this.hud.dismiss()) { this.systemMenu.open(); return this.presentFrame(dt); }
    this.speedKeys();
    this.stepAutosave(dt);
    // overlays
    if (!pl.task) {
      if (this.act("pack")) { this.packUi.open(); return this.worldFrame(dt, this.speed); }
      if (this.act("schematic") && hasItem(pl, "schematic")) { this.schemUi.open(); return this.worldFrame(dt, this.speed); }
      // After crafting at a bench, the bench's plans come back once the work is done.
      if (this.craftUi.pending) { this.craftUi.resume(); if (!this.screens.is("play")) return this.worldFrame(dt, this.speed); }
      // After slotting a core in or out from the management screen, the worker's screen comes back once the reach is done.
      if (this.manageUi.pending) { this.manageUi.resume(); if (!this.screens.is("play")) return this.worldFrame(dt, this.speed); }
    }
    if (!typing && this.act("turn")) this.hud.build.turn();
    const toggleSprint = this.settings.str("sprintMode") === "toggle";
    if (!toggleSprint) this.sprintOn = this.sprintFlip = false;
    else {
      if (!typing && this.act("sprint")) { this.sprintOn = !this.sprintOn; this.sprintFlip = true; }
      // Shift is also the modifier for Shift-click and Shift-drag: a press that turns out to be one of those is not a toggle
      if (this.sprintFlip && (this.mouse.pressed || this.mouse.rpressed)) { this.sprintOn = !this.sprintOn; this.sprintFlip = false; }
      if (!this.held("sprint")) this.sprintFlip = false;
    }
    const sprint = !typing && (toggleSprint ? this.sprintOn : this.held("sprint"));
    let ix = 0, iy = 0;
    if (!typing) {
      if (this.held("left")) ix -= 1;
      if (this.held("right")) ix += 1;
      if (this.held("up")) iy -= 1;
      if (this.held("down")) iy += 1;
    }
    this.moveHeld = !!(ix || iy);
    // E / Enter interact, a left click on the world punches (`punchAt`), Space slams: separate actions, all usable next to anything.
    // Edge actions wait in the latch for the next tick (core/clock.ts), so a press on a frame that runs no tick still
    // lands; while paused they are dropped. The keys are the player's own (settings: Controls).
    const L = this.latch;
    L.use ||= this.act("interact") || this.mouseUse; L.slam ||= !typing && this.act("slam"); L.core ||= this.act("core"); L.tend ||= !typing && this.act("tend"); L.toggleScan ||= this.act("scan");
    this.mouseUse = false;
    if (this.speed === 0) this.latch = emptyLatch();
    // (letting go of a key is no new way to go; another one pressed is)
    const b = this.braced, on = L.tend ? !!(ix || iy) : !!b && !!(ix || iy) && (!ix || ix === b.ix) && (!iy || iy === b.iy);
    this.braced = on ? { ix, iy } : null;
    const res = this.simulate(dt, this.speed, () => {
      const l = this.latch;
      this.latch = emptyLatch();
      const stay = on && (isCleaning(pl) || isRepairing(pl));
      return { ix: stay ? 0 : ix, iy: stay ? 0 : iy, sprint, use: l.use, attack: !!l.attack, aim: l.attack ?? undefined, hold: this.attackHeld && this.mouse.down ? this.aimAtPointer() : undefined, slam: l.slam, core: l.core, tend: l.tend, toggleScan: l.toggleScan, speed: this.debugSpeed ? this.debugSpeedMult : 1, noclip: this.debugNoclip };
    }, true);
    // out of energy: a toggled sprint switches itself off rather than start again on its own later
    if (this.sprintOn && !pl.sprinting && manaOf(pl) < SPRINT.minStart) { this.sprintOn = false; this.say("NOT ENOUGH ENERGY TO SPRINT"); }
    else if (!toggleSprint && sprint && (ix || iy) && this.act("sprint") && !pl.sprinting && manaOf(pl) < SPRINT.minStart) this.say("NOT ENOUGH ENERGY TO SPRINT");
    // golem damage sparks
    lk.sparkT -= dt;
    if (lk.sparkT <= 0) {
      lk.sparkT = 1.5 + Math.random() * 4;
      if (!this.hasArm) { this.sparkBurst(3 + ((Math.random() * 4) | 0)); if (Math.random() < 0.6) this.sfx.spark(); }
      if (Math.random() < 0.12) lk.sputter = 0.25;
    }
    lk.sputter = Math.max(0, lk.sputter - dt);
    // The sputter is the damaged body's: the core keeps flickering (the golem is
    // still damaged), but once the guardian mends the eye it no longer gutters.
    lk.core = lk.sputter > 0 ? (Math.random() < 0.5 ? 0.3 : 0.8) : 1;
    lk.eye = lk.sputter > 0 && !hasFlag(w, FLAGS.golemEye) ? 0.3 : 1;
    lk.dormant = 0;
    this.eyeBoost = Math.max(0, this.eyeBoost - dt);
    if (res) this.target = res.target;
    // rumble events
    // the buried halls groan
    if (!this.area.base.outdoor) this.rumbleT -= dt;
    if (this.rumbleT <= 0) {
      this.rumbleT = 50 + Math.random() * 50;
      this.sfx.rumble();
      this.shake(2.2, 1.5);
      for (let i = 0; i < 30 * this.zoom * this.zoom; i++) this.spawn({ x: this.cam.x + Math.random() * this.vw, y: this.cam.y + Math.random() * this.vh, z: 60 + Math.random() * 40, vz: -10, life: 4, kind: "debris", col: Math.random() < 0.5 ? "#6a6372" : "#4b4552", g: 60 });
    }
    this.presentFrame(dt);
  }

  /** The golem's health ran out (view/reactions.ts): close whatever the HUD had open and start the fall. */
  onGolemDied() {
    this.deathT = 0; this.target = null; this.sprintOn = false; this.hits.delete(this.pl.id);
    this.speed = 1; this.latch = emptyLatch();
    this.autosave.soon = -1;
    this.hud.reset();
    this.sfx.rumble();
  }

  /** The play screen once the golem has fallen: no controls, its death plays out, then the prompt to load a save. */
  private updateDeath(dt: number) {
    this.stepDeath(dt);
    this.worldFrame(dt);
    if (this.deathT >= DEATH_DUR + 0.4) this.deathUi.open();
  }

  /** Advance the death animation: the crash and dust as the body breaks up. */
  stepDeath(dt: number) {
    const before = this.deathT, at = DEATH_DUR * BREAK_AT, pl = this.pl;
    this.deathT += dt;
    if (before < at && this.deathT >= at) {
      this.sfx.smash(); this.shake(0.5, 2.5);
      for (let i = 0; i < 30; i++)
        this.spawn({ x: pl.x + (Math.random() - 0.5) * 18, y: pl.y + (Math.random() - 0.5) * 4, z: Math.random() * 16, vx: (Math.random() - 0.5) * 50, vy: (Math.random() - 0.5) * 16, vz: 4 + Math.random() * 18, life: 0.9 + Math.random(), kind: "dust", col: Math.random() < 0.5 ? "#8a8478" : "#6a6372", g: 24, size: Math.random() < 0.4 ? 2 : 1 });
    }
  }

  /**
   * Is the rune jump over? Then on to what follows it: for the first jump the crossing cutscene, as soon as the
   * golem has gone; for any other, play, once the far rune has given it back (the sim's `materialise`).
   */
  teleOver(): boolean {
    const tl = this.tele;
    if (!(tl.first && tl.travelled) && (this.pl.task || this.S.tele.t <= 0.2)) return false;
    this.sfx.setHum(0);
    if (tl.first && tl.travelled) { this.particles = []; this.crossingUi.start(); return true; }
    if (tl.first) { this.letterbox(false); this.monologue.release(); } // the jump failed: there is no crossing to run on into
    this.screens.set(this.S.play);
    return true;
  }

  /** While the golem pours into the rune: the ground trembling and the rune's own light coming up off it. */
  teleEffects() {
    const p = this.bodies.passage(this.pl), tl = this.tele;
    this.look.eye = 1; this.look.core = 1;
    if (p?.phase !== "depart") return;
    this.shake(0.1, tl.first ? 0.3 + 2.2 * p.k * p.k : 0.9 * p.k * p.k);
    const px = this.circle.pixels;
    for (let n = this.rolls((tl.first ? 70 : 36) * p.k); n > 0; n--) {
      const q = px[(Math.random() * px.length) | 0];
      this.spawn({ x: tl.x + q.x, y: tl.y + q.y, z: 0, vz: 10 + Math.random() * 26, life: 0.8 + Math.random() * 0.5, kind: "rune", col: Math.random() < 0.5 ? "#c0a0ff" : "#80e0ff", emit: true, g: -4 });
    }
  }

  /** How white the view is, 0..1, as the golem is sent: all the way for the first jump, which cuts from it. */
  teleFlash(): number {
    const tl = this.tele, p = this.bodies.passage(this.pl);
    if (p?.phase !== "depart") return 0;
    const from = tl.first ? 0.86 : 0.9;
    return clamp((p.k - from) / (0.99 - from), 0, 1) * (tl.first ? 1 : 0.75);
  }

  /**
   * Esc during the first jump's lift-off: let the sim finish the channel at once (it travels), then end the
   * crossing as if it had played (screens/crossing.ts: the same hour, the same lines thought).
   */
  skipCrossing() {
    const pl = this.pl;
    for (let i = 0; i < 200 && pl.task; i++) stepPlayer(this.world, 0.1, { ix: 0, iy: 0, use: false });
    this.drainEvents();
    this.sfx.setHum(0);
    if (!this.tele.travelled) { this.letterbox(false); this.monologue.release(); this.screens.set(this.S.play); return; }
    this.syncView();
    this.particles = [];
    this.crossingUi.start();
    this.crossingUi.skip();
  }

  // ---------------------------------------------------------------- the hour (content/daycycle.ts)
  /**
   * How lit (0..1) a prop is at this hour. Where people keep the lights (`tended` areas) a lamp follows its kind's
   * habit; anywhere else, and anything the golem built itself, simply stays as it is.
   */
  tendedLevel(p: PropInst, hour = worldHour(this.world)): number {
    if (p.dyn || !tendedAt(this.area, p.x, p.y)) return 1;
    const habit = propDef(p.kind).habit;
    if (habit === "house" || habit === "hearth" || habit === "window") return this.homeLevel(habit, houseUnder(this.area, p.x, p.y)?.id, p.id, hour);
    return habit ? litLevel(habit, p.id, hour) : 1;
  }
  /** The same for what goes by who is at home: candles, a fire, the light in a front window. A shop's window goes by the hour. */
  private homeLevel(habit: LightHabit, house: string | undefined, id: string, hour: number): number {
    if (!house || !isHome(house)) return litLevel(habit, id, hour);
    const at = this.homes.get(house);
    return !at ? 0 : habit === "hearth" ? at.fire : at.lamp;
  }

  /**
   * The homes in view (content/homes.ts): how far up their candles and their fires are, 0 to 1. They go by whoever is in
   * and up (sim/homes.ts), eased here so that a candle is blown out and a fire dies down, instead of both being switched
   * off. Asked a few times a second, not every frame: it takes a look through everybody who lives there.
   */
  private homes = new Map<string, { lamp: number; fire: number; toLamp: number; toFire: number; ask: number }>();
  /** The home the golem is in. `seen`: somebody in there knows it is there (the HUD's eye), and how long the word has been up. */
  house = { id: "", seen: 0, t: 0 };
  private updateHouse(dt: number) {
    const H = this.house, w = this.world, area = this.area;
    const ease = (v: number, to: number, k: number) => (v < to ? Math.min(to, v + dt * k) : Math.max(to, v - dt * k));
    const x0 = this.cam.x / TS - 8, x1 = (this.cam.x + this.vw) / TS + 8, y0 = this.cam.y / TS - 8, y1 = (this.cam.y + this.vh) / TS + 8;
    const near = new Set<string>();
    for (const h of housesOf(area)) if (h.tended && h.x < x1 && h.x + h.w > x0 && h.y < y1 && h.y + h.h > y0) {
      near.add(h.id);
      let at = this.homes.get(h.id);
      const fresh = !at;
      if (!at) this.homes.set(h.id, (at = { lamp: 0, fire: 0, toLamp: 0, toFire: 0, ask: 0 }));
      if ((at.ask -= dt) <= 0) { at.ask = 0.25; at.toLamp = +lampsOf(w, area, h.id); at.toFire = +fireOf(w, area, h.id); }
      if (fresh) { at.lamp = at.toLamp; at.fire = at.toFire; }
      at.lamp = ease(at.lamp, at.toLamp, 3.2); at.fire = ease(at.fire, at.toFire, 0.8);
    }
    for (const id of this.homes.keys()) if (!near.has(id)) this.homes.delete(id);
    const id = this.roofs.inside?.id ?? "";
    if (!isHome(id)) { H.id = ""; return; }
    const seen = +knownIn(w, area, id);
    if (H.id !== id) { Object.assign(H, { id, seen, t: 0 }); return; }
    H.seen = ease(H.seen, seen, 5); H.t += dt;
  }

  /** Debug menu: move the clock on to the next mark of the day. Returns what it now reads. */
  debugAdvanceTime(): string {
    const marks = [0, 5, 6, 7, 12, 19, 20, 21], h = worldHour(this.world);
    advanceDayTo(this.world, marks.find((m) => m > h + 0.01) ?? marks[0]);
    this.drainEvents();
    const now = worldHour(this.world);
    return `${clockText(now)} ${phaseAt(now).toUpperCase()}`;
  }

  /**
   * The surface rune's presentation state: the crossing cutscene's, else what the sim says of it (sim/runes.ts:
   * runeState). Dormant: not yet drawn, bare ground. Linked: its steady pulse. Severed (the circle below is
   * broken, so nothing answers): burning low as embers. While it is refusing someone (`runeDud`), its sputter
   * rides over whichever of those it rests at (view/runeFx.ts); a body going through it fills it
   * with light (view/runeBodies.ts).
   */
  surfaceRuneState(): { t: number; glow: number } {
    if (this.runeAnim) return this.runeAnim;
    const state = runeState(this.world, RUNE_NODES.surface);
    const rest = state === "linked" ? linkedGlow(this.envT) : state === "severed" ? severedGlow(this.envT) : 0;
    const d = this.runeDud, p = this.area.prop(RUNE_NODES.surface.prop);
    const glow = d && p && Math.hypot(p.x - d.x, p.y - d.y) < 4 ? runeDudGlow(d.t, rest, state === "dormant" ? 0.5 : 1) : rest;
    const held = p ? this.bodies.rune(p.x, p.y) : { charge: 0 };
    return { t: state === "dormant" ? 0 : 1, glow: glow + held.charge * held.charge * 0.55 };
  }

  // ---------------------------------------------------------------- CrossingHost (screens/crossing.ts)
  stageBegin() { this.crossingFx.begin(); }
  stageStep(t: number, dt: number, at: Record<string, number>) { this.crossingFx.step(t, dt, at); }
  stageOverlay(t: number, at: Record<string, number>) { this.crossingFx.overlay(t, at); }
  stageFault() { this.crossingFx.fault(); }
  stageEnd() { this.crossingFx.end(); }
  formedFx() { this.crossingFx.formed(); }
  golemBody(): Body { return this.bodies.capture(this.pl); }

  /** First light from the east during the crossing's dawn: a low gold light across the clearing (0 puts it out). */
  sunrise(level: number) {
    if (level <= 0 && !this.view.lights.has("sunrise")) return;
    const pl = this.pl;
    const lt = this.view.dynamicLight("sunrise", () => makeLight(pl.x + 190, pl.y - 30, 330, [1, 0.7, 0.4], 0, 0, "sunrise"));
    lt.int = 0.75 * clamp(level, 0, 1);
  }

  clearParticles() { this.particles = []; }
  anyKey() { return this.pressed.size > 0; }
  /** Wake again: a fresh world, asked about the tutorial like any new game, then the whole opening. */
  wakeAgain() { this.sprintOn = false; this.reset(); this.tutorialPrompt.open(); }
  toTitle() { this.mainMenu.open(); }
  startIntro() { this.particles = []; this.opening = true; this.setZoom(1); this.introUi.start(); }
  stepMenuScene(dt: number) { this.mainMenu.stepScene(dt); }
  renderMenuScene() { this.mainMenu.renderBack(); }

  // ---------------------------------------------------------------- leaving, loading, starting up
  /**
   * Leave the game being played for the main menu. `save`: keep it first, as an autosave (Continue picks it up). False,
   * and nothing is left, if it would not save. A fresh world stands ready behind the menu for New game.
   */
  quitToMenu(save: boolean): boolean {
    if (save) {
      if (golemDead(this.pl)) return false;
      try { this.store.autosave(this.world); }
      catch (e) { this.notes.push(`Could not save: ${(e as Error).message}`, "warn", "autosave"); return false; }
    }
    this.sprintOn = false; this.speed = 1; this.lastSpeed = 1; this.debugClock = 1;
    this.autosave = { t: 0, soon: -1 };
    this.sfx.setHum(0);
    this.reset();
    this.mainMenu.open();
    return true;
  }

  /** Open a save (the newest, or a slot's) from the main menu, behind the loading screen. */
  openSave(slot?: string) {
    let failed = false;
    this.loadingUi.run([
      ...this.landSteps(),
      { label: "Waking the golem", weight: 1, slice: () => { if (this.loadGame(slot)) this.doorFade = 1; else failed = true; return 1; } },
    ], () => this.mainMenu.open(failed ? "That save could not be opened." : ""));
  }

  /** The country's part of the loading, which is done once and kept. */
  private landReady = false;
  private landSteps(): LoadStep[] {
    if (this.landReady) return [];
    const land = stepOf("Laying out the Empire", 6, overworldSteps);
    return [{ ...land, slice: () => { const k = land.slice(); if (k >= 1) this.landReady = true; return k; } }];
  }

  /**
   * Start up (App.tsx): everything slow that a session does once, behind the loading screen, then the main menu. The
   * land itself is made here so that neither a save above ground nor the first way up the stair has to stop for it.
   * `saves`: the browser's store being opened; the menu waits for it (a while), so Continue is there from the start.
   */
  boot(saves?: Promise<unknown>) {
    let opened = !saves;
    const until = this.t + 4;
    saves?.then(() => { opened = true; }, () => { opened = true; });
    this.loadingUi.run([
      ...this.landSteps(),
      { label: "Lighting the lamps", weight: 1.5, slice: () => { this.renderWorldScene(); return 1; } },
      { label: "Dusting off the halls", weight: 0.8, slice: () => { this.mainMenu.renderBack(); return 1; } },
      { label: "Finding your saves", weight: 0.4, slice: () => { if (opened || this.t > until) return 1; this.loadingUi.wait(); return 0; } },
    ], () => this.mainMenu.open());
  }

  // ---------------------------------------------------------------- the tutorial (ui/tutorial.ts)
  private stepTutorial(dt: number) {
    const pack = this.packUi, inPack = this.screens.is("inv") && pack.tab !== "quests";
    // (in play, once the HUD has slid in after a cutscene)
    const place: TipPlace | null = inPack ? (pack.tab as TipPlace) : this.screens.is("play") && this.hudIn >= 1 ? "play" : null;
    if (this.tutorial.update(dt, { world: this.world, place, target: this.target, sprintToggles: this.settings.str("sprintMode") === "toggle" }))
      this.notes.push("Tutorial complete", "info", "tutorial");
  }
  /** A tip's words with the keys the player has set. The pack is on two keys: Tab is the one to teach, while it is bound. */
  private tipLayout(text: string, maxW: number) {
    const key = (a: Action) => { const ks = this.keysFor(a); return keyLabel(a === "pack" && ks.includes("tab") ? "tab" : ks[0] ?? "?"); };
    return layoutTip(tipParts(text, (a) => (a === "move" ? (["up", "left", "down", "right"] as const).map(key).join("/") : key(a))), maxW);
  }
  /** The tip on the play screen: top centre, below the bars, clear of the feed and the notices at the foot. */
  private renderTip() {
    const tip = this.tutorial.tip;
    if (tip?.where !== "play") return;
    const L = this.tipLayout(tip.text, 156), y = edge().t + 24;
    drawTip(this.ctx, L, this.clearOfWindow(L.w, y, L.h), y, tip.alpha);
  }
  renderPackTip(x: number, y: number, w: number) {
    const tip = this.tutorial.tip;
    if (tip && tip.where !== "play") drawTip(this.ctx, this.tipLayout(tip.text, w), x + w / 2, y, tip.alpha);
  }

  /** The cinema dressing alone (letterbox, the golem's thoughts), over a picture a cutscene drew itself. */
  renderCinema() {
    this.renderBars();
    const bar = this.bars.v * this.bars.v * (3 - 2 * this.bars.v);
    drawMonologue(this.fctx, this.monologue, this.t, MONO.y + Math.round((CINEMA_TOP - MONO.y) * bar));
  }

  /** "ESC - SKIP", small in the lower bar of a cutscene that can be skipped (`t`: seconds it has run). */
  renderSkipHint(t: number) {
    const ctx = this.fctx;
    ctx.globalAlpha = clamp((t - 0.6) * 1.5, 0, 1) * 0.85;
    const rects = hints(ctx, [["Esc", "Skip"]], W - 5, H - 9, "#8a8392", "right");
    ctx.globalAlpha = 1;
    this.skipSpots.begin();
    if (t > 0.6) for (const r of rects) this.skipSpots.add("skip", r, { click: () => {}, fixed: true });
    this.skipSpots.glow(ctx, this);
  }
  /** The mouse clicked "Esc Skip" this frame. */
  skipClicked(): boolean { return this.skipSpots.update(this) === "skip"; }

  /** Presentation that follows the world each simulated frame. */
  updateWorldFx(dt: number) {
    const pl = this.pl, area = this.area, edt = this.envDt, et = this.envT;
    if (pl.task || pl.punch || golemDead(pl)) this.sprintBlend.reset();
    else this.sprintBlend.step(edt, !!pl.sprinting, this.moveHeld && pl.moving);
    // camera
    const VW = this.vw, VH = this.vh;
    // (whoever is being talked to, and the golem, are kept clear of the dialogue window: the view goes down by what it takes)
    const talk = this.dialogueUi.framing(), low = talk ? talk.feet + 6 - (talk.top * VH) / H : -Infinity;
    const tx = clamp(pl.x - VW / 2, 0, area.w * TS - VW), ty = clamp(Math.max(pl.y - 12 - VH / 2, low), 0, area.h * TS - VH);
    if (this.crossingFx.stage) this.crossingFx.frame(); else this.cam.follow(tx, ty, dt);
    this.cam.decay(dt);
    if (this.shudder && (this.shudder.t -= dt) <= 0) this.shudder = null;
    // golem light
    const gl = this.glight;
    gl.x = pl.x; gl.y = pl.y - 6;
    gl.gy = pl.y; gl.src = pl.id;
    // The glow is the sim's (sim/gear.ts: golemGlow: the standard glow, or what a worn rune of glow makes of it); the light system applies it.
    applyGlow(gl, golemGlow(this.world, pl));
    followLight(gl, area);
    const base = this.screens.is("tele") ? gl.int : 1.0;
    gl.cur = base * this.look.core * (0.95 + 0.05 * Math.sin(et * 13) * Math.sin(et * 3.1)) + this.eyeBoost * 0.3;
    // a golem part way through a rune lights only as much as there is of it
    gl.cur *= 0.25 + 0.75 * this.bodies.solidity(pl);
    this.bodies.hear();
    this.sites.step(edt);
    // NPCs: eased pose and eye, eye light through the light registry
    this.updateNpcLooks(dt);
    this.roadFx.step(dt, edt);
    this.roofs.update(area, pl.x, pl.y, dt);
    this.updateHouse(dt);
    // light flicker, and the hour: tended lamps are lit and put out with the day, sky light takes the sky's colour
    const hour = worldHour(this.world), sun = sunLevel(hour);
    // (only the lights that can reach the view, and a little beyond it: the rest are not drawn this frame, and are
    // brought up to the moment the frame they come near)
    for (const L of this.view.lightsNear(this.cam.x - 96, this.cam.y - 96, this.cam.x + VW + 96, this.cam.y + VH + 96)) {
      const n = Math.sin(et * 9 + L.seed) * 0.5 + Math.sin(et * 23.7 + L.seed * 2) * 0.3 + Math.sin(et * 3.3 + L.seed) * 0.2;
      L.cur = L.int * (1 - L.flick * gfx.flicker * (0.5 + 0.5 * n));
      if (L.habit === "hearth") L.day = 0.16 + 0.84 * this.homeLevel("hearth", L.house, L.owner!, hour); // (embers still show)
      else if (L.habit === "house" || L.habit === "window") L.day = this.homeLevel(L.habit, L.house, L.owner!, hour);
      else if (L.habit) L.day = litLevel(L.habit, L.owner!, hour);
      else if (L.sky) { const s = skyLight(L.sky, hour); L.r = s.col[0]; L.g = s.col[1]; L.b = s.col[2]; L.day = s.gain; }
    }
    // rune
    const r = area.ritual;
    const cl = this.view.byId("circle");
    if (r) {
      // (it swells to what mana it gets, and comes into view as bright as it is)
      const power = runePower(area), step = CIRCLE_SWELL * edt;
      this.circlePower = this.circleOf !== area ? power : this.circlePower + clamp(power - this.circlePower, -step, step);
      this.circleOf = area;
      const look = circleLight(this.circlePower, r, et);
      if (r.active) this.sfx.setHum(Math.min(1, r.actT / 2));
      if (cl) {
        if (cl.rad !== look.rad) { cl.rad = cl.rad < look.rad ? Math.min(look.rad, cl.rad + edt * 65) : Math.max(look.rad, cl.rad - edt * 90); this.view.resized(); computeVis(cl, area); }
        cl.int = cl.int < look.int ? Math.min(look.int, cl.int + edt * 0.8) : Math.max(look.int, cl.int - edt * 0.8);
        cl.cur = cl.int * look.beat;
      }
      const c = area.ritualPos, pixels = r.carved ? this.circle.pixels : this.circle.pixels.filter((p) => !p.gap);
      for (let n = this.rolls(circleMotes(this.circlePower, r)); n > 0; n--) {
        const p = pixels[(Math.random() * pixels.length) | 0];
        this.spawn({ x: c.x + p.x, y: c.y + p.y, z: 0, vz: 8 + Math.random() * 12, life: 1.5, kind: "rune", col: Math.random() < 0.6 ? "#a070ff" : "#70d0ff", emit: true, g: -2 });
      }
    }
    // the aether core's light: over the socket while it floats, down in it once it is home, flaring as it lands
    const core = this.view.byId("core");
    if (core && r) {
      const home = coreSeated(this.world, area), y = area.ritualPos.y - (home ? 0 : 6);
      if (core.y !== y) { core.y = y; computeVis(core, area); }
      const surge = this.coreSurge / SURGE_DUR;
      core.cur = core.int * ((home ? 0.75 : 0.95 + 0.05 * Math.sin(et * 9)) + 1.1 * surge);
      if (cl) cl.cur *= 1 + 0.5 * surge;
    }
    this.coreSurge = Math.max(0, this.coreSurge - edt);
    // a rune that refused: its sputter runs its course, spitting sparks off the carvings while it gutters
    if (this.runeDud) {
      const d = this.runeDud;
      if (d.t < RUNE_DUD.gutter) for (let n = this.rolls(40); n > 0; n--) {
        const p = this.circle.pixels[(Math.random() * this.circle.pixels.length) | 0];
        this.spawn({ x: d.x + p.x, y: d.y + p.y, z: 1, vx: (Math.random() - 0.5) * 50, vy: (Math.random() - 0.5) * 30, vz: 20 + Math.random() * 30, life: 0.45, kind: "spark", col: Math.random() < 0.5 ? "#ff6a8a" : "#a070ff", emit: true, g: 120 });
      }
      if ((d.t += edt) >= RUNE_DUD.dur) this.runeDud = null;
    }
    // surface rune glow: dark and dead while dormant (no baseline), driven by the cutscene, steady once restored
    const rg = this.view.byId("runeglow");
    if (rg) {
      const st = this.surfaceRuneState();
      rg.cur = rg.int * (st.glow * (0.92 + 0.08 * Math.sin(et * 2.3)));
      // motes rise from the carvings only while the rune has somewhere to carry them
      if (!this.runeAnim && runeState(this.world, RUNE_NODES.surface) === "linked") for (let n = this.rolls(8); n > 0; n--) {
        const p = this.circle.pixels[(Math.random() * this.circle.pixels.length) | 0];
        this.spawn({ x: rg.x + p.x, y: rg.y + p.y, z: 0, vz: 6 + Math.random() * 10, life: 1.4, kind: "rune", col: Math.random() < 0.6 ? "#a070ff" : "#70d0ff", emit: true, g: -2 });
      }
    }
    // short-hop arrival
    if (this.arriveFade > 0) this.arriveFade = Math.max(0, this.arriveFade - dt * 2.2);
    if (this.doorFade > 0) this.doorFade = Math.max(0, this.doorFade - dt * 2.8);
    if (this.note && !this.interlude.holding) { this.note.t += dt; if (this.note.t > 3) this.note = null; }
    this.stepMonologue(dt);
    // drifting leaves on the wind
    if (area.base.outdoor) for (let n = this.rolls(1.5); n > 0; n--)
      this.spawn({ x: this.cam.x - 20 + Math.random() * VW, y: this.cam.y + Math.random() * VH, z: 30 + Math.random() * 40, vx: 8 + Math.random() * 8, vy: (Math.random() - 0.3) * 3, vz: -4 - Math.random() * 3, life: 7, kind: "mote", col: ["#7a5630", "#946a34", "#5a7a34", "#a07c40"][(Math.random() * 4) | 0], emit: false, g: 0 });
    // fireflies under the open sky: the night's, thinning out as the sun comes up. They keep to a few pockets of soft
    // ground (view/fireflies.ts), a handful of them to each, rather than lighting the whole screen
    if (area.base.outdoor && sun < 0.95) for (const pk of fireflyPockets(area, this.cam.x, this.cam.y, this.cam.x + VW, this.cam.y + VH))
      for (let n = this.rolls(1.6 * (1 - sun)); n > 0; n--) {
        const ang = Math.random() * Math.PI * 2, rad = pk.r * Math.sqrt(Math.random());
        this.spawn({ x: pk.x + Math.cos(ang) * rad, y: pk.y + Math.sin(ang) * rad * 0.7, z: 6 + Math.random() * 18, vx: (Math.random() - 0.5) * 3, vy: (Math.random() - 0.5) * 2, life: 4, kind: "mote", col: "#d8f080", emit: true, g: 0 });
      }
    // by day: pollen on the air and the odd butterfly instead
    if (area.base.outdoor) for (let n = this.rolls(1.2 * this.zoom * this.zoom * sun); n > 0; n--)
      this.spawn({ x: this.cam.x + Math.random() * VW, y: this.cam.y + Math.random() * VH, z: 8 + Math.random() * 18, vx: (Math.random() - 0.5) * 10, vy: (Math.random() - 0.5) * 6, life: 5, kind: "mote", col: ["#f0e8c0", "#e8c860", "#d8d0e8", "#e89a5a"][(Math.random() * 4) | 0], emit: false, g: 0 });
    // and the open air sounds its hour: birds by day, crickets by night, a hush while one hands over to the other
    if (area.base.outdoor && (this.skyT -= edt) <= 0) {
      this.skyT = 2.5 + Math.random() * 6;
      if (sun > 0.6) this.sfx.bird(); else if (sun < 0.25) this.sfx.cricket();
    }
    // drips
    area.drips.forEach((d, i) => {
      this.dripT[i] -= edt;
      if (this.dripT[i] <= 0) {
        this.dripT[i] = 1.5 + Math.random() * 4;
        if (Math.abs(d.x - this.cam.x - VW / 2) < VW / 2 + 100 && Math.abs(d.y - this.cam.y - VH / 2) < VH / 2 + 90)
          this.spawn({ x: d.x, y: d.y, z: 70, vz: -20, life: 3, kind: "drip", col: "#6a8aa8", g: 140 });
      }
    });
    // torch embers
    for (const p of area.propsIn(this.cam.x - 40, this.cam.y - 50, this.cam.x + VW + 40, this.cam.y + VH + 50)) {
      if (!p.lit || !glow(p)) continue;
      const fire = propDef(p.kind).fire;
      if (!fire || this.tendedLevel(p, hour) <= 0.05) continue;
      if (Math.abs(p.x - this.cam.x - VW / 2) > VW / 2 + 40 || Math.abs(p.y - this.cam.y - VH / 2) > VH / 2 + 50) continue;
      for (let n = this.rolls(fire.embers); n > 0; n--)
        this.spawn({ x: p.x + (p.dir ? FLAME_AT[p.dir][0] : 0) + (Math.random() - 0.5) * 4, y: p.y + (p.dir ? 0 : fire.emberDy), z: 14, vx: (Math.random() - 0.5) * 6, vz: 10 + Math.random() * 10, life: 1 + Math.random(), kind: "ember", col: Math.random() < 0.5 ? "#ffb040" : "#ff6a1a", emit: true, g: -4 });
    }
    // chimney smoke over the town's roofs (props with a `smoke` row), leaning on the same night wind as the leaves
    for (const p of area.propsIn(this.cam.x - 40, this.cam.y - 70, this.cam.x + VW + 40, this.cam.y + VH + 70)) {
      const sm = propDef(p.kind).smoke;
      if (!sm || Math.abs(p.x - this.cam.x - VW / 2) > VW / 2 + 40 || Math.abs(p.y - this.cam.y - VH / 2) > VH / 2 + 70) continue;
      // (from the top of the north wall, over the hearth; with the roofs on, from the top of the stack, its foot at the house's
      // south wall so that it is drawn over the roof it rises from)
      const h = houseUnder(area, p.x, p.y), on = this.debugRoofs, foot = h ? (on ? h.y + h.h - 1 : h.y) * TS + 4 : p.y, top = h && !on ? WALL_RISE + 6 : sm.z + foot - p.y;
      for (let n = this.rolls(sm.rate * hearthSmoke(hour)); n > 0; n--) // thick at breakfast and supper
        this.spawn({ x: p.x + sm.dx + (Math.random() - 0.5) * 3, y: foot, z: top, vx: 3 + Math.random() * 4, vy: h ? 0 : (Math.random() - 0.5) * 1.5, vz: 7 + Math.random() * 5, life: 2.2 + Math.random() * 1.8, kind: "smoke", col: Math.random() < 0.5 ? "#6e6a70" : "#585460", g: -1, size: 2, emit: false });
    }
    // ambient dust motes
    for (let n = this.rolls(8 * this.zoom * this.zoom); n > 0; n--)
      this.spawn({ x: this.cam.x + Math.random() * VW, y: this.cam.y + Math.random() * VH, z: 4 + Math.random() * 30, vx: (Math.random() - 0.5) * 3, vy: (Math.random() - 0.5) * 2, vz: (Math.random() - 0.5) * 2, life: 5, kind: "mote", col: "#b8b0a0", emit: false, g: 0 });
    // moonbeam motes
    const moon = this.view.byId("moon");
    if (moon) for (let n = this.rolls(5); n > 0; n--)
      this.spawn({ x: moon.x - 14 + Math.random() * 30, y: moon.y + 2, z: 10 + Math.random() * 70, vx: (Math.random() - 0.5) * 2, vz: -3 - Math.random() * 3, life: 6, kind: "mote", col: sun > 0.5 ? "#ffe8b0" : "#a8c0ff", emit: true, g: 0 });
    // item glints
    if (this.rolls(2) > 0) {
      const cands: [number, number][] = [];
      for (const it of interactables(area)) if (it.kind === "item" || it.kind === "propItem" || (it.kind === "container" && it.hasItem)) cands.push([it.x, it.y - (it.itemZ ?? 6) - 2]);
      const near = cands.filter(([x, y]) => Math.abs(x - this.cam.x - VW / 2) < VW / 2 + 10 && Math.abs(y - this.cam.y - VH / 2) < VH / 2 + 10);
      if (near.length) {
        const [x, y] = near[(Math.random() * near.length) | 0];
        this.spawn({ x: x + (Math.random() - 0.5) * 8, y: y + 2, z: 2 + Math.random() * 4, life: 0.45, kind: "glint", col: "#fff4d0", emit: true });
      }
    }
    if (this.debugMsg) { this.debugMsg.t += dt; if (this.debugMsg.t > 2) this.debugMsg = null; }
    // vision mode: follows the sim's mode; the lock-on reticle sits on whatever E would act on
    const focus = this.screens.is("play") && this.target ? visionId(this.target) : null;
    for (const c of this.vision.update(dt, this.world, pl, gl, focus, this.visionArt())) this.onVisionCue(c);
    this.updateParticles(edt);
  }

  visionArtCache: VisionArt | null = null;
  visionArt(): VisionArt {
    const a = (this.visionArtCache ??= { t: 0, npcLook: (x) => this.npcLook(x), circle: { lines: [this.circle.glow, this.circle.glowGap], r: CR }, self: () => (this.hideGolem || this.bodies.passage(this.pl) ? null : this.selfPose) });
    a.t = this.envT;
    return a;
  }

  /** Where the golem's eye is (world px), for the scanner's glint and the data stream home. */
  eyeSpot(): { x: number; y: number; w: number; show: boolean } | null {
    if (this.hideGolem || this.bodies.passage(this.pl)) return null;
    const pl = this.pl, lk = this.look, f = pl.facing;
    const y = Math.round(pl.y - lk.z) - 18 + Math.round(lk.dormant * 4) + Math.round(lk.dormant * 3);
    const x = Math.round(pl.x) + (f === "right" ? 2 : f === "left" ? -4 : -2);
    return { x, y, w: f === "down" ? 4 : 2, show: f !== "up" };
  }

  /** Sound and particles for the vision overlay's moments. */
  onVisionCue(c: VisionCue) {
    switch (c.t) {
      case "on": this.sfx.visionOn(); break;
      case "off": this.sfx.visionOff(); break;
      case "ping": if (c.n < 10) this.sfx.visionPing(c.mark, c.pending, c.n); break;
      case "lock": {
        // the reading locks in: motes of a plan's colour burst off the silhouette and drift up
        const col = VISION_MARKS.plan.color;
        for (let i = 0; i < 18; i++) {
          const edge = Math.random() < 0.5, px = c.x + (edge ? (Math.random() < 0.5 ? 0 : c.w) : Math.random() * c.w), py = c.y + (edge ? Math.random() * c.h : (Math.random() < 0.5 ? 0 : c.h));
          const zx = c.target.y - py;
          this.spawn({ x: px, y: c.target.y, z: zx, vx: (px - (c.x + c.w / 2)) * (1.5 + Math.random() * 2), vz: 6 + Math.random() * 16, life: 0.5 + Math.random() * 0.5, kind: "rune", col: Math.random() < 0.35 ? "#ffffff" : col, emit: true, g: -6 });
        }
        this.eyeBoost = Math.max(this.eyeBoost, 0.6);
        break;
      }
    }
  }

  updateParticles(dt: number) { this.fx.update(dt); }

  // ---------------------------------------------------------------- UiHost
  say(text: string) { this.note = { text, t: 0 }; }

  // ---------------------------------------------------------------- CutsceneHost (screens/intro.ts)
  letterbox(on: boolean) { this.bars.to = on ? 1 : 0; if (on) { this.bars.v = 1; this.hudIn = 0; } }
  /** The opening is being shown, framed close: the view eases out as the golem is handed over. */
  private opening = false;
  startPlay() {
    this.screens.set(this.S.play);
    if (this.opening) this.zoomTo(ZOOM_DEFAULT, 1.1);
    this.opening = false;
  }
  renderScene() { this.renderWorldScene(); }

  /** Type the monologue, ease the letterbox and slide the HUD in (presentation clock, scenes and animating overlays). */
  stepMonologue(dt: number) {
    const s = this.monologue.update(dt);
    if (s.started) this.sfx.thoughtStart();
    for (let i = 0; i < s.typed; i++) this.sfx.thoughtTick(s.tone === "void");
    const b = this.bars;
    if (b.v !== b.to) b.v = b.to > b.v ? Math.min(b.to, b.v + dt * 4) : Math.max(b.to, b.v - dt * 2.2);
    if (!b.to) this.hudIn = Math.min(1, this.hudIn + dt / HUD_SLIDE);
  }

  /** Cutscene letterbox bars (they slide away when the player gets control). */
  renderBars() {
    const b = this.bars.v;
    if (b <= 0) return;
    const e = b * b * (3 - 2 * b), h = Math.round(14 * e);
    this.fctx.fillStyle = "#000";
    this.fctx.fillRect(0, 0, W, h); this.fctx.fillRect(0, H - h, W, h);
  }
  /** Open an item's reading screen (pack E, UiHost.read). */
  read(id: ItemId) {
    if (ITEMS[id].opens === "schematic") this.schemUi.open();
  }
  boostEye(level: number) { this.eyeBoost = level; }
  /** World presentation without simulation (overlays that keep the scene alive, e.g. dialogue). */
  animate(dt: number) { this.updateWorldFx(dt); }

  /** A height on the fixed 320x180 layer, as a height on the scaled UI canvas (a notice shown above the dialogue box). */
  fromFixedY(y: number) { return (y * uiMetrics(this.settings.str("uiScale")).uh) / H; }

  /** The notice (`say`): centred at the screen's foot by default; the overlay screens place it under their panel. */
  renderNote(y = edge().b - 40) {
    if (!this.note) return;
    const ctx = this.ctx;
    ctx.globalAlpha = clamp(3 - this.note.t, 0, 1);
    labelS(ctx, this.note.text, this.clearOfWindow(labelW(this.note.text), y, 8), y, "#f0e2bc", "center", "#000");
    ctx.globalAlpha = 1;
  }
  /**
   * Where something `w` wide is centred at height `y` (UI px): mid screen, or, on the play screen with a management
   * window lying there (they can be dragged anywhere), in the wider space beside it, so that none is hidden under one.
   */
  private clearOfWindow(w: number, y: number, h: number): number {
    const e = edge(), rail = this.hud?.rail;
    if (!this.screens.is("play") || !rail?.current) return e.cx;
    const L = this.hiLayout(), k = L.uw / L.lw, r = rail.windowRect(), x0 = r.x * k, x1 = (r.x + r.w) * k;
    if (y + h < r.y * k || y > (r.y + r.h) * k || e.cx + w / 2 < x0 || e.cx - w / 2 > x1) return e.cx;
    const [l, right] = x0 - e.l > e.r - x1 ? [e.l, x0] : [x1, e.r];
    return clamp((l + right) / 2, e.l + w / 2 + 2, Math.max(e.l + w / 2 + 2, e.r - w / 2 - 2));
  }

  // ---------------------------------------------------------------- render
  render() {
    // drawn between the last two ticks (view/interp.ts); the sim's own positions are put back afterwards
    const restore = this.interp.apply(this.world, this.pl.area);
    try {
      const L = this.hiLayout(), hx = this.hctx;
      this.fctx.clearRect(0, 0, W, H);
      this.fctx.imageSmoothingEnabled = false;
      this.ctx.clearRect(0, 0, this.uiCanvas.width, this.uiCanvas.height);
      this.ctx.imageSmoothingEnabled = false;
      hx.setTransform?.(1, 0, 0, 1, 0, 0);
      hx.clearRect(0, 0, this.hiCanvas.width, this.hiCanvas.height);
      hx.setTransform?.(L.k, 0, 0, L.k, 0, 0);
      hx.imageSmoothingEnabled = false;
      // interface text asked for on the base grid (ui/text.ts) is drawn on this layer, in the v2 face
      bindUiText({ base: this.ctx, fixed: this.fctx, hi: hx, s: L.s, k: L.k, uw: L.uw, uh: L.uh });
      this.learnNames();
      // the game speed's look: a grade on the world canvas and an overlay on the fixed layer, under the interface
      this.timeFx.applyFilter(this.canvas);
      this.timeFx.render(this.fctx);
      this.renderPauseLabel();
      this.gui.begin(hx, L.lw, L.lh, this.guiInput(L.lw, L.lh));
      this.screens.render();
      this.renderMenuHud();
      this.hud.render();
      this.renderGains();
      this.gui.end();
    } finally { restore(); }
    const m = this.mouse;
    m.pressed = false; m.released = false; m.rpressed = false; m.wheel = 0;
  }

  /** "PAUSED" in the middle of the screen while the pause look is showing (it fades in and out with the look). */
  private renderPauseLabel() {
    const a = this.timeFx.cur.pauseA;
    if (a < 0.02) return;
    const f = this.fctx, was = f.globalAlpha;
    f.globalAlpha = Math.min(1, a);
    labelS(f, "Paused", W / 2, H / 2 - 34, "#ffffff", "center", "#000", { case: "raw", bold: true });
    f.globalAlpha = Math.min(1, a) * 0.8;
    labelS(f, "Press P to resume", W / 2, H / 2 - 22, "#d8d8d8", "center", "#000", { case: "raw" });
    f.globalAlpha = was;
  }

  renderWorldScene() {
    this.view.flush();
    this.explore();
    this.renderWorld();
    this.renderHud();
  }

  /**
   * Note what is on screen, or just off it, that the golem has a line to (sim/explore.ts), before it is drawn. Kept whether or not the
   * discovery fog is on, so turning it on later does not black out where the golem has already been.
   */
  private explore() {
    const area = this.area, pl = this.pl;
    if (!fogArea(area.id)) return;
    const x = Math.round(this.cam.x), y = Math.round(this.cam.y);
    exploreFrom(this.world, area, pl.x, pl.y - 3, x - SIGHT_PAST, y - SIGHT_PAST, x + this.vw + SIGHT_PAST, y + this.vh + SIGHT_PAST);
  }
  /** Is the px point of the golem's area out of its sight: under the discovery fog, or a roof it does not see under (view/roofs.ts)? */
  fogged(x: number, y: number) { return this.roofs.covers(this.area, x, y) || (this.settings.bool("discoveryFog") && hiddenAt(this.world, this.area, x, y)); }

  /** The pose the golem was last drawn in (world px): vision mode outlines it so it never gets lost under highlights. */
  selfPose: { pose: GolemPose; x: number; y: number } | null = null;

  // ---------------------------------------------------------------- NPCs
  /** Presentation state for an NPC actor, created from its sim state (so a loaded world looks right at once). */
  npcLook(a: Actor): NpcLook {
    let L = this.npcLooks.get(a.id);
    if (!L) {
      L = { ...initNpcAnim(isAwake(this.world, a.id)), seen: -99 };
      this.npcLooks.set(a.id, L);
    }
    return L;
  }

  /** Ease every NPC in view toward its sim state: wake sputter, straighten, dim and slump. Drives its eye light. */
  updateNpcLooks(dt: number) {
    const area = this.area;
    for (const a of this.world.actors) {
      if (a.area !== area.id || a.id === this.world.playerId) continue;
      if (a.kind === "folk") { this.updateFolkLook(a); continue; }
      if (a.kind === "keeper") continue; // a keeper's look is all in keeperArt.ts
      if (a.kind === "slime") continue; // a slime's shape is the sim's too (slimeArt.ts)
      if (a.kind === "skeleton") continue; // and a skeleton's (skeletonArt.ts)
      if (a.kind === "wildlife") continue; // an animal's posture is the sim's (wildlifeArt.ts)
      if (a.kind === "hauler") continue; // a labour golem's posture is the sim's (haulerArt.ts)
      if (a.beast || a.rig) continue; // and a horse's and a wagon's (beastArt.ts, rigArt.ts)
      // Bodies without a dialogue identity (workers): the sequencer decides how they stand, sit and shut down.
      if (!npcDef(a.npc)) { this.updateWorkerLook(a, dt); continue; }
      if (a.kind !== "npc") continue;
      const def = actorDef(a);
      const L = this.npcLook(a), d = this.dialogueUi.dlg;
      stepNpcAnim(L, dt, isAwake(this.world, a.id), d?.npc === a.id ? {
        gesture: d.pages[d.page]?.gesture, voice: d.voice,
        dx: this.pl.x - a.x, top: this.pl.y - actorDef(this.pl).body.height - a.y,
      } : undefined);
      const el = def.eyeLight;
      if (el) {
        const lt = this.view.dynamicLight("npc:" + a.id, () => makeLight(a.x + el.dx, a.y + el.dy, el.rad, el.col, 0, 0.05, "npc:" + a.id));
        lt.src = a.id; lt.gy = a.y;
        lt.int = L.eye * 0.5 + L.flare * 0.5 + Math.max(0, L.reach - 0.6) * 0.5 + L.offer * 0.1;
      }
    }
  }

  /**
   * A worker body, one frame: step its animation sequencer from what the sim says (powered, working, moving, has a core),
   * play the sounds and dust the sequence asks for, and keep its light where as much of it as there is stands (going
   * through a rune it comes apart and is given back: view/runeBodies.ts).
   * A worker that was out of the player's area (or the screen) starts at rest in whatever the sim says it is.
   */
  updateWorkerLook(a: Actor, dt: number) {
    const L = this.npcLook(a);
    const inp = workerInput(a);
    if (!L.worker || this.t - L.seen > 0.5) L.worker = initWorkerAnim(inp);
    L.seen = this.t;
    stepWorkerAnim(L.worker, dt * this.envScale, inp);
    for (const cue of drainCues(L.worker)) this.reactions.workerCue(a, cue);
    L.flare = Math.max(0, L.flare - dt * 0.8);
    // its core and lamp light the floor round it, in the core's own colour (the last one's, while its glow dies)
    const lt = this.view.dynamicLight("npc:" + a.id, () => makeLight(a.x, a.y - 9, 38, [1, 1, 1], 0, 0.07, "npc:" + a.id));
    [lt.r, lt.g, lt.b] = coreRamp(L.worker.gem).light;
    lt.x = a.x; lt.y = a.y - 9; lt.src = a.id; lt.gy = a.y;
    followLight(lt, this.area);
    lt.int = (L.worker.out.core * 0.2 + L.worker.out.eye * 0.1 + (a.task?.kind === "channel" ? 0.3 : 0)) * this.bodies.solidity(a);
  }

  /** A townsperson, one frame: the watch's lantern lights the street round them after dark. */
  updateFolkLook(a: Actor) {
    if (archetypeOf(a).garb !== "watch") return;
    const on = folkPresent(a) && folkLantern(this.world, a);
    const side = a.facing === "left" ? -1 : a.facing === "right" ? 1 : -4 / 3;
    const lx = a.x + side * 4, ly = a.y - 6;
    const lt = this.view.dynamicLight("folk:" + a.id, () => makeLight(lx, ly, 70, [1, 0.7, 0.38], 0, 0.14, "folk:" + a.id));
    lt.x = lx; lt.y = ly; lt.src = a.id; lt.gy = a.y;
    if (on) followLight(lt, this.area);
    lt.int = on ? 0.62 : 0;
  }

  /** Speech bubbles and sleepers' Zs over townsfolk, on the world layer (they scale with the zoom like the marker). */
  renderFolkBubbles(dt: number) {
    const ctx = this.wctx, area = this.area, camX = this.cam.x, camY = this.cam.y;
    for (const [id, b] of this.bubbles) { b.t += dt; if (b.t > b.dur) this.bubbles.delete(id); }
    const placed: SpeechRect[] = [];
    // (a shop out of hours stands a CLOSED card on its counter: drawn with the scene's depth-sorted things, so the golem
    // walks in front of it or behind it like anything else: view/worldRenderer.ts)
    for (const a of this.world.actors) {
      if (a.area !== area.id) continue;
      const x = Math.round(a.x - camX), y = Math.round(a.y - camY);
      if (x < -60 || y < -60 || x > this.vw + 60 || y > this.vh + 60) continue;
      if (this.fogged(a.x, a.y - 3)) continue;
      if (!(a.kind === "folk" ? folkPresent(a) && !!a.life : a.npc ? this.bubbles.has(a.id) : a.kind === "keeper")) continue;
      // (a goblin's head is a good deal nearer the ground)
      const low = isTribal(a) ? 26 - actorDef(a).body.height : 0;
      if (a.life?.pose === "lie") {
        const k = (this.envT * 0.5 + hash01(a.id, 4)) % 1;
        ctx.globalAlpha = Math.sin(k * Math.PI) * 0.8;
        drawTextS(ctx, k < 0.5 ? "z" : "Z", x + 4 + k * 6, y - 26 + low - k * 10, "#d8e0f0", 1, "left", "#1a1418");
        ctx.globalAlpha = 1;
      }
      const b = this.bubbles.get(a.id);
      if (!b) continue;
      const fade = clamp(Math.min(b.t / 0.12, (b.dur - b.t) / 0.25), 0, 1), top = y - (a.npc ? actorDef(a).body.height + 4 : (a.life && SEATED.has(a.life.pose) ? 27 : a.kind === "keeper" ? 26 : 30) - low) - liftOf(this.world, a);
      ctx.globalAlpha = fade;
      if (b.text) drawSpeech(ctx, b.text, x, top, this.vw, placed);
      else if (b.icon) drawChatIcon(ctx, b.icon, x + 3, top - Math.round((1 - fade) * 3));
      ctx.globalAlpha = 1;
    }
  }

  /** Debug overlays (menu, VIEW tab): each NPC's body box, the path it follows (a folk's own, else its job's), what it sees. */
  private renderNpcDebug() {
    if (!this.debugNpcBoxes && !this.debugNpcPaths && !this.debugNpcSight) return;
    const ctx = this.wctx, cx = this.cam.x, cy = this.cam.y;
    for (const a of this.world.actors) {
      if (a === this.pl || a.area !== this.pl.area) continue;
      const sight = this.debugNpcSight ? profileOf(this.world, a)?.sight : undefined;
      if (sight && Math.abs(a.x - cx - this.vw / 2) < this.vw / 2 + sight.range && Math.abs(a.y - cy - this.vh / 2) < this.vh / 2 + sight.range) {
        const rim = sightOutline(this.area, a, a.life?.head ?? a.facing, sight);
        ctx.strokeStyle = seesGolem(this.world, a) ? "#ff4a4a" : "rgba(255,216,74,0.55)"; ctx.lineWidth = 1;
        ctx.beginPath();
        rim.forEach((p, i) => { const x = Math.round(p.x - cx) + 0.5, y = Math.round(p.y - cy) + 0.5; if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
        ctx.closePath(); ctx.stroke();
      }
      if (this.debugNpcPaths) {
        const path = a.life?.path?.length ? a.life.path : a.job?.nav?.path;
        if (path?.length) {
          ctx.fillStyle = "#4ad0ff";
          let px = a.x, py = a.y;
          for (const p of path) {
            const n = Math.max(1, Math.ceil(Math.hypot(p.x - px, p.y - py) / 3));
            for (let i = 1; i <= n; i++) ctx.fillRect(Math.round(px + (p.x - px) * i / n - cx), Math.round(py + (p.y - py) * i / n - cy), 1, 1);
            px = p.x; py = p.y;
          }
          ctx.fillStyle = "#ffffff"; ctx.fillRect(Math.round(px - cx) - 1, Math.round(py - cy) - 1, 3, 3);
        }
      }
      if (this.debugNpcBoxes) {
        const [bw, bh] = actorDef(a).body.box;
        ctx.strokeStyle = "#ff4a4a"; ctx.lineWidth = 1;
        ctx.strokeRect(Math.round(a.x - bw / 2 - cx) + 0.5, Math.round(a.y - bh - cy) + 0.5, bw - 1, bh - 1);
      }
    }
  }

  renderHud() {
    // Cinema and screen-wide fades are drawn on the fixed layer; the readouts on the scaled UI canvas (ctx), anchored to its edges.
    const ctx = this.fctx, ui = this.ctx, e = edge();
    const alive = !golemDead(this.pl);
    // the health bar, top left: on the play screen, under talk, and behind the death prompt (not over a cutscene's letterbox)
    // while a few words stand for what goes on meanwhile (view/interlude.ts) there is nothing else to read: notes wait for the picture
    const dark = this.interlude.holding;
    const showHealth = !dark && (this.screens.is("play") || this.screens.is("dialogue") || this.screens.is("death")) && this.hudIn > 0;
    // interaction marker (world space: drawn on the world layer)
    if (this.screens.is("play") && this.target && alive) {
      const ctx = this.wctx;
      const it = this.target;
      const x = Math.round(it.x - this.cam.x), y = Math.round(it.y - this.cam.y - (it.itemZ ?? 10) - 14 + Math.sin(this.t * 4) * 1.5);
      ctx.fillStyle = "rgba(0,0,0,0.6)";
      ctx.fillRect(x - 3, y, 7, 1); ctx.fillRect(x - 2, y + 1, 5, 1); ctx.fillRect(x - 1, y + 2, 3, 1);
      ctx.fillStyle = "#d8cfa8";
      ctx.fillRect(x - 2, y - 1, 5, 1); ctx.fillRect(x - 1, y, 3, 1); ctx.fillRect(x, y + 1, 1, 1);
    }
    this.renderNpcDebug();
    if (this.screens.is("play") || this.screens.is("dialogue") || this.worldRunsUnderMenu()) this.renderFolkBubbles(this.frameDt);
    if (this.arriveFade > 0) { ctx.fillStyle = `rgba(235,240,255,${this.arriveFade * this.flashK})`; ctx.fillRect(0, 0, W, H); }
    if (this.doorFade > 0) { ctx.fillStyle = `rgba(6,5,9,${this.doorFade})`; ctx.fillRect(0, 0, W, H); }
    this.renderBars();
    // below the letterbox while it is up; as control is handed over it glides to its resting place with the HUD
    const rest = showHealth ? healthBarClearance(uiMetrics(this.settings.str("uiScale")).uh) : MONO.y;
    if (!dark) drawMonologue(ctx, this.monologue, this.t, Math.round(CINEMA_TOP + (rest - CINEMA_TOP) * this.hudReveal));
    if (showHealth) this.drawHealth();
    if (this.screens.is("play") && !dark) { this.renderTip(); this.renderNote(); this.vision.drawHud(ui, e.r); this.renderClock(); this.renderTrespass(); }
    // debug message
    if (this.debugMsg) {
      ui.globalAlpha = clamp(2 - this.debugMsg.t, 0, 1);
      labelS(ui, this.debugMsg.text, e.cx, e.t + 6, "#ff9a5a", "center");
      ui.globalAlpha = 1;
    }
    // debug readout: active modes, and (menu option) where the golem is
    if (this.debugHud || this.debugNoclip || this.debugSpeed) {
      const pl = this.pl, modes = [this.debugNoclip ? "NOCLIP" : "", this.debugSpeed ? `SPEED X${this.debugSpeedMult}` : ""].filter(Boolean).join("  ");
      const lines = [
        ...(this.debugHud ? [`${pl.area.toUpperCase()}  X ${Math.round(pl.x)}  Y ${Math.round(pl.y)}  TILE ${Math.floor(pl.x / TS)},${Math.floor((pl.y - 3) / TS)}`] : []),
        ...(modes ? [`DEBUG: ${modes}`] : []),
      ];
      // (bottom left, clear of the management rail on the play screen; the speed bar is bottom right)
      const left = this.screens.is("play") ? e.l + (HUD_LEFT * e.r) / this.hiLayout().lw : e.l + 4;
      lines.forEach((l, i) => labelS(ui, l, left, e.b - 20 - (lines.length - 1 - i) * 7, "#ff9a5a", "left", "#000"));
    }
    this.interlude.draw(ctx, W, H);
  }

  /**
   * The hour, bottom right, just above the speed bar (view/hudHi.ts: 14 base px tall at the corner, so the clock is lifted
   * clear of it): the sun, the moon, or the sun on the horizon, and the clock. Shown under the open sky, and
   * anywhere once the golem has been up to see it (it keeps count from then on; before that it has no way to know).
   */
  /** In somebody's house: that it is trespass, and whether anyone in there has noticed. An open eye is one that is on the golem. */
  renderTrespass() {
    const H = this.house;
    if (!H.id) return;
    if (excused(this.world)) { this.renderCustody(); return; }
    const ctx = this.ctx, e = edge(), text = "TRESPASSING", w = labelW(text) + 18, x = Math.round(e.r - 2 - w), y = e.b - 38 + Math.round((1 - this.hudReveal) * 30), on = H.seen;
    ctx.globalAlpha = clamp(H.t / 0.4, 0, 1);
    ctx.fillStyle = on > 0.5 ? "rgba(44,8,10,0.78)" : "rgba(6,5,9,0.6)"; ctx.fillRect(x, y - 2, w, 11);
    const eye = on > 0.5 ? "#ff7a5a" : "#8a8494", px = (c: string, cells: number[][]) => { ctx.fillStyle = c; for (const [cx, cy, cw = 1, ch = 1] of cells) ctx.fillRect(x + 3 + cx, y + cy, cw, ch); };
    if (on > 0.5) { px(eye, [[2, 1, 5, 1], [1, 2], [7, 2], [0, 3], [8, 3], [1, 4], [7, 4], [2, 5, 5, 1]]); px("#ffe0b0", [[3, 2, 3, 3]]); px("#2c080a", [[4, 3]]); }
    else px(eye, [[0, 3], [1, 4], [2, 4, 5, 1], [7, 4], [8, 3], [2, 6], [4, 6], [6, 6]]);
    label(ctx, text, x + 15, y + 1, on > 0.5 ? "#ff9a7a" : "#b0a8a0");
    ctx.globalAlpha = 1;
  }

  /** Locked up: how long there is to go, in the same place. A barred square, open once it is over. */
  private renderCustody() {
    const C = this.world.custody!, left = Math.ceil(hoursLeft(this.world) * 60), text = C.free ? "FREE TO GO" : `IN CUSTODY ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
    const ctx = this.ctx, e = edge(), w = labelW(text) + 18, x = Math.round(e.r - 2 - w), y = e.b - 38 + Math.round((1 - this.hudReveal) * 30);
    ctx.fillStyle = C.free ? "rgba(6,5,9,0.6)" : "rgba(44,8,10,0.78)"; ctx.fillRect(x, y - 2, w, 11);
    ctx.fillStyle = C.free ? "#8ab068" : "#ff7a5a";
    ctx.fillRect(x + 3, y, 9, 1); ctx.fillRect(x + 3, y + 6, 9, 1);
    for (const i of C.free ? [0, 8] : [0, 2, 4, 6, 8]) ctx.fillRect(x + 3 + i, y, 1, 7);
    label(ctx, text, x + 15, y + 1, C.free ? "#b8d8a0" : "#ff9a7a");
  }

  renderClock() {
    if (!this.area.base.outdoor && !hasFlag(this.world, FLAGS.tutorialDone)) return;
    const ctx = this.ctx, hour = worldHour(this.world), ph = phaseAt(hour), e = edge(), x = e.r - 35, y = e.b - 25 + Math.round((1 - this.hudReveal) * 30);
    ctx.fillStyle = "rgba(6,5,9,0.6)"; ctx.fillRect(x - 3, y - 2, 36, 11);
    const px = (c: string, cells: number[][]) => { ctx.fillStyle = c; for (const [cx, cy, w = 1, h = 1] of cells) ctx.fillRect(x + cx, y + cy, w, h); };
    if (ph === "day") {
      px("#ffb030", [[3, 0], [3, 6], [0, 3], [6, 3], [1, 1], [5, 1], [1, 5], [5, 5]]);
      px("#ffd860", [[2, 2, 3, 3]]);
    } else if (ph === "night") {
      px("#c8d4f0", [[2, 1, 3, 1], [1, 2, 2, 1], [1, 3, 2, 1], [1, 4, 3, 1], [2, 5, 3, 1]]);
      px("#7a88b0", [[5, 2], [6, 0]]);
    } else {
      px("#ff9a40", [[2, 3, 3, 2], [1, 4, 5, 1], [3, 1], [1, 2], [5, 2]]);
      px("#8a5a3a", [[0, 5, 7, 1]]);
    }
    label(ctx, clockText(hour), x + 10, y + 1, ph === "night" ? "#a8b4d8" : ph === "day" ? "#e8d8a0" : "#f0b078");
  }

  /** Where the rows of what it has come by start: at the top, or under golem vision's counts while those are up there. */
  get gainsTop() { return this.vision.k > 0.01 && this.screens.is("play") ? 15 : 3; }
  /**
   * What it has come by, at the top right, over the world and over whatever screen is open. Not over a page being read, the
   * Esc menu, or the words that stand for what goes on meanwhile.
   */
  private renderGains() {
    if (!this.gains.rows.length || this.interlude.holding || !this.screens.has("play") || this.screens.is("schem") || this.screens.is("system")) return;
    // (beside a shop's counter they keep to the room there is)
    drawGains(this.ctx, this.gains, edge().t + this.gainsTop, this.screens.is("shop") && edge().r <= W ? SHOP_GAINS_W : undefined);
  }

  // ---------------------------------------------------------------- Phase 0: delegates to the split-out layers
  drainEvents() { this.reactions.drainEvents(); }
  renderWorld() { this.renderer.renderWorld(); }
  coreSparks(a: Actor, n: number, bright: boolean) { this.reactions.coreSparks(a, n, bright); }
  npcSparks(a: Actor, n: number) { this.reactions.npcSparks(a, n); }
  npcDust(a: Actor) { this.reactions.npcDust(a); }

  // ---------------------------------------------------------------- Phase 0: settings, keys and game speed
  /**
   * The UI layers' geometry by the UI scale setting (ui/scale.ts). The hi-res layer is always HI_W x HI_H; `k` canvas
   * px make one logical px (one font px): Large 4, Normal 3, Compact 2. The scaled UI canvas (`ctx`: the HUD and the
   * overlay screens) is uw x uh UI px, 1:1: 320x180 at Large, which is the interface as designed, and larger canvases
   * at the smaller scales, so everything drawn on it (frames, sprites and text alike) shrinks together.
   */
  hiLayout(): { cw: number; ch: number; lw: number; lh: number; k: number; s: number; uw: number; uh: number } {
    const m = uiMetrics(this.settings.str("uiScale"));
    return { cw: HI_W, ch: HI_H, lw: HI_W / m.k, lh: HI_H / m.k, k: m.k, s: m.s, uw: m.uw, uh: m.uh };
  }
  /** Names in play (workers the keeper named, townsfolk, shopkeepers), for the interface's casing: "Bob", not "bob". */
  private namesAt = -1;
  private namesOf: World | null = null;
  learnNames() {
    if (!this.world) return;
    if (this.namesOf !== this.world) { forgetNames(); this.namesOf = this.world; this.namesAt = -1; }
    if (this.t - this.namesAt < 1 && this.namesAt >= 0) return;
    this.namesAt = this.t;
    const out: string[] = [];
    for (const a of this.world.actors) { if (a.name) out.push(a.name); if (a.person?.name) out.push(a.person.name); if (a.keeper?.name) out.push(a.keeper.name); }
    learnNames(out, ITEM_WORDS);
  }
  /** Apply every setting (ui/settings.ts) to the systems that read it. */
  applySettings() {
    const s = this.settings;
    this.sfx.setVolumes({ master: s.num("volMaster") / 100, sfx: s.num("volSfx") / 100, ambient: s.num("volAmbient") / 100 });
    this.cam.shakeOn = s.bool("shake"); this.cam.shakeScale = s.num("shakeAmt") / 100;
    if (!this.cam.shakeOn) { this.cam.shakeT = 0; this.cam.shakeMag = 0; }
    this.interp.enabled = s.bool("interp");
    // the graphics options (view/gfx.ts); the floor is baked into chunks, so a change to how it is baked drops them
    const soft = lightOpts.soft;
    if (applyGfx(s)) this.view?.rebake();
    // soft light blocking is traced with the lights: trace them again (the golem's own at its next step)
    if (soft !== lightOpts.soft) { this.view?.retraceLights(); if (this.glight) this.glight.vx = -999; }
    this.fx.density = this.vitals.density = gfx.particles;
    const p = applyPalette(s.str("palette"));
    this.gui.palette = { alert: p.alert, warn: p.warn, info: p.info, select: p.select };
    const L = this.hiLayout();
    let resized = false;
    if (this.hiCanvas && (this.hiCanvas.width !== L.cw || this.hiCanvas.height !== L.ch)) { this.hiCanvas.width = L.cw; this.hiCanvas.height = L.ch; resized = true; }
    if (this.uiCanvas.width !== L.uw || this.uiCanvas.height !== L.uh) { this.uiCanvas.width = L.uw; this.uiCanvas.height = L.uh; this.ctx.imageSmoothingEnabled = false; resized = true; }
    if (resized) this.onView?.(this.vw, this.vh);
    if (this.world) this.applyLod();
  }
  /** Simulation LOD (sim/lod.ts) on the presented world, by the setting. */
  applyLod() {
    if (this.settings.bool("lod")) { if (!this.world.lod) enableLod(this.world); }
    else this.world.lod = null;
    // (and the roads have people on them: a world of its own, in a test, has none until it is asked to)
    if (!this.world.travel) enableTravel(this.world);
  }
  /** How much of a white flash to show (accessibility: bright flashes off dims them to a soft fade). */
  get flashK() { return this.settings.bool("flashes") ? 1 : 0.25; }

  keysFor(a: Action) { return this.settings.keys(a); }
  /** A play-screen action pressed this frame (its remappable keys). */
  act(a: Action) { return this.hit(...this.keysFor(a)); }
  /** A play-screen action held. */
  held(a: Action) { return this.has(...this.keysFor(a)); }

  setSpeed(s: number) {
    const next = ((GAME_SPEEDS as readonly number[]).includes(s) ? s : 1) as GameSpeed;
    if (next === this.speed) return;
    if (next > 0) this.lastSpeed = next;
    this.speed = next;
    this.sfx.tone(next === 0 ? 300 : 380 + next * 30, 0.06, "triangle", 0.03);
  }
  togglePause() { this.setSpeed(this.speed === 0 ? this.lastSpeed || 1 : 0); }
  speedKeys() {
    if (this.act("pause")) this.togglePause();
    // Gamepad LT / RT step the ladder one rung (the keyboard has no step keys).
    if (this.hit("padfaster")) this.setSpeed(stepSpeed(this.speed, 1));
    if (this.hit("padslower")) this.setSpeed(stepSpeed(this.speed, -1));
    // 1..5 pick the speed straight: 1 pause, 2 1x, 3 2x, 4 4x, 5 8x (GAME_SPEEDS in order). Fixed keys, not remappable.
    SPEED_KEYS.forEach((k, i) => { if (this.hit(k)) this.setSpeed(GAME_SPEEDS[i]); });
  }
  /** An alert came into the feed: pause, if the player asked for that (settings: Pause on alert). */
  onAlert(n: Note) {
    if (!this.settings.bool("pauseOnAlert") || this.speed === 0 || !this.screens.is("play")) return;
    this.setSpeed(0);
    this.notes.push(`Paused: ${n.text}`, "info", "pausedAlert");
  }
  /** Every sim event passes here first: the ones a manager should hear about become notes (ui/notify.ts). */
  noteEvent(e: SimEvent) {
    this.tutorial.note(this.world, e);
    const n = noteForEvent(this.world, e);
    if (n) this.notes.push(n.text, n.level, n.key);
  }

  // ---------------------------------------------------------------- Phase 0: mouse (App.tsx), base-layer px
  /** A left click on the world (view/hudHi.ts): punch from the golem toward that world point, on the next tick. */
  punchAt(wx: number, wy: number) {
    if (this.speed === 0) return;
    this.latch.attack = this.aimFrom(wx, wy);
  }
  /** The aim toward a world point, from about shoulder height, where the arm is drawn. */
  private aimFrom(wx: number, wy: number) { return { x: wx - this.pl.x, y: wy - (this.pl.y - 10) }; }
  private aimAtPointer() {
    const p = this.cam.toWorld(this.mouse.x, this.mouse.y, this.vw, this.vh, BASE_W, BASE_H);
    return this.aimFrom(p.x, p.y);
  }
  pointerMove(x: number, y: number) { this.mouse.x = x; this.mouse.y = y; }
  pointerLeave() { this.mouse.x = NaN; this.mouse.y = NaN; this.mouse.down = false; this.mouse.rdown = false; this.attackHeld = false; }
  pointerDown(button: number, x: number, y: number) {
    this.pointerMove(x, y);
    this.attackHeld = false; // any new press ends it; a click on the world starts it again
    if (button === 2) { this.mouse.rdown = true; this.mouse.rpressed = true; return; }
    this.mouse.down = true; this.mouse.pressed = true;
    if (!this.gui.pointerOver) this.pressed.add("click");
  }
  pointerUp(button: number, x: number, y: number) {
    this.pointerMove(x, y);
    if (button === 2) { this.mouse.rdown = false; return; }
    this.mouse.down = false; this.mouse.released = true; this.attackHeld = false;
  }
  /** The widget kit's input this frame, in the hi-res layer's logical px. */
  guiInput(lw: number, lh: number): GuiInput {
    const k = this.uiPressed, has = (...ks: string[]) => ks.some((x) => k.has(x));
    // Held keys repeat for the widgets' cursor moves (up / down / left / right / tabs), never for activate or back, and
    // not on the play screen, where W A S D walk and the HUD's few widgets must not take the focus along.
    const rk = this.screens.is("play") ? null : this.uiRepeat, step = (...ks: string[]) => has(...ks) || (rk !== null && ks.includes(rk));
    const fresh = { up: has("arrowup", "w"), down: has("arrowdown", "s"), left: has("arrowleft", "a"), right: has("arrowright", "d"), activate: has("enter", "e", " "), back: has("escape"), prevTab: has("q"), nextTab: has("r") };
    return {
      mx: (this.mouse.x * lw) / W, my: (this.mouse.y * lh) / H, down: this.mouse.down, pressed: this.mouse.pressed, released: this.mouse.released, rpressed: this.mouse.rpressed, wheel: this.mouse.wheel, rdown: this.mouse.rdown,
      keys: { ...fresh, up: step("arrowup", "w"), down: step("arrowdown", "s"), left: step("arrowleft", "a"), right: step("arrowright", "d"), prevTab: step("q"), nextTab: step("r") },
      fresh,
      t: this.t, dt: this.frameDt,
    };
  }

  // ---------------------------------------------------------------- Phase 0: saves (world/saveStore.ts)
  /** Use another save store (App.tsx opens IndexedDB and hands it over); slots saved before then come along. */
  useStore(s: SaveStore) {
    const old = this.store;
    for (const m of old.list()) { const t = old.raw(m.slot); if (t && !s.has(m.slot)) { try { s.importText(t, m.slot); } catch { /* it never loaded */ } } }
    s.onError = (msg) => this.notes.push(msg, "warn", "store");
    this.store = s;
  }
  /** The autosave, with its rolling backups. Only from the play screen, never mid-cutscene. */
  autosaveNow(why: "timer" | "area") {
    this.autosave.t = 0;
    if (!this.screens.is("play") || golemDead(this.pl)) return;
    try { this.store.autosave(this.world); this.notes.push(why === "area" ? "Autosaved (new area)" : "Autosaved", "info", "autosave"); }
    catch (e) { this.notes.push(`Autosave failed: ${(e as Error).message}`, "warn", "autosave"); }
  }
  stepAutosave(dt: number) {
    const mins = this.settings.num("autosave");
    if (this.bars.v > 0 || this.monologue.pinned) return;
    if (mins > 0 && (this.autosave.t += dt) >= mins * 60) this.autosaveNow("timer");
    if (this.autosave.soon > 0 && (this.autosave.soon -= dt) <= 0) { this.autosave.soon = -1; if (mins > 0) this.autosaveNow("area"); }
  }
  /** The player came into another area: autosave shortly (once the fade is over); the HUD's picks were of the old one. */
  onAreaChanged() { this.autosaveSoon(); this.hud?.reset(); }
  /** ...or in at a house's door, or out of it: a place to pick up from just the same. */
  autosaveSoon() { this.autosave.soon = 2; }
  /** Download a slot as a file. */
  exportSlot(slot: string): boolean {
    const text = this.store.exportText(slot);
    if (!text) return false;
    const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
    return downloadText(`dustwake-${slot}-${stamp}.json`, text);
  }
  /** Ask for a save file and store it in a slot (checked first: a file that does not load is refused, with the reason). */
  importToSlot(slot: string) {
    pickTextFile().then((text) => {
      try { const m = this.store.importText(text, slot); this.notes.push(`Imported into ${m.label}`, "info", "import"); }
      catch (e) { this.notes.push(`Import failed: ${(e as Error).message}`, "warn", "import"); }
    }, () => { /* cancelled */ });
  }

  // ---------------------------------------------------------------- Phase 0: generated areas (world/areaSpec.ts)
  /** Dev: make a generated area under where the golem stands, linked there, and go down into it. */
  devCreateFloor(kind: "floor" | "cave" = "floor") {
    const w = this.world, pl = this.pl, parent = this.area, n = w.specs.size + 1;
    const depth = (w.specs.get(parent.id)?.depth ?? 0) + 1;
    const area = createArea(w, {
      kind, seed: (w.seed ^ Math.imul(n, 0x9e3779b1)) >>> 0, w: 56, h: 36, parent: parent.id, depth,
      link: { area: parent.id, x: Math.round(pl.x), y: Math.round(pl.y) }, label: `${kind === "cave" ? "Cave" : "Test floor"} ${n} (depth ${depth})`,
    });
    this.debugTeleport({ label: area.id, group: "generated", area: area.id, x: area.base.start.x, y: area.base.start.y });
    this.notes.push(`Went down into ${w.specs.get(area.id)?.label ?? area.id}`, "info", "floor");
    return area;
  }
  /** Dev: back up to the spot a generated area hangs off. */
  devLeaveFloor(): boolean {
    const spec = this.world.specs.get(this.area.id);
    if (!spec?.link) return false;
    return this.debugTeleport({ label: spec.link.area, group: "generated", area: spec.link.area, x: spec.link.x, y: spec.link.y - 20 });
  }

}


/** The vision target id of an interaction target (sim/analysis.ts: visionTargets ids). */
function visionId(t: Target): string | null {
  return t.propId ?? t.looseId ?? t.actorId ?? (t.tx !== undefined && t.ty !== undefined ? `tile:${t.tx},${t.ty}` : null);
}
