// Save / load. A save is plain JSON:
//   - world scalars (seed, rng state, clock, flags, schedule),
//   - actors verbatim (tasks are data, so in-progress work survives; inventory
//     is an array of slots and travels with its actor),
//   - per area, a *diff* against the area's deterministic builder (changed
//     tiles, prop state incl. harvest damage, props built during play, loose
//     items taken / dropped, decals appended during play, ritual state).
// Diffs keep saves small and let authored areas evolve between versions as
// long as stable ids are kept. Each schema change bumps SAVE_VERSION and adds a
// migration from the previous version.
import { hash01 } from "../content/daycycle";
import { discoveredFromJson, discoveredToJson } from "./discovery";
import { exploredFromJson, exploredToJson } from "./explored";
import { zoningFromJson, zoningToJson, type ZoningSave } from "./playerZones";
import { workListsFromJson, workListsToJson, type WorkListsSave } from "./workLists";
import { schedulesFromJson, schedulesToJson, type SchedulesSave } from "./schedules";
import { populateFolk, recruitWatch, enlist, calm } from "../sim/folk";
import { regroup } from "../sim/search";
import { populateHaulers } from "../sim/haulers";
import { populateSlimes } from "../sim/slimes";
import { populateSkeletons } from "../sim/skeletons";
import { populateWildlife } from "../sim/wildlife";
import { populateKeepers } from "../sim/shops";
import { houseUnder } from "./houses";
import { rejoinShafts } from "../sim/shafts";
import { sweepTravelers } from "../sim/travel";
import { UNDER2_ID, underHalls } from "../content/levels";
import { SeededRng } from "../core/rng";
import { T, TS, isDoorT, isOpeningT, isSolidT, swungDoor } from "../content/tiles";
import { isGrowthKind, growthId, type GrowthStage } from "../content/regrowth";
import { propDef } from "../content/props";
import { damageAt } from "../content/durability";
import { RECIPES, isBarePlan } from "../content/build";
import { RUNE_T } from "../surface";
import type { DecalDef, LooseItem, PropDef } from "../map";
import type { ItemId } from "../content/items";
import { Area, type RitualState } from "./area";
import type { MessSave } from "./messes";
import { AREAS } from "./areas";
import { buildStrip } from "../overworld";
import { WAYSIDE } from "../wayside";
import { buildDungeon } from "../map";
import { OVERWORLD_H, OVERWORLD_ID, OVERWORLD_W } from "../content/places";
import { makeNpc, type Actor, type MonologueState, type Scheduled, type Slot, type World } from "./world";
import { GUARDIAN_FLAGS } from "../content/dialogue";
import { buildFromSpec, attachLinks, type AreaSpec } from "./areaSpec";
import { differing, rleEncode, rleDecode } from "./rle";
import { toRoomsInside, type Resettle } from "./legacy/roomsInside";
import { resettle } from "./resettle";

/**
 * v1: inventory was ItemId[] on the actor; scheduled effects had no area.
 * v2: inventory is Slot[] ({item, n} | null); areas gain looseAdded/looseSeq.
 * v3: scheduled effects carry their area; areas gain propsAdded/propSeq and per-prop harvest damage.
 * v4: the surface builder was rewritten (wild, overgrown land over the buried
 *     dungeon), so v3 surface diffs no longer describe anything; they are discarded.
 * v5: NPCs are actors. The Treasury Guardian (actor `npc.guardian`, kind "npc",
 *     with an `npc` field) holds the aether core; chest@57,4 is built open and
 *     empty. Old saves gain the guardian; if the v4 chest had already been
 *     opened (the core taken, placed, or still arriving) the guardian's
 *     `npc.guardian.coreGiven` flag is set so no second core can appear.
 *     Prop `open` is now diffed against the builder (props can start open).
 * v6: building overhaul. Props can be deconstructed: areas gain `propsRemoved`
 *     (ids of builder-placed props that were taken apart; restore removes them
 *     again so they never come back). Built props record their `recipe`. The
 *     recipe "torch" was renamed "torch_post" (pending build work is rewritten).
 * v7: the CRAFTING BENCH recipe builds the dungeon's own `workbench` prop (one
 *     kind, one sprite, one station) instead of a separate `craftbench` kind.
 *     Built `craftbench` props become `workbench` (ids and recipe id stay).
 * v8: actors gain `gear` (items worn by slot). The basket is no longer
 *     installed on pickup (world flag `golem.basket`): it is gear worn in the
 *     actor's back slot. A save with the basket installed (or still being
 *     attached) migrates to the golem wearing it, with the same capacity.
 * v9: crafted materials (planks, cut stone) and a rebalanced build catalog that
 *     uses them, plus the full set of gear slots (a gear map only gains keys, so
 *     gear itself needs no change). Built props record what they `refund`; props
 *     built before that are stamped with the cost they were built for, so the
 *     rebalance can't be farmed by building cheap and taking apart for more.
 *     Build work still pending for a recipe whose cost changed is dropped: a
 *     build only takes its materials when it fires, so nothing was consumed.
  * v10: actor definitions/upgrades, body power, scan mode, durable jobs;
  *      prop inventories, analysis grandfathering and relic discovery credit.
  * v11: the inner monologue (`monologue`: one-shot lines already thought and
  *      recurring lines' cooldowns). Older saves start with nothing thought.
  * v12: the production rollout. Build plans are analysis-gated: a save that
  *      knew building is granted exactly the plans it could already build (a
  *      frozen list, never the live catalog: the storage chest stays locked).
  *      The dungeon gains its dormant worker golem (actor
  *      `npc.worker.artificery`), once, even for v4 saves that MIGRATIONS[4]
  *      already gave it, and never on top of a player standing there.
  * v13: the calendar clock (`day`: days since the world began, the fraction
  *      the time of day). Older worlds were always night: one that has reached
  *      the surface resumes at its first morning, one still in the halls in
  *      the night it woke in.
  * v14: the entrance. No field changed shape: a dig site's progress is its
  *      prop's `dmg` and `open`, an opened entrance is a world flag, the cleared
  *      stair is ordinary tile and removed-prop diffs. But the artificery and the
  *      armory were refurnished and iron veins stand on the surface, and a body
  *      saved where one of those now stands could never move again: any such
  *      actor is set down beside it (a frozen list of the new footprints).
  * v15: the stair below, redrawn with depth. No field changed shape here either,
  *      and tile diffs hold no floor style, so a stair dug out before v15 loads
  *      as the hall and the flight the builder now lays. But the flight now
  *      stands between two cheek walls that end in newel posts, and they are
  *      solid: a body saved on the edge of the open stair is set down beside
  *      them, inside the passage (a frozen list again, as v14).
  * v16: the stair's newel posts raised off the flight. No field changed shape.
  *      The posts stood 7 px too far south, their bases clipping into the lowest
  *      step; they now stand in the hall with their feet on the flight's north
  *      edge, and the cheek walls' footprints begin there. That moves solid
  *      footprints into the hall's last rows, so a body saved there is set down
  *      beside them, inside the passage (a frozen list again, as v15).
  * v17: routes over runes and portals, and the rune network's ends agreeing. No
  *      field changed shape (a gather order's `storage` may now be null: the
  *      worker keeps what it gathers). But before v17 a trip down from the
  *      surface rune "woke" the halls' circle even with a glyph out of it, so a
  *      save could hold the circle's rune flag set over a ritual that was not
  *      active; the flag follows the ritual again. And an order stopped for
  *      want of a route carries the reason's new name (routes are no longer
  *      runes alone).
  * v18: townsfolk (sim/folk.ts). Generic NPCs are actors of kind "folk" with
  *      `person` (who they are, generated once from the world seed) and `life`
  *      (what they are doing, and the place they hold); a `census.<area>` flag
  *      records that an area's people were made. No older field changed, so
  *      MIGRATIONS[17] only bumps the version: `deserialize` makes the people of
  *      every area a save has visited and has no census flag for (populateFolk:
  *      from the save's own seed, never its rng), so the town and the camp of a
  *      save from before v18 are lived in on load, and a v18 save is untouched.
  * v19: shops in use (keepers, visits); nothing older rewritten.
  * v20: dynamic areas and save system v2. `specs`: the areas made at runtime (world/areaSpec.ts), each rebuilt
  *      from its spec and then diffed like an authored area. An area with more than RLE_MIN_TILES changed tiles (v46: `wholeGridPast`),
  *      or one whose spec keeps its grid (player-built), saves `gridRle` (the whole grid, run-length coded:
  *      world/rle.ts) instead of `tiles`. An area that went unticked under LOD records `lastTicked`. Older saves
  *      gain `specs: []`; nothing else changes, so a v19 save loads as it was.
  * v21: the overworld. Westwake is no longer an area of its own: the surface is one continuous area made of sites
  *      (overworld.ts), each a zone of it (world/zones.ts), and the old `town` area is the zone `westwake`. The
  *      surface's own ground moved too (it is the zone `ruins`, 144 tiles east of where its map began). So a v20
  *      save's `town` diff is folded into `surface` (its ids prefixed `westwake/`), everything saved in either area
  *      is translated to where that ground now lies (actors, tasks, orders, dropped stacks, built props, decals,
  *      tile edits), references to the town area become references to the surface, a gather order's source gains
  *      its zone, townsfolk gain their zone (and carry on mid-stride), and the census flags
  *      are renamed for zones. Positions are frozen in the migration (V21_AT), never read from the live table.
  * v22: discovery. `discovered` records where the golem has been: areas, and the zones of the overworld it has walked
  *      into (world/discovery.ts). Order screens name only those places. Before v22 "visited" meant "the area is in
  *      the save", which stopped meaning anything for the surface once it became one area holding every town. A v21
  *      save has no such record, so MIGRATIONS[21] (toDiscovery) works it out from what the save does show: see there.
  * v23: the Throne's roads. The overworld grew from 240 to 272 tiles wide: a west road (24 tiles) was set down before
  *      Westwake, and an 8-tile strip for the Throne Road between the town and the old road. Everything on the
  *      surface moved east with the ground it stands on (Westwake 24 tiles, the old road and the ruins 32): actors,
  *      tasks, jobs, the people's goals and paths, scheduled builds, a dug floor's way up, built props, dropped
  *      stacks, decals and edited tiles (re-indexed for the wider grid). Ids do not change (they are site-local).
  *      A surface saved as a whole grid (thousands of edited tiles, which nothing in play does) is dropped.
  * v24: the old road. The straight track west of the ruins is gone and its ground planted; the hunters' path runs
 *      from the Throne Road to their camp instead (huntersTrail.ts). No field changed shape. A body saved where one
 *      of the new trees, rocks, bushes or saplings stands is set down beside it, and one of those under something the
 *      player built there is removed. What a save held of a plant that is gone is simply ignored on load.
  * v25: player zones (world/playerZones.ts). `zoning`: the zones the keeper has painted, their type labels and
 *      whether the overlay is hidden. Older saves have no zones and the preset labels; nothing else changes.
  * v26: work priority lists (world/workLists.ts). `work`: the named lists Auto-Work goes by. Older saves gain the
  *      one list a new world starts with; nothing else changes.
 * v27: fallen stone in the halls can be broken up. An area may save `tileDmg` (pick damage per rubble tile; absent
 *      while none), and the dungeon's falls moved: MIGRATIONS[26] leaves a tile open wherever a save already has
 *      a body, a built prop or a dropped stack where rock now lies.
 * v28: the halls were redressed (art/halls/, content/halls.ts). The grid is unchanged; some furniture moved or is new
 *      (a bookshelf pair and a desk in the translocation room, a lectern, a chapel statue, library chair and fallen
 *      shelf, a treasury chest, barracks stores, kitchen table and shelf), and three props are gone (a ladder, a bucket,
 *      a shelf row; a save's state for a prop that no longer exists is ignored). MIGRATIONS[27] sets a body down
 *      beside any of the new footprints it stands in. Props the player built are left where they are.
 * v29: Westwake's labour golems (sim/haulers.ts): actors of kind "hauler" carrying `hauler`. MIGRATIONS[28] only
 *      bumps the version: deserialize makes them for a save that has already visited the surface.
 * v30: schedules (world/schedules.ts). `schedules`: the named 24-hour days a worker can be put on, and an actor may
 *      carry `schedule`, the id of its own. Older saves gain the one schedule a new world starts with.
 * v31: the town watch (sim/watch.ts) grew to two companies of seven. A guard's `life` may carry `post`, `relieving`,
 *      `leg`, `heldFrom` and `handover`. MIGRATIONS[30] only bumps the version: deserialize enlists the new guards
 *      for an older save that already has Westwake's people (recruitWatch).
 * v32: golem health (sim/combat.ts). An actor may carry `hp`; absent means full, so MIGRATIONS[31] only bumps the
 *      version. A guard's fight is not carried over a load: they go back to their routine.
 * v33: forest slimes (sim/slimes.ts): actors of kind "slime" carrying `slime`; a slain one is a world flag
 *      `<id>.slain`. MIGRATIONS[32] only bumps the version: deserialize makes them for a save that has the surface.
 * v34: every NPC has health (`hp`, sim/combat.ts) and can die (flag `<id>.slain`). A slime's health, counted in
 *      blows as `slime.hp` before, is now `hp` in damage: MIGRATIONS[33] converts a wounded one.
 * v35: the golem's energy (sim/energy.ts). An actor with an energy store may carry `energy` (the stored `mana`, the
 *      magical items waiting in the pack's CORE slot, and the unit being absorbed); absent means none, so
 *      MIGRATIONS[34] only bumps the version.
 * v36: the overworld has country round the strip it began as (content/places.ts: COUNTRY_PAD, wildland.ts): 48 tiles more
 *      on the west and east, 56 on the north and south. Nothing new is saved. MIGRATIONS[35] (toWiderLand) moves
 *      everything on the surface that was saved by position 48 tiles east and 56 south, and the tiles saved by index.
 * v37: far ground round the country (content/places.ts: FAR_PAD, wildland.ts: carveFar): the surface grows from 368 x 184
 *      to 2575 x 2326 tiles so the placeholder villages lie at their real distance (108 tiles to the km), the country
 *      1810 tiles in from the west and 1070 down from the north. MIGRATIONS[36] (toWiderLand) moves everything saved by
 *      position and the tiles saved by index. A save that held the whole grid (many edits) keeps only its `tiles` list.
 * v38: deer and wolves (sim/wildlife.ts): actors of kind "wildlife" carrying `animal`.
 * v39: guard golems (content/folk.ts: `guard_golem`), townsfolk-like actors with census rows. MIGRATIONS[38] only bumps
 *      the version: deserialize enlists them for an older save that already has their town or village's people.
 * v40: rock slimes (sim/slimes.ts): actors of kind "slime" and definition "rock_slime" in the dungeon. MIGRATIONS[39]
 *      only bumps the version: deserialize makes them.
 * v41: skeletons (sim/skeletons.ts): actors of kind "skeleton" carrying `skeleton` in the dungeon; a broken one is the
 *      world flag `<id>.slain`. MIGRATIONS[40] only bumps the version: deserialize makes them.
 * v42: the villages rebuilt and the rooms' walls two tiles high (docs/art/villages.md). No field changed shape, but new
 *      solid scenery and furniture stands where there was none, and fittings hang higher. MIGRATIONS[41] raises the wall
 *      torches and banners built in a room to that height; deserialize then makes room round the rest (toRebuiltRooms):
 *      what the player built stays and the authored thing in its way goes, and a body or a dropped stack left inside
 *      something solid is set down beside it.
 * v43: blueprints (sim/construct.ts). A thing to be built is a prop of kind `blueprint` or `blueprint_wall` naming its
 *      `recipe`, with what has been put into it (`placed`); a prop may be marked to be taken apart (`decon`); a job may
 *      carry the site it is at (`site`, `fetch`, `carry`). Building is no longer one task that takes its materials as it
 *      ends, so MIGRATIONS[42] drops one that was under way (nothing had been consumed). And Constructing is work that
 *      Auto-Work does now: a priority list still exactly as a new world's was gains it, as a new world's has.
 * v44: people's houses can be walked into (content/homes.ts). Someone at home is in a room of their own instead of out
 *      of sight on their doorstep: a person's `life` may carry `on` (the bed or chair they are in) and `home` (the step
 *      of the evening they are at). Nobody has to be moved: one saved on their doorstep goes in on their first tick
 *      (sim/folk.ts: tickPerson). And five people have taken the last empty houses of Westwake (V44_TENANTS), so
 *      MIGRATIONS[43] only bumps the version: deserialize enlists them for a save that already has the town's people.
 * v45: what each settlement knows of the golem and has written down of it (`renown`: sim/renown.ts), and being locked up
 *      (`custody`: sim/justice.ts). MIGRATIONS[44] starts both empty. The watch house at Westwake's gate has been laid
 *      out again round a cell, so whoever was in it is found a place to stand (toRebuiltRooms).
 * v46: the Empire (kingdom.ts). The surface grew east and south, 2575 x 2326 tiles to 3136 x 3376, with everything
 *      already on it where it was. Nothing saved by position moves; what is saved by tile index (`tiles`, `tileDmg`) is
 *      re-indexed for the wider grid (MIGRATIONS[45]), and a surface saved as a whole grid becomes the list of what
 *      differed. How many changed tiles make an area save its whole grid now goes by its size (`wholeGridPast`).
 * v47: whoever is after the golem still is after a load: a chase or an arrest (`life.fight`), what people were doing
 *      about it (`reaction`) and what they hold against it (`recall`) come back, with the arrest itself (`arrest`:
 *      sim/justice.ts). Older saves carried the first three and every load dropped them; it still does for those.
 *      `custody` counts the times the door was mended and who is next to mind the cell (MIGRATIONS[46]).
 * v48: word goes from person to person (sim/renown.ts, sim/word.ts). Whoever had heard a thing by the clock is written
 *      down as having heard it; that it resisted arrest, which a settlement's ledger held, is known to each of its watch
 *      (`recall.resistUntil`); and `word` holds what is on the roads (MIGRATIONS[47]).
 * v49: bodies and money. `corpses`: whoever has died since, where they fell and what is still on them; an actor's
 *      `coins` (copper) is absent until it has some. Saves from before have no bodies: those who died left none.
 * v50: the golem's quests (`quests`: sim/quests.ts) and the adventurers' guild (`guild`: sim/guild.ts): what hangs on its
 *      board and which papers the golem has in hand. MIGRATIONS[49] starts both empty (what the menu used to list was
 *      never saved); the board is stocked the first time it is read.
 * v51: goblins (content/goblins.ts). A person may be of a `tribe`, and their `life` carry a `raid`: what one of them is
 *      doing about the golem (sim/goblins.ts). Two camps stand where there was only wood, so whatever the player had
 *      there is made room for (toRebuiltRooms), and MIGRATIONS[50] takes two papers down off a full board, for the jobs
 *      that have come up to hang there the next time it is looked at.
 * v52: trees come back (content/regrowth.ts, sim/regrowth.ts). An area may save `growth`: the builder's trees that are
 *      on their way back, each with its stage and the day it is next due; the saplings and young trees themselves are
 *      ordinary built props. Nothing older is rewritten (MIGRATIONS[51] only bumps the version): a save from before
 *      already says which trees are stumps or gone, and they are dated from the day it is loaded.
 * v53: the Builder's Primer and the Mender's Manual are gone: the golem has always known how to build, and `know.build`
 *      and `know.repair` with them. MIGRATIONS[52] (toNoBooks) takes both books out of wherever a save has them. The
 *      torch post and the barricade, which anyone who could build used to know, are read like every other plan now: a
 *      save that had learned to build keeps them.
 * v54: the works (works.ts): the mana reserve, the quarry's head, the stores and the garden, north of the old halls. The
 *      dungeon's map grew from 72 x 56 tiles to 72 x 76 to take them, and the halls lie 20 rows further down it.
 *      MIGRATIONS[53] (toWorks) moves everything saved by position in the dungeon with them, and the tiles saved by
 *      index. Six collectors stand in the old rooms now: a body where one does is set down beside it, and one that
 *      would stand in something the player built is left out. (Prop ids are the halls' own and did not change.) A
 *      blueprint laid over a broken thing to mend it remembers what stood there (`over`).
 * v55: the artificery's core bench and mana charger (sim/charger.ts). A prop may save `charge`: what is in a charger that
 *      has been used, and the world time that was true at; without it, it is full. MIGRATIONS[54] (toCoreBench) sets a
 *      body down beside either, and leaves out one that would stand in something the player built. The artificery's
 *      collector is whole now, under the id it had broken: one mended before stays the player's own.
 * v56: the discovery fog's memory (world/explored.ts). `explored` records the tiles the golem has seen. An older save
 *      starts with none, and fills in from where the golem stands.
 * v57: hit points (content/durability.ts). A prop's `dmg` is saved when it differs from what it had when the game began
 *      (`PropDef.startHp`), so one repaired to whole saves 0. A mana part that is cracked or broken is no kind of its own
 *      any more but a damaged one: MIGRATIONS[56] (toHitPoints) turns those standing as built props into that. (The
 *      builder's own kept their ids.) A thing is no longer mended by a blueprint laid over it: one that was is the
 *      damaged thing again, with what had been brought for it on the ground.
 * v58: the circle runs on mana (sim/ritual.ts), and the four rune glyphs it took are gone. A prop saves `mana` when what
 *      is in it is not what it had when the game began (`PropDef.mana`); `charge` went. MIGRATIONS[57] (toManaWorks)
 *      takes the glyphs out of wherever a save has them, counts up what is in a charger that had been used, and gives a
 *      circle that was lit the mana to stay so: the two collectors nearest to it, and the line from them, are repaired.
 * v59: the two sides of the halls' mana lines are joined across the great hall, and the circle draws more than twice what
 *      it did. MIGRATIONS[58] (toGreatHall) repairs five collectors and their lines for a circle that was lit.
 * v60: a ladder goes one floor and never two; the quarry's fallen chamber and the hole over it are gone. Floors 1 and 2 are
 *      laid as they are dug (ground.ts), and an area saves which blocks play has laid (`laid`).
 * v61: the dungeon is a place on floor 1, which is one map as wide as the land and still the area `dungeon`. MIGRATIONS[60]
 *      (toOneFloor) moves everything in it to where it lies under the ruins, and brings what v60 kept of the rock round it
 *      (the area `under1`) into the same map. On loading, ladders of before v60 that went two floors are led through floor 1
 *      (sim/shafts.ts: rejoinShafts), and whoever was in the fallen chamber is set down in the long drift.
 * v62: houses are as big as their rooms, and the rooms are in them, on the surface (docs/world/buildings.md): the areas they
 *      were are gone. Westwake, the west road and the villages were laid afresh for it. MIGRATIONS[61] (toRoomsInside,
 *      legacy/roomsInside.ts) says where everything in a room, by a building or in a street is now, from tables frozen as
 *      they were and as they became; what the player had built or left there is then found a place on that ground once it
 *      is laid (world/resettle.ts), and the people start their hour again. Damage to the old scenery there is forgotten. An
 *      area's `tileDmg` holds the blows on a house's walls too, and a door is saved shut, whoever was in it.
 * v63: travellers (sim/travel.ts). `travel` is the parties on the roads near the golem; their people, beasts and wagons are
 *      actors like any others, with `journey`, `riding`, `offstage`, `beast` or `rig`. MIGRATIONS[62] starts with nobody
 *      out. There are halts by the roads and wayhouses at the places that are not built yet (wayside.ts), where there was
 *      bare ground: on loading, whatever the player has built there stays, and whoever stood there stands beside it
 *      (toWayside). The Silver Road's bridge at Ambrel reaches the far bank, in a save that held the whole grid too.
 * v64: mess (content/mess.ts). An area saves `mess`: which of what its builder strewed has been cleaned away, what has come
 *      since, and when its rooms gather more. MIGRATIONS[63] changes nothing: no floor had been cleaned before.
 * v65: shops trade (sim/trade.ts), and whoever keeps one has a life away from it (sim/shops.ts). A keeper carries a `person`
 *      and a `life` like anybody, and is of kind "keeper" only behind the counter; `keeper.till` is what the day's trading
 *      has put in the till or taken out of it. MIGRATIONS[64] forgets that a keeper was "away" upstairs; deserialize gives
 *      each of them their name's face, a home and a day (populateKeepers), and as four houses of Westwake have another bed
 *      in them now, makes room round whatever stood there (toLodgers).
 */
