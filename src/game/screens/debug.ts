// The debug menu (Ctrl+0). Testing only, not part of the game's rules: every
// change goes through the pure sim functions in sim/debug.ts (the same ones the
// tests run), so this screen only picks a row and shows the result.
//
//   ITEMS      summon any item into the pack or onto the ground, delete, wear
//   PLAYER     arm, eye, speed, noclip, gear slots, kits, pack tools
//   FLAGS      every progression flag, rune site, plan and NPC state, toggled
//   TELEPORT   any area, room, rune site, house or person, in folders by settlement (sim/debug.ts: debugPlaces)
//   VIEW       what is drawn: coordinate HUD, NPC overlays, the touch button, zoom
//   WORLD      the clock, a test talk, unlock everything, save / load / new game, the fixture
//
// ITEMS and FLAGS are narrowed with a filter (C). A search looks through the
// whole tab, whatever the filter or the folder. E does what the row says; D / A
// only turn settings on, off, up and down (and open and leave folders), and a
// row that throws something away asks for E twice.
//
// Mouse: click tabs, the search field and rows; double-click a row to apply it
// (right-click turns a setting back); wheel over the list to scroll, over the
// quantity to change it. The key hints are buttons, and the x closes.
//
// Layout (320x180, nothing here is bigger than the panel): a tab row, a
// scrolling list on the left (with a search field on the tabs that have many
// rows), a detail panel on the right, then a key line and a status line.
import type { Screen } from "../ui/screens";
import { type UiHost, UI, frame, panel, selEdge, clipText, TextField, nav, tabStep, hintButtons, closeButton, type HintButton } from "../ui/kit";
import { HotSpots } from "../ui/spots";
import { ITEMS, ITEM_IDS, effectLines, maxStack, type ItemId } from "../content/items";
import { FLAGS } from "../content/flags";
import { itemIcon } from "../art/items";
import { label, labelW, clipLabel, wrapLabel, flow, hints, parseHints, shade } from "../ui/text";
import { clamp } from "../util";
import type { Sprite } from "../util";
import {
  PLACE_FOLDERS, allSlotsUnlocked, clearPack, debugFlags, debugPlaces, deleteItem, fillMaterials, flagOn, folderOfActor, grantBuildKit,
  grantStoryKit, heldCount, learnAllPlans, placeName, setAllSlots, summonItem, summonLoose, toggleGearKit, type DebugPlace,
} from "../sim/debug";
import { countItem } from "../sim/inventory";
import { ensureWorn, wears } from "../sim/gear";
import { setFlag, type World } from "../world/world";
import { clockText, hourOf, phaseAt } from "../content/daycycle";

/** What the menu needs from the host (Game): the debug toggles it owns, and the few things only the host can do. */
export interface DebugHost extends UiHost {
  debugSpeed: boolean;
  /** The multiplier super speed applies while it is on. */
  debugSpeedMult: number;
  debugNoclip: boolean;
  debugHud: boolean;
  /** Outline NPC body boxes / draw NPC paths in the world. */
  debugNpcBoxes: boolean;
  debugNpcPaths: boolean;
  debugNpcSight: boolean;
  /** The roofs of houses are on: in play they are not shown. */
  debugRoofs: boolean;
  /** Is the on-screen PAD button (touch controls) shown. */
  debugTouchButton: boolean;
  readonly zoom: number;
  readonly hasArm: boolean;
  /** Is a key held right now (Shift scales the quantity). */
  has(...k: string[]): boolean;
  /** Set or clear a flag; the mended eye also moves the zoom. */
  debugSetFlag(flag: string, on: boolean): void;
  debugTeleport(p: DebugPlace): boolean;
  debugNewGame(): void;
  debugFoundations(): void;
  debugZoom(): void;
  /** Have whoever is nearest say the sample conversation; false if nobody is about. */
  debugTalk(): boolean;
  /** The calendar clock's speed (1: normal). */
  debugClock: number;
  /** Move the clock on to the next mark of the day; returns what it now reads. */
  debugAdvanceTime(): string;
  saveGame(): void;
  loadGame(): boolean;
}

/** The speeds the PLAYER tab cycles through (multipliers; 1 is off). */
export const DEBUG_SPEEDS = [1, 3, 6, 12];
/** The speeds the WORLD tab runs the clock at. */
export const DEBUG_CLOCKS = [1, 20, 60];
/** The entry of `list` a step on (or back) from `cur`, round the ends. */
const cycle = <T,>(list: readonly T[], cur: T, how: number): T => list[(Math.max(0, list.indexOf(cur)) + (how < 0 ? list.length - 1 : 1)) % list.length];

/** The ITEMS filters. Every item is in just one of those after HELD (tests/debugMenu.test.ts). */
export const ITEM_FILTERS: readonly { name: string; has: (id: ItemId) => boolean }[] = [
  { name: "MATERIALS", has: (id) => tagged(id, "material") },
  { name: "TOOLS", has: (id) => tagged(id, "tool") && !id.startsWith("head_") },
  { name: "TOOL HEADS", has: (id) => id.startsWith("head_") },
  { name: "GEAR", has: (id) => tagged(id, "part", "rune") },
  { name: "WORN BY PEOPLE", has: (id) => tagged(id, "clothing", "weapon") },
  { name: "CORES", has: (id) => tagged(id, "power") },
  { name: "STORY", has: (id) => tagged(id, "key", "relic", "document") },
];
const tagged = (id: ItemId, ...tags: string[]) => ITEMS[id].tags.some((t) => tags.includes(t));
/** A folder with fewer than this many places is not worth opening: they are listed where it would be. */
const FOLDER_MIN = 4;

interface Row {
  key: string;
  label: string;
  /** Right-aligned state text. */
  value?: string;
  vcol?: string;
  /** Detail panel text, wrapped to the panel. */
  desc: string;
  icon?: Sprite;
  item?: ItemId;
  flag?: string;
  /** The filter it comes under. */
  group?: string;
  place?: DebugPlace;
  /** A folder of places: what opening it goes into. */
  open?: string[];
  /** A setting D changes, and A too if it goes back ("both"). Everything else only E does. */
  step?: "both" | "on";
  /** Throws something away: E has to be pressed twice. What it will do, for the status line. */
  warn?: string;
}

