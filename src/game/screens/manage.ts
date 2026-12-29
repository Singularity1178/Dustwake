// The worker management screen: an overlay opened by E on a worker golem (the
// `manageActor` effect emits an event; the host pushes this screen). Nothing in
// it is a golem's alone: what it offers is read from the body's definition (its
// capabilities and slots), so any NPC that can be managed gets the same screen.
//
//   left   the body: its power state, where it is, its order and the phase it
//          is in, why it is blocked if it is, what it carries and has equipped
//   right  buttons in groups: ORDERS (GATHER, CRAFT, AUTO-WORK, the CUSTOM
//          ORDERS placeholder, and on a row of their own the two about places,
//          GO TO and FOLLOW ME), CURRENT ORDER (pause / resume, cancel),
//          MANAGE (MODIFY, TRANSFER, SCHEDULE, RENAME)
//
// AUTO-WORK is a switch: lit while the worker finds its own work by a work
// priority list (the Work menu, view/workUi.ts). With more than one list it
// opens a pick list of them (and TURN OFF, while on). Any order turns it off.
// SCHEDULE opens a pick list of the schedules (the Work menu, view/scheduleUi.ts),
// the worker's own marked, even when there is only one.
//
//   below  what the chosen row does (or why it can't), and the keys
//
// The right side also holds the forms (each field a labelled value) and, over
// them, the pick list of a field's values. MODIFY takes the whole panel for an
// equipment screen laid out like the golem's own (screens/modify.ts).
//
//   W A S D    choose (buttons); in a form W / S choose, A / D change
//   E / Enter  do it; on a field, open its list      C   slot the core in / take it out
//   R          rename            Esc   back from a list or form, then close
//   I / Tab    close
//
// Mouse: click a button to do it. On a field, "<" and ">" (or right-click, or
// the wheel) step it and a click on the value opens its list. A click on the
// name renames, the key hints are buttons, and the x closes.
//
// Presentation only. Orders go through sim/commands.ts: giveWorkerOrder
// (setWorkerOrder, its refusals said in words), toggleFollow, setAutoWork, setWorkerSchedule,
// controlWorker (pause / resume / cancel), orderCoreSwap for the core and equipActor /
// unequipActor (from MODIFY) for what it wears. Everything a form offers is derived from the
// World (sim/orders.ts, sim/stations.ts), so only valid targets show; nothing
// the screen holds is saved apart from the order the worker is given.
//
// The core goes in and out with the golem's own short reach (CORE_TASK) with the
// world running, like the crafting bench: the screen closes, the work happens,
// and the host reopens it (`pending` / `resume`) when the reach is done.
import type { Screen } from "../ui/screens";
import { type UiHost, UI, frame, panel, selEdge, clipText, TextField, nav, hintButtons, closeButton, type HintButton } from "../ui/kit";
import { HotSpots } from "../ui/spots";
import { actorDef } from "../content/actors";
import { coreLook } from "../content/power";
import { STATIONS } from "../content/crafting";
import { ITEM_NAMES, type ItemId } from "../content/items";
import { actorById, type Actor } from "../world/world";
import { capacity } from "../sim/inventory";
import { powered, actorLabel, ACTOR_NAME_MAX } from "../sim/actorStats";
import { equipSlots } from "../sim/equipment";
import { CORE_TEXT, coreActionFor } from "../sim/power";
import { craftReason } from "../sim/crafting";
import { gatherOrder, craftOrder, walkOrder, zoneWalkOrder, isAutoWorking, isFollowing, workerRefusal } from "../sim/jobs";
import { controlWorker, giveWorkerOrder, orderCoreSwap, renameActor, setAutoWork, setWorkerSchedule, toggleFollow } from "../sim/commands";
import { activeWork } from "../sim/autoWork";
import { priorityOf, workListOr, type WorkList } from "../world/workLists";
import { blockNow, blockText, dayRuns, hourLabel, scheduleOfActor } from "../sim/schedules";
import type { Schedule } from "../world/schedules";
import { worldHour } from "../sim/daytime";
import {
  AMOUNTS, areaName, placeName, canTake, gatherRefusal, gatherResources, gatherSources, gatherTargets, jobView, playerZoneName, powerState,
  walkOptions, walkZones, workerStatus, type Tone,
} from "../sim/orders";
import { craftChoices, craftZones, kindOf, workstationChoices } from "../sim/stations";
import { itemIcon } from "../art/items";
import { slotIcon } from "../art/slots";
import { ModifyView } from "./modify";
import { BODY_ART, workerPose, workerState } from "../workerArt";
import { label, labelS, labelW, clipLabel, flow, titled, shade } from "../ui/text";
import { makeCanvas, Pen, clamp } from "../util";

export type ManageView = "main" | "modify" | "gather" | "craft" | "walk";

const PX = 5, PY = 2, PW = 310, PH = 172;
/** Left column (the body), right column (buttons, fields, lists). */
const LX = 13, RX = 166, RW = 141;
/** Main view: the buttons' rows as indexes into the menu, where each row sits, and the headings over the groups. */
export const MAIN_GRID: readonly (readonly number[])[] = [[0, 1], [2, 3], [4, 5], [6, 7], [8, 9], [10, 11]];
const GRID_Y = [25, 39, 53, 76, 99, 113], BH = 11;
const HEADINGS: readonly (readonly [string, number])[] = [["ORDERS", 18], ["CURRENT ORDER", 69], ["MANAGE", 92]];
/** Forms: one field every FIELD px from FY, as many as FIELDS on screen. */
const FY = 26, FIELD = 21, FIELDS = 5;
/** Pick lists. */
const LY = 26, LINE = 9, LINES = 12;
const TONE: Record<Tone, string> = { ok: UI.ok, warn: UI.amber, bad: UI.bad, dim: UI.mid };

/** One entry of a field's pick list. */
export interface PickItem {
  label: string;
  /** A quiet word at the right ("BENCH", "YOURS"). */
  tag?: string;
  /** Greyed: it can be picked, but would have to wait (a recipe without its materials). */
  dim?: boolean;
  /** What the field holds now. */
  current: boolean;
  note: string[];
  pick: () => void;
}