export const SAVE_VERSION = 65;

type PropState = { open?: boolean; taken?: boolean; lit?: boolean; item?: ItemId | null; dmg?: number; inventory?: Slot[]; name?: string; decon?: boolean; mana?: number };

export interface AreaSave {
  tiles: [number, number][];
  props: Record<string, PropState>;
  /** Builder-placed loose items that have been picked up. */
  looseTaken: string[];
  /** Loose stacks created during play (dropped, overflow) that are still on the ground. */
  looseAdded: LooseItem[];
  looseSeq: number;
  /** Props created during play (built torches), with their state. */
  propsAdded: (Omit<PropDef, "item"> & PropState)[];
  propSeq: number;
  /** Builder-placed props that were removed during play (deconstructed). */
  propsRemoved: string[];
  decalsAdded: DecalDef[];
  /** v27: pick damage on rubble tiles, [tile index, work]. Absent: none. */
  tileDmg?: [number, number][];
  ritual: RitualState | null;
  /** v20: the whole grid, run-length coded (large edits, player-built areas); `tiles` is then empty. */
  gridRle?: string;
  /** v20: world time the area's own features were last ticked, when that is not the save's own time (LOD). */
  lastTicked?: number;
  /** v52: trees on their way back (content/regrowth.ts), [the tree's id, stage, the day it is due]. Absent: none. */
  growth?: [string, GrowthStage, number][];
  /** v60: blocks of ground laid in play (Area.opened), in number order. Absent: none. */
  laid?: number[];
  /** v64: the mess on its floors, as far as it is not as the builder left it (world/messes.ts). Absent: it is. */
  mess?: MessSave;
}

export interface SaveData {
  version: 65;
  seed: number;
  rng: number;
  time: number;
  playTime: number;
  /** The calendar clock (World.day). */
  day: number;
  flags: string[];
  playerId: string;
  actors: Actor[];
  scheduled: Scheduled[];
  monologue: MonologueState;
  areas: Record<string, AreaSave>;
  /** v20: areas made at runtime (world/areaSpec.ts). */
  specs: AreaSpec[];
  /** v22: where the golem has been (world/discovery.ts): area id -> the zones of it entered. Keys and lists sorted. */
  discovered: Record<string, string[]>;
  /** v56: the tiles the golem has seen (world/explored.ts), per area, run-length coded. */
  explored: ReturnType<typeof exploredToJson>;
  /** v25: the player's zones (world/playerZones.ts). */
  zoning: ZoningSave;
  /** v26: the work priority lists (world/workLists.ts). */
  work: WorkListsSave;
  /** v30: the schedules (world/schedules.ts). */
  schedules: SchedulesSave;
  /** v45: what each settlement knows of the golem, and its being locked up. */
  renown: World["renown"];
  custody: World["custody"];
  /** v48: word on its way. */
  word: World["word"];
  /** v49: the dead, where they lie (sim/corpses.ts). */
  corpses: World["corpses"];
  /** v47: its being arrested. */
  arrest: World["arrest"];
  /** v50: the golem's quests, and the guild's board. */
  quests: World["quests"];
  guild: World["guild"];
  /** v63: the parties that are out on the roads near the golem. */
  travel: World["travel"];
}

type Migration = (s: any) => any;