/** Is a row's label a name (an item, a place, a person)? */
const named = (r: Row) => !!(r.icon || r.open || r.key === "go");

interface Tab { name: string; search: boolean; hint: string }
export const DEBUG_TABS: Tab[] = [
  { name: "ITEMS", search: true, hint: "E PACK  G GROUND  X DELETE  F WEAR  C FILTER  A/D QTY  M MAX" },
  { name: "PLAYER", search: false, hint: "W/S CHOOSE  E APPLY  A/D CHANGE" },
  { name: "FLAGS", search: true, hint: "W/S CHOOSE  E TOGGLE  C FILTER  / SEARCH" },
  { name: "TELEPORT", search: true, hint: "W/S CHOOSE  E GO  A BACK  / SEARCH ALL PLACES" },
  { name: "VIEW", search: false, hint: "W/S CHOOSE  E APPLY  A/D CHANGE" },
  { name: "WORLD", search: false, hint: "W/S CHOOSE  E APPLY  A/D CHANGE" },
];
const TABS = DEBUG_TABS;
const T_ITEMS = 0, T_FLAGS = 2, T_PLACES = 3;

/** Panel, list and detail geometry (the 320x180 screen is laid out by hand). */
export const DEBUG_PANEL = { x: 4, y: 2, w: 312, h: 174 };
const PX = DEBUG_PANEL.x, PY = DEBUG_PANEL.y, PW = DEBUG_PANEL.w, PH = DEBUG_PANEL.h;
const LX = 9, LW = 150, DX = 164, DW = 145, TOP = 31, BOTTOM = 153, ROW = 12, ROW_MIN = 10;
/** The box beside the search field: the filter, or the folder. */
const CHIP_W = 72;

const ON = UI.ok, OFF = UI.dim;
const onOff = (b: boolean): Pick<Row, "value" | "vcol" | "step"> => ({ value: b ? "ON" : "OFF", vcol: b ? ON : OFF, step: "both" });

const FOLDER_TEXT: Record<string, string> = {
  "DUNGEON": "ITS ROOMS, THE CIRCLE AND THE RUNE, AND WHOEVER IS DOWN THERE.",
  "ROADS AND COUNTRY": "THE ROADS, THE RUINS AND THE OPEN LAND ROUND WESTWAKE.",
  "EMPIRE TOWNS": "THE EMPIRE'S OTHER CITIES, TOWNS AND GATES: SO FAR ONLY MARKED OUT ON THE GROUND.",
  "OTHER PLACES": "TEST AREAS.",
};

export class DebugUi {
  readonly screen: Screen;
  tab = 0;
  private cursor = TABS.map(() => 0);
  private scroll = TABS.map(() => 0);
  /** The filter chosen on each tab that has them ("ALL": none). */
  readonly filter = TABS.map(() => "ALL");
  /** The folder open on TELEPORT ([]: the list of folders). */
  path: string[] = [];
  /** Where the golem was before the last teleport, and in which world. */
  private back: { place: DebugPlace; world: World } | null = null;
  /** The row that has been warned about: E does it. */
  private armed: string | null = null;
  readonly search = new TextField(16);
  qty = 1;
  /** The rows shown now (built and filtered every frame). */
  rows: Row[] = [];
  status: { text: string; ok: boolean } | null = null;
  private readonly spots = new HotSpots();

  constructor(private g: DebugHost) {
    this.screen = { id: "debug", opaque: false, t: 0, update: (dt) => this.update(dt), render: () => this.render() };
  }

  /** Open from the play screen (or close, if it is already open). */
  toggle() {
    const g = this.g;
    if (g.screens.is("debug")) { g.screens.popToBase(); return; }
    if (!g.screens.is("play")) return;
    this.search.active = false;
    this.status = null;
    this.armed = null;
    this.spots.reset();
    g.screens.push(this.screen);
    g.sfx.tone(440, 0.06, "triangle", 0.03);
    this.refresh();
  }

  private tell(text: string, ok = true) { this.status = { text: text.toUpperCase(), ok }; }