/** A button (`act`), or a field: a labelled value with a list to pick from (`list`), maybe stepped with A / D (`step`). */
interface Row {
  label: string;
  value?: string;
  /** False: greyed out, and E says why instead. */
  ok: boolean;
  /** Up to three lines for the panel below: what it does, or why it can't. */
  note: string[];
  act?: () => void;
  step?: (d: number) => void;
  list?: () => PickItem[];
  /** A switch: whether it is on (drawn with a lamp). */
  on?: boolean;
}

const wrap = (i: number, d: number, n: number) => (n ? (((i + d) % n) + n) % n : 0);

/** A field over a fixed set of values: stepping and the list both come from the one description. */
function choice<T>(name: string, all: readonly T[], at: number, set: (i: number) => void, show: (v: T) => Omit<PickItem, "current" | "pick">, note: string[], none = "NONE"): Row {
  const v = all[at];
  return {
    label: name, value: v === undefined ? none : show(v).label, ok: v !== undefined, note,
    step: (d) => set(wrap(at, d, all.length)),
    list: () => all.map((x, i) => ({ ...show(x), current: i === at, pick: () => set(i) })),
  };
}

export class ManageUi {
  readonly screen: Screen;
  /** The worker being managed. */
  targetId: string | null = null;
  /** A core swap was ordered: the host reopens the screen once the reach is done (see resume). */
  pending = false;
  view: ManageView = "main";
  /** Chosen row, per view (cursor memory). */
  rows: Record<ManageView, number> = { main: 0, modify: 0, gather: 0, craft: 0, walk: 0 };
  /** The open pick list, over the current view. */
  picker: { title: string; items: PickItem[]; at: number } | null = null;
  /** Form choices: indexes into the lists derived from the world, clamped on every refresh. */
  gather = { res: 0, from: 0, to: 0, amt: 4 };
  /** Where to craft: a player zone (null: anywhere), a workstation choice (sim/stations.ts) and a recipe. */
  craft: { zone: number | null; station: string; recipe: string | null; amt: number } = { zone: null, station: "any", recipe: null, amt: 0 };
  walk = { where: 0 };
  /** The rename field: active while the worker's name is being typed. */
  readonly nameField = new TextField(ACTOR_NAME_MAX);
  /** Opens the transfer screen for a worker (wired by the host; this screen steps aside for it). */
  openTransfer: ((targetId: string) => void) | null = null;
  private list: Row[] = [];
  private fresh = false;
  /** The view to come back to after a core swap. */
  private returnTo: ManageView = "main";
  private fig: ReturnType<typeof makeCanvas> | null = null;
  private readonly spots = new HotSpots();
  /** MODIFY: the equipment screen, drawn in this screen's panel. */
  readonly equip: ModifyView;

  constructor(private g: UiHost) {
    this.equip = new ModifyView(g, this.spots, {
      target: () => this.target, back: () => this.back(), setCore: (item) => this.setCore(item), swapCore: () => this.swapCore(),
    });
    this.screen = { id: "manage", opaque: false, t: 0, update: () => this.update(), render: () => this.render() };
  }

  /** New session (a world was loaded or restarted): nothing remembered, no swap pending. */
  reset() {
    this.targetId = null; this.pending = false; this.nameField.active = false; this.nameField.clear(); this.view = "main"; this.picker = null;
    this.rows = { main: 0, modify: 0, gather: 0, craft: 0, walk: 0 };
    this.craft = { zone: null, station: "any", recipe: null, amt: 0 };
    this.equip.reset();
  }

  get target(): Actor | undefined { return this.targetId ? actorById(this.g.world, this.targetId) : undefined; }
  get row() { return this.rows[this.view]; }
  get current(): Row | undefined { return this.list[this.row]; }
  /** The rows of the current view, for tests. */
  get menu(): readonly Row[] { this.refresh(); return this.list; }

  open(targetId: string) {
    if (targetId !== this.targetId) {
      this.rows = { main: 0, modify: 0, gather: 0, craft: 0, walk: 0 };
      // (where it was last sent to craft was another body's business)
      this.craft = { zone: null, station: "any", recipe: null, amt: 0 };
    }
    this.targetId = targetId; this.view = "main"; this.picker = null; this.pending = false;
    this.nameField.active = false; this.nameField.clear();
    this.refresh();
    this.spots.reset();
    this.g.screens.push(this.screen);
    this.g.sfx.open();
  }

  /** The ordered core swap is done: back to the worker, if it is still within reach. */
  resume() {
    this.pending = false;
    if (!this.targetId || workerRefusal(this.g.world, this.g.pl, this.targetId)) return;
    this.view = this.returnTo; this.picker = null;
    this.refresh();
    this.spots.reset();
    this.g.screens.push(this.screen);
  }

  // ---------------------------------------------------------------- rows
  private refresh() {
    const a = this.target;
    this.fresh = true;
    if (!a) { this.list = []; return; }
    const make = { main: () => this.mainRows(a), modify: (): Row[] => [], gather: () => this.gatherRows(a), craft: () => this.craftRows(a), walk: () => this.walkRows(a) };
    this.list = make[this.view]();
    this.rows[this.view] = clamp(this.rows[this.view], 0, Math.max(0, this.list.length - 1));
  }