/** MIGRATIONS[n] upgrades a version-n save to version n+1. */
export const MIGRATIONS: Record<number, Migration> = {
  1: (s) => ({
    ...s,
    version: 2,
    actors: s.actors.map((a: any) => {
      // Stack where the new item table allows it, keep order, pad to the tier
      // the flags imply. Extra slots beyond capacity are handled at runtime
      // (reconcileCapacity drops them next to the actor; nothing is lost).
      const slots: ({ item: string; n: number } | null)[] = [];
      for (const id of a.inventory as string[]) {
        const s0 = slots.find((x) => x && x.item === id && (id === "wood" || id === "stone"));
        if (s0) s0.n++;
        else slots.push({ item: id, n: 1 });
      }
      const cap = (s.flags as string[]).includes("golem.arm") ? 16 : 8;
      while (slots.length < cap) slots.push(null);
      return { ...a, inventory: slots };
    }),
    areas: Object.fromEntries(Object.entries(s.areas).map(([id, d]: [string, any]) => [id, { ...d, looseAdded: [], looseSeq: 0 }])),
  }),
  2: (s) => {
    const actorArea = new Map<string, string>(s.actors.map((a: any) => [a.id, a.area]));
    return {
      ...s,
      version: 3,
      scheduled: s.scheduled.map((e: any) => ({ ...e, area: e.area ?? actorArea.get(e.actor) ?? "dungeon" })),
      areas: Object.fromEntries(Object.entries(s.areas).map(([id, d]: [string, any]) => [id, { ...d, propsAdded: [], propSeq: 0 }])),
    };
  },
  3: (s) => {
    // The v3 surface diff indexes tiles and prop ids (tree@x,y, ...) of the old
    // keep-ruin layout, which no longer exist: drop tile edits, prop states,
    // decals and pending surface work. Nothing the player owns is lost: the
    // basket pickup keeps its id, dropped stacks and the materials of built
    // torches are laid down just south of the rune, and anyone standing on the
    // surface is moved to the rune.
    const sf = s.areas?.surface;
    if (!sf) return { ...s, version: 4 };
    const rx = RUNE_T.x * TS + 8, ry = RUNE_T.y * TS + 8;
    let seq = sf.looseSeq ?? 0;
    const looseAdded: LooseItem[] = [];
    const lay = (item: string, n: number, id?: string) => {
      const k = looseAdded.length;
      looseAdded.push({ id: id ?? `drop${seq++}`, item: item as ItemId, n, x: rx - 24 + (k % 5) * 12, y: ry + 74 + Math.floor(k / 5) * 10 });
    };
    for (const l of sf.looseAdded ?? []) lay(l.item, l.n ?? 1, l.id);
    for (const p of sf.propsAdded ?? []) {
      const r = Object.values(RECIPES).find((rc) => rc.prop === p.kind);
      if (r && !p.taken) for (const c of r.cost) lay(c.item, c.n);
    }
    const surface: Omit<AreaSave, "propsRemoved"> = {
      tiles: [], props: {}, decalsAdded: [], ritual: null, propsAdded: [], propSeq: sf.propSeq ?? 0,
      looseTaken: (sf.looseTaken ?? []).filter((id: string) => id === "basket"), looseAdded, looseSeq: seq,
    };
    return {
      ...s, version: 4,
      areas: { ...s.areas, surface },
      scheduled: s.scheduled.filter((e: any) => e.area !== "surface"),
      actors: s.actors.map((a: any) => a.area !== "surface" ? a : { ...a, x: rx, y: ry + 4, vx: 0, vy: 0, task: null, queue: [] }),
    };
  },
  4: (s) => {
    // Add the dungeon's NPCs (the Treasury Guardian) as actors. In v4 the core
    // came from chest@57,4: if that chest was opened, the core is already in
    // play (in a pack, on the circle, on the floor, or a pending grant), so the
    // guardian must not hand over another. The chest itself is open and empty
    // in the v5 builder, so its old diff entry is simply redundant.
    const dungeon = s.areas?.dungeon;
    const flags: string[] = [...s.flags];
    const actors: any[] = [...s.actors];
    const coreOut = !!dungeon?.props?.["chest@57,4"]?.open
      || actors.some((a) => (a.inventory ?? []).some((x: any) => x?.item === "core"))
      || !!dungeon?.ritual?.core
      || Object.values(s.areas ?? {}).some((d: any) => (d.looseAdded ?? []).some((l: any) => l.item === "core"));
    if (coreOut && !flags.includes(GUARDIAN_FLAGS.coreGiven)) flags.push(GUARDIAN_FLAGS.coreGiven);
    if (dungeon && !actors.some((a) => a.id === V5_GUARDIAN.id)) actors.push(makeNpc(V5_GUARDIAN, "dungeon"));
    return { ...s, version: 5, flags, actors };
  },
  5: (s) => {
    // Nothing had been removed before v6. The old "torch" recipe id is now
    // "torch_post": rewrite build work still in an actor's hands or queue.
    const fix = (t: any) => (t?.effect?.op === "build" && t.effect.recipe === "torch" ? { ...t, effect: { ...t.effect, recipe: "torch_post" } } : t);
    return {
      ...s, version: 6,
      actors: s.actors.map((a: any) => ({ ...a, task: fix(a.task), queue: (a.queue ?? []).map(fix) })),
      areas: Object.fromEntries(Object.entries(s.areas ?? {}).map(([id, d]: [string, any]) => [id, { ...d, propsRemoved: [] }])),
    };
  },
  6: (s) => {
    // The built crafting bench is now the `workbench` prop. Only the kind changes:
    // prop ids (`craftbench#b0`), the recorded recipe id (`craftbench`), position
    // and state are kept, so queued work that targets a bench still finds it.
    // Collision boxes aren't saved (they come from the kind), so the bench simply
    // takes the workbench's box (2 px wider each side) on load.
    return {
      ...s, version: 7,
      areas: Object.fromEntries(Object.entries(s.areas ?? {}).map(([id, d]: [string, any]) => [id, {
        ...d, propsAdded: (d.propsAdded ?? []).map((p: any) => (p.kind === "craftbench" ? { ...p, kind: "workbench" } : p)),
      }])),
    };
  },
  7: (s) => {
    // The basket was installed on pickup: the world flag `golem.basket`. It is
    // now gear in the actor's own back slot, so the golem that had it installed
    // wears it (same 48-slot tier). An attach still in progress ends worn too:
    // the basket had already left the ground. Everyone else gets empty gear.
    const flags: string[] = s.flags ?? [];
    const installed = flags.includes("golem.basket");
    const attaching = (t: any) => t?.effect?.op === "equip" && t.effect.item === "basket";
    return {
      ...s, version: 8,
      flags: flags.filter((f) => f !== "golem.basket"),
      actors: (s.actors ?? []).map((a: any) => {
        const queue = a.queue ?? [];
        const wearIt = attaching(a.task) || queue.some(attaching) || (installed && a.id === s.playerId);
        return {
          ...a, gear: { ...(a.gear ?? {}), ...(wearIt ? { back: "basket" } : {}) },
          task: attaching(a.task) ? null : a.task, queue: queue.filter((t: any) => !attaching(t)),
        };
      }),
    };
  },
  8: (s) => {
    // Props built under the old costs refund what they cost then (never more).
    const stamp = (p: any) => {
      if (p.refund) return p;
      const id = p.recipe && V8_COSTS[p.recipe] ? p.recipe : p.recipe ? undefined : V8_RECIPE_OF_KIND[p.kind];
      return id && V8_COSTS[id] ? { ...p, refund: V8_COSTS[id].map((c) => ({ ...c })) } : p;
    };
    // Pending build work for a recipe that now costs crafted materials: nothing
    // had been consumed yet (building takes its cost when the effect fires), so
    // dropping it loses nothing. The golem just doesn't start it; order it again.
    const stale = (t: any) => t?.effect?.op === "build" && t.effect.recipe in V8_COSTS;
    return {
      ...s, version: 9,
      actors: (s.actors ?? []).map((a: any) => ({ ...a, task: stale(a.task) ? null : a.task, queue: (a.queue ?? []).filter((t: any) => !stale(t)) })),
      areas: Object.fromEntries(Object.entries(s.areas ?? {}).map(([id, d]: [string, any]) => [id, { ...d, propsAdded: (d.propsAdded ?? []).map(stamp) }])),
    };
  },
  9: (s) => {
    // Frozen v9 names, not a blanket bypass: future recipes still need analysis.
    const flags: string[] = [...(s.flags ?? [])];
    const body = (f: string) => f === "golem.arm" || f.startsWith("golem.slot.");
    if (flags.includes("know.build")) for (const id of ["wall_torch", "brazier", "craftbench", "table", "chair", "wall_banner"]) {
      if (!flags.includes(`analysis.${id}`)) flags.push(`analysis.${id}`);
    }
    const pl = s.actors.find((a: any) => a.id === s.playerId);
    const taken = s.areas?.dungeon?.looseTaken ?? [];
    for (const id of ["crown", "coin", "goblet"]) {
      const found = pl?.inventory?.some((x: any) => x?.item === id) || taken.includes(id)
        || (id === "goblet" && s.areas?.dungeon?.props?.["longtable@59.5,47"]?.taken);
      if (found && !flags.includes(`relic.found.${id}`)) flags.push(`relic.found.${id}`);
    }
    return {
      ...s, version: 10, flags: flags.filter((f) => !body(f)),
      actors: s.actors.map((a: any) => ({
        ...a, definition: a.definition ?? (a.npc === "guardian" ? "guardian" : a.npc ? "npc_worker" : "golem"),
        upgrades: [...new Set([...(a.upgrades ?? []), ...(a.id === s.playerId ? flags.filter(body) : [])])],
        powerCore: a.powerCore ?? null, mode: a.mode ?? "normal", job: a.job ?? null, jobSeq: a.jobSeq ?? 0,
      })),
    };
  },
  // Nothing has been thought yet. The opening's lines are not marked: a loaded
  // save never replays the opening, and only it fires them.
  10: (s) => ({ ...s, version: 11, monologue: s.monologue ?? { said: [], ready: {} } }),
  11: (s) => {
    // (1) Plans gated in v12 that v10/v11 let anyone who knew building build:
    // grant those, frozen here, to a save with know.build. Nothing for a save
    // without it; analysis flags it already has are kept. Never derived from
    // RECIPES, so the storage chest and any later plan still need analysis.
    const flags: string[] = [...(s.flags ?? [])];
    if (flags.includes("know.build")) for (const id of V11_BUILDABLE) if (!flags.includes(`analysis.${id}`)) flags.push(`analysis.${id}`);
    // (2) Actors live on the World, so a dungeon visited before v12 never re-runs
    // its spawns: add the dormant worker (the v4 guardian precedent), by id,
    // never a second one. If the player stands where it goes, it takes its
    // second spot, so no body ever starts inside another.
    const actors: any[] = [...(s.actors ?? [])];
    if (s.areas?.dungeon) {
      let worker = actors.find((a) => a.id === V12_WORKER.id);
      if (!worker) actors.push((worker = makeNpc({ ...V12_WORKER, facing: "down" }, "dungeon")));
      const pl = actors.find((a) => a.id === s.playerId);
      const hit = (x: number, y: number) => pl?.area === "dungeon" && Math.abs(pl.x - x) < 5 + 4 + 2 && pl.y > y - 4 - 2 && pl.y - 5 < y + 2;
      if (hit(worker.x, worker.y)) { worker.x = V12_WORKER_ALT.x; worker.y = V12_WORKER_ALT.y; }
    }
    return { ...s, version: 12, flags, actors };
  },
  // The calendar clock. The hours are frozen here on purpose (content/daycycle.ts may be retuned later).
  12: (s) => ({ ...s, version: 13, day: typeof s.day === "number" ? s.day : (s.flags ?? []).includes("tutorial.done") ? 6.6 / 24 : 22.5 / 24 }),
  // Nobody is left standing inside what v14 added. A body whose feet box (10x5, the widest that walks) overlaps one
  // of the new footprints steps to the nearest place clear of all of them, in a fixed order, 8 px at a time. Bodies
  // elsewhere, the areas' diffs and everything a save holds are untouched: the new props, the loose rusted heads
  // and the stair's steps come from the builders, as any authored change does.
  13: (s) => ({ ...s, version: 14, actors: (s.actors ?? []).map((a: any) => setDown(a, V14_SOLID, V14_ROOMS)) }),
  // Nobody is left standing inside the stair's cheek walls or newel posts (v15), by the same rule: only a body on
  // the open stair's very edge can be, and it steps clear of them without leaving the passage.
  14: (s) => ({ ...s, version: 15, actors: (s.actors ?? []).map((a: any) => setDown(a, V15_SOLID, V15_ROOMS)) }),
  // The newel posts moved up into the hall (v16), so the footprints did too: a body saved in the hall's last rows beside
  // the passage wall is now inside a post. Same rule again, with the footprints as they were placed then.
  15: (s) => ({ ...s, version: 16, actors: (s.actors ?? []).map((a: any) => setDown(a, V16_SOLID, V16_ROOMS)) }),
  // The rune network's two ends agree again (v17). The halls' circle is lit by its ritual and by nothing else: a save
  // in which the surface rune had "woken" it with a glyph out (its flag set, its ritual not active) has the flag
  // cleared, so the circle is dark and the surface rune severed, as they now would be. A circle that is lit keeps
  // its flag. And an order stopped with no route to follow is renamed to the reason v17 gives. Names are frozen here.
  16: (s) => {
    const ritual = s.areas?.dungeon?.ritual;
    return {
      ...s, version: 17,
      flags: (s.flags ?? []).filter((f: string) => f !== "rune.dungeon.active" || !ritual || ritual.active),
      actors: (s.actors ?? []).map((a: any) => (a.job?.reason === "noRuneRoute" ? { ...a, job: { ...a.job, reason: "noRoute" } } : a)),
    };
  },
  // v18: townsfolk. Actors may carry `person` and `life` (sim/folk.ts) and the world the `census.<area>` flags. Nothing
  // older needs rewriting: deserialize makes the people of every area the save has already visited (populateFolk,
  // keyed by the census flag, from the save's own seed), so a town visited before v18 is lived in on load.
  17: (s) => ({ ...s, version: 18 }),
  // v19: shops in use. Actors of kind "keeper" carry `keeper` (sim/shops.ts); a townsperson's `life` may carry the
  // step of a shop visit and their last exchange (all optional). Nothing older needs rewriting: deserialize makes the
  // keeper of every shop room the save has already visited (populateKeepers), and a plan is read off the clock.
  18: (s) => ({ ...s, version: 19 }),
  // v20: dynamic areas (world/areaSpec.ts) and compressed grids. A v19 world made nothing at runtime.
  19: (s) => ({ ...s, version: 20, specs: Array.isArray(s.specs) ? s.specs : [] }),
  // v21: the overworld (see toOverworld below).
  20: (s) => toOverworld(s),
  // v22: discovery (see toDiscovery below).
  21: (s) => toDiscovery(s),
  // v23: the Throne's roads (see toWiderOverworld below).
  22: (s) => toWiderOverworld(s),
  // v24: the old straight track is planted over (see toPlantedRoad below).
  23: (s) => toPlantedRoad(s),
  // v25: player zones. An older save has painted none; it starts with the preset type labels.
  24: (s) => ({ ...s, version: 25, zoning: s.zoning ?? { zones: [], types: ["Storage", "Farm", "Room"], nextId: 1, hidden: false } }),
  25: (s) => ({ ...s, version: 26, work: s.work ?? { lists: [{ id: 1, name: "Standard", priorities: { mining: 5, lumbering: 5 } }], nextId: 2 } }),
  26: (s) => toHallFalls(s),
  // v28: nobody is left standing inside the halls' new furniture (see V28_SOLID).
  27: (s) => ({ ...s, version: 28, actors: (s.actors ?? []).map((a: any) => setDown(a, V28_SOLID, V28_ROOMS)) }),
  // v29: labour golems are made on load (see deserialize); nothing saved needs rewriting.
  28: (s) => ({ ...s, version: 29 }),
  // v30: schedules. An older save gains Standard, every hour Anything.
  29: (s) => ({ ...s, version: 30, schedules: s.schedules ?? { list: [{ id: 1, name: "Standard", hours: Array.from({ length: 24 }, () => ({ first: "anything", then: null })) }], nextId: 2 } }),
  // v31: the larger watch is enlisted on load (see deserialize); nothing saved needs rewriting.
  30: (s) => ({ ...s, version: 31 }),
  // v32: golem health. An older save has no `hp`, which is full health.
  31: (s) => ({ ...s, version: 32 }),
  // v33: forest slimes are made on load (see deserialize); nothing saved needs rewriting.
  32: (s) => ({ ...s, version: 33 }),
  // v34: health in numbers. A slime had 2 blows in it and a slam now does 8 of 16: one blow left is 8, unhurt is absent.
  33: (s) => ({
    ...s, version: 34,
    actors: (s.actors ?? []).map((a: any) => {
      if (!a.slime || a.slime.hp === undefined) return a;
      const { hp, ...slime } = a.slime;
      return { ...a, slime, ...(hp < 2 ? { hp: hp * 8 } : {}) };
    }),
  }),
  // v35: the golem's energy. An older save has none, which is an empty store with nothing in the slot.
  34: (s) => ({ ...s, version: 35 }),
  // v36: country round the overworld's strip (see toWiderLand below).
  35: (s) => toWiderLand(s, 1, V36),
  // v37: far ground round the country (see toWiderLand above).
  36: (s) => toWiderLand(s, 1, V37),
  // v38: deer and wolves are made on load (see deserialize); nothing saved needs rewriting.
  37: (s) => ({ ...s, version: 38 }),
  // v39: guard golems. Nothing saved changes; deserialize enlists them (recruitWatch).
  38: (s) => ({ ...s, version: 39 }),
  // v40: rock slimes are made on load (see deserialize); nothing saved needs rewriting.
  39: (s) => ({ ...s, version: 40 }),
  // v41: skeletons are made on load (see deserialize); nothing saved needs rewriting.
  40: (s) => ({ ...s, version: 41 }),
  // v42: what was built on a room's wall goes up with the wall's own fittings (and see toRebuiltRooms).
  41: (s) => ({
    ...s, version: 42,
    areas: Object.fromEntries(Object.entries(s.areas ?? {}).map(([id, d]: [string, any]) => [id, !V42_ROOMS.includes(id) ? d : {
      ...d, propsAdded: (d.propsAdded ?? []).map((p: any) => (V42_HUNG.includes(p.kind) ? { ...p, y: p.y - V42_HANG } : p)),
    }])),
  }),
  // v43: blueprints (see the list above). The numbers are frozen: a new world's list as it was up to v42.
  42: (s) => {
    const building = (t: any) => t?.effect?.op === "build";
    const untouched = (l: any) => l?.priorities?.mining === 5 && l.priorities.lumbering === 5 && Object.keys(l.priorities).length === 2;
    return {
      ...s, version: 43,
      actors: (s.actors ?? []).map((a: any) => ({ ...a, task: building(a.task) ? null : a.task, queue: (a.queue ?? []).filter((t: any) => !building(t)) })),
      ...(s.work?.lists ? { work: { ...s.work, lists: s.work.lists.map((l: any) => (untouched(l) ? { ...l, priorities: { ...l.priorities, constructing: 5 } } : l)) } } : {}),
    };
  },
  // v44: homes: only the version (see above; the new tenants are enlisted by deserialize)
  43: (s) => ({ ...s, version: 44 }),
  // v45: nobody knows anything of the golem yet, and it is not locked up
  44: (s) => ({ ...s, version: 45, renown: s.renown ?? {}, custody: s.custody ?? null }),
  // v46: the surface reaches further east and south (see toWiderLand below)
  45: (s) => toWiderLand(s, 1, V46),
  // v47: nobody is in the middle of arresting it; a cell's door has not been mended, and its jailer is due a relief
  47: (s) => toWordOfMouth(s),
  // v49: nobody who died before it left a body, and nobody had any money
  48: (s) => ({ ...s, version: 49, corpses: [] }),
  // v50: no quest had been taken on, and nobody had looked at the board (frozen: sim/guild.ts newGuild as it was then)
  49: (s) => ({ ...s, version: 50, quests: [], guild: { day: -1, made: 0, board: [], held: [], counter: null } }),
  // v51: room on the guild's board, which is only ever filled where a pin is bare
  50: (s) => ({ ...s, version: 51, guild: { ...s.guild, day: -1, board: s.guild.board.slice(0, 8) } }),
  // v52: the trees felled before now are dated on the first tick (sim/regrowth.ts)
  51: (s) => ({ ...s, version: 52 }),
  // v53: no more books, and no flag for knowing how to build
  52: (s) => toNoBooks(s),
  // v54: the halls lie further down the dungeon's map, south of the works (see toWorks below)
  53: (s) => toWorks(s),
  // v55: two more things stand in the artificery
  54: (s) => toCoreBench(s),
  // v56: what the golem has seen (nothing is known of it for a save from before)
  55: (s) => ({ ...s, version: 56, explored: {} }),
  // Hit points: cracked and broken mana parts are damaged ones, and nothing is mended by a blueprint.
  56: (s) => toHitPoints(s),
  // The circle is lit by mana, not by glyphs, and what keeps mana says how much.
  57: (s) => toManaWorks(s),
  58: (s) => toGreatHall(s),
  // The floors under the land line up one by one (what that takes needs the areas: `deserialize`).
  59: (s) => ({ ...s, version: 60 }),
  // The dungeon and the rock round it are one map.
  60: (s) => toOneFloor(s),
  // The rooms are in their buildings.
  61: (s) => toRoomsInside(s, () => AREAS.surface().grid),
  // There are people on the roads. (What now stands beside them needs the area: `deserialize`.)
  62: (s) => ({ ...s, version: 63, travel: null }),
  63: (s) => ({ ...s, version: 64 }),
  // Shopkeepers go home of an evening. (Who they are besides is drawn from the seed: `deserialize`.)
  64: (s) => ({
    ...s, version: 65,
    actors: (s.actors ?? []).map((a: any) => { if (!a.keeper) return a; const { seen: _s, ...keeper } = a.keeper; return { ...a, keeper: { ...keeper, state: keeper.state === "away" ? "tend" : keeper.state } }; }),
  }),
  46: (s) => ({ ...s, version: 47, arrest: { stop: null, halt: null }, custody: s.custody ? { ...s.custody, mended: 0, next: null, shift: s.day } : null }),
};