  // ---------------------------------------------------------------- rows
  private build(tab: number): Row[] {
    const g = this.g, w = g.world, pl = g.pl;
    if (tab === T_ITEMS) {
      return ITEM_IDS.map((id) => {
        const def = ITEMS[id], n = countItem(pl, id), worn = wears(pl, id);
        return {
          key: "item", item: id, group: ITEM_FILTERS.find((f) => f.has(id))?.name, label: def.name, icon: itemIcon(id),
          value: worn ? (n ? `WORN +${n}` : "WORN") : n ? `X${n}` : undefined, vcol: UI.amber,
          desc: (def.desc ?? []).join(" "),
        };
      });
    }
    if (tab === 1) {
      const speed = g.debugSpeed ? g.debugSpeedMult : 1;
      return [
        { key: "arm", label: "IRON ARM", ...onOff(g.hasArm), desc: "THE GOLEM'S SECOND ARM. LETS IT BREAK CRACKED WALLS AND WALK FASTER." },
        { key: "eye", label: "MENDED EYE", ...onOff(flagOn(w, FLAGS.golemEye)), desc: "THE REPAIRED EYE. UNLOCKS THE MOUSE WHEEL ZOOM." },
        { key: "speed", label: "SUPER SPEED", value: speed === 1 ? "OFF" : `X${speed}`, vcol: speed === 1 ? OFF : ON, step: "both", desc: "WALK FASTER. E OR D STEPS UP, A STEPS DOWN: OFF, X3, X6, X12." },
        { key: "noclip", label: "NOCLIP", ...onOff(g.debugNoclip), desc: "WALK THROUGH WALLS, PROPS AND BODIES. THE EDGE OF THE AREA STILL HOLDS." },
        { key: "slots", label: "ALL GEAR SLOTS", ...onOff(allSlotsUnlocked(w, pl)), desc: "UNLOCK THE LEFT ARM AND THE OTHER RUNE SLOTS. TURNING OFF SENDS WORN GEAR BACK TO THE PACK." },
        { key: "gearkit", label: "GEAR KIT", desc: "BUILD AND MASONRY KNOWLEDGE, THE BASKET WORN, MATERIALS TO 40, THE CHISEL, BOTH RUNES, ALL SLOTS (CTRL+6). AGAIN LOCKS THE SLOTS." },
        { key: "buildkit", label: "BUILD KIT", desc: "BUILD AND MASONRY KNOWLEDGE, EVERY PLAN, THE BASKET WORN, AND 40 EACH OF WOOD, STONE, PLANKS AND CUT STONE (CTRL+4)." },
        { key: "storykit", label: "STORY KIT", desc: "THE AETHER CORE, THE CHISEL AND THE SCHEMATIC, SKIPPING WHAT IS HELD OR PLACED (CTRL+2). THE CIRCLE STILL WANTS MANA." },
        { key: "plans", label: "LEARN ALL PLANS", desc: "READ EVERY ANALYSIS GATED PLAN, SO EVERYTHING SHOWS IN THE BUILD MENU." },
        { key: "mats", label: "FILL MATERIALS", desc: "TOP UP EVERY MATERIAL (WOOD, STONE, PLANKS, CUT STONE, RUBY) TO 40. WHAT DOES NOT FIT LANDS ON THE GROUND." },
        { key: "basket", label: "WEAR BASKET", value: wears(pl, "basket") ? "WORN" : undefined, vcol: ON, desc: "STRAP A BASKET TO THE BACK (ONE FROM THE PACK, ELSE A NEW ONE). THE PACK GROWS." },
        { key: "clear", label: "CLEAR PACK", warn: "DELETE THE PACK", value: `${pl.inventory.reduce((n, s) => n + (s ? s.n : 0), 0)} HELD`, vcol: UI.amber, desc: "DELETE EVERYTHING IN THE PACK. WORN GEAR STAYS ON." },
      ];
    }
    if (tab === T_FLAGS) {
      return debugFlags(w).map((f) => ({
        key: "flag", flag: f.flag, group: f.group, label: f.label, ...onOff(flagOn(w, f.flag)),
        desc: `GROUP: ${f.group}\nFLAG: ${f.flag.toUpperCase().replace(/_/g, "-")}`,
      }));
    }
    if (tab === T_PLACES) return this.placeRows();
    if (TABS[tab].name === "VIEW") return [
      { key: "hud", label: "COORDINATE HUD", ...onOff(g.debugHud), desc: "SHOW THE AREA, THE GOLEM'S POSITION AND TILE, AND THE ACTIVE DEBUG MODES IN THE CORNER." },
      { key: "npcboxes", label: "NPC HITBOXES", ...onOff(g.debugNpcBoxes), desc: "OUTLINE THE BODY BOX OF EVERY NPC IN THE AREA, IN RED." },
      { key: "npcpaths", label: "NPC PATHFINDING", ...onOff(g.debugNpcPaths), desc: "DRAW THE PATH EACH NPC IS FOLLOWING, IN BLUE, ENDING IN A WHITE DOT AT ITS NEXT STOP." },
      { key: "npcsight", label: "NPC SIGHT", ...onOff(g.debugNpcSight), desc: "OUTLINE WHAT EACH NPC CAN SEE, IN YELLOW. IT TURNS RED WHEN THAT NPC CAN SEE THE GOLEM." },
      { key: "roofs", label: "ROOFS", ...onOff(g.debugRoofs), desc: "PUT THE ROOFS ON THE HOUSES. IN PLAY THEY ARE NOT SHOWN: A HOUSE IS ITS WALLS, AND HAZE INSIDE UNTIL THE GOLEM LOOKS OR GOES IN." },
      { key: "zoom", label: "ZOOM", value: `X${g.zoom.toFixed(2)}`, vcol: UI.amber, step: "on", desc: "CYCLE THE VIEW ZOOM THROUGH ITS STEPS (WORKS WITHOUT THE MENDED EYE)." },
      { key: "touch", label: "TOUCH PAD BUTTON", ...onOff(g.debugTouchButton), desc: "SHOW THE PAD BUTTON AT THE TOP RIGHT OF THE SCREEN. IT TURNS THE TOUCH CONTROLS ON AND OFF. HIDING IT LEAVES THEM AS THEY ARE." },
    ];
    return [
      { key: "time", label: "TIME OF DAY", value: `${clockText(hourOf(w.day))} ${phaseAt(hourOf(w.day)).toUpperCase()}`, vcol: UI.amber, step: "on", desc: "MOVE THE CLOCK ON TO THE NEXT MARK OF THE DAY: MIDNIGHT, DAWN, SIX, SUNRISE, NOON, DUSK, EIGHT, NIGHTFALL. THE CLOCK ONLY RUNS FORWARD." },
      { key: "clock", label: "CLOCK SPEED", value: `X${g.debugClock ?? 1}`, vcol: UI.amber, step: "both", desc: "HOW FAST THE DAY RUNS: X1 (A DAY IN 24 MINUTES), X20 OR X60. FOR WATCHING THE TOWN LIGHT ITS LAMPS AND PUT THEM OUT." },
      { key: "talk", label: "TEST DIALOGUE", desc: "WHOEVER IS NEAREST ASKS THE GOLEM SOMETHING, WITH ANSWERS TO PICK FROM. FOR TRYING THE DIALOGUE WINDOW'S OPTIONS." },
      { key: "unlock", label: "UNLOCK EVERYTHING", desc: "ARM, EYE, ALL SLOTS, ALL KNOWLEDGE AND PLANS, AND THE GEAR, BUILD AND STORY KITS. STORY, RUNE AND NPC FLAGS ARE LEFT ALONE." },
      { key: "save", label: "SAVE GAME", desc: "WRITE THE ONE LOCALSTORAGE SLOT (K ON THE PLAY SCREEN)." },
      { key: "load", label: "LOAD GAME", warn: "DROP THIS RUN", desc: "LOAD THE SAVED GAME AND RESUME (L ON THE PLAY SCREEN). ASKS FIRST." },
      { key: "new", label: "NEW GAME", warn: "DROP THIS RUN", desc: "START A FRESH WORLD STRAIGHT IN THE DUNGEON, SKIPPING THE INTRO. THE CURRENT RUN IS DROPPED UNSAVED. ASKS FIRST." },
      { key: "fixture", label: "FOUNDATION FIXTURE", warn: "DROP THIS RUN", desc: "LOAD THE TWO AREA FIXTURE: A WORKER GOLEM GATHERS WOOD THROUGH THE RUNES AND DEPOSITS IT IN A CHEST. THE CURRENT RUN IS DROPPED UNSAVED. ASKS FIRST." },
    ];
  }