  /** The main view's buttons, in the order MAIN_GRID places them. */
  private mainRows(a: Actor): Row[] {
    const job = a.job;
    const kindRow = (label: string, kind: string, view: ManageView, note: string[]): Row =>
      canTake(a, kind) ? { label, ok: true, note, act: () => this.go(view) } : { label, ok: false, note: ["IT CANNOT DO THAT WORK."] };
    const following = isFollowing(a, this.g.pl.id);
    const live = !!job && job.status !== "done";
    const resume = !!job && (job.status === "blocked" || (job.status === "paused" && job.reason === "manual"));
    const slots = equipSlots(this.g.world, a);
    return [
      kindRow("GATHER...", "gatherDeposit", "gather", ["SEND IT TO HARVEST A RESOURCE, INTO A STORAGE CHEST", "OR ITS OWN PACK, ONCE OR UNTIL TOLD TO STOP."]),
      kindRow("CRAFT...", "craftAt", "craft", ["HAVE IT CRAFT AT A WORKSTATION, FROM ITS PACK AND THE", "STORAGE BESIDE THE STATION, ONCE OR ON REPEAT."]),
      this.autoRow(a),
      { label: "CUSTOM ORDERS...", ok: false, note: ["CUSTOM ORDERS ARE NOT BUILT YET.", "YOU WILL MAKE ORDERS OF YOUR OWN HERE."] },
      kindRow("GO TO...", "walk", "walk", ["SEND IT SOMEWHERE, OR INTO ONE OF YOUR ZONES, AND", "LEAVE IT STANDING THERE."]),
      canTake(a, "follow")
        ? following
          ? { label: "STOP FOLLOWING ME", ok: true, note: ["IT STOPS AND STANDS WHERE IT IS."], act: () => this.follow() }
          : { label: "FOLLOW ME", ok: true, note: ["IT KEEPS WITH YOU, THROUGH DOORS AND BY RUNE, UNTIL", "TOLD TO STOP. THIS REPLACES ITS ORDER."], act: () => this.follow() }
        : { label: "FOLLOW ME", ok: false, note: ["IT CANNOT MOVE."] },
      resume
        ? { label: job!.status === "blocked" ? "RETRY ORDER" : "RESUME ORDER", ok: true, note: ["LET IT TRY AGAIN, FROM WHERE IT STANDS."], act: () => this.control("resume") }
        : { label: "PAUSE ORDER", ok: live, note: [live ? "HOLD ITS ORDER WHERE IT IS. NOTHING IS LOST." : "IT HAS NO ORDER TO PAUSE."], act: () => this.control("pause") },
      { label: "CANCEL ORDER", ok: !!job, note: [job ? "DROP ITS ORDER. WHAT IT CARRIES STAYS WITH IT." : "IT HAS NO ORDER TO CANCEL."], act: () => this.control("cancel") },
      slots.length
        ? { label: "MODIFY...", ok: true, note: ["SEE AND CHANGE WHAT IT HAS EQUIPPED:", `${slots.map((x) => x.name).join(", ")}.`], act: () => { this.equip.reset(); this.go("modify"); } }
        : { label: "MODIFY...", ok: false, note: ["THERE IS NOTHING ABOUT IT TO CHANGE."] },
      { label: "TRANSFER...", ok: true, note: ["SEE YOUR PACK BESIDE ITS PACK: GIVE IT ITEMS, TAKE", "THEM BACK."], act: () => this.openTransfer?.(a.id) },
      this.scheduleRow(a),
      { label: "RENAME...", ok: true, note: [a.name ? `IT IS CALLED ${actorLabel(a)}. GIVE IT A NEW NAME,` : "GIVE IT A NAME OF YOUR OWN. IT GOES BEFORE ITS KIND:", a.name ? "OR LEAVE IT EMPTY TO CLEAR IT." : `${actorDef(a).name} BECOMES BOB - ${actorDef(a).name}.`], act: () => this.startRename() },
    ];
  }

  /**
   * AUTO-WORK: with one work priority list, a switch. With several, a pick list of them (the one in use marked), led by
   * TURN OFF while it is on.
   */
  private autoRow(a: Actor): Row {
    if (!canTake(a, "autoWork")) return { label: "AUTO-WORK", ok: false, note: ["IT CANNOT DO THAT WORK."] };
    const work = this.g.world.work, lists = work.lists, on = isAutoWorking(a);
    const used = on ? workListOr(work, a.job!.args.list) : null;
    const choose = lists.length > 1;
    const note = used
      ? [`ON, BY THE ${used.name.toUpperCase()} LIST. ${choose ? "PICK ANOTHER LIST OR TURN IT OFF." : "PRESS TO TURN IT OFF."}`, "ANY ORDER YOU GIVE TURNS IT OFF TOO."]
      : ["IT FINDS ITS OWN WORK BY A WORK PRIORITY LIST (WORK, ON", "THE LEFT OF THE PLAY SCREEN). THIS REPLACES ITS ORDER."];
    const summary = (l: WorkList) => {
      const does = activeWork(a, l).map((t) => `${t.name.toUpperCase()} ${priorityOf(l, t.id)}`);
      return does.length ? [`DOES: ${does.join(", ")}.`] : ["IT HAS NOTHING TO DO BY THIS LIST YET."];
    };
    return {
      label: choose ? "AUTO-WORK..." : "AUTO-WORK", ok: true, note, on,
      act: choose ? undefined : () => this.autoWork(on ? null : lists[0].id),
      list: choose
        ? () => [
          ...(on ? [{ label: "TURN OFF", current: false, note: ["IT STOPS AND STANDS WHERE IT IS."], pick: () => this.autoWork(null) }] : []),
          ...lists.map((l) => ({ label: l.name, current: used?.id === l.id, note: summary(l), pick: () => this.autoWork(l.id) })),
        ]
        : undefined,
    };
  }

  /** SCHEDULE: always a pick list of the schedules, so one alone is still seen and can be picked. */
  private scheduleRow(a: Actor): Row {
    const w = this.g.world, used = scheduleOfActor(w, a);
    const summary = (s: Schedule) => {
      const runs = dayRuns(s);
      if (!runs.length) return ["ANYTHING ALL DAY."];
      // (a busy day is cut short: the panel has no room for all of it)
      const more = runs.length - 4;
      return [`${runs.slice(0, 4).join(", ").toUpperCase()}${more > 0 ? ` AND ${more} MORE` : ""}.`, "OTHER HOURS: ANYTHING."].slice(0, more > 0 ? 1 : 2);
    };
    return {
      label: "SCHEDULE...", ok: true,
      note: [
        `ON ${used.name.toUpperCase()}. NOW ${hourLabel(Math.floor(worldHour(w)))}: ${blockText(blockNow(w, a)).toUpperCase()}.`,
        "SCHEDULES DO NOT CHANGE WHAT IT DOES YET.",
      ],
      list: () => w.schedules.list.map((s) => ({ label: s.name, current: used.id === s.id, note: summary(s), pick: () => this.setSchedule(s.id) })),
    };
  }

  private amountRow(st: { amt: number }): Row {
    const v = AMOUNTS[st.amt];
    return choice("AMOUNT", AMOUNTS, st.amt, (i) => { st.amt = i; }, (n) => ({ label: String(n), note: [n === "REPEAT" ? "IT KEEPS AT IT UNTIL YOU CANCEL THE ORDER." : `IT STOPS AFTER ${n}.`] }),
      v === "REPEAT" ? ["IT KEEPS AT IT UNTIL YOU CANCEL THE ORDER."] : [`IT STOPS AFTER ${v}.`]);
  }