/** v48: what a settlement knew by the hour, each of its people now knows for themselves. The hours are v47's, frozen. */
const V48_SPREAD: Record<string, [number, number]> = { guard_golem: [0.1, 0.6], watch: [0.5, 2.5], folk: [3, 30] };
const V48_ROOMS: [string, string][] = [["town_", "westwake"], ["bracken_", "bracken"], ["dale_", "dale"], ["marshend_", "marshend"]];
function toWordOfMouth(s: any): any {
  const zoneOf = (a: any) => a.person?.zone ?? (a.keeper ? V48_ROOMS.find(([p]) => a.area.startsWith(p))?.[1] : undefined);
  const renown: any = {};
  for (const [zone, { resisting: _r, ...L }] of Object.entries<any>(s.renown ?? {})) {
    const facts: any = {};
    for (const [id, f] of Object.entries<any>(L.facts ?? {})) {
      const heard = new Set<string>(f.heard);
      for (const a of s.actors) {
        if (zoneOf(a) !== zone || a.id === f.by) continue;
        const [lo, hi] = V48_SPREAD[a.person?.archetype] ?? V48_SPREAD.folk;
        if (s.day >= f.day + (lo + (hi - lo) * hash01(`${s.seed}:${a.id}:${id}`, 61)) / 24) heard.add(a.id);
      }
      facts[id] = { ...f, heard: [...heard] };
    }
    renown[zone] = { ...L, facts };
  }
  const actors = s.actors.map((a: any) => {
    const until = s.renown?.[a.person?.zone]?.resisting;
    return until > s.day && V48_SPREAD[a.person.archetype] ? { ...a, recall: { ...a.recall, resistUntil: until } } : a;
  });
  return { ...s, version: 48, renown, actors, word: { step: Math.floor(s.day * 480), road: [] } };
}

/** v42, frozen: the lived-in rooms, the three villages' zones, what a wall recipe builds, how far it moves up (px). */
/** v51, frozen: the two camps in the woods. */
const V51_CAMPS = ["camp_mudear", "camp_redthorn"];
const V42_ROOMS = ["town_smithy", "town_armory", "town_jeweler", "town_tailor", "town_tavern", "town_guild", "bracken_honey", "dale_wool", "marshend_eels"];
const V42_HUNG = ["torch", "banner"];
const V42_HANG = 10;

/**
 * v22: what a save from before discovery counts as already discovered.
 *
 * The rule: a place is discovered if the save shows the golem was there, or shows the player already acting on it.
 * Not "everything the old menus offered": v21 offered every place on the surface from the first crossing, which is
 * the fault being mended, and a save made at the ruins with Westwake unseen should stop offering Westwake. And not
 * "only where the golem stands": nobody should lose the wood they were already sending a worker for.
 *
 *   1. Areas. The halls and the surface, if the save holds them: the golem woke in one, and nobody reaches the other
 *      before the golem's own first crossing. So too any area made at runtime (a floor dug down to). A shop's room is
 *      different: townsfolk and keepers load rooms going about their day, so a room being in the save says nothing.
 *      A room counts only with the golem standing in it, something built in it, or an order naming it.
 *   2. On the surface, which zones:
 *      a. the ruins, if the surface is in the save at all (the rune and the stair both come up there);
 *      b. the zone the golem stands in;
 *      c. a zone whose arrival thought has been thought (`town.arrive`: it fires on walking into Westwake);
 *      d. the zone of a shop's room that counts by rule 1 (its door is there);
 *      e. a zone the golem has built in (a prop made in play stands there);
 *      f. a zone an order in the save names (its source, its chest or bench, where it walks to): the player chose
 *         it from a menu, and must be able to give that order again.
 *   3. The way there: Westwake could only be reached along the old road (in v20, through the road's portal).
 *
 * Everything about the land is frozen here as v21 had it (a migration must not read tables that keep changing): the
 * three zones' rects in tiles and their id prefixes, where one arrives, whose the shop rooms are.
 */
const V22_SURFACE = "surface", V22_ARRIVE = "ruins";
const V22_ZONES: readonly { id: string; x: number; y: number; w: number; h: number; prefix: string }[] = [
  { id: "westwake", x: 0, y: 3, w: 96, h: 68, prefix: "westwake/" },
  { id: "oldroad", x: 96, y: 0, w: 48, h: 72, prefix: "oldroad/" },
  { id: "ruins", x: 144, y: 0, w: 96, h: 72, prefix: "" },
];
const V22_THOUGHTS: Record<string, string> = { "town.arrive": "westwake" };
const V22_ROOMS: readonly { prefix: string; zone: string }[] = [{ prefix: "town_", zone: "westwake" }];
const V22_VIA: Record<string, string[]> = { westwake: ["oldroad"] };

function toDiscovery(s: any): any {
  const found = new Map<string, Set<string>>();
  const area = (id: unknown) => { if (typeof id === "string" && id && !found.has(id)) found.set(id, new Set()); };
  const zone = (id: unknown) => { if (typeof id === "string" && V22_ZONES.some((z) => z.id === id)) { area(V22_SURFACE); found.get(V22_SURFACE)!.add(id); } };
  const at = (x: unknown, y: unknown) => (typeof x === "number" && typeof y === "number" ? V22_ZONES.find((z) => x >= z.x * TS && y >= z.y * TS && x < (z.x + z.w) * TS && y < (z.y + z.h) * TS)?.id : undefined);
  const areas: Record<string, any> = s.areas ?? {}, actors: any[] = Array.isArray(s.actors) ? s.actors : [];
  const roomOf = (id: unknown) => (typeof id === "string" ? V22_ROOMS.find((r) => id.startsWith(r.prefix)) : undefined);
  /** A place the save shows the golem in, or the player acting on: any area; and for a shop's room, the zone its door is in. */
  const seen = (id: unknown) => { if (typeof id !== "string" || !(id in areas)) return; area(id); const r = roomOf(id); if (r) zone(r.zone); };
  for (const id of Object.keys(areas)) if (!roomOf(id)) area(id);
  for (const [id, d] of Object.entries(areas)) if (roomOf(id) && Array.isArray(d?.propsAdded) && d.propsAdded.length) seen(id);
  const pl = actors.find((a) => a && a.id === s.playerId);
  seen(pl?.area);
  const jobs = actors.map((a) => a?.job?.args).filter((x) => x && typeof x === "object");
  for (const args of jobs) for (const id of [args.fromArea, args.area, args.storage?.area, args.station?.area]) if (id !== V22_SURFACE) seen(id);
  const surface = areas[V22_SURFACE];
  if (surface) {
    zone(V22_ARRIVE);
    if (pl?.area === V22_SURFACE) zone(at(pl.x, pl.y));
    for (const [line, z] of Object.entries(V22_THOUGHTS)) if (Array.isArray(s.monologue?.said) && s.monologue.said.includes(line)) zone(z);
    const built: any[] = Array.isArray(surface.propsAdded) ? surface.propsAdded : [];
    for (const p of built) zone(at(p?.x, p?.y));
    /** The zone a prop of the surface stands in: a built one by where it was put, an authored one by its id's prefix. */
    const ofProp = (ref: any) => {
      if (!ref || typeof ref !== "object" || ref.area !== V22_SURFACE || typeof ref.prop !== "string") return undefined;
      const b = built.find((p) => p?.id === ref.prop);
      if (b) return at(b.x, b.y);
      return (V22_ZONES.find((z) => z.prefix && ref.prop.startsWith(z.prefix)) ?? V22_ZONES.find((z) => !z.prefix))?.id;
    };
    for (const args of jobs) {
      if (args.fromArea === V22_SURFACE) zone(args.fromZone);
      zone(ofProp(args.storage)); zone(ofProp(args.station));
      if (args.area === V22_SURFACE) zone(at(args.x, args.y));
    }
    const zones = found.get(V22_SURFACE)!;
    for (const [z, via] of Object.entries(V22_VIA)) if (zones.has(z)) for (const v of via) zones.add(v);
  }
  const discovered: Record<string, string[]> = {};
  for (const id of [...found.keys()].sort()) discovered[id] = [...found.get(id)!].sort();
  return { ...s, version: 22, discovered };
}

/**
 * The solid props v24 planted where the old straight track ran, frozen as they were placed then: id and collision
 * footprint [x0, y0, x1, y1] (px) on the surface.
 */
const V24_PLANTED: [string, number, number, number, number][] = [
  ["oldroad/heal.tree@162,34", 2592, 552, 2602, 558], ["oldroad/heal.tree@169,33", 2710, 536, 2720, 542], ["oldroad/heal.bush@141,34", 2260, 555, 2272, 560], ["oldroad/heal.bush@175,34", 2799, 554, 2811, 559],
  ["oldroad/heal.tree@157,36", 2516, 584, 2526, 590], ["oldroad/heal.tree@156,34", 2500, 552, 2510, 558], ["oldroad/heal.bush@158,32", 2528, 522, 2540, 527], ["oldroad/heal.tree@167,34", 2676, 554, 2686, 560],
  ["oldroad/heal.tree@156,32", 2496, 522, 2506, 528], ["oldroad/heal.tree@133,36", 2131, 584, 2141, 590], ["oldroad/heal.bush@132,34", 2114, 554, 2126, 559], ["oldroad/heal.tree@142,36", 2272, 586, 2282, 592],
  ["oldroad/heal.tree@163,36", 2609, 584, 2619, 590], ["heal.bush@177,36", 2835, 585, 2847, 590], ["oldroad/heal.tree@147,32", 2355, 520, 2365, 526], ["heal.tree@182,35", 2912, 570, 2922, 576],
  ["oldroad/heal.rock@137,36", 2189, 583, 2205, 591], ["heal.bush@180,34", 2882, 554, 2894, 559], ["oldroad/heal.tree@165,35", 2646, 569, 2656, 575], ["oldroad/heal.bush@130,36", 2082, 585, 2094, 590],
  ["oldroad/heal.tree@163,32", 2614, 522, 2624, 528], ["oldroad/heal.sapling@171,36", 2744, 589, 2748, 592], ["oldroad/heal.tree@167,36", 2675, 584, 2685, 590], ["oldroad/heal.sapling@171,32", 2739, 524, 2743, 527],
  ["oldroad/heal.rock@166,32", 2656, 519, 2672, 527], ["oldroad/heal.tree@149,35", 2388, 568, 2398, 574],
];

function toPlantedRoad(s: any): any {
  const solid = { surface: V24_PLANTED.map(([, ...box]) => box as Rect) };
  const actors = (s.actors ?? []).map((a: any) => setDown(a, solid, {}));
  const surface = s.areas?.surface;
  // what the player built stays: a new plant standing in it (or hard against it) goes
  const built: { x: number; y: number }[] = surface?.propsAdded ?? [];
  const under = V24_PLANTED.filter(([, x0, y0, x1, y1]) => built.some((p) => p.x > x0 - 8 && p.x < x1 + 8 && p.y > y0 - 4 && p.y < y1 + 12)).map(([id]) => id);
  const areas = under.length ? { ...s.areas, surface: { ...surface, propsRemoved: [...(surface.propsRemoved ?? []), ...under] } } : s.areas;
  return { ...s, version: 24, actors, ...(areas ? { areas } : {}) };
}

/**
 * v36: country is set round the overworld. Frozen as it was (a migration must not read a table that keeps changing):
 * the surface was 272 x 72 tiles and is now 368 x 184, its old ground lying 48 tiles in from the west and 56 down from
 * the north. Everything saved by position on the surface moves with the ground; props are named by their own site's
 * coordinates (`oldroad/heal.tree@162,34`), which did not move.
 */
const V36 = { area: "surface", dx: 48, dy: 56, oldW: 272, oldH: 72, newW: 368, version: 36 };
/** v37: far ground is set round the country (frozen likewise). */
const V37 = { area: "surface", dx: 1810, dy: 1070, oldW: 368, oldH: 184, newW: 2575, version: 37 };
/** v46: the surface is widened to hold the Empire, all of it to the east and south, so nothing on it moves (frozen likewise). */
const V46 = { area: "surface", dx: 0, dy: 0, oldW: 2575, oldH: 2326, newW: 3136, version: 46 };
/**
 * v54: the dungeon's map is lengthened to the north, so the halls lie 20 rows further down it (frozen likewise). No
 * dungeon was ever saved as a whole grid: its tiles only change by being cleared, and the halls had some 120 to clear.
 */
const V54 = { area: "dungeon", dx: 0, dy: 20, oldW: 72, oldH: 56, newW: 72, version: 54 };
/** v61: the dungeon's map becomes the whole of floor 1, and it lies in it under the ruins (frozen likewise). */
const V61 = { area: "dungeon", dx: 2046, dy: 1112, oldW: 72, oldH: 76, newW: 3136, version: 61 };