  /** TELEPORT: the open folder's folders and places; while searching, every place with the folder it is in. */
  private placeRows(): Row[] {
    const g = this.g, places = debugPlaces(g.world), here = folderOfActor(g.world, g.pl);
    const row = (p: DebugPlace, value = p.kind): Row => ({
      key: "go", place: p, label: p.label, value, vcol: UI.mid,
      desc: [p.kind, p.note, p.area === g.pl.area ? "" : "IN ANOTHER AREA.", `POSITION: ${Math.round(p.x)}, ${Math.round(p.y)}`].filter(Boolean).join("\n"),
    });
    if (this.search.value.trim()) return places.map((p) => row(p, p.group));
    const folder = (path: string[], list: DebugPlace[], what: string): Row => {
      const name = path[path.length - 1], at = path.length === 1 && name === here;
      return { key: "folder", open: path, label: name, value: `${at ? "HERE  " : ""}${list.length} >`, vcol: at ? ON : UI.mid, desc: what };
    };
    const [group, sub] = this.path;
    if (!group) {
      const last = this.back?.world === g.world ? this.back.place : null;
      return [
        ...(last ? [{ key: "back", label: "GO BACK", place: last, value: last.group, vcol: UI.amber, desc: "RETURN TO WHERE THE GOLEM WAS BEFORE THE LAST TELEPORT. AGAIN COMES BACK HERE." }] : []),
        ...PLACE_FOLDERS.map((f) => [f, places.filter((p) => p.group === f)] as const).filter(([, l]) => l.length).map(([f, l]) => folder([f], l, FOLDER_TEXT[f] ?? "ITS STREETS, SHOPS, HOUSES AND PEOPLE. PEOPLE ARE LISTED ONCE THE GOLEM HAS BEEN IN THE AREA THEY ARE IN.")),
      ];
    }
    const inside = places.filter((p) => p.group === group);
    if (sub) return inside.filter((p) => p.sub === sub).map((p) => row(p));
    const rows = inside.filter((p) => !p.sub).map((p) => row(p));
    for (const s of ["HOUSES", "PEOPLE"] as const) {
      const list = inside.filter((p) => p.sub === s);
      if (list.length < FOLDER_MIN) rows.push(...list.map((p) => row(p)));
      else rows.push(folder([group, s], list, s === "HOUSES" ? "THE INSIDE OF EACH HOUSE, WITH WHO LIVES THERE." : "EVERYBODY WHO BELONGS HERE, BY TRADE."));
    }
    return rows;
  }

  /** Rebuild the rows for the current tab and keep the cursor in range and in view. */
  refresh() {
    const t = this.tab;
    let rows = this.build(t);
    const q = this.search.value.trim();
    if (TABS[t].search && !q && this.filter[t] !== "ALL") rows = rows.filter((r) => this.passes(r, this.filter[t]));
    if (TABS[t].search && q) {
      const words = q.split(" ");
      rows = rows.filter((r) => {
        const hay = `${r.label} ${r.group ?? ""} ${r.place ? `${r.place.group} ${r.place.sub ?? ""} ${r.place.kind ?? ""}` : ""} ${r.item ?? ""} ${r.item ? ITEMS[r.item].tags.join(" ") : ""}`.toUpperCase().replace(/_/g, " ");
        return words.every((x) => hay.includes(x));
      });
    }
    this.rows = rows;
    const vis = this.visible();
    this.cursor[t] = clamp(this.cursor[t], 0, Math.max(0, rows.length - 1));
    this.scroll[t] = clamp(this.scroll[t], 0, Math.max(0, rows.length - vis));
    if (this.cursor[t] < this.scroll[t]) this.scroll[t] = this.cursor[t];
    if (this.cursor[t] >= this.scroll[t] + vis) this.scroll[t] = this.cursor[t] - vis + 1;
    if (this.armed && this.cur()?.key !== this.armed) { this.armed = null; this.status = null; }
  }

  /** The filters a tab can be narrowed by (none on most). */
  private filters(): string[] {
    if (this.tab === T_ITEMS) return ["ALL", "HELD", ...ITEM_FILTERS.map((f) => f.name)];
    if (this.tab === T_FLAGS) return ["ALL", "ON", ...new Set(debugFlags(this.g.world).map((f) => f.group))];
    return [];
  }
  private passes(r: Row, filter: string): boolean {
    if (filter === "HELD") return heldCount(this.g.pl, r.item!) > 0;
    if (filter === "ON") return flagOn(this.g.world, r.flag!);
    return r.group === filter;
  }
  private stepFilter(d: number) {
    const t = this.tab, list = this.filters();
    if (!list.length) return;
    this.search.clear(); this.search.active = false;
    this.filter[t] = cycle(list, this.filter[t], d);
    this.cursor[t] = this.scroll[t] = 0;
    this.g.sfx.tone(560, 0.04, "square", 0.02);
    this.refresh();
  }
  /** Go into a folder of TELEPORT. */
  private enter(path: string[]) {
    this.path = path;
    this.cursor[T_PLACES] = this.scroll[T_PLACES] = 0;
    this.g.sfx.tone(560, 0.04, "square", 0.02);
    this.refresh();
  }
  /** Out of the open folder, onto its own row in the one above. False if none is open. */
  private leave(): boolean {
    if (this.tab !== T_PLACES || !this.path.length || this.search.value) return false;
    const left = this.path.join("/");
    this.path = this.path.slice(0, -1);
    this.refresh();
    this.cursor[T_PLACES] = Math.max(0, this.rows.findIndex((r) => r.open?.join("/") === left));
    this.g.sfx.tone(440, 0.04, "square", 0.02);
    this.refresh();
    return true;
  }