  private gatherRows(a: Actor): Row[] {
    const w = this.g.world, st = this.gather;
    const resources = gatherResources();
    st.res = clamp(st.res, 0, resources.length - 1);
    const item = resources[st.res];
    // TO: every chest it can get to, then any chest in a zone, then INVENTORY (its own pack), which is always offered.
    const sources = gatherSources(w, a, item), targets = gatherTargets(w, a);
    st.from = clamp(st.from, 0, Math.max(0, sources.length - 1));
    st.to = clamp(st.to, 0, targets.length - 1);
    const from = sources[st.from], to = targets[st.to];
    const why = gatherRefusal(w, a, item, from?.area, to.ref);
    const amount = AMOUNTS[st.amt], repeat = amount === "REPEAT";
    const toNote = (ref: typeof to.ref, name: string) => !ref ? ["IT KEEPS WHAT IT GATHERS IN ITS OWN PACK.", "TAKE IT FROM THERE WITH TRANSFER."]
      : "area" in ref ? [`IT STORES WHAT IT GATHERS IN ${name}.`] : ["IT STORES WHAT IT GATHERS IN THE NEAREST CHEST WITH", `ROOM IN THAT ZONE.`];
    return [
      choice("RESOURCE", resources, st.res, (i) => { st.res = i; st.from = 0; }, (i) => ({ label: ITEM_NAMES[i], note: [`GATHER ${ITEM_NAMES[i]}.`] }), [`WHAT TO GATHER: ${resources.map((i) => ITEM_NAMES[i]).join(", ")}.`]),
      choice("FROM", sources, st.from, (i) => { st.from = i; }, (x) => ({ label: x.label, tag: x.playerZone !== undefined ? "ZONE" : undefined, note: [`${x.count} SOURCES OF ${ITEM_NAMES[item]} LEFT IN ${x.label}.`] }),
        from ? [`${from.count} SOURCES OF ${ITEM_NAMES[item]} LEFT IN ${from.label}.`] : [`NO ${ITEM_NAMES[item]} LEFT IN ANY AREA IT CAN REACH.`]),
      choice("TO", targets, st.to, (i) => { st.to = i; }, (x) => ({ label: x.label, note: toNote(x.ref, x.label) }), toNote(to.ref, to.label)),
      this.amountRow(st),
      {
        label: "ISSUE ORDER", ok: !why, note: [why ? `${why}.` : `GATHER ${repeat ? "WITHOUT END" : String(amount)} ${ITEM_NAMES[item]} FROM ${from!.label}, TO ${to.label}.`],
        act: () => this.issue(gatherOrder(item, from!.area, to.ref ? { ...to.ref } : null, repeat ? 1 : (amount as number), repeat, from!.playerZone ?? from!.zone)),
      },
    ];
  }

  private craftRows(a: Actor): Row[] {
    const w = this.g.world, st = this.craft;
    // ZONE narrows WORKSTATION, which decides what RECIPE offers.
    const zones: ({ id: number; name: string } | null)[] = [null, ...craftZones(w, a).map((z) => ({ id: z.id, name: playerZoneName(w, z) }))];
    const zi = Math.max(0, zones.findIndex((z) => (z?.id ?? null) === st.zone));
    const zone = zones[zi];
    st.zone = zone?.id ?? null;
    const stations = workstationChoices(w, a, zone?.id);
    const si = Math.max(0, stations.findIndex((x) => x.key === st.station));
    const station = stations[si];
    if (station) st.station = station.key;
    const recipes = station ? craftChoices(w, a, station.stations) : [];
    const ri = Math.max(0, recipes.findIndex((x) => x.recipe.id === st.recipe));
    const e = recipes[ri];
    st.recipe = e?.recipe.id ?? st.recipe;
    const amount = AMOUNTS[st.amt], repeat = amount === "REPEAT";
    const why = !station ? (zone ? `NO WORKSTATION IN ${zone.name}` : "BUILD A CRAFTING BENCH FIRST") : !e ? "IT KNOWS NO RECIPE HERE" : null;
    // with several kinds of station on offer, a recipe says which it is made at
    const mixed = !!station && new Set(station.stations.map(kindOf)).size > 1;
    const recipeNote = (x: typeof e) => [
      `MAKES ${x.recipe.output.n} ${ITEM_NAMES[x.recipe.output.item]}${mixed ? ` AT THE ${STATIONS[x.station].name}` : ""}. NEEDS ${x.recipe.inputs.map((c) => `${c.n} ${ITEM_NAMES[c.item]}`).join(", ")}.`,
      x.status === "ok" ? "IT HAS WHAT IT NEEDS RIGHT NOW." : `NOW: ${craftReason(x)}. THE ORDER WAITS.`,
    ];
    const within = zone ? ` IN ${zone.name}` : "";
    const stationNote = (x: (typeof stations)[number]) => x.query.station
      ? [`IT CRAFTS AT ${x.label}, FROM ITS PACK AND THE STORAGE BESIDE IT.`]
      : [`IT GOES TO THE NEAREST ${x.query.kind ? STATIONS[x.query.kind].name : "WORKSTATION FOR THE RECIPE"}${within}`, "THAT HAS WHAT IT NEEDS."];
    const zoneNote = (z: (typeof zones)[number]) => z ? [`ONLY WORKSTATIONS STANDING IN ${z.name} ARE USED.`]
      : zones.length > 1 ? ["NO LIMIT: ANY WORKSTATION IT CAN GET TO."] : ["NO LIMIT. PAINT A ZONE ROUND A WORKSTATION (ZONES,", "ON THE LEFT OF THE PLAY SCREEN) TO NARROW IT."];
    const quantity = repeat ? 1 : (amount as number);
    return [
      choice("ZONE", zones, zi, (i) => { st.zone = zones[i]?.id ?? null; }, (z) => ({ label: z?.name ?? "ANYWHERE", note: zoneNote(z) }), zoneNote(zone)),
      choice("WORKSTATION", stations, si, (i) => { st.station = stations[i].key; }, (x) => ({ label: x.label, note: stationNote(x) }),
        station ? stationNote(station) : [why ? `${why}.` : "NO WORKSTATION."]),
      choice("RECIPE", recipes, ri, (i) => { st.recipe = recipes[i].recipe.id; }, (x) => ({ label: x.recipe.name, tag: mixed ? STATIONS[x.station].name.split(" ").pop() : undefined, dim: x.status !== "ok", note: recipeNote(x) }),
        e ? recipeNote(e) : ["NOTHING TO CRAFT."]),
      this.amountRow(st),
      {
        label: "ISSUE ORDER", ok: !why, note: [why ? `${why}.` : `CRAFT ${repeat ? "WITHOUT END" : String(amount)} ${e!.recipe.name} AT ${station!.label}${station!.query.station ? "" : within}.`],
        act: () => {
          const ref = station!.query.station;
          this.issue(craftOrder(ref ? { ...ref } : null, e!.recipe.id, quantity, repeat, { kind: station!.query.kind, zone: zone?.id }));
        },
      },
    ];
  }