/**
 * Moves every position in one area by `dir` times the shift (1: forward, -1: back; tests use the back to make a
 * save "as v35 had it" from a world of today: what lies in the new country has no place in the old and is dropped).
 * A position is any object with numeric `x` and `y` (px) or `tx` and `ty` (tiles) in that area: the object's own
 * `area` says whether it is, and without one it is wherever its owner is (an actor's tasks, paths and goals).
 */
function toWiderLand(s: any, dir: 1 | -1, V: typeof V36): any {
  const { dx, dy } = V, pdx = dir * dx * TS, pdy = dir * dy * TS, tdx = dir * dx, tdy = dir * dy;
  const deep = (v: any, on: boolean): any => {
    if (Array.isArray(v)) return v.map((e) => deep(e, on));
    if (!v || typeof v !== "object") return v;
    const here = typeof v.area === "string" ? v.area === V.area : on;
    const o: any = {};
    for (const [k, e] of Object.entries(v)) o[k] = deep(e, here);
    if (here && typeof v.x === "number" && typeof v.y === "number") { o.x = v.x + pdx; o.y = v.y + pdy; }
    if (here && typeof v.tx === "number" && typeof v.ty === "number") { o.tx = v.tx + tdx; o.ty = v.ty + tdy; }
    return o;
  };
  /** A tile index in the old grid -> the new (dir 1), or back; null where the tile has no place in the old grid. */
  const reindex = (i: number): number | null => {
    if (dir === 1) return (Math.floor(i / V.oldW) + dy) * V.newW + (i % V.oldW) + dx;
    const x = (i % V.newW) - dx, y = Math.floor(i / V.newW) - dy;
    return x >= 0 && y >= 0 && x < V.oldW && y < V.oldH ? y * V.oldW + x : null;
  };
  const actors = (s.actors ?? []).map((a: any) => deep(a, a.area === V.area));
  const areas: Record<string, any> = { ...(s.areas ?? {}) };
  const d = areas[V.area];
  if (d) {
    const { gridRle, ...rest } = d;
    const tiles: [number, number][] = [];
    const add = (i: number, t: number) => { const j = reindex(i); if (j !== null) tiles.push([j, t]); };
    for (const [i, t] of d.tiles ?? []) add(i, t);
    // a whole saved grid (many edits) becomes the list of what differs from the ground the strip began as
    if (gridRle && dir === 1 && V.version === 36) {
      const g = rleDecode(gridRle, V.oldW * V.oldH), base = buildStrip().grid, held = new Set(tiles.map(([j]) => j));
      for (let i = 0; i < g.length; i++) if (g[i] !== base[i] && !held.has(reindex(i)!)) add(i, g[i]);
    }
    // (v46's old far ground was all thicket, and nothing in play makes thicket: where a grid has it, there was no edit)
    if (gridRle && dir === 1 && V.version === 46) {
      const g = rleDecode(gridRle, V.oldW * V.oldH), base = AREAS[V.area]().grid, held = new Set(tiles.map(([j]) => j));
      for (let i = 0; i < g.length; i++) if (g[i] !== T.THICKET && g[i] !== base[reindex(i)!] && !held.has(reindex(i)!)) add(i, g[i]);
    }
    // (a dungeon mined through and through)
    if (gridRle && dir === 1 && V.version === 61) {
      const g = rleDecode(gridRle, V.oldW * V.oldH), base = buildDungeon().grid;
      for (let i = 0; i < g.length; i++) if (g[i] !== base[i]) add(i, g[i]);
    }
    const dmg: [number, number][] = [];
    for (const [i, n] of d.tileDmg ?? []) { const j = reindex(i); if (j !== null) dmg.push([j, n]); }
    areas[V.area] = {
      ...rest, tiles,
      ...(dmg.length ? { tileDmg: dmg } : {}),
      looseAdded: deep(d.looseAdded ?? [], true), propsAdded: deep(d.propsAdded ?? [], true), decalsAdded: deep(d.decalsAdded ?? [], true),
    };
    if (!dmg.length) delete areas[V.area].tileDmg;
  }
  const zoning = s.zoning && Array.isArray(s.zoning.zones) ? {
    ...s.zoning,
    zones: s.zoning.zones.map((z: any) => {
      if (z.area !== V.area) return z;
      const runs: number[] = [];
      for (let k = 0; k + 2 < z.runs.length; k += 3) runs.push(z.runs[k] + tdy, z.runs[k + 1] + tdx, z.runs[k + 2]);
      return { ...z, runs };
    }),
  } : s.zoning;
  return {
    ...s, version: dir === 1 ? V.version : V.version - 1, actors, areas,
    ...(zoning ? { zoning } : {}),
    ...(s.corpses ? { corpses: deep(s.corpses, false) } : {}),
    scheduled: deep(s.scheduled ?? [], false),
    specs: deep(s.specs ?? [], false),
  };
}

/**
 * v54, frozen: the collectors set up in the old rooms, by prop id, with the footprint (px, on the longer map) of each;
 * and the floors of the rooms they stand in: the treasury, the translocation room, the artificery, the library, the
 * armory and the chapel.
 */
const V54_COLLECTORS: readonly [string, number, number, number, number][] = [
  ["w.collector_cracked@59,25", 947, 410, 957, 416], ["w.collector_cracked@19,32", 307, 522, 317, 528],
  ["w.collector_broken@16,58", 259, 938, 269, 944], ["w.collector_broken@17,43", 275, 698, 285, 704],
  ["w.collector_broken@68,30", 1091, 490, 1101, 496], ["w.collector_broken@19,67", 307, 1082, 317, 1088],
];
const V54_ROOMS: Record<string, Rect[]> = {
  dungeon: [[832, 368, 960, 464], [48, 368, 320, 576], [64, 896, 272, 1056], [48, 640, 288, 816], [992, 368, 1104, 496], [304, 1072, 464, 1184]],
};

function toWorks(old: any): any {
  const s = toWiderLand(old, 1, V54), d = s.areas?.dungeon;
  const actors = s.actors.map((a: any) => setDown(a, { dungeon: V54_COLLECTORS.map(([, ...box]) => box as Rect) }, V54_ROOMS));
  // what the player built stays: a collector that would stand in it (or hard against it) is left out
  const built: { x: number; y: number }[] = d?.propsAdded ?? [];
  const under = V54_COLLECTORS.filter(([, x0, y0, x1, y1]) => built.some((p) => p.x > x0 - 8 && p.x < x1 + 8 && p.y > y0 - 4 && p.y < y1 + 12)).map(([id]) => id);
  const areas = under.length ? { ...s.areas, dungeon: { ...d, propsRemoved: [...(d.propsRemoved ?? []), ...under] } } : s.areas;
  return { ...s, actors, areas };
}

/** v55, frozen: the charger and the core bench, by prop id, with the footprint (px) of each; and the artificery's floor. */
const V55_SET: readonly [string, number, number, number, number][] = [["w.manacharger_cracked@10,65", 161, 1048, 175, 1056], ["w.corebench@12.5,65", 194, 1046, 222, 1056]];
const V55_ROOMS: Record<string, Rect[]> = { dungeon: [[64, 896, 272, 1056]] };

function toCoreBench(s: any): any {
  const d = s.areas?.dungeon;
  const actors = s.actors.map((a: any) => setDown(a, { dungeon: V55_SET.map(([, ...box]) => box as Rect) }, V55_ROOMS));
  const built: { x: number; y: number }[] = d?.propsAdded ?? [];
  const under = V55_SET.filter(([, x0, y0, x1, y1]) => built.some((p) => p.x > x0 - 8 && p.x < x1 + 8 && p.y > y0 - 4 && p.y < y1 + 12)).map(([id]) => id);
  const areas = under.length ? { ...s.areas, dungeon: { ...d, propsRemoved: [...(d.propsRemoved ?? []), ...under] } } : s.areas;
  return { ...s, version: 55, actors, areas };
}

/** v57, frozen: the kinds that said how sound a mana part was, what each is now, and the damage it has. */
const V57_KINDS: Record<string, { kind: string; dmg: number }> = {
  collector_cracked: { kind: "collector", dmg: 36 }, collector_broken: { kind: "collector", dmg: 54 },
  manacrystal_cracked: { kind: "manacrystal", dmg: 52 }, manacrystal_broken: { kind: "manacrystal", dmg: 72 },
  conduit_broken: { kind: "conduit", dmg: 36 }, manacharger_cracked: { kind: "manacharger", dmg: 75 },
};
/** v57, frozen: what a blueprint laid over one of them had been given to begin with, out of the thing itself. */
const V57_GOOD: Record<string, Record<string, number>> = {
  collector_cracked: { cut_stone: 2, slime_gel: 1 }, collector_broken: { cut_stone: 2 },
  manacrystal_cracked: { cut_stone: 1, slime_gel: 2 }, manacrystal_broken: { cut_stone: 1 }, conduit_broken: { cut_stone: 1 },
};

function toHitPoints(s: any): any {
  const area = (d: any) => {
    const loose: any[] = [];
    let seq = d.looseSeq ?? 0;
    const propsAdded = (d.propsAdded ?? []).map((p: any) => {
      const { over, ...rest } = p, was = V57_KINDS[over ?? p.kind];
      if (!was) return rest;
      if (!over) return { ...rest, ...was };
      for (const c of p.placed ?? []) {
        const n = c.n - (V57_GOOD[over]?.[c.item] ?? 0);
        if (n > 0) loose.push({ id: `drop${seq++}`, item: c.item, x: p.x, y: p.y + 6, ...(n > 1 ? { n } : {}) });
      }
      // (`refund`: taken apart, it gives what is in it, not what a whole one costs)
      return { id: p.id, x: p.x, y: p.y, v: 0, ...was, refund: Object.entries(V57_GOOD[over] ?? {}).map(([item, n]) => ({ item, n })) };
    });
    return { ...d, propsAdded, ...(loose.length ? { looseAdded: [...(d.looseAdded ?? []), ...loose], looseSeq: seq } : {}) };
  };
  return { ...s, version: 57, areas: Object.fromEntries(Object.entries(s.areas).map(([id, d]) => [id, area(d)])) };
}

/** v58, frozen: the glyphs, and what was about them (the work on the circle's pedestals); the things in the halls they lay on or in. */
const V58_GONE: readonly string[] = ["glyph0", "glyph1", "glyph2", "glyph3", "takeGlyph", "checkRune"];
const V58_LAY_ON: readonly string[] = ["altar@26,48", "lectern@5,29", "footlocker@63,21", "hearth@60.5,43"];
/** v58, frozen: a charger's hit points, what a whole one held, and what it gained a second. */
const V58_CHARGER = { hp: 150, holds: 400, rate: 0.4, startDmg: 75 };
/**
 * v58, frozen: the collectors in the circle's room and the library, and the line from them to the circle, by prop id.
 * `worn` were damaged from the first; the rest of the line was whole, so it says something only if it was hurt since.
 */
const V58_FEED = {
  worn: ["w.collector_cracked@19,32", "w.collector_broken@17,43", "w.conduit_broken@21,36", "w.conduit_broken@21,41", "w.conduit_broken@19,45"],
  whole: ["17,44", "19,30", "19,31", ...Array.from({ length: 17 }, (_, i) => `21,${29 + i}`), ...[17, 18, 19, 20].flatMap((x) => [`${x},29`, `${x},45`])].map((at) => `w.conduit@${at}`),
};

function toManaWorks(s: any): any {
  const gone = (o: any) => V58_GONE.includes(o?.item);
  const about = (v: any): boolean => (typeof v === "string" ? V58_GONE.includes(v) : !!v && typeof v === "object" && Object.values(v).some(about));
  const holder = (o: any) => (Array.isArray(o.inventory) ? { ...o, inventory: o.inventory.map((x: any) => (gone(x) ? null : x)) } : o);
  const prop = ({ charge, ...p }: any, charger: boolean, startDmg: number) => {
    if (gone(p)) delete p.item;
    if (!charger || p.mana !== undefined) return holder(p);
    // (it was full unless it said otherwise; under a fifth of its hit points it is broken, and holds nothing)
    const left = 1 - (p.dmg ?? startDmg) / V58_CHARGER.hp, k = left < 0.2 ? 0 : left, holds = V58_CHARGER.holds * k;
    return holder({ ...p, mana: charge ? Math.min(holds, charge.mana + V58_CHARGER.rate * k * Math.max(0, s.time - charge.at)) : holds });
  };
  return {
    ...s, version: 58,
    scheduled: (s.scheduled ?? []).filter((e: any) => !about(e)),
    actors: (s.actors ?? []).map((a: any) => ({
      ...holder(a), task: about(a.task) ? null : a.task, queue: (a.queue ?? []).filter((t: any) => !about(t)), ...(about(a.job) ? { job: null } : {}),
    })),
    corpses: (s.corpses ?? []).map(holder),
    areas: Object.fromEntries(Object.entries<any>(s.areas ?? {}).map(([id, d]) => {
      const props: Record<string, any> = {};
      for (const [pid, p] of Object.entries<any>(d.props ?? {})) {
        if (/^ped[0-3]$/.test(pid)) continue;
        const q = prop(p, pid.startsWith("w.manacharger"), V58_CHARGER.startDmg);
        if (id === "dungeon" && V58_LAY_ON.includes(pid)) { delete q.taken; if (pid.startsWith("hearth")) delete q.open; if (q.item === null) delete q.item; }
        if (Object.keys(q).length) props[pid] = q;
      }
      const r = d.ritual;
      if (id === "dungeon" && r?.active) {
        for (const pid of V58_FEED.worn) props[pid] = { ...props[pid], dmg: 0 };
        for (const pid of V58_FEED.whole) if (props[pid]?.dmg) props[pid] = { ...props[pid], dmg: 0 };
      }
      return [id, {
        ...d, props, looseAdded: (d.looseAdded ?? []).filter((l: any) => !gone(l)),
        propsAdded: (d.propsAdded ?? []).map((p: any) => prop(p, p.kind === "manacharger", 0)),
        ritual: r ? { core: r.core, ...(r.seated ? { seated: true } : {}), carved: r.carved, active: r.active, actT: r.actT } : null,
      }];
    })),
  };
}

/**
 * v59, frozen: five collectors of the halls (the circle's room, the library, the chapel, the artificery, the armory), and
 * every piece of line from them to the circle, by prop id.
 */
const V59_FEED: readonly string[] = (() => {
  const worn = ["19,45", "21,36", "21,41", "21,49", "21,50", "21,57", "21,63", "18,60", "66,33", "62,36", "57,36", "56,36"];
  const run = (x0: number, y0: number, x1: number, y1: number) =>
    Array.from({ length: Math.max(x1 - x0, y1 - y0) + 1 }, (_, i) => `${x0 + (x1 > x0 ? i : 0)},${y0 + (y1 > y0 ? i : 0)}`);
  const line = [
    ...run(20, 67, 21, 67), ...run(21, 29, 21, 67), ...run(15, 29, 21, 29), ...run(19, 29, 19, 31), // the circle and the chapel
    ...run(17, 44, 17, 45), ...run(17, 45, 21, 45), ...run(16, 59, 16, 60), ...run(16, 60, 21, 60), // the library, the artificery
    ...run(21, 45, 50, 45), ...run(50, 37, 50, 45), ...run(50, 37, 53, 37), ...run(53, 36, 66, 36), ...run(66, 30, 66, 36), ...run(66, 30, 67, 30), // the armory
  ];
  return [
    "w.collector_cracked@19,32", "w.collector_broken@17,43", "w.collector_broken@19,67", "w.collector_broken@16,58", "w.collector_broken@68,30",
    ...[...new Set(line)].map((at) => `w.conduit${worn.includes(at) ? "_broken" : ""}@${at}`),
  ];
})();