  private top() { return TABS[this.tab].search ? TOP + 13 : TOP; }
  /** A tab of settings closes its rows up a little if that puts them all in view. */
  private rowH() {
    if (this.tab === T_ITEMS) return 16;
    return TABS[this.tab].search ? ROW : clamp(Math.floor((BOTTOM - TOP) / Math.max(1, this.rows.length)), ROW_MIN, ROW);
  }
  private visible() { return Math.floor((BOTTOM - this.top()) / this.rowH()); }
  private cur(): Row | undefined { return this.rows[this.cursor[this.tab]]; }
  /** Test hook: put the cursor on the first row matching a key (and item id / flag / label for the lists; a place by its full name, opening its folder). */
  select(key: string, pick?: string): boolean {
    if (key === "go" && pick !== undefined) {
      const p = debugPlaces(this.g.world).find((x) => placeName(x) === pick);
      if (!p) return false;
      this.search.clear();
      this.path = [p.group]; this.refresh();
      if (p.sub && this.rows.some((r) => r.open?.[1] === p.sub)) this.path = [p.group, p.sub];
      pick = p.label;
    }
    this.refresh();
    const i = this.rows.findIndex((r) => r.key === key && (pick === undefined || r.item === pick || r.flag === pick || r.label === pick));
    if (i < 0) return false;
    this.cursor[this.tab] = i;
    this.refresh();
    return true;
  }

  // ---------------------------------------------------------------- input
  setTab(n: number) {
    const was = this.tab;
    this.tab = (n + TABS.length) % TABS.length;
    if (this.tab !== was) { this.search.clear(); this.search.active = false; this.status = null; this.g.sfx.tone(560, 0.04, "square", 0.02); }
    this.refresh();
  }

  private move(d: number) {
    const t = this.tab, n = this.rows.length;
    if (!n) return;
    this.cursor[t] = clamp(this.cursor[t] + d, 0, n - 1);
    this.g.sfx.tone(500, 0.03, "square", 0.015);
    this.refresh();
  }

  private update(dt: number) {
    const g = this.g;
    g.animate(dt);
    if (this.search.active) {
      if (this.search.feed(g.typed)) { this.cursor[this.tab] = 0; this.scroll[this.tab] = 0; }
      if (this.spots.update(g)) { this.refresh(); return; }
      if (g.hit("escape")) { this.search.clear(); this.search.active = false; }
      else if (g.hit("enter", "arrowdown", "arrowup")) this.search.active = false;
      this.refresh();
      return;
    }
    if (g.hit("tab")) { g.screens.popToBase(); return; }
    if (g.hit("escape")) { this.escape(); return; }
    if (this.spots.update(g)) { if (g.screens.is("debug")) this.refresh(); return; }
    // Tabs: Q / R step, the numbers jump.
    const to = tabStep(g, this.tab, TABS.length);
    if (to !== this.tab) return this.setTab(to);
    for (let i = 0; i < TABS.length; i++) if (g.hit(String(i + 1))) return this.setTab(i);
    if (TABS[this.tab].search && g.hit("/")) { this.search.active = true; return; }
    if (g.hit("c") && this.filters().length) return this.stepFilter(g.has("shift") ? -1 : 1);
    if (g.hit("backspace") && this.leave()) return;
    this.refresh();
    // Held keys keep moving the cursor; everything below that does something still needs a fresh press.
    if (nav(g, "arrowup", "w")) this.move(-1);
    if (nav(g, "arrowdown", "s")) this.move(1);
    if (nav(g, "pageup")) this.move(-this.visible());
    if (nav(g, "pagedown")) this.move(this.visible());
    if (g.hit("home")) this.move(-9999);
    if (g.hit("end")) this.move(9999);
    const row = this.cur();
    if (!row) return;
    if (row.key === "item") {
      if (nav(g, "arrowleft", "a")) this.stepQty(-1);
      if (nav(g, "arrowright", "d")) this.stepQty(1);
      if (g.hit("m")) this.maxQty(row);
      if (g.hit("e", "enter")) this.act(row, 0);
      if (g.hit("g")) this.act(row, 2);
      if (g.hit("x")) this.act(row, 3);
      if (g.hit("f")) this.act(row, 4);
    } else if (g.hit("e", "enter")) this.act(row, 1);
    else if (g.hit("arrowright", "d")) { if (row.step || row.open) this.act(row, 1); }
    else if (g.hit("arrowleft", "a")) this.stepBack();
    this.refresh();
  }

  // ---------------------------------------------------------------- the mouse
  /** Esc: clear the search, else leave the folder, else close. */
  private escape() {
    if (this.search.value || this.search.active) { this.search.clear(); this.search.active = false; this.refresh(); }
    else if (!this.leave()) this.g.screens.popToBase();
  }
  /** A: turn the chosen setting back, or leave the folder. */
  private stepBack() {
    const row = this.cur();
    if (row?.step === "both") this.act(row, -1);
    else this.leave();
  }
  private stepQty(d: number) { this.qty = clamp(this.qty + d * (this.g.has("shift") ? 10 : 1), 1, 99); }
  private maxQty(row: Row) { this.qty = Math.min(99, maxStack(row.item!)); }
  /** Do to the chosen row what a key would (see `act`). */
  private apply(how: number) {
    this.search.active = false;
    const row = this.cur();
    if (row) this.act(row, how);
  }
  /** The mouse puts the cursor on a row. */
  private point(i: number) {
    this.search.active = false;
    if (i !== this.cursor[this.tab]) this.g.sfx.tone(500, 0.03, "square", 0.015);
    this.cursor[this.tab] = i;
    this.refresh();
  }
  /** The wheel scrolls the list, taking the cursor along so it stays in view. */
  private wheelList(d: number) {
    const t = this.tab, vis = this.visible(), next = clamp(this.scroll[t] + d, 0, Math.max(0, this.rows.length - vis));
    this.scroll[t] = next;
    this.cursor[t] = clamp(this.cursor[t], next, Math.max(next, Math.min(this.rows.length - 1, next + vis - 1)));
  }