  private walkRows(a: Actor): Row[] {
    const w = this.g.world, st = this.walk;
    // the keeper's zones first, then the places
    const spots = [...walkZones(w, a), ...walkOptions(w, a)];
    st.where = clamp(st.where, 0, Math.max(0, spots.length - 1));
    const s = spots[st.where];
    const note = (x: (typeof spots)[number]) => x.playerZone !== undefined
      ? ["IT WALKS INTO THE ZONE AND STANDS NEAR ITS MIDDLE.", `IN ${areaName(x.area)}.`]
      : ["IT WALKS THERE, BY ROAD, STAIR OR RUNE, AND STANDS.", `${placeName(x.area, x.x, x.y)} AT ${Math.round(x.x)},${Math.round(x.y)}.`];
    return [
      choice("WHERE", spots, st.where, (i) => { st.where = i; }, (x) => ({ label: x.label, tag: x.playerZone !== undefined ? "ZONE" : undefined, note: note(x) }), s ? note(s) : ["THERE IS NOWHERE FOR IT TO GO."]),
      { label: "ISSUE ORDER", ok: !!s, note: [s ? `SEND IT TO ${s.label}.` : "THERE IS NOWHERE FOR IT TO GO."], act: () => this.issue(s!.playerZone !== undefined ? zoneWalkOrder(s!.playerZone, s!.area, s!) : walkOrder(s!.area, s!.x, s!.y)) },
    ];
  }

  // ---------------------------------------------------------------- doing
  private go(view: ManageView) { this.view = view; this.picker = null; this.refresh(); }

  /** A change was asked of the sim: sound it, hear what it said, show the world as it now is. */
  private report(ok: boolean) {
    if (ok) this.g.sfx.tone(520, 0.05, "triangle", 0.04); else this.g.sfx.thud();
    this.g.drainEvents();
    this.refresh();
  }

  private follow() {
    if (this.targetId) this.report(toggleFollow(this.g.world, this.g.pl, this.targetId).ok);
  }

  private autoWork(list: number | null) {
    if (this.targetId) this.report(setAutoWork(this.g.world, this.g.pl, this.targetId, list).ok);
  }

  private setSchedule(id: number) {
    if (this.targetId) this.report(setWorkerSchedule(this.g.world, this.g.pl, this.targetId, id).ok);
  }

  private issue(order: ReturnType<typeof gatherOrder>) {
    const g = this.g;
    if (!this.targetId) return;
    const r = giveWorkerOrder(g.world, g.pl, this.targetId, order);
    if (r.ok) { g.sfx.tone(520, 0.06, "triangle", 0.04); this.view = "main"; this.rows.main = 0; } else g.sfx.thud();
    g.drainEvents();
    this.refresh();
  }

  private control(what: "pause" | "resume" | "cancel") {
    const g = this.g;
    if (!this.targetId) return;
    const r = controlWorker(g.world, g.pl, this.targetId, what);
    if (r.ok) g.sfx.tone(440, 0.05, "triangle", 0.04); else g.sfx.thud();
    g.drainEvents();
    this.refresh();
  }

  /** Start typing a new name, the current one as the starting text. */
  startRename() {
    const a = this.target;
    if (!a) return;
    this.nameField.value = (a.name ?? "").slice(0, ACTOR_NAME_MAX); this.nameField.active = true;
    this.g.sfx.tone(520, 0.05, "triangle", 0.04);
  }
  /** Keep what was typed (empty clears the name). Returns whether the worker took it. */
  commitRename(): boolean {
    const g = this.g, f = this.nameField;
    f.active = false;
    const r = this.targetId ? renameActor(g.world, g.pl, this.targetId, f.value) : { ok: false, text: "" };
    f.clear();
    if (r.ok) g.sfx.tone(420, 0.05, "triangle", 0.04); else g.sfx.thud();
    g.drainEvents();
    this.refresh();
    return r.ok;
  }
  cancelRename() { this.nameField.active = false; this.nameField.clear(); }

  /** C: take the core out if it has one, else slot in the first that fits (what C does on the play screen). */
  swapCore() {
    const g = this.g, a = this.target;
    if (!a || !actorDef(a).power) return;
    const act = coreActionFor(g.pl, a);
    if (act.op === "none") { g.say(CORE_TEXT.noCore); g.sfx.thud(); return; }
    this.setCore(act.op === "insert" ? act.item : null);
  }

  /** Slot `item` in (swapping out what is there), or take the core out. The golem does it with the world running, then this screen comes back. */
  private setCore(item: ItemId | null) {
    const g = this.g, a = this.target;
    if (!a) return;
    if (orderCoreSwap(g.world, g.pl, a.id, item)) { this.pending = true; this.returnTo = this.view; this.picker = null; g.screens.popToBase(); } else g.sfx.thud();
    g.drainEvents();
  }