/** A lit circle stays lit: what was damaged of its new feed is made whole. (What the map has whole saves nothing unless hurt.) */
function toGreatHall(s: any): any {
  const d = s.areas?.dungeon;
  if (!d?.ritual?.active) return { ...s, version: 59 };
  const props = { ...d.props };
  for (const pid of V59_FEED) if (props[pid]?.dmg || (pid !== "w.collector_broken@16,58" && /collector|_broken/.test(pid))) props[pid] = { ...props[pid], dmg: 0 };
  return { ...s, version: 59, areas: { ...s.areas, dungeon: { ...d, props } } };
}

/**
 * v61: the dungeon's map becomes the whole of floor 1. What was in it moves to where it lies in the world; v60's map of the
 * rock round it (`under1`) was already laid out in those tiles, and is added to it.
 */
function toOneFloor(old: any): any {
  const s = toWiderLand(old, 1, V61), areas = { ...s.areas }, d = areas.dungeon, rock = areas.under1;
  delete areas.under1;
  // (an end of a ladder is known by its tile)
  if (d) d.propsAdded = d.propsAdded.map((p: any) => {
    const at = /^(shaft(?:up|down))@(\d+),(\d+)$/.exec(p.id);
    return at ? { ...p, id: `${at[1]}@${Number(at[2]) + V61.dx},${Number(at[3]) + V61.dy}` } : p;
  });
  if (rock) {
    // (things made in play are numbered by area, so the rock's get names of their own)
    const own = (o: any) => (/^shaft/.test(o.id) ? o : { ...o, id: `under1/${o.id}` });
    const to = d ?? { tiles: [], props: {}, looseTaken: [], looseAdded: [], looseSeq: 0, propsAdded: [], propSeq: 0, propsRemoved: [], decalsAdded: [], ritual: { core: false, carved: false, active: false, actT: 0 } };
    const seen = new Set(to.tiles.map(([i]: [number, number]) => i));
    areas.dungeon = {
      ...to, tiles: [...to.tiles, ...rock.tiles.filter(([i]: [number, number]) => !seen.has(i))].sort((p, q) => p[0] - q[0]),
      propsAdded: [...to.propsAdded, ...rock.propsAdded.map(own)], looseAdded: [...to.looseAdded, ...rock.looseAdded.map(own)], decalsAdded: [...to.decalsAdded, ...rock.decalsAdded],
      ...(rock.tileDmg || to.tileDmg ? { tileDmg: [...(to.tileDmg ?? []), ...(rock.tileDmg ?? [])] } : {}), ...(rock.laid ? { laid: rock.laid } : {}),
    };
  }
  const here = (o: any): any => Array.isArray(o) ? o.map(here) : o && typeof o === "object" ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, (k === "area" || k === "fromArea") && v === "under1" ? "dungeon" : here(v)])) : o;
  const { under1: _u, ...explored } = s.explored ?? {}, was = explored.dungeon, discovered = { ...s.discovered };
  if (was?.n === V61.oldW * V61.oldH) {
    const g = rleDecode(was.rle, was.n), wide = new Uint8Array(OVERWORLD_W * OVERWORLD_H);
    for (let y = 0; y < V61.oldH; y++) wide.set(g.subarray(y * V61.oldW, (y + 1) * V61.oldW), (y + V61.dy) * V61.newW + V61.dx);
    explored.dungeon = { n: wide.length, rle: rleEncode(wide) };
  }
  delete discovered.under1;
  if (discovered.dungeon) discovered.dungeon = ["dungeon"];
  return { ...s, areas, explored, ...(s.discovered ? { discovered } : {}), actors: here(s.actors), scheduled: here(s.scheduled), ...(s.corpses ? { corpses: here(s.corpses) } : {}), ...(s.zoning ? { zoning: here(s.zoning) } : {}) };
}

/** A save of today written in v60's layout (for tests): the dungeon and everything in it moved back to a map of its own. */
export function asV60Layout(s: any): any {
  return toWiderLand(s, -1, V61);
}

/** A save of today written in v53's layout (for tests): the halls and everything in them moved back to the top of the map. */
export function asV53Layout(s: any): any {
  return toWiderLand(asV60Layout(s), -1, V54);
}

/** A v36 save written in v35's layout (for tests): the surface's ground and everything on it moved back to where the strip lay. */
export function asV35Layout(s: any): any {
  return toWiderLand(asV36Layout(s), -1, V36);
}

/** A v37 save written in v36's layout (for tests): the country's ground and everything on it moved back to the origin. */
export function asV36Layout(s: any): any {
  return toWiderLand(asV45Layout(s), -1, V37);
}

/** A save of today written in v45's layout (for tests): tile indices as they were on the narrower surface. */
export function asV45Layout(s: any): any {
  return toWiderLand(asV53Layout(s), -1, V46);
}

/**
 * v23: the surface moves east. Frozen as it was (a migration must not read a table that keeps changing): the old
 * overworld was 240 tiles wide and Westwake's own map began at its west edge; everything from its east edge on (the
 * old road, then the ruins; tile 96) lay 32 tiles further east afterwards, and Westwake itself 24.
 */
const V23_AREA = "surface", V23_OLD_W = 240, V23_NEW_W = 272, V23_SPLIT = 96, V23_WEST = 24, V23_EAST = 32;
const v23tx = (tx: number) => tx + (tx < V23_SPLIT ? V23_WEST : V23_EAST);
const v23px = (x: number) => x + (x < V23_SPLIT * TS ? V23_WEST : V23_EAST) * TS;
/** The same move run backwards (new tile -> old tile). Tests use it to make a save "as v22 had it" from a world of today. */
const v23txBack = (tx: number) => tx - (tx >= V23_SPLIT + V23_EAST ? V23_EAST : V23_WEST);
const v23pxBack = (x: number) => x - (x >= (V23_SPLIT + V23_EAST) * TS ? V23_EAST : V23_WEST) * TS;

function toWiderOverworld(s: any): any {
  return shiftSurface(s, v23px, v23tx, (i) => Math.floor(i / V23_OLD_W) * V23_NEW_W + v23tx(i % V23_OLD_W), 23);
}

/** A v23 save written in v22's layout (for tests): the surface's ground and everything on it moved back west. */
export function asV22Layout(s: any): any {
  return { ...shiftSurface(asV35Layout(s), v23pxBack, v23txBack, (i) => Math.floor(i / V23_NEW_W) * V23_OLD_W + v23txBack(i % V23_NEW_W), 22) };
}

function shiftSurface(s: any, v23px: (x: number) => number, v23tx: (tx: number) => number, reindex: (i: number) => number, version: number): any {
  const px = (o: any) => (o && typeof o.x === "number" ? { ...o, x: v23px(o.x) } : o);
  const effect = (e: any) => (e && e.op === "build" && typeof e.tx === "number" ? { ...e, tx: v23tx(e.tx) } : e);
  const target = (t: any) => {
    if (!t) return t;
    const o = px(t);
    return typeof o.tx === "number" ? { ...o, tx: v23tx(o.tx) } : o;
  };
  /** A task was started in `t.area`, or (untagged) where its actor stands. */
  const task = (t: any, here: unknown) => {
    if (!t || (t.area ?? here) !== V23_AREA) return t;
    return { ...t, ...(t.target ? { target: target(t.target) } : {}), ...(t.effect ? { effect: effect(t.effect) } : {}) };
  };
  const actors = (s.actors ?? []).map((a: any) => {
    const here = a.area, on = here === V23_AREA;
    const o: any = on ? px(a) : { ...a };
    o.task = task(a.task, here);
    o.queue = (a.queue ?? []).map((t: any) => task(t, here));
    if (a.job) {
      const args: any = { ...(a.job.args ?? {}) };
      if (a.job.kind === "walk" && args.area === V23_AREA && typeof args.x === "number") args.x = v23px(args.x);
      o.job = { ...a.job, args, nav: a.job.nav && on ? { ...a.job.nav, path: (a.job.nav.path ?? []).map(px) } : a.job.nav };
    }
    if (a.life) {
      const duty = a.life.duty && a.life.duty.area === V23_AREA ? px(a.life.duty) : a.life.duty;
      o.life = { ...a.life, ...(a.life.goal && on ? { goal: px(a.life.goal) } : {}), ...(on ? { path: (a.life.path ?? []).map(px) } : {}), ...(a.life.duty !== undefined ? { duty } : {}) };
    }
    return o;
  });
  const areas: Record<string, any> = { ...(s.areas ?? {}) };
  const d = areas[V23_AREA];
  if (d) {
    const { gridRle: _dropped, ...rest } = d;
    areas[V23_AREA] = {
      ...rest,
      tiles: (d.tiles ?? []).map(([i, t]: [number, number]) => [reindex(i), t]),
      looseAdded: (d.looseAdded ?? []).map(px), propsAdded: (d.propsAdded ?? []).map(px), decalsAdded: (d.decalsAdded ?? []).map(px),
    };
  }
  return {
    ...s, version, actors, areas,
    scheduled: (s.scheduled ?? []).map((e: any) => (e.area === V23_AREA ? { ...e, effect: effect(e.effect) } : e)),
    specs: (s.specs ?? []).map((sp: any) => (sp.link && sp.link.area === V23_AREA ? { ...sp, link: px(sp.link) } : sp)),
  };
}

/**
 * Where v21 set the two old maps down on the overworld, frozen (a migration must not read a table that keeps
 * changing): each map's old width, where its (0, 0) went (tiles), the prefix its ids took and the zone it became.
 */
const V21_AT: Record<string, { tx: number; ty: number; w: number; prefix: string; zone: string }> = {
  town: { tx: 0, ty: 3, w: 96, prefix: "westwake/", zone: "westwake" },
  surface: { tx: 144, ty: 0, w: 96, prefix: "", zone: "ruins" },
};
const V21_W = 240, V21_AREA = "surface";

function toOverworld(s: any): any {
  const at = (area: unknown) => (typeof area === "string" && Object.prototype.hasOwnProperty.call(V21_AT, area) ? V21_AT[area] : undefined);
  /** A copy of `o` with its px position moved to where `area`'s ground now lies. */
  const px = (o: any, area: unknown) => { const m = at(area); return m && o && typeof o.x === "number" && typeof o.y === "number" ? { ...o, x: o.x + m.tx * TS, y: o.y + m.ty * TS } : o; };
  const pid = (id: any, area: unknown) => { const m = at(area); return m && typeof id === "string" ? m.prefix + id : id; };
  const ref = (r: any) => (r && typeof r === "object" && at(r.area) && typeof r.prop === "string" ? { ...r, area: V21_AREA, prop: pid(r.prop, r.area) } : r);
  const effect = (e: any, area: unknown) => { const m = at(area); return m && e && e.op === "build" && typeof e.tx === "number" && typeof e.ty === "number" ? { ...e, tx: e.tx + m.tx, ty: e.ty + m.ty } : e; };
  const target = (t: any, area: unknown) => {
    const m = at(area);
    if (!m || !t) return t;
    const o = { ...px(t, area) };
    if (typeof o.propId === "string") o.propId = pid(o.propId, area);
    if (typeof o.looseId === "string") o.looseId = pid(o.looseId, area);
    if (typeof o.tx === "number" && typeof o.ty === "number") { o.tx += m.tx; o.ty += m.ty; }
    return o;
  };
  /** A task was started in `t.area`, or (untagged) where its actor stands. */
  const task = (t: any, here: unknown) => {
    const area = t?.area ?? here;
    if (!t || !at(area)) return t;
    return { ...t, ...(t.area ? { area: V21_AREA } : {}), ...(t.target ? { target: target(t.target, area) } : {}), ...(t.effect ? { effect: effect(t.effect, area) } : {}) };
  };

  const actors = (s.actors ?? []).map((a: any) => {
    const here = a.area;
    const o: any = at(here) ? { ...px(a, here), area: V21_AREA } : { ...a };
    o.task = task(a.task, here);
    o.queue = (a.queue ?? []).map((t: any) => task(t, here));
    if (a.job) {
      const args: any = { ...(a.job.args ?? {}) };
      const from = at(args.fromArea);
      if (from) { args.fromArea = V21_AREA; args.fromZone = from.zone; }
      if (args.storage) args.storage = ref(args.storage);
      if (args.station) args.station = ref(args.station);
      if (a.job.kind === "walk" && at(args.area)) { const p = px({ x: args.x, y: args.y }, args.area); args.x = p.x; args.y = p.y; args.area = V21_AREA; }
      // (the way it was walking is translated too; its goal key is in the old map's terms, so it plans again on its next step)
      o.job = { ...a.job, args, target: ref(a.job.target), nav: a.job.nav && at(here) ? { ...a.job.nav, path: (a.job.nav.path ?? []).map((p: any) => px(p, here)) } : a.job.nav };
    }
    if (a.person) {
      const home = at(a.person.origin);
      if (home) o.person = { ...a.person, origin: V21_AREA, zone: home.zone };
      if (a.life) {
        // mid-stride: where they are going and the way there move with the ground; the places they hold are their zone's own ids
        const duty = a.life.duty && at(a.life.duty.area) ? { ...px(a.life.duty, a.life.duty.area), area: V21_AREA } : a.life.duty;
        o.life = { ...a.life, ...(a.life.goal ? { goal: px(a.life.goal, here) } : {}), path: (a.life.path ?? []).map((p: any) => px(p, here)), ...(a.life.duty !== undefined ? { duty } : {}) };
      }
    }
    return o;
  });

  const part = (d: any, area: string) => {
    const m = V21_AT[area];
    return {
      // (a whole-grid save of either map cannot be re-expressed and is dropped: nothing in v20 could edit 384 tiles of them)
      tiles: (d.tiles ?? []).map(([i, t]: [number, number]) => [(Math.floor(i / m.w) + m.ty) * V21_W + (i % m.w) + m.tx, t]),
      props: Object.fromEntries(Object.entries(d.props ?? {}).map(([id, st]) => [m.prefix + id, st])),
      looseTaken: (d.looseTaken ?? []).map((id: string) => m.prefix + id),
      looseAdded: (d.looseAdded ?? []).map((l: any) => ({ ...px(l, area), id: m.prefix + l.id })),
      propsAdded: (d.propsAdded ?? []).map((p: any) => ({ ...px(p, area), id: m.prefix + p.id })),
      propsRemoved: (d.propsRemoved ?? []).map((id: string) => m.prefix + id),
      decalsAdded: (d.decalsAdded ?? []).map((c: any) => px(c, area)),
    };
  };
  const areas: Record<string, any> = { ...(s.areas ?? {}) };
  const wild = areas.surface, town = areas.town;
  delete areas.town;
  if (wild || town) {
    const parts = [wild && part(wild, "surface"), town && part(town, "town")].filter(Boolean);
    const join = (k: string) => parts.flatMap((p: any) => p[k]);
    const lastTicked = wild?.lastTicked ?? town?.lastTicked;
    areas.surface = {
      tiles: join("tiles"), props: Object.assign({}, ...parts.map((p: any) => p.props)),
      looseTaken: join("looseTaken"), looseAdded: join("looseAdded"), looseSeq: Math.max(wild?.looseSeq ?? 0, town?.looseSeq ?? 0),
      propsAdded: join("propsAdded"), propSeq: Math.max(wild?.propSeq ?? 0, town?.propSeq ?? 0),
      propsRemoved: join("propsRemoved"), decalsAdded: join("decalsAdded"), ritual: wild?.ritual ?? null,
      ...(typeof lastTicked === "number" ? { lastTicked } : {}),
    };
  }
  const FLAGS: Record<string, string> = { "census.town": "census.westwake", "census.surface": "census.ruins" };
  return {
    ...s, version: 21, actors, areas,
    flags: (s.flags ?? []).map((f: string) => FLAGS[f] ?? f),
    scheduled: (s.scheduled ?? []).map((e: any) => (at(e.area) ? { ...e, area: V21_AREA, effect: effect(e.effect, e.area) } : e)),
    // a runtime area hung under either map (a floor dug down from it) keeps its way up, where that ground now lies
    specs: (s.specs ?? []).map((sp: any) => ({
      ...sp, ...(at(sp.parent) ? { parent: V21_AREA } : {}),
      ...(sp.link && at(sp.link.area) ? { link: { ...px(sp.link, sp.link.area), area: V21_AREA } } : {}),
    })),
  };
}

