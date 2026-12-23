// The debug menu (Ctrl+0). Testing only, not part of the game's rules: every
// change goes through the pure sim functions in sim/debug.ts (the same ones the
// tests run), so this screen only picks a row and shows the result.
//
//   ITEMS      summon any item into the pack or onto the ground, delete, wear
//   PLAYER     arm, eye, speed, noclip, gear slots, kits, pack tools
//   FLAGS      every progression flag, rune site, plan and NPC state, toggled
//   TELEPORT   any area, room, rune site or NPC
//   WORLD      save / load / new game, the fixture, HUD, the touch button, zoom, the clock, a test talk, unlock everything
//
// Mouse: click tabs, the search field and rows; double-click a row to apply it
// (right-click steps SUPER SPEED back); wheel over the list to scroll, over the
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
  allSlotsUnlocked, clearPack, debugFlags, debugPlaces, deleteItem, fillMaterials, flagOn, grantBuildKit, grantStoryKit,
  heldCount, learnAllPlans, setAllSlots, summonItem, summonLoose, toggleGearKit, type DebugPlace,
} from "../sim/debug";
import { countItem } from "../sim/inventory";
import { ensureWorn, wears } from "../sim/gear";
import { setFlag } from "../world/world";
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
  place?: DebugPlace;
}

interface Tab { name: string; search: boolean; hint: string }
export const DEBUG_TABS: Tab[] = [
  { name: "ITEMS", search: true, hint: "E PACK  G GROUND  X DELETE  F WEAR  A/D QTY (SHIFT X10)  M MAX" },
  { name: "PLAYER", search: false, hint: "W/S CHOOSE  E OR D APPLY  A BACK (SPEED)" },
  { name: "FLAGS", search: true, hint: "W/S CHOOSE  E TOGGLE  / SEARCH  PGUP/PGDN SCROLL" },
  { name: "TELEPORT", search: true, hint: "W/S CHOOSE  E GO  / SEARCH  PGUP/PGDN SCROLL" },
  { name: "WORLD", search: false, hint: "W/S CHOOSE  E APPLY" },
];
const TABS = DEBUG_TABS;

/** Panel, list and detail geometry (the 320x180 screen is laid out by hand). */
export const DEBUG_PANEL = { x: 4, y: 2, w: 312, h: 174 };
const PX = DEBUG_PANEL.x, PY = DEBUG_PANEL.y, PW = DEBUG_PANEL.w, PH = DEBUG_PANEL.h;
const LX = 9, LW = 150, DX = 164, DW = 145, TOP = 31, BOTTOM = 153, ROW = 12;

const ON = UI.ok, OFF = UI.dim;
const onOff = (b: boolean): Pick<Row, "value" | "vcol"> => ({ value: b ? "ON" : "OFF", vcol: b ? ON : OFF });