  // ---------------------------------------------------------------- the pick list
  private openList(r: Row) {
    const items = r.list!();
    if (!items.length) return;
    this.picker = { title: r.label.replace(/\.+$/, ""), items, at: Math.max(0, items.findIndex((x) => x.current)) };
    this.g.sfx.tone(520, 0.04, "triangle", 0.03);
  }
  private closeList() { this.picker = null; this.g.sfx.tone(400, 0.04, "square", 0.02); }
  private moveList(d: number) {
    const p = this.picker!, at = clamp(p.at + d, 0, p.items.length - 1);
    if (at !== p.at) this.g.sfx.tone(500, 0.04, "square", 0.02);
    p.at = at;
  }
  private pickFrom(i: number) {
    const item = this.picker?.items[i];
    if (!item) return;
    this.picker = null;
    this.g.sfx.tone(480, 0.04, "square", 0.02);
    item.pick();
    this.refresh();
  }

  /** W A S D over the main view's buttons: up and down by row (keeping the column where there is one), left and right along it. */
  private moveGrid(dx: number, dy: number) {
    const row = MAIN_GRID.findIndex((r) => r.includes(this.row)), col = MAIN_GRID[row].indexOf(this.row);
    const to = MAIN_GRID[clamp(row + dy, 0, MAIN_GRID.length - 1)];
    this.rows.main = to[clamp(col + dx, 0, to.length - 1)];
  }

  private update() {
    const g = this.g;
    const a = this.target;
    if (this.nameField.active) {
      // Typing mode: letters go to the field, never to the rows or the core key.
      if (!a) { this.cancelRename(); g.screens.popToBase(); return; }
      if (this.nameField.feed(g.typed)) g.sfx.tone(620, 0.02, "square", 0.015);
      if (this.spots.update(g)) return;
      if (g.hit("enter")) this.commitRename();
      else if (g.hit("escape")) this.cancelRename();
      return;
    }
    if (g.hit("i", "tab")) { g.screens.popToBase(); return; }
    if (!a) { g.screens.popToBase(); return; }
    if (g.hit("escape")) { this.back(); return; }
    if (this.picker) {
      if (this.spots.update(g)) return;
      if (nav(g, "arrowup", "w")) this.moveList(-1);
      if (nav(g, "arrowdown", "s")) this.moveList(1);
      if (g.hit("e", "enter", " ")) this.pickFrom(this.picker.at);
      return;
    }
    this.refresh();
    if (this.spots.update(g)) return;
    if (this.view === "modify") {
      if (g.hit("c")) this.swapCore(); else this.equip.update();
      return;
    }
    const before = `${this.view}:${this.row}`;
    const dy = nav(g, "arrowup", "w") ? -1 : nav(g, "arrowdown", "s") ? 1 : 0;
    const dx = nav(g, "arrowleft", "a") ? -1 : nav(g, "arrowright", "d") ? 1 : 0;
    if (this.view === "main") { if (dx || dy) this.moveGrid(dx, dy); }
    else if (dy) this.rows[this.view] = clamp(this.row + dy, 0, Math.max(0, this.list.length - 1));
    if (`${this.view}:${this.row}` !== before) g.sfx.tone(500, 0.04, "square", 0.02);
    const r = this.current;
    if (g.hit("c")) { this.swapCore(); return; }
    if (this.view === "main" && g.hit("r")) { this.startRename(); return; }
    if (!r) return;
    if (this.view !== "main" && dx && r.step && r.ok) { this.stepRow(r, dx); return; }
    if (g.hit("e", "enter", " ")) this.choose(r);
  }

  /** E on a row: do it, open its list, or say why not. */
  private choose(r: Row) {
    const g = this.g;
    if (r.ok && r.act) r.act();
    else if (r.ok && r.list) this.openList(r);
    else { g.say(r.note[0].replace(/\.$/, "")); g.sfx.thud(); }
  }
  private stepRow(r: Row, d: number) {
    r.step!(d); this.g.sfx.tone(480, 0.04, "square", 0.02); this.refresh();
  }
  /** Esc: back from a list, then from a form, then close. */
  private back() {
    const g = this.g;
    if (this.picker) this.closeList();
    else if (this.view === "main") g.screens.popToBase();
    else { this.go("main"); g.sfx.tone(400, 0.04, "square", 0.02); }
  }
  /** The mouse puts the cursor on a row; returns the row as it now stands. */
  private point(i: number): Row | undefined {
    if (i !== this.row) this.g.sfx.tone(500, 0.04, "square", 0.02);
    this.rows[this.view] = i;
    this.refresh();
    return this.current;
  }

  // ---------------------------------------------------------------- drawing
  private render() {
    const g = this.g, ctx = g.ctx, a = this.target;
    // (the go-to and craft forms walk a lot of the world to build their lists: the update just before has done it)
    if (!this.fresh || (this.view !== "walk" && this.view !== "craft")) this.refresh();
    const over = this.spots.over(g);
    this.spots.begin();
    shade(ctx, "rgba(0,0,0,0.55)");
    panel(ctx, PX, PY, PW, PH);
    if (!a) return;
    const st = workerStatus(g.world, a);
    if (this.view === "modify") {
      this.equip.render(a);
      closeButton(ctx, this.spots, PX + PW - 13, PY + 4, () => g.screens.popToBase());
      this.spots.glow(ctx, g);
      g.renderNote(PY + PH + 1);
      return;
    }
    if (this.nameField.active) this.nameField.draw(ctx, LX - 1, PY + 3, 150, g.t, "NAME");
    else {
      label(ctx, clipLabel(actorLabel(a), 150, { case: "title", bold: true }), LX, PY + 6, UI.title, "left", { case: "raw", bold: true });
      label(ctx, clipText(st.text, 130), PX + PW - 17, PY + 6, TONE[st.tone], "right");
      if (this.view === "main" && !this.picker) this.spots.add("name", { x: LX - 2, y: PY + 3, w: 152, h: 11 }, { click: () => this.startRename() });
    }
    this.renderWorker(a);
    ctx.fillStyle = "#26222c"; ctx.fillRect(RX - 5, 16, 1, 117);
    if (this.picker) this.renderList();
    else if (this.view === "main") this.renderButtons();
    else this.renderFields(over);
    this.renderNotes();
    closeButton(ctx, this.spots, PX + PW - 13, PY + 4, () => { this.cancelRename(); g.screens.popToBase(); });
    this.spots.glow(ctx, g);
    g.renderNote(PY + PH + 1);
  }