type Rect = [number, number, number, number];
/**
 * A body whose feet box overlaps one of `solid`'s footprints for its area steps to the nearest place clear of all of
 * them, in a fixed order, 8 px at a time. It stays in the room (of `rooms`) it was in: a step out of the furniture
 * must not be a step into the wall behind it. Any other body is returned as it is.
 */
function setDown(a: any, solid: Record<string, Rect[]>, rooms: Record<string, Rect[]>): any {
  const boxes = solid[a.area];
  const hit = (x: number, y: number) => !!boxes && boxes.some((b) => x + 5 > b[0] && x - 5 < b[2] && y > b[1] && y - 5 < b[3]);
  if (typeof a.x !== "number" || typeof a.y !== "number" || !hit(a.x, a.y)) return a;
  const within = (r: number[], x: number, y: number) => x - 5 >= r[0] && x + 5 <= r[2] && y - 5 >= r[1] && y <= r[3];
  const room = (rooms[a.area] ?? []).find((r) => within(r, a.x, a.y));
  for (let r = 1; r <= 8; r++) for (const [dx, dy] of [[0, -r], [0, r], [r, 0], [-r, 0], [r, -r], [-r, -r], [r, r], [-r, r]]) {
    const x = a.x + dx * 8, y = a.y + dy * 8;
    if (!hit(x, y) && (!room || within(room, x, y))) return { ...a, x, y, vx: 0, vy: 0 };
  }
  return a;
}

/**
 * The footprints v15 added, frozen as they were placed then: the two newel posts at the foot of the surface stair
 * and the cheek wall running up the flight from each. And the passage they stand in (hall and flight).
 */
const V15_SOLID: Record<string, Rect[]> = { dungeon: [[544, 833, 556, 839], [596, 833, 608, 839], [544, 839, 552, 896], [600, 839, 608, 896]] };
const V15_ROOMS: Record<string, Rect[]> = { dungeon: [[544, 800, 608, 896]] };

/**
 * The same four footprints as v16 placed them, frozen: the newel posts now stand in the hall with their feet on the
 * flight's north edge (y 832), and each cheek wall runs from there to the top of the flight. And the passage they
 * stand in, as before.
 */
const V16_SOLID: Record<string, Rect[]> = { dungeon: [[544, 826, 556, 832], [596, 826, 608, 832], [544, 832, 552, 896], [600, 832, 608, 896]] };
const V16_ROOMS: Record<string, Rect[]> = { dungeon: [[544, 800, 608, 896]] };

/**
 * The collision footprints [x0, y0, x1, y1] (px) of the solid props v14 added, frozen as they were placed then (a
 * migration must not read builders that keep changing): the artificery's coal bin, quench trough, rune table, slip
 * vat and unfinished body; the armory's second rack, staff rack, bare stand and armour heap; the surface's iron veins.
 */
/** The floors of the two refurnished rooms (px), frozen likewise: the artificery and the armory. */
const V14_ROOMS: Record<string, Rect[]> = { dungeon: [[64, 576, 272, 736], [992, 48, 1104, 176]] };
const V14_SOLID: Record<string, Rect[]> = {
  dungeon: [
    [65, 601, 79, 608], [72, 649, 88, 656], [114, 726, 142, 736], [69, 729, 83, 736], [75, 683, 85, 688],
    [1072, 78, 1096, 84], [1002, 98, 1022, 104], [1003, 163, 1013, 168], [1069, 138, 1083, 144],
  ],
  surface: [
    [1408, 1031, 1424, 1039], [1375, 263, 1391, 271], [1422, 344, 1438, 352], [737, 199, 753, 207], [447, 1048, 463, 1056], [510, 824, 526, 832],
    [591, 743, 607, 751], [928, 279, 944, 287], [1215, 856, 1231, 864], [1295, 183, 1311, 191], [881, 119, 897, 127], [1155, 903, 1171, 911],
  ],
};

/** v53 (see the list above). The items, flags, plans and ids are frozen. */
const V53_BOOKS: readonly string[] = ["book_build", "book_repair"];
function toNoBooks(s: any): any {
  const book = (o: any) => V53_BOOKS.includes(o?.item);
  const slots = (list: any) => (Array.isArray(list) ? list.map((x: any) => (book(x) ? null : x)) : list);
  /** Work about a book (an order to carry one, a hand reaching for one). */
  const about = (v: any): boolean => (typeof v === "string" ? V53_BOOKS.includes(v) : !!v && typeof v === "object" && Object.values(v).some(about));
  const holder = (o: any) => (o.inventory ? { ...o, inventory: slots(o.inventory) } : o);
  const prop = ({ item, ...p }: any) => holder(V53_BOOKS.includes(item) ? p : item === undefined ? p : { ...p, item });
  const flags: string[] = s.flags ?? [], plans = flags.includes("know.build") ? ["analysis.torch_post", "analysis.barricade"] : [];
  return {
    ...s, version: 53,
    flags: [...flags.filter((f) => f !== "know.build" && f !== "know.repair"), ...plans.filter((f) => !flags.includes(f))],
    actors: (s.actors ?? []).map((a: any) => ({
      ...holder(a), task: about(a.task) ? null : a.task, queue: (a.queue ?? []).filter((t: any) => !about(t)), ...(about(a.job) ? { job: null } : {}),
    })),
    corpses: (s.corpses ?? []).map(holder),
    areas: Object.fromEntries(Object.entries<any>(s.areas ?? {}).map(([id, d]) => {
      const props = Object.fromEntries(Object.entries<any>(d.props ?? {}).map(([pid, p]) => [pid, prop(p)]));
      // the library table the Primer lay on: nothing has been taken from it
      if (id === "dungeon" && props["table@11,29"]) {
        const { taken: _t, ...table } = props["table@11,29"];
        if (Object.keys(table).length) props["table@11,29"] = table; else delete props["table@11,29"];
      }
      return [id, {
        ...d, props, looseTaken: (d.looseTaken ?? []).filter((l: string) => !V53_BOOKS.includes(l)),
        looseAdded: (d.looseAdded ?? []).filter((l: any) => !book(l)), propsAdded: (d.propsAdded ?? []).map(prop),
      }];
    })),
  };
}

/** v12's analysis-gated plans that v10/v11 had open to anyone with know.build (frozen: not the live catalog). */
const V11_BUILDABLE = ["wall_torch", "brazier", "craftbench", "table", "chair", "wall_banner"];
/** Where the Guardian stood when v5 made it an actor (frozen; px on the map as it was up to v53, like all below). */
const V5_GUARDIAN = { id: "npc.guardian", npc: "guardian", x: 896, y: 74, facing: "down" } as const;
/** The v12 dormant worker's spawn (as map.ts placed it then), and its second spot (the artificery's south-west corner). */
const V12_WORKER = { id: "npc.worker.artificery", npc: "worker_golem", x: 7 * 16 + 13, y: 37 * 16 + 14 };
const V12_WORKER_ALT = { x: 5 * 16 + 8, y: 43 * 16 + 12 };

/**
 * The recipes whose cost changed in v9, as they cost in v8 (frozen here on
 * purpose: a migration must not read content that keeps changing), and the
 * recipe each prop kind was built from (saves before v6 didn't record it).
 */
const V8_COSTS: Record<string, { item: string; n: number }[]> = {
  wall_torch: [{ item: "stone", n: 2 }, { item: "wood", n: 1 }],
  brazier: [{ item: "stone", n: 4 }, { item: "wood", n: 2 }],
  table: [{ item: "wood", n: 4 }],
  chair: [{ item: "wood", n: 2 }],
  wall_banner: [{ item: "wood", n: 1 }, { item: "stone", n: 1 }],
};
const V8_RECIPE_OF_KIND: Record<string, string> = { torch: "wall_torch", brazier: "brazier", table: "table", chair: "chair", banner: "wall_banner" };

/**
 * v27: the tiles where v27 put rock on what used to be open floor, in a dungeon 72 tiles wide (frozen: a migration
 * must not read a builder that keeps changing).
 */
const V27_FALLS: readonly (readonly [number, number])[] = [
  [30, 11], [31, 11], [31, 12], [32, 9], [40, 9], [41, 9], [41, 10], [33, 15], [38, 15],
  [35, 27], [36, 27], [36, 28], [34, 29], [39, 29], [32, 34], [32, 35],
  [9, 24], [10, 24], [10, 25], [12, 24], [7, 28],
  [64, 7], [65, 7], [55, 18], [56, 18], [56, 19], [65, 19], [56, 34], [57, 34], [56, 35],
  [22, 50], [22, 51], [63, 46], [64, 46], [64, 47],
];
const V27_W = 72;

/**
 * The footprints v28 added or moved in the halls, frozen as placed then, and the rooms (px) they stand in: the
 * translocation room's shelves, desk, chair and lectern; the library's chair and fallen shelf; the chapel's second
 * statue; the treasury's third chest; the barracks' brazier, barrel and crate; the kitchen's table and shelf.
 */
const V28_SOLID: Record<string, Rect[]> = {
  dungeon: [
    [437, 838, 455, 848], [238, 442, 266, 452], [159.2, 475, 167.2, 480], [272, 56, 288, 64], [288, 56, 304, 64], [270, 94, 298, 104],
    [282.4, 115, 290.4, 120], [67, 170, 77, 176], [932, 120, 948, 128], [1078, 298, 1090, 304], [1090, 377, 1102, 384],
    [1071.4, 376, 1085.4, 384], [1002, 702, 1030, 712], [1056, 696, 1072, 704],
  ],
};
const V28_ROOMS: Record<string, Rect[]> = {
  dungeon: [[48, 48, 320, 256], [48, 320, 288, 496], [304, 752, 464, 864], [832, 48, 960, 144], [848, 208, 1104, 384], [848, 688, 1104, 816]],
};

/** Rock never lands on what a save already holds: the tile under a body, a built prop or a dropped stack stays open. */
function toHallFalls(s: any): any {
  const d = s.areas?.dungeon;
  const actors: any[] = (s.actors ?? []).filter((a: any) => a.area === "dungeon");
  if (!d) return { ...s, version: 27 };
  const boxes: Rect[] = [
    ...actors.map((a): Rect => [a.x - 5, a.y - 5, a.x + 5, a.y]),
    ...[...(d.propsAdded ?? []), ...(d.looseAdded ?? [])].map((p: any): Rect => [p.x - 6, p.y - 6, p.x + 6, p.y]),
  ];
  const open = V27_FALLS.filter(([tx, ty]) => boxes.some((b) => b[2] > tx * 16 && b[0] < (tx + 1) * 16 && b[3] > ty * 16 && b[1] < (ty + 1) * 16));
  if (!open.length || d.gridRle) return { ...s, version: 27 };
  const held = new Set((d.tiles ?? []).map(([i]: [number, number]) => i));
  const tiles = [...(d.tiles ?? []), ...open.map(([x, y]) => [y * V27_W + x, 1]).filter(([i]) => !held.has(i))];
  return { ...s, version: 27, areas: { ...s.areas, dungeon: { ...d, tiles } } };
}

/** v44: who moved into Westwake's last empty houses (frozen). */
const V44_TENANTS: readonly string[] = ["folk.res.6", "folk.res.7", "folk.eld.3", "folk.res.8", "folk.lab.4"];

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));

export function serialize(w: World): SaveData {
  const areas: Record<string, AreaSave> = {};
  for (const [id, a] of w.areas) areas[id] = diffArea(a, w.time, w.specs?.get(id));
  return clone({
    version: SAVE_VERSION, seed: w.seed, rng: w.rng.state, time: w.time, playTime: w.playTime, day: w.day,
    flags: [...w.flags], playerId: w.playerId, actors: w.actors, corpses: w.corpses, scheduled: w.scheduled, monologue: w.monologue, areas,
    specs: [...(w.specs?.values() ?? [])], discovered: discoveredToJson(w.discovered), explored: exploredToJson(w.explored), zoning: zoningToJson(w.zoning),
    work: workListsToJson(w.work), schedules: schedulesToJson(w.schedules), renown: w.renown, word: w.word, custody: w.custody, arrest: w.arrest,
    quests: w.quests, guild: w.guild, travel: w.travel,
  } as SaveData);
}

export function deserialize(raw: unknown, migrations = MIGRATIONS, version = SAVE_VERSION): World {
  const s = migrate(raw, migrations, version) as SaveData;
  const rng = new SeededRng(0);
  rng.state = s.rng >>> 0;
  const w: World = {
    seed: s.seed, rng, time: s.time, playTime: s.playTime, day: s.day, flags: new Set(s.flags),
    areas: new Map(), actors: clone(s.actors), corpses: clone(s.corpses ?? []), playerId: s.playerId, scheduled: clone(s.scheduled),
    monologue: { said: [...(s.monologue?.said ?? [])], ready: { ...(s.monologue?.ready ?? {}) } }, events: [],
    specs: new Map((s.specs ?? []).map((sp) => [sp.id, clone(sp)])), lod: null, discovered: discoveredFromJson(s.discovered), explored: exploredFromJson(s.explored), zoning: zoningFromJson(s.zoning),
    work: workListsFromJson(s.work), schedules: schedulesFromJson(s.schedules),
    renown: clone(s.renown ?? {}), word: clone(s.word), custody: s.custody ? clone(s.custody) : null, arrest: clone(s.arrest ?? { stop: null, halt: null }),
    quests: clone(s.quests), guild: clone(s.guild), travel: clone(s.travel ?? null),
  };
  for (const [id, d] of Object.entries(s.areas)) w.areas.set(id, restoreArea(id, d, w.specs.get(id), s.time));
  // the ways down to runtime areas, in every parent that is loaded (world/areaSpec.ts)
  if (w.specs.size) for (const a of w.areas.values()) attachLinks(w.specs.values(), a);
  // townsfolk for areas visited before there were any (a no-op for a save that has them: the census flag is set)
  for (const id of w.areas.keys()) populateFolk(w, id);
  if (((raw as { version?: number }).version ?? version) < 31) recruitWatch(w);
  if (((raw as { version?: number }).version ?? version) < 39) recruitWatch(w, "guard_golem");
  if (((raw as { version?: number }).version ?? version) < 44) enlist(w, V44_TENANTS);
  // shopkeepers for shop rooms visited before there were any, and a life of their own for those from before they had one
  if (((raw as { version?: number }).version ?? version) < 65) for (const id of w.areas.keys()) populateKeepers(w, id);
  for (const id of w.areas.keys()) populateHaulers(w, id);
  for (const id of w.areas.keys()) populateSlimes(w, id);
  for (const id of w.areas.keys()) populateSkeletons(w, id);
  for (const id of w.areas.keys()) populateWildlife(w, id);
  if (((raw as { version?: number }).version ?? version) < 51) toRebuiltSites(w, V51_CAMPS);
  if (((raw as { version?: number }).version ?? version) < 61) { rejoinShafts(w); outOfTheFall(w); }
  if (((raw as { version?: number }).version ?? version) < 63) toWayside(w);
  sweepTravelers(w);
  if ((s as { resettle?: Resettle }).resettle) resettle(w, (s as { resettle?: Resettle }).resettle!, putUp);
  if (((raw as { version?: number }).version ?? version) < 65) toLodgers(w);
  // (before v47 a load was a fresh start: nobody came back mid-fight or mid-reaction, and no warning was remembered)
  if (((raw as { version?: number }).version ?? version) >= 47) regroup(w.actors);
  else for (const a of w.actors) {
    if (a.life && (a.life.fight || a.reaction)) calm(a);
    delete a.reaction; delete a.recall;
  }
  return w;
}