export class DebugUi {
  readonly screen: Screen;
  tab = 0;
  private cursor = [0, 0, 0, 0, 0];
  private scroll = [0, 0, 0, 0, 0];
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
    this.spots.reset();
    g.screens.push(this.screen);
    g.sfx.tone(440, 0.06, "triangle", 0.03);
    this.refresh();
  }

  private tell(text: string, ok = true) { this.status = { text: text.toUpperCase(), ok }; }

  // ---------------------------------------------------------------- rows
  private build(tab: number): Row[] {
    const g = this.g, w = g.world, pl = g.pl;
    if (tab === 0) {
      return ITEM_IDS.map((id) => {
        const def = ITEMS[id], n = countItem(pl, id), worn = wears(pl, id);
        return {
          key: "item", item: id, label: def.name, icon: itemIcon(id),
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
        { key: "speed", label: "SUPER SPEED", value: speed === 1 ? "OFF" : `X${speed}`, vcol: speed === 1 ? OFF : ON, desc: "WALK FASTER. E OR D STEPS UP, A STEPS DOWN: OFF, X3, X6, X12." },
        { key: "noclip", label: "NOCLIP", ...onOff(g.debugNoclip), desc: "WALK THROUGH WALLS, PROPS AND BODIES. THE EDGE OF THE AREA STILL HOLDS." },
        { key: "slots", label: "ALL GEAR SLOTS", ...onOff(allSlotsUnlocked(w, pl)), desc: "UNLOCK THE LEFT ARM AND THE OTHER RUNE SLOTS. TURNING OFF SENDS WORN GEAR BACK TO THE PACK." },
        { key: "gearkit", label: "GEAR KIT", desc: "BUILD AND MASONRY KNOWLEDGE, THE BASKET WORN, MATERIALS TO 40, THE CHISEL, BOTH RUNES, ALL SLOTS (CTRL+6). AGAIN LOCKS THE SLOTS." },
        { key: "buildkit", label: "BUILD KIT", desc: "BUILD AND MASONRY KNOWLEDGE, EVERY PLAN, THE BASKET WORN, AND 40 EACH OF WOOD, STONE, PLANKS AND CUT STONE (CTRL+4)." },
        { key: "storykit", label: "STORY KIT", desc: "EVERY RUNE GLYPH, THE AETHER CORE, THE CHISEL AND THE SCHEMATIC, SKIPPING WHAT IS HELD OR PLACED (CTRL+2)." },
        { key: "plans", label: "LEARN ALL PLANS", desc: "READ EVERY ANALYSIS GATED PLAN, SO EVERYTHING SHOWS IN THE BUILD MENU." },
        { key: "mats", label: "FILL MATERIALS", desc: "TOP UP EVERY MATERIAL (WOOD, STONE, PLANKS, CUT STONE, RUBY) TO 40. WHAT DOES NOT FIT LANDS ON THE GROUND." },
        { key: "basket", label: "WEAR BASKET", value: wears(pl, "basket") ? "WORN" : undefined, vcol: ON, desc: "STRAP A BASKET TO THE BACK (ONE FROM THE PACK, ELSE A NEW ONE). THE PACK GROWS." },
        { key: "clear", label: "CLEAR PACK", value: `${pl.inventory.reduce((n, s) => n + (s ? s.n : 0), 0)} HELD`, vcol: UI.amber, desc: "DELETE EVERYTHING IN THE PACK. WORN GEAR STAYS ON." },
      ];
    }
    if (tab === 2) {
      return debugFlags(w).map((f) => ({
        key: "flag", flag: f.flag, label: `${f.group}: ${f.label}`, ...onOff(flagOn(w, f.flag)),
        desc: `GROUP: ${f.group}\nFLAG: ${f.flag.toUpperCase().replace(/_/g, "-")}`,
      }));
    }
    if (tab === 3) {
      const here = pl.area;
      return debugPlaces(w).map((p) => ({
        key: "go", place: p, label: p.label, value: p.area === here ? undefined : "TRAVEL", vcol: UI.amber,
        desc: `AREA: ${p.group}\nPOSITION: ${Math.round(p.x)}, ${Math.round(p.y)}\nTHE GOLEM IS PUT ON THE NEAREST FREE SPOT.`,
      }));
    }
    return [
      { key: "hud", label: "COORDINATE HUD", ...onOff(g.debugHud), desc: "SHOW THE AREA, THE GOLEM'S POSITION AND TILE, AND THE ACTIVE DEBUG MODES IN THE CORNER." },
      { key: "npcboxes", label: "NPC HITBOXES", ...onOff(g.debugNpcBoxes), desc: "OUTLINE THE BODY BOX OF EVERY NPC IN THE AREA, IN RED." },
      { key: "npcpaths", label: "NPC PATHFINDING", ...onOff(g.debugNpcPaths), desc: "DRAW THE PATH EACH NPC IS FOLLOWING, IN BLUE, ENDING IN A WHITE DOT AT ITS NEXT STOP." },
      { key: "npcsight", label: "NPC SIGHT", ...onOff(g.debugNpcSight), desc: "OUTLINE WHAT EACH NPC CAN SEE, IN YELLOW. IT TURNS RED WHEN THAT NPC CAN SEE THE GOLEM." },
      { key: "touch", label: "TOUCH PAD BUTTON", ...onOff(g.debugTouchButton), desc: "SHOW THE PAD BUTTON AT THE TOP RIGHT OF THE SCREEN. IT TURNS THE TOUCH CONTROLS ON AND OFF. HIDING IT LEAVES THEM AS THEY ARE." },
      { key: "zoom", label: "ZOOM", value: `X${g.zoom.toFixed(2)}`, vcol: UI.amber, desc: "CYCLE THE VIEW ZOOM THROUGH ITS STEPS (WORKS WITHOUT THE MENDED EYE)." },
      { key: "time", label: "TIME OF DAY", value: `${clockText(hourOf(w.day))} ${phaseAt(hourOf(w.day)).toUpperCase()}`, vcol: UI.amber, desc: "MOVE THE CLOCK ON TO THE NEXT MARK OF THE DAY: MIDNIGHT, DAWN, SIX, SUNRISE, NOON, DUSK, EIGHT, NIGHTFALL. THE CLOCK ONLY RUNS FORWARD." },
      { key: "clock", label: "CLOCK SPEED", value: `X${g.debugClock ?? 1}`, vcol: UI.amber, desc: "HOW FAST THE DAY RUNS: X1 (A DAY IN 24 MINUTES), X20 OR X60. FOR WATCHING THE TOWN LIGHT ITS LAMPS AND PUT THEM OUT." },
      { key: "talk", label: "TEST DIALOGUE", desc: "WHOEVER IS NEAREST ASKS THE GOLEM SOMETHING, WITH ANSWERS TO PICK FROM. FOR TRYING THE DIALOGUE WINDOW'S OPTIONS." },
      { key: "unlock", label: "UNLOCK EVERYTHING", desc: "ARM, EYE, ALL SLOTS, ALL KNOWLEDGE AND PLANS, AND THE GEAR, BUILD AND STORY KITS. STORY, RUNE AND NPC FLAGS ARE LEFT ALONE." },
      { key: "save", label: "SAVE GAME", desc: "WRITE THE ONE LOCALSTORAGE SLOT (K ON THE PLAY SCREEN)." },
      { key: "load", label: "LOAD GAME", desc: "LOAD THE SAVED GAME AND RESUME (L ON THE PLAY SCREEN)." },
      { key: "new", label: "NEW GAME", desc: "START A FRESH WORLD STRAIGHT IN THE DUNGEON, SKIPPING THE INTRO. THE CURRENT RUN IS DROPPED UNSAVED." },
      { key: "fixture", label: "FOUNDATION FIXTURE", desc: "LOAD THE TWO AREA FIXTURE: A WORKER GOLEM GATHERS WOOD THROUGH THE RUNES AND DEPOSITS IT IN A CHEST. THE CURRENT RUN IS DROPPED UNSAVED." },
    ];
  }

  /** Rebuild the rows for the current tab and keep the cursor in range and in view. */
  refresh() {
    const t = this.tab;
    let rows = this.build(t);
    const q = this.search.value.trim();
    if (TABS[t].search && q) {
      const words = q.split(" ");
      rows = rows.filter((r) => {
        const hay = `${r.label} ${r.item ?? ""} ${r.item ? ITEMS[r.item].tags.join(" ") : ""}`.toUpperCase().replace(/_/g, " ");
        return words.every((x) => hay.includes(x));
      });
    }
    this.rows = rows;
    const vis = this.visible();
    this.cursor[t] = clamp(this.cursor[t], 0, Math.max(0, rows.length - 1));
    this.scroll[t] = clamp(this.scroll[t], 0, Math.max(0, rows.length - vis));
    if (this.cursor[t] < this.scroll[t]) this.scroll[t] = this.cursor[t];
    if (this.cursor[t] >= this.scroll[t] + vis) this.scroll[t] = this.cursor[t] - vis + 1;
  }

  private top() { return TABS[this.tab].search ? TOP + 13 : TOP; }
  private rowH() { return this.tab === 0 ? 16 : ROW; }
  private visible() { return Math.floor((BOTTOM - this.top()) / this.rowH()); }
  private cur(): Row | undefined { return this.rows[this.cursor[this.tab]]; }
  /** Test hook: put the cursor on the first row matching a key (and item id / flag / label for the lists). */
  select(key: string, pick?: string): boolean {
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
    if (this.tab !== was) { this.search.active = false; this.status = null; this.g.sfx.tone(560, 0.04, "square", 0.02); }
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
    if (g.hit("escape")) { this.back(); return; }
    if (this.spots.update(g)) { if (g.screens.is("debug")) this.refresh(); return; }
    // Tabs: Q / R step, 1-5 jump.
    const to = tabStep(g, this.tab, TABS.length);
    if (to !== this.tab) return this.setTab(to);
    for (let i = 0; i < TABS.length; i++) if (g.hit(String(i + 1))) return this.setTab(i);
    if (TABS[this.tab].search && g.hit("/")) { this.search.active = true; return; }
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
    } else if (g.hit("e", "enter", "arrowright", "d")) this.act(row, 1);
    else if (g.hit("arrowleft", "a")) this.act(row, -1);
    this.refresh();
  }

  // ---------------------------------------------------------------- the mouse
  /** Esc: clear the search, else close. */
  private back() {
    if (this.search.value || this.search.active) { this.search.clear(); this.search.active = false; this.refresh(); }
    else this.g.screens.popToBase();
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
        const cur = g.debugSpeed ? DEBUG_SPEEDS.indexOf(g.debugSpeedMult) : 0;
        const next = DEBUG_SPEEDS[(Math.max(0, cur) + (how < 0 ? DEBUG_SPEEDS.length - 1 : 1)) % DEBUG_SPEEDS.length];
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
        g.debugSetFlag(row.flag!, on); this.tell(`${row.label.split(": ").slice(1).join(": ")} ${on ? "ON" : "OFF"}`); chime(on); return;
      }
      case "go": {
        if (g.debugTeleport(row.place!)) { g.screens.popToBase(); g.say(`TELEPORTED: ${row.place!.label}`); }
        else { this.tell("NO FREE SPOT THERE", false); buzz(); }
        return;
      }
      case "hud": g.debugHud = !g.debugHud; this.tell(`COORDINATE HUD ${g.debugHud ? "ON" : "OFF"}`); chime(g.debugHud); return;
      case "npcboxes": g.debugNpcBoxes = !g.debugNpcBoxes; this.tell(`NPC HITBOXES ${g.debugNpcBoxes ? "ON" : "OFF"}`); chime(g.debugNpcBoxes); return;
      case "npcpaths": g.debugNpcPaths = !g.debugNpcPaths; this.tell(`NPC PATHS ${g.debugNpcPaths ? "ON" : "OFF"}`); chime(g.debugNpcPaths); return;
      case "npcsight": g.debugNpcSight = !g.debugNpcSight; this.tell(`NPC SIGHT ${g.debugNpcSight ? "ON" : "OFF"}`); chime(g.debugNpcSight); return;
      case "touch": g.debugTouchButton = !g.debugTouchButton; this.tell(`PAD BUTTON ${g.debugTouchButton ? "SHOWN" : "HIDDEN"}`); chime(g.debugTouchButton); return;
      case "zoom": g.debugZoom(); this.tell("ZOOM CHANGED"); chime(); return;
      case "time": this.tell(`TIME: ${g.debugAdvanceTime()}`); chime(); return;
      case "clock": g.debugClock = g.debugClock === 20 ? 60 : g.debugClock === 60 ? 1 : 20; this.tell(`CLOCK SPEED X${g.debugClock}`); chime(g.debugClock > 1); return;
      case "unlock": {
        for (const f of [FLAGS.golemArm, FLAGS.golemEye, FLAGS.knowBuild, FLAGS.knowRepair, FLAGS.knowMasonry, FLAGS.knowSchematic]) if (!flagOn(w, f)) g.debugSetFlag(f, true);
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
    hintButtons(ctx, this.spots, "top", [["Ctrl+0", ""], ["Tab", "", close], ["Esc", "Close", () => this.back()]], PX + PW - 17, PY + 6, UI.dim, "right");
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
      this.search.draw(ctx, LX, TOP, LW, t, "/ SEARCH");
      this.spots.add("search", { x: LX, y: TOP, w: LW, h: 11 }, { click: () => { this.search.active = true; } });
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
      // an item's row is its name; the rest are options and places, written as sentences
      label(ctx, clipLabel(r.label, LW - 17 - (tx - LX) - vw, { case: r.icon ? "title" : "sentence" }), tx, ty, sel ? UI.title : UI.text, "left", { case: "raw" });
      if (r.value) label(ctx, r.value, LX + LW - 11, ty, r.vcol ?? UI.amber, "right");
      this.spots.add(`row:${idx}`, { x: LX + 2, y, w: LW - 8, h: rh - 1 }, {
        click: () => this.point(idx),
        double: () => { this.point(idx); this.apply(r.key === "item" ? 0 : 1); },
        right: r.key === "speed" ? () => { this.point(idx); this.apply(-1); } : undefined,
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
    hints(ctx, [["Q/R", "or"], ["1-5", "switch tabs"]], PX + 8, 166, UI.dim);
    if (this.status) label(ctx, clipText(this.status.text, PW - 110), PX + PW - 8, 166, this.status.ok ? UI.ok : UI.bad, "right");
    this.spots.glow(ctx, g);
  }

  /** The tab's key line (DEBUG_TABS), with a button for each key that does something. */
  private keyLine(): HintButton[] {
    const item = this.tab === 0, slash = () => { this.search.active = true; };
    const acts: Record<string, (() => void) | undefined> = item
      ? { E: () => this.apply(0), G: () => this.apply(2), X: () => this.apply(3), F: () => this.apply(4), M: () => { const r = this.cur(); if (r) this.maxQty(r); } }
      : { E: () => this.apply(1), A: () => { if (this.cur()?.key === "speed") this.apply(-1); }, "/": slash };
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
    for (const l of wrapLabel(row.label, DW - 10, { bold: true }).slice(0, 2)) { label(ctx, l, x, y, UI.title, "left", { case: "raw", bold: true }); y += 8; }
    y += 5;
    for (const l of wrapLabel(row.desc, DW - 10)) {
      if (y > BOTTOM - 16) break;
      label(ctx, l, x, y, UI.text, "left", { case: "raw" });
      y += 8;
    }
    if (row.value) label(ctx, `NOW: ${row.value}`, x, BOTTOM - 12, row.vcol ?? UI.amber);
  }
}