  private renderWorker(a: Actor) {
    const g = this.g, ctx = g.ctx, w = g.world;
    // portrait
    frame(ctx, LX, 17, 46, 48, "#0e0c10", "#26222c", "#34303c");
    const art = BODY_ART[actorDef(a).art.key];
    if (art) {
      this.fig ??= makeCanvas(21, 22);
      this.fig.ctx.clearRect(0, 0, 21, 22);
      const on = powered(a), busy = on && (!!a.task || a.job?.status === "running");
      art(new Pen(this.fig.ctx, false), 10, 20, workerPose(workerState(on, busy), { facing: "down", phase: 0, moving: false, t: g.t, hasCore: !!a.powerCore, gem: coreLook(a.powerCore), colors: actorDef(a).art.colors }));
      ctx.drawImage(this.fig.c, LX + 2, 19, 42, 44);
    }
    // state, beside it
    const x = LX + 52, tw = 94, pw = powerState(a), v = jobView(w, a);
    label(ctx, clipText(`POWER: ${pw.text}`, tw), x, 20, TONE[pw.tone]);
    label(ctx, clipText(`At: ${titled(placeName(a.area, a.x, a.y))}`, tw), x, 29, UI.mid);
    if (v) {
      label(ctx, clipText(`${v.title}${v.progress ? ` ${v.progress}` : ""}`, tw), x, 38, UI.text);
      label(ctx, clipText(`PHASE: ${v.phase}`, tw), x, 47, UI.mid);
      label(ctx, clipText(v.status, tw), x, 56, TONE[v.tone]);
      v.lines.slice(0, 2).forEach((l, i) => label(ctx, clipText(l, 146), LX, 69 + i * 8, UI.dim));
    } else {
      label(ctx, "NO ORDER", x, 38, UI.mid);
      label(ctx, powered(a) ? "IT STANDS AND WAITS" : "IT IS SWITCHED OFF", x, 47, UI.dim);
      label(ctx, clipText(workerStatus(w, a).text, tw), x, 56, TONE[workerStatus(w, a).tone]);
    }
    // what it carries
    const cap = capacity(w, a), used = a.inventory.slice(0, cap).filter(Boolean).length;
    label(ctx, `CARRIES ${used}/${cap}`, LX, 87, UI.mid);
    for (let i = 0; i < Math.min(cap, 8); i++) {
      const cx = LX + (i % 4) * 19, cy = 95 + Math.floor(i / 4) * 19, s = a.inventory[i] ?? null;
      frame(ctx, cx, cy, 18, 18, s ? "#17141b" : "#100e12", s ? "#3a3540" : "#2a2630", "#4a4552");
      if (!s) continue;
      ctx.drawImage(itemIcon(s.item).a, cx + 1, cy + 1);
      if (s.n > 1) labelS(ctx, String(s.n), cx + 16, cy + 11, "#f0e8d0", "right");
    }
    // what it has equipped (the first three slots; MODIFY shows them all)
    const slots = equipSlots(w, a);
    label(ctx, "EQUIPPED", LX + 84, 87, UI.mid);
    if (slots.length > 3) label(ctx, `+${slots.length - 3}`, LX + 146, 87, UI.dim, "right");
    slots.slice(0, 3).forEach((slot, i) => {
      const sx = LX + 84 + i * 21, item = slot.item;
      frame(ctx, sx, 95, 20, 20, item ? "#1c1722" : "#100e12", item ? "#6a5634" : "#2a2630", item ? "#a88a4c" : "#3a3540");
      if (item) ctx.drawImage(itemIcon(item).a, sx + 2, 97);
      else { ctx.globalAlpha = 0.28; ctx.drawImage(slotIcon(slot.kind).a, sx + 2, 97); ctx.globalAlpha = 1; }
      label(ctx, clipText(slot.name, 21), sx + 10, 118, item ? UI.dim : UI.lock, "center", { case: "title" });
    });
    if (!slots.length) label(ctx, "NOTHING", LX + 84, 99, UI.dim);
  }

  /** A button: framed, its words centred. */
  private button(i: number, r: Row, x: number, y: number, w: number) {
    const ctx = this.g.ctx, sel = i === this.row;
    // a switch that is on is lit green; its lamp shows dark while it is off
    const lit = !!r.on;
    frame(ctx, x, y, w, BH, lit ? (sel ? "#24362a" : "#1a2a1e") : sel ? "#2a2230" : r.ok ? "#1b171f" : "#121014", sel ? selEdge(this.g.t) : lit ? "#4a7a50" : r.ok ? "#3a3540" : "#2a2630", sel ? "#e8d8a8" : lit ? "#6ab86a" : r.ok ? "#4e4856" : "#34303c");
    if (r.on !== undefined) {
      ctx.fillStyle = "#0a090c"; ctx.fillRect(x + 3, y + 3, 5, 5);
      ctx.fillStyle = lit ? UI.ok : "#3a3540"; ctx.fillRect(x + 4, y + 4, 3, 3);
    }
    label(ctx, clipText(r.label, w - (r.on === undefined ? 4 : 18)), x + w / 2 + (r.on === undefined ? 0 : 3), y + 3, sel ? UI.title : r.ok ? UI.text : UI.lock, "center");
    if (!this.nameField.active) this.spots.add(`row:${i}`, { x, y, w, h: BH }, { click: () => { const row = this.point(i); if (row) this.choose(row); } });
  }

  private renderButtons() {
    const ctx = this.g.ctx;
    for (const [text, y] of HEADINGS) {
      label(ctx, text, RX + 1, y, UI.title, "left", { bold: true });
    }
    const half = Math.floor((RW - 3) / 2);
    MAIN_GRID.forEach((cols, row) => cols.forEach((i, c) => {
      const r = this.list[i];
      if (r) this.button(i, r, RX + c * (half + 3), GRID_Y[row], cols.length > 1 ? half : half * 2 + 3);
    }));
  }