  // ---------------------------------------------------------------- actions
  /** `how`: items: 0 pack, 2 ground, 3 delete, 4 wear. Others: 1 forward / apply, -1 back. */
  act(row: Row, how: number) {
    const g = this.g, w = g.world, pl = g.pl, sfx = g.sfx;
    const chime = (up = true) => sfx.tone(up ? 560 : 380, 0.08, "triangle", 0.04);
    const buzz = () => sfx.tone(180, 0.1, "square", 0.04);
    if (row.warn && this.armed !== row.key) { this.armed = row.key; this.tell(`E AGAIN TO ${row.warn}`, false); buzz(); return; }
    this.armed = null;
    switch (row.key) {
      case "item": {
        const id = row.item!, def = ITEMS[id];
        if (how === 0) { const r = summonItem(w, pl, id, this.qty); this.tell(r.text, r.ok); chime(); g.drainEvents(); }
        else if (how === 2) { const r = summonLoose(w, pl, id, this.qty); this.tell(r.text, r.ok); if (r.ok) chime(); else buzz(); }
        else if (how === 3) {
          const n = deleteItem(pl, id, this.qty);
          this.tell(n ? `-${n} ${def.name}` : `NO ${def.name} IN THE PACK`, n > 0);
          if (n) chime(false); else buzz();
        } else if (how === 4) {
          if (!def.wear) { this.tell(`${def.name} IS NOT WEARABLE`, false); buzz(); }
          else if (ensureWorn(w, pl, id)) { this.tell(`${def.name} WORN`); chime(); g.drainEvents(); }
          else { this.tell(`NO FREE SLOT FOR ${def.name}`, false); buzz(); }
        }
        return;
      }
      case "arm": case "eye": {
        const flag = row.key === "arm" ? FLAGS.golemArm : FLAGS.golemEye, on = !flagOn(w, flag);
        g.debugSetFlag(flag, on); this.tell(`${row.label} ${on ? "ON" : "OFF"}`); chime(on); return;
      }
      case "speed": {
        const next = cycle(DEBUG_SPEEDS, g.debugSpeed ? g.debugSpeedMult : 1, how);
        g.debugSpeed = next > 1;
        if (next > 1) g.debugSpeedMult = next;
        this.tell(next > 1 ? `SPEED X${next}` : "SPEED NORMAL"); chime(next > 1); return;
      }
      case "noclip": g.debugNoclip = !g.debugNoclip; this.tell(`NOCLIP ${g.debugNoclip ? "ON" : "OFF"}`); chime(g.debugNoclip); return;
      case "slots": { const on = !allSlotsUnlocked(w, pl); setAllSlots(w, pl, on); this.tell(on ? "ALL GEAR SLOTS UNLOCKED" : "GEAR SLOTS LOCKED AGAIN"); chime(on); return; }
      case "gearkit": { const on = toggleGearKit(w, pl); this.tell(on ? "GEAR KIT ON: ALL SLOTS UNLOCKED" : "GEAR KIT OFF: SLOTS LOCKED AGAIN"); chime(on); g.drainEvents(); return; }
      case "buildkit": grantBuildKit(w, pl); this.tell("BUILD KIT: PLANS, BASKET, MATERIALS"); chime(); g.drainEvents(); return;
      case "storykit": { const n = grantStoryKit(w, pl); this.tell(n ? `STORY KIT: ${n} ITEMS GIVEN` : "ALREADY HAVE THE WHOLE STORY KIT"); chime(); g.drainEvents(); return; }
      case "plans": learnAllPlans(w); this.tell("EVERY PLAN READ"); chime(); return;
      case "mats": fillMaterials(w, pl, 40); this.tell("MATERIALS TOPPED UP TO 40"); chime(); g.drainEvents(); return;
      case "basket": { const ok = ensureWorn(w, pl, "basket"); this.tell(ok ? "BASKET WORN" : "COULD NOT WEAR A BASKET", ok); chime(); g.drainEvents(); return; }
      case "clear": { const n = clearPack(pl); this.tell(`PACK CLEARED: ${n} DELETED`); chime(false); return; }
      case "flag": {
        const on = !flagOn(w, row.flag!);
        g.debugSetFlag(row.flag!, on); this.tell(`${row.label} ${on ? "ON" : "OFF"}`); chime(on); return;
      }
      case "folder": this.enter(row.open!); return;
      case "go": case "back": {
        const from: DebugPlace = { label: "WHERE IT WAS", group: folderOfActor(w, pl), area: pl.area, x: pl.x, y: pl.y };
        if (g.debugTeleport(row.place!)) {
          this.back = { place: from, world: w };
          g.screens.popToBase(); g.say(`TELEPORTED: ${placeName(row.place!)}`);
        }
        else { this.tell("NO FREE SPOT THERE", false); buzz(); }
        return;
      }
      case "hud": g.debugHud = !g.debugHud; this.tell(`COORDINATE HUD ${g.debugHud ? "ON" : "OFF"}`); chime(g.debugHud); return;
      case "npcboxes": g.debugNpcBoxes = !g.debugNpcBoxes; this.tell(`NPC HITBOXES ${g.debugNpcBoxes ? "ON" : "OFF"}`); chime(g.debugNpcBoxes); return;
      case "npcpaths": g.debugNpcPaths = !g.debugNpcPaths; this.tell(`NPC PATHS ${g.debugNpcPaths ? "ON" : "OFF"}`); chime(g.debugNpcPaths); return;
      case "npcsight": g.debugNpcSight = !g.debugNpcSight; this.tell(`NPC SIGHT ${g.debugNpcSight ? "ON" : "OFF"}`); chime(g.debugNpcSight); return;
      case "roofs": g.debugRoofs = !g.debugRoofs; this.tell(`ROOFS ${g.debugRoofs ? "ON" : "OFF"}`); chime(g.debugRoofs); return;
      case "touch": g.debugTouchButton = !g.debugTouchButton; this.tell(`PAD BUTTON ${g.debugTouchButton ? "SHOWN" : "HIDDEN"}`); chime(g.debugTouchButton); return;
      case "zoom": g.debugZoom(); this.tell("ZOOM CHANGED"); chime(); return;
      case "time": this.tell(`TIME: ${g.debugAdvanceTime()}`); chime(); return;
      case "clock": g.debugClock = cycle(DEBUG_CLOCKS, g.debugClock ?? 1, how); this.tell(`CLOCK SPEED X${g.debugClock}`); chime(g.debugClock > 1); return;
      case "unlock": {
        for (const f of [FLAGS.golemArm, FLAGS.golemEye, FLAGS.knowMasonry, FLAGS.knowSchematic]) if (!flagOn(w, f)) g.debugSetFlag(f, true);
        setFlag(w, FLAGS.tutorialInsight);
        if (!allSlotsUnlocked(w, pl)) toggleGearKit(w, pl);
        grantBuildKit(w, pl); grantStoryKit(w, pl); learnAllPlans(w);
        this.tell("EVERYTHING UNLOCKED"); chime(); g.drainEvents(); return;
      }
      case "save": g.saveGame(); return;
      case "load": if (!g.loadGame()) { this.tell("NO SAVED GAME", false); buzz(); } return;
      case "talk": if (!g.debugTalk()) this.tell("NOBODY HERE TO TALK", false); return;
      case "new": g.debugNewGame(); return;
      case "fixture": g.debugFoundations(); return;
    }
  }