/** Run migrations until the save reaches `target`. Rejects saves from the future. */
export function migrate(raw: unknown, migrations = MIGRATIONS, target = SAVE_VERSION): unknown {
  let s = clone(raw) as { version?: number };
  if (!s || typeof s.version !== "number") throw new Error("not a Dustwake save");
  if (s.version > target) throw new Error(`save version ${s.version} is newer than supported ${target}`);
  while (s.version! < target) {
    const m = migrations[s.version!];
    if (!m) throw new Error(`no migration from save version ${s.version}`);
    s = m(s);
  }
  return s;
}

const propState = (p: { kind: string; open: boolean; taken: boolean; lit?: boolean; item?: ItemId; dmg: number; inventory?: Slot[]; name?: string; decon?: boolean; mana?: number }, b?: { lit?: boolean; item?: ItemId; open?: boolean; inventory?: Slot[]; name?: string; startHp?: number; mana?: number }) => {
  const d: PropState = {};
  if (p.open !== !!b?.open) d.open = p.open;
  if (p.taken) d.taken = true;
  if (!!p.lit !== !!b?.lit) d.lit = !!p.lit;
  if (p.item !== b?.item) d.item = p.item ?? null;
  if (p.dmg !== (b?.startHp === undefined ? 0 : damageAt(p.kind, b.startHp))) d.dmg = p.dmg;
  if (p.name !== b?.name && p.name) d.name = p.name;
  if (p.decon) d.decon = true;
  if ((p.mana ?? 0) !== (b?.mana ?? 0)) d.mana = p.mana ?? 0;
  if (p.inventory?.some((s, i) => s?.item !== b?.inventory?.[i]?.item || s?.n !== b?.inventory?.[i]?.n)) {
    d.inventory = p.inventory.some(Boolean) ? p.inventory : [];
  }
  return d;
};

/** Past this many changed tiles an area saves its whole grid, run-length coded (world/rle.ts), instead of the list... */
export const RLE_MIN_TILES = 384;
/** ...or more, on a big one: the overworld's grid comes to 150 KB coded, about what a list of ten thousand edits does. */
export const wholeGridPast = (tiles: number) => Math.max(RLE_MIN_TILES, tiles >> 10);

/** The tiles that are not as the builder has them. Where the ground is laid as it is dug, only what is laid can have changed. */
function changed(a: Area): number[] {
  if (!a.base.ground) return differing(a.grid, a.base.grid);
  const out: number[] = [];
  a.eachTile((i) => { if (a.grid[i] !== a.base.grid[i]) out.push(i); });
  return out;
}

/** A tile as it is loaded: a door comes back shut, however it was saved. */
const shutDoor = (t: number) => (isDoorT(t) ? swungDoor(t, false) : t);
function diffArea(a: Area, time = a.lastTicked, spec?: AreaSpec): AreaSave {
  const base = a.base, mess = a.mess.save();
  // (a door that stands open is shut in a save)
  let tiles: [number, number][] = changed(a).filter((i) => !(isDoorT(a.grid[i]) && isDoorT(a.base.grid[i]))).map((i) => [i, a.grid[i]]);
  const gridRle = spec?.store === "grid" || tiles.length > wholeGridPast(a.grid.length) ? rleEncode(a.grid) : undefined;
  if (gridRle) tiles = [];
  const props: AreaSave["props"] = {};
  const propsAdded: AreaSave["propsAdded"] = [];
  const baseProps = new Map(base.props.map((p) => [p.id, p]));
  for (const p of a.props) {
    if (p.dyn) {
      const { box: _b, dyn: _d, open: _o, taken: _t, dmg: _m, inventory: _i, ...def } = p;
      propsAdded.push({ ...def, ...propState(p) } as AreaSave["propsAdded"][number]);
      continue;
    }
    const d = propState(p, baseProps.get(p.id));
    if (Object.keys(d).length) props[p.id] = d;
  }
  return {
    tiles, props,
    looseTaken: a.loose.filter((l) => l.taken && !l.dyn).map((l) => l.id),
    looseAdded: a.loose.filter((l) => l.dyn && !l.taken).map(({ taken: _t, dyn: _d, toss: _s, ...l }) => l),
    looseSeq: a.looseSeq,
    propsAdded, propSeq: a.propSeq,
    propsRemoved: base.props.filter((p) => !a.prop(p.id)).map((p) => p.id),
    decalsAdded: a.decals.slice(base.decals.length),
    ritual: a.ritual,
    ...(a.tileDmg.size ? { tileDmg: [...a.tileDmg].sort((p, q) => p[0] - q[0]) } : {}),
    ...(gridRle ? { gridRle } : {}),
    ...(a.growth.size ? { growth: [...a.growth].sort((p, q) => (p[0] < q[0] ? -1 : 1)).map(([id, g]): [string, GrowthStage, number] => [id, g.stage, g.due]) } : {}),
    ...(a.opened.length ? { laid: [...a.opened].sort((p, q) => p - q) } : {}),
    ...(mess ? { mess } : {}),
    ...(a.lastTicked !== time ? { lastTicked: a.lastTicked } : {}),
  };
}

/** A thing made in play, as it was saved. */
function putUp(a: Area, p: AreaSave["propsAdded"][number]) {
  const { id: pid, kind, x, y, open, taken, dmg, lit, item, inventory, ...rest } = p; // rest carries `name`, `decon`, `mana` and a blueprint's `placed`
  a.addProp(kind, x, y, { ...rest, lit, item: item ?? undefined }, pid);
  a.setPropState(pid, { open, taken, dmg });
  if (inventory) a.setInventory(pid, inventory);
}

function restoreArea(id: string, d: AreaSave, spec?: AreaSpec, time = 0): Area {
  const build = spec ? () => buildFromSpec(spec) : AREAS[id];
  if (!build) throw new Error(`save references unknown area "${id}"`);
  const a = new Area(build());
  for (const b of d.laid ?? []) a.layBlock(b);
  if (d.gridRle) {
    const g = rleDecode(d.gridRle, a.w * a.h);
    for (let i = 0; i < g.length; i++) { const t = shutDoor(g[i]); if (t !== a.grid[i]) a.setTile(i % a.w, Math.floor(i / a.w), t); }
  }
  for (const [i, t] of d.tiles ?? []) a.setTile(i % a.w, Math.floor(i / a.w), shutDoor(t));
  for (const [i, n] of d.tileDmg ?? []) if (a.grid[i] === T.RUBBLE || a.grid[i] === T.WALL || isOpeningT(a.grid[i])) a.damageTile(i % a.w, Math.floor(i / a.w), n);
  a.lastTicked = typeof d.lastTicked === "number" ? d.lastTicked : time;
  for (const [pid, st] of Object.entries(d.props)) {
    a.setPropState(pid, st);
    if (st.inventory) a.setInventory(pid, st.inventory);
    if (st.decon) a.setDecon(pid, true);
    if (st.mana !== undefined) a.setMana(pid, st.mana);
  }
  for (const pid of d.propsRemoved ?? []) a.removeProp(pid);
  for (const p of d.propsAdded) putUp(a, p);
  for (const lid of d.looseTaken) a.takeLoose(lid);
  for (const l of d.looseAdded) a.addLoose(l.item, l.n ?? 1, l.x, l.y, l.id);
  a.restoreCounters(d.looseSeq, d.propSeq);
  for (const decal of d.decalsAdded) a.addDecal(decal);
  a.mess.restore(d.mess);
  a.setRitual(d.ritual);
  // Trees on their way back. A stump or a missing tree with no date (a save from before v52) has been noted by the
  // area as the diff took it, and is dated on the first tick. A date for a tree the builder no longer plants goes.
  for (const [tree, stage, due] of d.growth ?? []) {
    if (a.treeSlot(tree)) a.setGrowth(tree, { stage, due });
    else for (const n of [1, 2]) a.removeProp(growthId(tree, n));
  }
  return a;
}

// Storage is injected; the browser default lives in view/persistence.ts.
const KEY = "dustwake.save";
export interface SaveStorage { getItem(key: string): string | null; setItem(key: string, value: string): void }
export function saveToStorage(w: World, storage: SaveStorage) { storage.setItem(KEY, JSON.stringify(serialize(w))); }
export function loadFromStorage(storage: SaveStorage): World | null {
  const raw = storage.getItem(KEY);
  return raw ? settle(deserialize(JSON.parse(raw))) : null;
}

/**
 * Authored areas change between builds (Westwake grew a wall where there was meadow, the artificery was
 * refurnished). Nobody loads a stored game standing inside masonry or inside a solid prop: the player is set
 * down on the nearest free ground, or failing that at the area's start. Nothing the game saves stands in either,
 * so a save from this build is never moved. `deserialize` itself stays the exact inverse of `serialize`; this
 * runs on the way in from storage.
 */
export function settle(w: World): World {
  const pl = w.actors.find((a) => a.id === w.playerId), at = pl && w.areas.get(pl.area);
  if (pl && at && !standable(at, pl.x, pl.y)) {
    const spot = standableNear(at, pl.x, pl.y) ?? at.base.start;
    pl.x = spot.x; pl.y = spot.y;
  }
  return w;
}

/** Does a golem-sized box (10x5 px, feet at x, y) reach into a solid tile, or off the map? */
function inMasonry(a: Area, x: number, y: number): boolean {
  const x0 = x - 5, x1 = x + 5, y0 = y - 5, y1 = y;
  for (let ty = Math.floor(y0 / TS); ty <= Math.floor((y1 - 0.01) / TS); ty++)
    for (let tx = Math.floor(x0 / TS); tx <= Math.floor((x1 - 0.01) / TS); tx++)
      if (tx < 0 || ty < 0 || tx >= a.w || ty >= a.h || isSolidT(a.grid[ty * a.w + tx])) return true;
  return false;
}
/** Is that box clear of solid tiles and of prop boxes? The rule of sim/collision.ts boxFree, kept local: world does not import sim. */
function standable(a: Area, x: number, y: number): boolean {
  const x0 = x - 5, x1 = x + 5, y0 = y - 5, y1 = y;
  return !inMasonry(a, x, y) && !a.props.some((p) => p.box && !p.taken && !(propDef(p.kind).openBox && !p.open) && !(propDef(p.kind).shutBox && p.open) && !isBarePlan(p) && x1 > p.box[0] && x0 < p.box[2] && y1 > p.box[1] && y0 < p.box[3]);
}

/** The nearest place to (x, y) a golem-sized body can stand, searched in rings 8 px apart. */
function standableNear(a: Area, x: number, y: number): { x: number; y: number } | null {
  for (let r = 1; r <= 16; r++) for (let i = -r; i <= r; i++)
    for (const [dx, dy] of [[i, r], [i, -r], [r, i], [-r, i]]) if (standable(a, x + dx * 8, y + dy * 8)) return { x: x + dx * 8, y: y + dy * 8 };
  return null;
}

/** v60, on loading an older save: whoever and whatever was in the quarry's fallen chamber, now rock, is at the end of the long drift. */
function outOfTheFall(w: World) {
  const deep = w.areas.get(UNDER2_ID);
  if (!deep) return;
  const u = underHalls(60, -27), end = { x: u.x * TS + 8, y: u.y * TS + 12 };
  const moved = (o: { x: number; y: number }) => { if (!inMasonry(deep, o.x, o.y)) return false; const s = standableNear(deep, o.x, o.y) ?? end; o.x = s.x; o.y = s.y; return true; };
  for (const a of w.actors) if (a.area === UNDER2_ID && moved(a)) { a.vx = 0; a.vy = 0; if (a.job) a.job.nav = null; }
  for (const l of deep.loose) if (l.dyn && !l.taken) moved(l);
}

/**
 * v51, on loading an older save: these sites have things in them now that the save never saw. This reads the
 * areas as they stand rather than a frozen list of footprints (a migration cannot: there are some two hundred, and it
 * has to know what the player built), so it runs after they are restored and only for a save from before them. (v42's rooms
 * and villages and v45's watch house were done so too, until v62 laid all of them afresh: world/resettle.ts.)
 */
function toRebuiltSites(w: World, sites: readonly string[]) {
  for (const [id, area] of w.areas) {
    const zones = area.base.zones?.filter((z) => sites.includes(z.id)) ?? [];
    if (zones.length) makeRoom(w, id, area, (o) => zones.some((z) => o.x >= z.x * TS && o.y >= z.y * TS && o.x < (z.x + z.w) * TS && o.y < (z.y + z.h) * TS));
  }
}
/** v63, the same: at the halts and the wayhouses. */
function toWayside(w: World) {
  const area = w.areas.get(OVERWORLD_ID);
  if (!area) return;
  // A road that used to stop in the middle of the river at Ambrel goes all the way over it now (kingdom.ts). A save that
  // held the whole grid has the water still; nothing in play makes water, so where the ground has none there is the bridge.
  for (const i of changed(area)) if (area.grid[i] === T.WATER) area.setTile(i % area.w, Math.floor(i / area.w), area.base.grid[i]);
  const near = new Set<number>(), cell = (x: number, y: number) => Math.floor(x / 64) * 100003 + Math.floor(y / 64);
  for (const p of area.props) if (!p.dyn && p.id.startsWith(WAYSIDE)) for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) near.add(cell(p.x + dx * 64, p.y + dy * 64));
  makeRoom(w, OVERWORLD_ID, area, (o) => near.has(cell(o.x, o.y)));
}
/** v65, the same: in the houses a shopkeeper has moved into. Whoever lives in one is set down afresh, by the hour: its beds are not where they were. */
const V65_LODGINGS = ["house_l1", "house_l3", "townhouse_h", "bakery"].map((b) => `home_westwake_${b}`);
function toLodgers(w: World) {
  const area = w.areas.get(OVERWORLD_ID);
  if (!area) return;
  const at = (o: { x: number; y: number }) => V65_LODGINGS.includes(houseUnder(area, o.x, o.y)?.id ?? "");
  makeRoom(w, OVERWORLD_ID, area, at);
  for (const a of w.actors) if (a.life && !a.life.fight && !a.reaction && a.area === OVERWORLD_ID && at(a)) { a.life.on = null; a.life.seen = -1e9; }
}
/** Ground that has things on it now which it had not when the save was made (`here`): what the player built stays, and whoever and whatever stood there is beside it. */
function makeRoom(w: World, id: string, area: Area, here: (o: { x: number; y: number }) => boolean) {
  // what the player built stays: an authored thing now standing in it, or hung where it hangs, goes
  for (const b of area.props.filter((p) => p.dyn && !isGrowthKind(p.kind) && here(p))) {
    const hung = !!propDef(b.kind).wallMounted;
    const inWay = area.props.filter((q) => !q.dyn && (hung
      ? propDef(q.kind).wallMounted && Math.abs(q.x - b.x) < 12 && Math.abs(q.y - b.y) < 8
      : q.box && b.box && q.box[2] > b.box[0] && q.box[0] < b.box[2] && q.box[3] > b.box[1] && q.box[1] < b.box[3]));
    for (const q of inWay) area.removeProp(q.id);
  }
  for (const a of w.actors) {
    if (a.area !== id || !here(a) || standable(area, a.x, a.y)) continue;
    const spot = standableNear(area, a.x, a.y);
    if (!spot) continue;
    a.x = spot.x; a.y = spot.y; a.vx = 0; a.vy = 0;
    // (the way it was walking started from where it was: plan again)
    if (a.job) a.job.nav = null;
    if (a.life) a.life.path = [];
  }
  for (const l of area.loose) {
    if (!l.dyn || !here(l) || standable(area, l.x, l.y)) continue;
    const spot = standableNear(area, l.x, l.y);
    if (spot) { l.x = spot.x; l.y = spot.y; }
  }
}