  /** A form: each field its name over its value; a button last. */
  private renderFields(under: string | null) {
    const g = this.g, ctx = g.ctx;
    const title = { main: "", modify: "", gather: "GATHER ORDER", craft: "CRAFT ORDER", walk: "GO TO ORDER" }[this.view];
    label(ctx, title, RX + 1, 18, UI.title, "left", { bold: true });
    const top = clamp(this.row - FIELDS + 1, 0, Math.max(0, this.list.length - FIELDS));
    if (this.list.length > FIELDS) label(ctx, `${this.row + 1}/${this.list.length}`, RX + RW - 1, 18, UI.dim, "right");
    this.list.slice(top, top + FIELDS).forEach((r, n) => {
      const i = top + n, y = FY + n * FIELD, sel = i === this.row;
      if (r.value === undefined) { this.button(i, r, RX, y + 4, RW); return; }
      label(ctx, r.label, RX + 1, y, sel ? UI.title : UI.mid);
      const by = y + 7;
      frame(ctx, RX, by, RW, BH, sel ? "#2a2230" : "#121014", sel ? selEdge(g.t) : "#2a2630", sel ? "#e8d8a8" : "#3a3540");
      const value = clipText(r.value, RW - 24);
      label(ctx, value, RX + RW / 2, by + 3, !r.ok ? UI.lock : sel ? UI.title : UI.amber, "center");
      if (this.nameField.active) return;
      const open = () => { const row = this.point(i); if (row) this.choose(row); };
      const step = r.step && r.ok ? (d: number) => { const row = this.point(i); if (row?.step) this.stepRow(row, d); } : null;
      // the arrows show on the chosen field and on the one under the mouse
      const hovered = !!under && (under === `row:${i}` || under.endsWith(`@${i}`));
      if (step && (sel || hovered)) { label(ctx, "<", RX + 5, by + 3, UI.title, "center"); label(ctx, ">", RX + RW - 5, by + 3, UI.title, "center"); }
      // (the name is a spot of its own above the value: a click on it only chooses a field that steps)
      this.spots.add(`row:${i}`, { x: RX, y, w: RW, h: by - y }, step ? { click: () => this.point(i), right: () => step(-1), wheel: step } : { click: open });
      this.spots.add(`value@${i}`, { x: RX + 12, y: by, w: RW - 24, h: BH }, step ? { click: open, right: () => step(-1), wheel: step } : { click: open });
      if (step) {
        this.spots.add(`prev@${i}`, { x: RX, y: by, w: 11, h: BH }, { click: () => step(-1), wheel: step });
        this.spots.add(`next@${i}`, { x: RX + RW - 11, y: by, w: 11, h: BH }, { click: () => step(1), wheel: step });
      }
    });
  }

  /** A field's values, as many as fit, scrolled to keep the cursor in view. */
  private renderList() {
    const g = this.g, ctx = g.ctx, p = this.picker!;
    label(ctx, p.title, RX + 1, 18, UI.title, "left", { bold: true });
    label(ctx, `${p.at + 1}/${p.items.length}`, RX + RW - 1, 18, UI.dim, "right");
    const top = clamp(p.at - Math.floor(LINES / 2), 0, Math.max(0, p.items.length - LINES));
    const more = p.items.length > LINES, w = more ? RW - 4 : RW;
    p.items.slice(top, top + LINES).forEach((item, n) => {
      const i = top + n, y = LY + n * LINE, sel = i === p.at;
      if (sel) { ctx.fillStyle = "#2a2230"; ctx.fillRect(RX, y - 1, w, LINE); ctx.fillStyle = selEdge(g.t); ctx.fillRect(RX, y - 1, 1, LINE); }
      if (item.current) { ctx.fillStyle = UI.amber; ctx.fillRect(RX + 2, y + 2, 2, 2); }
      const tag = item.tag ? clipText(item.tag, 40) : "", tw = tag ? labelW(tag) + 5 : 0;
      label(ctx, clipText(item.label, w - 10 - tw), RX + 7, y + 1, item.dim ? UI.mid : sel ? UI.title : UI.text);
      if (tag) label(ctx, tag, RX + w - 2, y + 1, UI.dim, "right");
      this.spots.add(`pick:${i}`, { x: RX, y: y - 1, w, h: LINE }, { click: () => this.pickFrom(i), right: () => this.closeList(), wheel: (d) => this.moveList(d) });
    });
    if (more) {
      const h = LINES * LINE, knob = Math.max(6, Math.round((h * LINES) / p.items.length));
      ctx.fillStyle = "#26222c"; ctx.fillRect(RX + RW - 2, LY - 1, 2, h);
      ctx.fillStyle = "#6a6372"; ctx.fillRect(RX + RW - 2, LY - 1 + Math.round(((h - knob) * top) / (p.items.length - LINES)), 2, knob);
    }
  }

  private renderNotes() {
    const g = this.g, ctx = g.ctx;
    const bx = PX + 4, by = PY + PH - 38, bw = PW - 8, bh = 34;
    frame(ctx, bx, by, bw, bh, "#0e0c10", "#2a2630", "#3a3540");
    const p = this.picker, r = this.current;
    const note = p ? p.items[p.at]?.note ?? [] : r?.note ?? [], lit = p ? !p.items[p.at]?.dim : !!r?.ok;
    flow(note, bw - 12, 3).forEach((l, i) => label(ctx, l, bx + 6, by + 5 + i * 7, lit ? "#b8ac90" : UI.mid, "left", { case: "raw" }));
    // (only a body with a core socket has the C key)
    const a = this.target, core: HintButton[] = a && actorDef(a).power ? [["C", "CORE", () => this.swapCore()]] : [];
    const enter: HintButton = ["E", this.view === "main" ? "SELECT" : r?.list ? "LIST" : "CONFIRM", () => { const row = this.current; if (row) this.choose(row); }];
    const esc: HintButton = ["ESC", this.view === "main" ? "CLOSE" : "BACK", () => this.back()];
    const keys: HintButton[] = this.nameField.active
      ? [["", "TYPE A NAME"], ["ENTER", "KEEP", () => this.commitRename()], ["ESC", "CANCEL", () => this.cancelRename()], ["", "EMPTY: NO NAME"]]
      : p ? [["W/S", "CHOOSE"], ["E", "PICK", () => this.pickFrom(p.at)], ["ESC", "BACK", () => this.back()]]
      : this.view === "main" ? [["WASD", "CHOOSE"], enter, ["R", "RENAME", () => this.startRename()], ...core, esc]
      : [["W/S", "CHOOSE"], ["A/D", "CHANGE"], enter, esc];
    hintButtons(ctx, this.spots, "keys", keys, bx + 6, by + bh - 9, UI.dim, "left", bw - 12);
  }
}