  // ---------------------------------------------------------------- render
  private render() {
    const g = this.g, ctx = g.ctx, t = g.t;
    this.refresh();
    this.spots.begin();
    shade(ctx, "rgba(0,0,0,0.72)");
    panel(ctx, PX, PY, PW, PH);
    label(ctx, "Debug menu", PX + 8, PY + 6, UI.gold, "left", { bold: true });
    const close = () => g.screens.popToBase();
    hintButtons(ctx, this.spots, "top", [["Ctrl+0", ""], ["Tab", "", close], ["Esc", this.search.value || this.search.active ? "Clear" : this.tab === T_PLACES && this.path.length ? "Back" : "Close", () => this.escape()]], PX + PW - 17, PY + 6, UI.dim, "right");
    closeButton(ctx, this.spots, PX + PW - 13, PY + 4, close);

    // tabs
    const tw = Math.floor((PW - 16) / TABS.length);
    TABS.forEach((tb, i) => {
      const x = PX + 8 + i * tw, on = i === this.tab;
      frame(ctx, x, 16, tw - 3, 11, on ? "#2a2430" : "#141117", on ? selEdge(t) : "#2a2630", on ? "#e8d8a8" : "#3a3540");
      hints(ctx, [[String(i + 1), tb.name]], x + (tw - 3) / 2, 19, on ? UI.title : UI.mid, "center", tw - 7, { alpha: on ? 1 : 0.6 });
      this.spots.add(`tab:${i}`, { x, y: 16, w: tw - 3, h: 11 }, { click: () => this.setTab(i) });
    });

    // list
    const tab = TABS[this.tab], top = this.top(), vis = this.visible();
    if (tab.search) {
      const chip = this.search.value || this.search.active ? null : this.chip(), w = chip ? LW - CHIP_W - 3 : LW;
      this.search.draw(ctx, LX, TOP, w, t, "/ SEARCH");
      this.spots.add("search", { x: LX, y: TOP, w, h: 11 }, { click: () => { this.search.active = true; } });
      if (chip) {
        const x = LX + LW - CHIP_W;
        frame(ctx, x, TOP, CHIP_W, 11, "#1c1820", "#3a3540", "#4e4856");
        hints(ctx, [[chip.key, clipLabel(chip.text, CHIP_W - 18)]], x + 4, TOP + 3, chip.lit ? UI.title : UI.mid);
        this.spots.add("chip", { x, y: TOP, w: CHIP_W, h: 11 }, { click: chip.click, right: chip.right });
      }
    }
    const cur = this.cursor[this.tab], sc = this.scroll[this.tab];
    frame(ctx, LX, top - 1, LW, BOTTOM - top + 2, "#0e0c10", "#2a2630", "#3a3540");
    if (!this.rows.length) label(ctx, "NOTHING MATCHES", LX + LW / 2, top + 10, UI.dim, "center");
    this.spots.add("list", { x: LX, y: top - 1, w: LW, h: BOTTOM - top + 2 }, { wheel: (d) => this.wheelList(d) });
    for (let i = 0; i < vis; i++) {
      const idx = sc + i, r = this.rows[idx];
      if (!r) break;
      const rh = this.rowH(), y = top + i * rh, sel = idx === cur, ty = y + Math.floor((rh - 5) / 2);
      if (sel) frame(ctx, LX + 2, y, LW - 8, rh - 1, "#262030", selEdge(t), "#e8d8a8");
      let tx = LX + 6;
      if (r.icon) { ctx.drawImage(r.icon.a, LX + 4, y - 1, 16, 16); tx = LX + 22; }
      const vw = r.value ? labelW(r.value) + 6 : 0;
      // items, places and people are names; the rest are options, written as sentences
      label(ctx, clipLabel(r.label, LW - 17 - (tx - LX) - vw, { case: named(r) ? "title" : "sentence" }), tx, ty, sel ? UI.title : UI.text, "left", { case: "raw" });
      if (r.value) label(ctx, r.value, LX + LW - 11, ty, r.vcol ?? UI.amber, "right");
      this.spots.add(`row:${idx}`, { x: LX + 2, y, w: LW - 8, h: rh - 1 }, {
        click: () => this.point(idx),
        double: () => { this.point(idx); this.apply(r.key === "item" ? 0 : 1); },
        right: r.step === "both" ? () => { this.point(idx); this.apply(-1); } : undefined,
        wheel: (d) => this.wheelList(d),
      });
    }
    if (this.rows.length > vis) {
      const h = BOTTOM - top, bh = Math.max(6, Math.round(h * vis / this.rows.length));
      ctx.fillStyle = "#2a2630"; ctx.fillRect(LX + LW - 4, top, 2, h);
      ctx.fillStyle = "#8a8392"; ctx.fillRect(LX + LW - 4, top + Math.round((h - bh) * sc / (this.rows.length - vis)), 2, bh);
    }

    // detail
    frame(ctx, DX, TOP, DW, BOTTOM - TOP, "#0e0c10", "#2a2630", "#3a3540");
    const row = this.cur();
    if (row) this.detail(row);
    label(ctx, `${this.rows.length ? cur + 1 : 0}/${this.rows.length}`, DX + DW - 5, TOP + 4, UI.dim, "right");

    // key line and status
    hintButtons(ctx, this.spots, "keys", this.keyLine(), PX + 8, 158, UI.mid, "left", PW - 16);
    hints(ctx, [["Q/R", "or"], [`1-${TABS.length}`, "switch tabs"]], PX + 8, 166, UI.dim);
    if (this.status) label(ctx, clipText(this.status.text, PW - 110), PX + PW - 8, 166, this.status.ok ? UI.ok : UI.bad, "right");
    this.spots.glow(ctx, g);
  }

  /** The box beside the search field: the tab's filter, or the folder that is open. */
  private chip(): { key: string; text: string; lit: boolean; click: () => void; right?: () => void } | null {
    if (this.tab === T_PLACES) {
      const n = this.path.length;
      return n ? { key: "A", text: n > 1 ? `${this.path[1]}, ${this.path[0]}` : this.path[0], lit: true, click: () => { this.leave(); } } : null;
    }
    const f = this.filter[this.tab];
    return { key: "C", text: f, lit: f !== "ALL", click: () => this.stepFilter(1), right: () => this.stepFilter(-1) };
  }

  /** The tab's key line (DEBUG_TABS), with a button for each key that does something. */
  private keyLine(): HintButton[] {
    const item = this.tab === T_ITEMS, filter = () => this.stepFilter(1), slash = () => { this.search.active = true; };
    const acts: Record<string, (() => void) | undefined> = item
      ? { E: () => this.apply(0), G: () => this.apply(2), X: () => this.apply(3), F: () => this.apply(4), C: filter, M: () => { const r = this.cur(); if (r) this.maxQty(r); } }
      : { E: () => this.apply(1), A: () => this.stepBack(), C: filter, "/": slash };
    return parseHints(TABS[this.tab].hint).map(([k, t]): HintButton => [k, t, acts[k]]);
  }

  private detail(row: Row) {
    const g = this.g, ctx = g.ctx, x = DX + 5;
    if (row.key === "item") {
      const id = row.item!, def = ITEMS[id], pl = g.pl;
      frame(ctx, x, TOP + 12, 36, 36, "#141117", "#2a2630", "#3a3540");
      ctx.drawImage(row.icon!.a, x + 2, TOP + 14, 32, 32);
      label(ctx, clipLabel(def.name, DW - 56, { case: "title", bold: true }), x + 42, TOP + 15, UI.title, "left", { case: "raw", bold: true });
      label(ctx, clipText(def.tags.join(", "), DW - 56), x + 42, TOP + 24, UI.mid);
      label(ctx, clipText(`ID: ${id}`, DW - 56), x + 42, TOP + 33, UI.dim);
      label(ctx, `STACK ${maxStack(id)}`, x + 42, TOP + 41, UI.dim);
      let y = TOP + 54;
      for (const l of flow(def.desc ?? [], DW - 10, 3)) { label(ctx, l, x, y, UI.text, "left", { case: "raw" }); y += 8; }
      for (const l of effectLines(id)) { label(ctx, clipText(l, DW - 10), x, y, UI.gold); y += 8; }
      y = Math.max(y + 3, TOP + 86);
      label(ctx, `IN PACK: ${countItem(pl, id)}`, x, y, UI.text);
      label(ctx, def.wear ? `WORN: ${wears(pl, id) ? "YES" : "NO"}` : def.equip ? `INSTALLED: ${flagOn(g.world, def.equip.flag) ? "YES" : "NO"}` : "", x + 62, y, UI.text);
      label(ctx, `HELD IN TOTAL: ${heldCount(pl, id)}`, x, y + 8, UI.dim);
      const qy = BOTTOM - 19;
      frame(ctx, x, qy, DW - 10, 13, "#1c1820", "#3a3540", "#4e4856");
      label(ctx, "QTY", x + 5, qy + 4, UI.mid);
      const qty = `< ${this.qty} >`, half = labelW(qty) / 2;
      label(ctx, qty, x + 50, qy + 4, UI.amber, "center");
      const wheel = (d: number) => this.stepQty(-d);
      this.spots.add("qty", { x, y: qy, w: 80, h: 13 }, { wheel });
      this.spots.add("less", { x: x + 50 - half - 3, y: qy + 2, w: 9, h: 9 }, { click: () => this.stepQty(-1), wheel });
      this.spots.add("more", { x: x + 50 + half - 6, y: qy + 2, w: 9, h: 9 }, { click: () => this.stepQty(1), wheel });
      hintButtons(ctx, this.spots, "give", [["E", def.equip ? "INSTALL" : "GIVE", () => this.apply(0)]], x + DW - 15, qy + 4, UI.ok, "right");
      return;
    }
    let y = TOP + 12;
    for (const l of wrapLabel(row.label, DW - 10, { bold: true, case: named(row) ? "title" : "sentence" }).slice(0, 2)) { label(ctx, l, x, y, UI.title, "left", { case: "raw", bold: true }); y += 8; }
    y += 5;
    for (const l of row.desc.split("\n").flatMap((p) => wrapLabel(p, DW - 10))) {
      if (y > BOTTOM - 16) break;
      label(ctx, l, x, y, UI.text, "left", { case: "raw" });
      y += 8;
    }
    if (row.value && !row.place && !row.open) label(ctx, `NOW: ${row.value}`, x, BOTTOM - 12, row.vcol ?? UI.amber);
  }
}
