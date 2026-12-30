// The rooms of the shops, the workshops and the civic buildings: what stands in each, as data for raiseHouse.ts, which
// puts it inside the building's own walls. Pure (no DOM, no rng): every piece is placed by hand, in room coordinates
// (tile 0,0 is the floor's north-west corner). A room's size is its building's, less the walls (content/town.ts), so a
// building that changes size here has its row changed there as well. Homes are laid out by homeInteriors.ts.
//
// How the rooms are lit says who shops there (content/town.ts: HIGH_END): the armoury, the jeweller, the tailor and the
// Guild hang light runes, steady and blue-white; the smithy and the tavern burn fire, and the corners stay dark.
//
// Laid out for the people who work here: every counter runs east-west with a way round one end, a `keeper` spot behind
// it and a `customer` spot in front; every stool has a `seat` spot; the middle of each floor and the line from the door
// to the counter are kept clear, and nothing tall stands against a window or a glass front.
import { FS, WS } from "./content/tiles";
import type { Building } from "./content/town";
import { ROOM_NIGHT, type RoomSpec } from "./raiseHouse";

type Dress = Omit<RoomSpec, "ambient">;

/** House id (content/town.ts: Building.interior) -> its room. */
const ROOMS: Record<string, Dress> = {
  // The Black Anvil. A working forge with a shop squeezed into its east end: brick, soot, one fire
  // and two torches. The west half is the smith's; the counter keeps customers out of it.
  town_smithy: {
    floor: FS.PAVER, wall: WS.BRICK,
    dress: ({ Q, D, spot, counter, window }) => {
      Q("chimneybreast", 2.2, -1.12, { v: 1 }); window(4);
      Q("smithforge", 2.2, 0.9); Q("bellows", 4.9, 1.1); Q("coalbin", 0.1, 2.2); Q("townanvil", 2.9, 3.1); Q("quench", 4.7, 3.5); Q("bucket", 1.1, 3.5);
      Q("torch", 5.6, -1, { lit: true }); Q("toolrack", 7.1, -1); Q("goodshelf", 9.4, -1, { v: 2 }); Q("torch", 11, -1, { lit: true });
      Q("shoprack", 9.5, 0.4); Q("barrel", 11.1, 0.7, { v: 1 });
      counter(9, 3.3, 0);
      Q("ingots", 0.3, 5.2); Q("ingots", 0.5, 6); Q("grindstone", 2, 6.4); Q("crate", 10.9, 6.4, { v: 1 }); Q("crate", 11, 5.5); Q("sack", 9.8, 6.5); Q("shopstand", 7.5, 6.4, { v: 0 });
      D("scorch", 2, 2.2); D("stain", 3, 3.6, 0, 60, 40); D("stain", 0.8, 3, 0, 24, 18); D("golemtrack", 4.6, 2.4, 0, 30);
      for (let i = 0; i < 5; i++) D("debris", 1 + i * 0.8, 4.2 + (i % 2) * 0.5, i % 4);
      Q("candlestand", 6.8, 6.4); Q("candlestand", 11.2, 3.6);
      spot("work.anvil", "work", 2.9, 4, "up"); spot("work.bellows", "work", 5.9, 2.2, "left"); spot("idle.browse", "idle", 6.8, 4.2, "right");
      // customers: the tool rack by the torch, the stand by the door, the crates; the queue; the smith's shelves behind the counter
      spot("browse.tools", "browse", 7.1, 0.5, "up"); spot("browse.stand", "browse", 7.6, 5.2, "down"); spot("browse.crates", "browse", 9.9, 5.2, "right");
      spot("queue.1", "queue", 8.6, 5.3, "up"); spot("queue.2", "queue", 8.7, 6.1, "up");
      spot("tidy.1", "tidy", 10.1, 2.6, "up"); spot("tidy.2", "tidy", 9.3, 1.6, "up");
    },
  },
  // The Gilded Buckler. Finished arms for people with coin: dressed stone, a runner to the counter,
  // harness on stands down both walls, everything under clean rune light.
  town_armory: {
    floor: FS.SLAB, wall: WS.STONE,
    dress: ({ Q, D, spot, counter, window }) => {
      window(0, 1); window(10, 1);
      // everything mirrors about the door's column (5): door, runner, counter and shelf share one axis
      Q("rune_sconce", 1.5, -1); Q("shieldwall", 3, -1); Q("goodshelf", 5, -1, { v: 3 }); Q("shieldwall", 7, -1); Q("rune_sconce", 8.5, -1);
      Q("shoprack", 2.2, 0.4); Q("shoprack", 7.8, 0.4);
      counter(5, 2.4, 3);
      for (const [x, y, v] of [[0.1, 2.6, 0], [0.1, 4.2, 1], [0.1, 5.8, 3], [9.9, 2.6, 2], [9.9, 4.2, 0], [9.9, 5.8, 1], [3, 6.4, 2], [7, 6.4, 3]]) Q("armordisplay", x, y, { v });
      Q("runestand", 2.4, 3.9); Q("runestand", 7.6, 3.9); Q("dummy", 1.6, 6.4); Q("chest", 8.5, 6.4, { v: 2 });
      D("rug", 4.5, 3.6, 0, 32, 68);
      spot("idle.stands.w", "idle", 1.4, 4.6, "left"); spot("idle.stands.e", "idle", 8.6, 4.6, "right");
      // customers: the racks by the north wall, the harness by the door, the rune stand; the queue down the runner
      spot("browse.rack.w", "browse", 2.2, 1.5, "up"); spot("browse.rack.e", "browse", 7.8, 1.5, "up");
      spot("browse.harness.w", "browse", 3, 5.2, "down"); spot("browse.harness.e", "browse", 7, 5.2, "down"); spot("browse.runes", "browse", 3.6, 4, "left");
      spot("queue.1", "queue", 5, 4.4, "up"); spot("queue.2", "queue", 5, 5.4, "up");
      spot("tidy.1", "tidy", 4, 1.2, "up"); spot("tidy.2", "tidy", 6, 1.2, "up");
    },
  },
  // The Bright Facet. The smallest shop in town and the most expensive: oak panelling, glazed tile, a front that is all
  // glass (content/town.ts: Building.glass) with the cases set in it, a strongbox behind the counter, and more light
  // runes than it needs.
  town_jeweler: {
    floor: FS.TILE, wall: WS.PANEL,
    dress: ({ Q, D, spot, counter }) => {
      Q("rune_sconce", 0.2, -1); Q("goodshelf", 2, -1, { v: 4 }); Q("mirror", 4.4, -1); Q("goodshelf", 6.6, -1, { v: 4 }); Q("rune_sconce", 9.1, -1);
      Q("gembench", 1, 0.6); Q("chest", 8.9, 0.5, { v: 1 });
      counter(5, 2.2, 1);
      Q("displaycase", 0, 3.4, { v: 0 }); Q("displaycase", 9, 3.4, { v: 2 });
      Q("displaycase", 4, 5.2, { v: 1 }); Q("displaycase", 6.2, 5.2, { v: 2 }); Q("displaycase", 8.4, 5.2, { v: 0 });
      Q("runestand", 2.8, 2.8); Q("runestand", 7.8, 2.9); Q("pot", 9.1, 1.8, { v: 1 });
      D("rug", 3.2, 3.4, 1, 72, 30);
      spot("work.bench", "work", 1.1, 1.3, "up"); spot("idle.cases.w", "idle", 1.3, 3.5, "left"); spot("idle.cases.e", "idle", 7.8, 3.5, "right");
      // customers: the cases in the window; the queue by the door
      spot("browse.case.sw", "browse", 4, 4.1, "down"); spot("browse.case.se", "browse", 6.3, 4.1, "down"); spot("browse.runes", "browse", 2.8, 3.4, "up");
      spot("queue.1", "queue", 3.4, 4.6, "right"); spot("queue.2", "queue", 2.3, 4.9, "right");
      spot("tidy.1", "tidy", 3.8, 1.2, "up"); spot("tidy.2", "tidy", 6.6, 1.2, "up");
    },
  },
  // The Silver Needle. Clothiers: waxed boards, limewash, bolts of cloth to the ceiling, forms
  // dressed in the season's work, a screen and a glass in the fitting corner.
  town_tailor: {
    floor: FS.BOARD, wall: WS.PLASTER,
    dress: ({ Q, D, spot, counter, window }) => {
      window(7);
      Q("rune_sconce", 0.1, -1); Q("goodshelf", 1.6, -1, { v: 1 }); Q("goodshelf", 3.8, -1, { v: 1 }); Q("rune_sconce", 5.4, -1); Q("mirror", 8.3, -1); Q("rune_sconce", 9.2, -1);
      counter(2.6, 2.1, 2);
      Q("screen", 8.3, 1.3); Q("mannequin", 6.8, 1.1, { v: 3 });
      Q("mannequin", 4.7, 3.8, { v: 0 }); Q("mannequin", 6.3, 4.2, { v: 2 }); Q("mannequin", 0.1, 3.4, { v: 1 });
      Q("table", 2.3, 4.6, { v: 1 }); Q("loom", 8.4, 3.7); Q("clothrack", 0.7, 5.6); Q("clothrack", 8.3, 5.6); Q("runestand", 3.4, 5.6);
      D("rug", 4, 2.9, 3, 56, 40); D("paper", 2, 3.9, 1); D("paper", 2.9, 4, 0);
      spot("work.loom", "work", 6.9, 3.4, "right"); spot("work.fitting", "work", 7.5, 1.9, "up"); spot("idle.forms", "idle", 5.5, 4.9, "up");
      // customers: the racks either side of the door, the form by the west wall, the cutting table; the queue
      spot("browse.rack.w", "browse", 0.5, 4.5, "down"); spot("browse.rack.e", "browse", 7.6, 4.5, "down"); spot("browse.form", "browse", 1.2, 3.5, "left"); spot("browse.table", "browse", 3.8, 4.5, "left");
      spot("queue.1", "queue", 4.4, 2.6, "left"); spot("queue.2", "queue", 5.5, 2.6, "left");
      spot("tidy.1", "tidy", 1.6, 1, "up"); spot("tidy.2", "tidy", 3.9, 1, "up");
    },
  },
  // The Sunken Crown. The town's front room: a long bar, a big fire, a tin crown on the wall, too many
  // stools. Firelight and candles; the far tables are half in the dark. Stairs go up to the beds.
  town_tavern: {
    floor: FS.BOARD, wall: WS.PLASTER,
    dress: ({ Q, D, spot, seat, window, hearth }) => {
      window(6); hearth(11);
      Q("goodshelf", 1.6, -1, { v: 0 }); Q("goodshelf", 3.7, -1, { v: 0 }); Q("torch", 5, -1, { lit: true }); Q("torch", 7.7, -1, { lit: true });
      Q("crownplaque", 9, -1); Q("torch", 13.1, -1, { lit: true }); Q("stairs_up", 14.7, 0.75);
      // the bar: kegs racked behind it, a way round its west end
      Q("kegrack", 1.3, 0.6); Q("bar", 3.2, 2.5); Q("barrel", 3.6, 0.6); Q("barrel", 4.5, 0.7, { v: 1 });
      spot("keeper", "keeper", 3.2, 1.6, "down"); spot("customer", "customer", 6.3, 3.2, "left");
      seat("bar.1", 1.6, 3.2); seat("bar.2", 3.2, 3.2); seat("bar.3", 4.8, 3.2);
      // the hearth: a bench and two chairs pulled up to it
      Q("chair", 9.1, 2.3); Q("chair", 13.1, 2.3); Q("bench", 11, 3); D("rug", 9, 1.5, 0, 64, 22);
      spot("idle.hearth", "idle", 11, 3.8, "up");
      // tables: two with a candle, two without
      Q("roundtable_lit", 2.3, 5.8, { v: 1 }); seat("t1.w", 0.9, 5.6); seat("t1.e", 3.7, 5.6);
      Q("roundtable", 6.2, 5.2, { v: 0 }); seat("t2.w", 4.9, 5); seat("t2.e", 7.5, 5);
      Q("roundtable_lit", 10.5, 5.9, { v: 1 }); seat("t3.w", 9.1, 5.7); seat("t3.e", 11.9, 5.7);
      Q("roundtable", 13.2, 4.6, { v: 2 }); seat("t4.w", 11.9, 4.4); seat("t4.e", 14.5, 4.4);
      Q("longtable", 3.4, 8); Q("bench", 3.4, 7.2); Q("bench", 3.4, 8.7);
      // the cellar: kegs come up through a hatch cut for something broader than a potboy
      Q("cellarhatch", 12.8, 8.2); Q("barrel", 15.1, 7.8); Q("barrel", 14.4, 8.5); Q("crate", 15, 6.8, { v: 1 }); D("golemtrack", 10.8, 8.1, 0, 36);
      D("straw", 5, 6.6, 0, 60); D("straw", 11, 7.2, 0, 60); D("stain", 7, 6, 1, 14, 8); D("stain", 4, 4.1, 1, 12, 6);
      Q("lantern", 0.2, -1); Q("candlestand", 0.1, 4.4); Q("candlestand", 0.1, 8.4); Q("candlestand", 15.3, 5.9); Q("candlestand", 8.3, 0.4); Q("candlestand", 10.2, 8.4);
      spot("idle.stairs", "idle", 14.6, 2.1, "up");
      // the queue at the bar's end; the innkeeper's kegs and shelves
      spot("queue.1", "queue", 7.3, 3.3, "left"); spot("queue.2", "queue", 8.2, 3.9, "left");
      spot("tidy.1", "tidy", 1.6, 1.5, "up"); spot("tidy.2", "tidy", 4.8, 1.5, "up");
    },
  },
  // The Adventurers' Guild, Westwake chapter. The Throne's charter made it the grandest room in town:
  // dressed stone, banners, a desk under the records, the contract board, a fire for those between jobs.
  town_guild: {
    floor: FS.SLAB, wall: WS.STONE,
    dress: ({ Q, D, spot, seat, counter, hearth }) => {
      hearth(12);
      Q("rune_sconce", 0.2, -1); Q("questboard", 2.2, -1); Q("rune_sconce", 4.2, -1); Q("tapestry", 5.2, -1.25, { v: 0 });
      Q("bookshelf", 6.5, 0, { v: 0 }); Q("bookshelf", 7.5, 0, { v: 2 }); Q("bookshelf", 8.5, 0, { v: 1 }); Q("tapestry", 9.8, -1.25, { v: 1 });
      Q("trophy", 13.7, -1, { v: 1 }); Q("stairs_up", 14.8, 0.75);
      counter(7.5, 2.6, 4);
      D("rug", 7, 3.9, 0, 32, 106);
      // west: the board, and the table where jobs are planned
      spot("idle.board.1", "idle", 1.5, 1.1, "up"); spot("idle.board.2", "idle", 3, 1.3, "up");
      Q("maptable", 2.4, 4.8); Q("chair", 0.8, 4.6); Q("chair", 4, 4.6); D("paper", 1.7, 5.2, 0); D("paper", 3.4, 5.5, 2);
      Q("armordisplay", 0.2, 2.6, { v: 1 }); Q("footlocker", 0.2, 7); Q("footlocker", 0.2, 7.9); Q("footlocker", 0.2, 8.8); Q("shoprack", 2.9, 9.4);
      Q("runestand", 4.7, 7.2); Q("runestand", 10.3, 7.2); Q("runestand", 5.7, 9.4); Q("runestand", 9.3, 9.4); Q("runestand", 1.4, 6.4); Q("rune_sconce", 10.8, -1);
      spot("work.maps", "work", 2.4, 5.7, "up");
      // east: the fire, the tables, a corner to hit things in
      Q("bench", 12, 3.1); D("rug", 10.4, 1.5, 2, 56, 24);
      Q("roundtable", 11.3, 5.2, { v: 2 }); seat("t1.w", 10, 5); seat("t1.e", 12.6, 5);
      Q("roundtable_lit", 13.9, 7, { v: 1 }); seat("t2.w", 12.6, 6.8); seat("t2.e", 15.1, 6.8);
      Q("dummy", 14.7, 9.4); Q("dummy", 12.6, 9.4); Q("barrel", 13.65, 9.5); D("straw", 13.7, 9.2, 0, 46);
      spot("idle.fire", "idle", 12, 3.9, "up"); spot("idle.stairs", "idle", 14.7, 2.1, "up");
      // a third place at the board; the trophy, the map table, the rack by the door; the queue down the runner; the clerk's records
      spot("idle.board.3", "idle", 2.3, 2.1, "up");
      spot("browse.trophy", "browse", 13.7, 0.7, "up"); spot("browse.maps", "browse", 5, 5, "left"); spot("browse.rack", "browse", 2.9, 8.2, "down");
      spot("queue.1", "queue", 7.5, 4.6, "up"); spot("queue.2", "queue", 7.5, 5.6, "up");
      spot("tidy.1", "tidy", 6.3, 1.3, "up"); spot("tidy.2", "tidy", 8.7, 1.3, "up");
    },
  },
  // The Reeve's Hall. Tolls, tithes and grievances, heard from behind a desk; a bench to wait on.
  town_reeve: {
    floor: FS.SLAB, wall: WS.STONE,
    dress: ({ Q, D, spot, window }) => {
      Q("rune_sconce", 0.3, -1); Q("tapestry", 1.7, -1.25, { v: 0 }); window(4, 1); Q("tapestry", 6.5, -1.25, { v: 1 }); window(9, 1); Q("dutyboard", 11.3, -1); Q("rune_sconce", 13.2, -1);
      Q("homechair", 6.5, 1.2, { v: 4 }); Q("homedesk", 6.5, 2.2); D("rug", 6, 3.4, 0, 32, 70);
      Q("bookshelf", 0.3, 0.1, { v: 1 }); Q("bookshelf", 1.3, 0.1, { v: 0 }); Q("chest", 12.8, 0.5, { v: 1 }); Q("runestand", 4.4, 2.4); Q("runestand", 8.6, 2.4);
      Q("longtable", 2.2, 4.2); Q("bench", 2.2, 3.4); Q("bench", 2.2, 5); D("paper", 1.4, 4.9, 1); Q("maptable", 11, 4.2); Q("chair", 9.4, 4); Q("chair", 12.6, 4);
      Q("bench", 10.6, 6.3); Q("bench", 2.4, 6.4); Q("runestand", 4.8, 6.3); Q("runestand", 8.2, 6.3);
      spot("idle.desk", "idle", 6.5, 3.2, "up"); spot("idle.records", "idle", 1.4, 1.1, "up"); spot("idle.maps", "idle", 11, 5.1, "up");
    },
  },
  // The apothecary: shelves to the ceiling, dried herbs, a bench where things are ground small.
  town_apothecary: {
    floor: FS.BOARD, wall: WS.PLASTER,
    dress: ({ Q, D, spot, window }) => {
      Q("lantern", 0.1, -1); Q("goodshelf", 1.5, -1, { v: 0 }); window(4); Q("goodshelf", 6.6, -1, { v: 0 }); Q("lantern", 8.4, -1);
      Q("workbench", 1.4, 1); Q("pot", 3.4, 0.3, { v: 1 }); Q("pot", 5.2, 0.2); Q("dresser", 7.2, 0.4);
      Q("table", 4, 2.6, { v: 0 }); Q("candlestand", 5.7, 2.6); D("ragrug", 3, 3.3, 48, 26);
      Q("planter", 0.1, 3, { v: 1 }); Q("planter", 0.1, 4.1, { v: 3 }); Q("planter", 0.1, 5.2, { v: 0 }); Q("barrel", 8.1, 3.2); Q("sack", 8, 4.2); Q("crate", 8, 5.3, { v: 1 }); Q("stool", 2.6, 4.2);
      spot("idle.bench", "idle", 1.4, 2, "up"); spot("idle.shelf", "idle", 7.2, 1.6, "up"); spot("idle.herbs", "idle", 1.3, 4, "left");
    },
  },
  // The stable: four stalls' worth of straw, and a door cut for more than horses.
  town_stable: {
    floor: FS.PAVER, wall: WS.LOGS,
    dress: ({ Q, D, spot, window }) => {
      window(1); Q("lantern", 3.4, -1); Q("toolrack", 5.5, -1); Q("lantern", 7.7, -1); window(10);
      Q("trough", 1.2, 0.4); Q("trough", 9.8, 0.4); Q("haybale", 4.6, 0.3); Q("haybale", 5.7, 0.4, { v: 1 }); Q("haybale", 6.8, 0.3);
      Q("lambpen", 1.1, 3.4); Q("lambpen", 9.9, 3.4); Q("haybale", 0.1, 6.2, { v: 1 }); Q("haybale", 1.2, 6.3); Q("barrel", 11, 5.4); Q("bucket", 10.1, 6.2); Q("crate", 11, 6.3);
      D("straw", 1.6, 1.8, 0, 60, 30); D("straw", 10.4, 1.8, 1, 60, 30); D("straw", 1.8, 5.2, 1, 64, 30); D("straw", 10, 5.4, 0, 60, 30); D("golemtrack", 5.6, 2, 1, 80);
      spot("idle.stall.w", "idle", 1.1, 4.4, "up"); spot("idle.stall.e", "idle", 9.9, 4.4, "up"); spot("idle.hay", "idle", 5.7, 1.4, "up");
    },
  },
  // The market store: other people's goods, stacked by something that can lift them.
  town_warehouse: {
    floor: FS.SLAB, wall: WS.LOGS,
    dress: ({ Q, D, spot }) => {
      Q("lantern", 1.6, -1); Q("lantern", 5.5, -1); Q("lantern", 9.8, -1);
      for (const [x, y, v] of [[0.1, 0.4, 0], [1.1, 0.4, 1], [2.1, 0.5, 0], [8.8, 0.4, 1], [9.9, 0.4, 0], [10.9, 0.4, 0], [0.1, 1.5, 1], [10.9, 1.5, 1], [0.1, 5.2, 0], [1.1, 5.3, 1]]) Q("crate", x, y, { v });
      Q("barrel", 4.3, 0.4); Q("barrel", 5.2, 0.4, { v: 1 }); Q("barrel", 6.1, 0.4); Q("barrel", 7, 0.5, { v: 1 });
      Q("sack", 0.2, 3.2); Q("sack", 0.9, 3.4); Q("sack", 0.3, 4); Q("sack", 10.8, 3.1); Q("sack", 10.2, 3.4); Q("shoprack", 9.9, 5.4); Q("chest", 2.6, 6.2);
      D("golemtrack", 4.6, 1.8, 1, 86); D("golemtrack", 6.4, 1.8, 1, 86); D("straw", 9, 4.4, 0, 40);
      spot("idle.tally", "idle", 2.4, 3.4, "left"); spot("idle.stack", "idle", 9, 1.8, "up");
    },
  },
  // ---------------------------------------------------------------- the villages' workshops
  // The Honey House. Log walls, a hearth to keep the wax soft, tapers dipped and hung, the press that does the work.
  bracken_honey: {
    floor: FS.BOARD, wall: WS.LOGS,
    dress: ({ Q, D, spot, window, hearth }) => {
      window(0); Q("goodshelf", 1.6, -1); Q("lantern", 3, -1); Q("taperrail", 4.6, -1.1); window(7); hearth(9);
      Q("scuttle", 10, 2.1); Q("barrel", 0, 0.7); Q("barrel", 0.9, 0.7); Q("waxpress", 0.6, 3.5);
      Q("honeybench", 2.9, 1.8); Q("honeybench", 5.1, 1.8); Q("roundtable_lit", 7.4, 3.6); Q("chair", 8.8, 3.5);
      Q("workbench", 1.5, 5.3); Q("candlestand", 3.2, 5.3); Q("skep", 9, 5.3); Q("skep", 10, 5.3);
      D("rug", 4.5, 3.5, 1, 48, 40); D("straw", 9.4, 5.6, 0, 42, 20);
      spot("work.apiarist.jar", "work", 2.9, 2.7, "up"); spot("work.apiarist.wax", "work", 7, 1, "right");
      spot("idle.cross.hearth", "idle", 8.4, 2, "up"); spot("wander.jar", "wander", 5.2, 2.9, "left");
    },
  },
  // Dale Wool Hall. Whitewashed fieldstone and big flags; north light for the looms, and the scale everything goes over.
  dale_wool: {
    floor: FS.SLAB, wall: WS.RUBBLE,
    dress: ({ Q, D, spot, window }) => {
      Q("lantern", -0.1, -1); window(1); Q("yarnrail", 3, -1.1); window(5); Q("lantern", 6.3, -1); Q("goodshelf", 7.8, -1, { v: 1 }); window(10); Q("tapestry", 11.4, -1.25); Q("lantern", 13, -1); Q("woolscale", 8.8, 7.3);
      // (the looms stand off the wall, so that the light comes down past them)
      for (const col of [1.7, 4.3]) { Q("loom", col, 1.6); Q("loom", col, 4.7); Q("stool", col, 5.6); }
      for (const col of [8, 9.5, 11, 12.5]) { Q("clip", col, 0.8); Q("clip", col, 1.9); }
      Q("clothrack", 0.7, 7.3); Q("clothrack", 3.4, 7.3, { v: 1 }); Q("candlestand", 5.4, 6.4);
      Q("workbench", 11.9, 6.2); Q("candlestand", 13.1, 7.3); Q("roundtable_lit", 9.6, 4); Q("stool", 8.4, 4.3);
      D("rug", 6, 1, 2, 32, 120); D("straw", 11, 2.8, 1, 74, 34);
      spot("work.wool.loom", "work", 1.7, 2.5, "up"); spot("work.wool.grade", "work", 10.3, 2.8, "up");
      spot("idle.cross.loom", "idle", 4.3, 2.6, "up"); spot("wander.bolt", "wander", 2.6, 6.2, "down");
    },
  },
  // The Eel House. Tarred boards over the water, everything hung up out of the wet, and the damp in the floor regardless.
  marshend_eels: {
    floor: FS.FENBOARD, wall: WS.TARRED,
    dress: ({ Q, D, spot, window, hearth }) => {
      Q("eelrail", 0.75, -1.1); Q("lantern", 2.2, -1); Q("goodshelf", 3.5, -1); window(5); Q("netwall", 7.2, -1.1); hearth(10); Q("eeltank", 1, 3.6);
      Q("smokehouse", 7.5, 1.6); Q("smokehouse", 10.2, 3.6); Q("woodpile", 10.7, 5.3); Q("bucket", 6, 1.2);
      Q("workbench", 2.6, 1.5); Q("eelpot", 4.6, 1.5); Q("reedshock", 0, 0.8); Q("reedshock", 1, 0.8);
      Q("barrel", 0.1, 5.3); Q("barrel", 1, 5.3); Q("candlestand", 2, 5.3); Q("longtable", 8, 5.2);
      D("stain", 3.4, 4.4, 1, 48, 22); D("straw", 1.8, 1.8, 0, 60, 28);
      spot("work.eeler.alder", "work", 7.5, 2.5, "up"); spot("work.eeler.willow", "work", 4.6, 2.4, "up");
      spot("idle.cross.table", "idle", 8, 4.1, "down"); spot("wander.pot", "wander", 3.4, 4.2, "left");
    },
  },
};

/** The room of a building that is not a home, or undefined if it has none. */
export function roomOfBuilding(b: Building): RoomSpec | undefined {
  const r = b.interior ? ROOMS[b.interior] : undefined;
  return r && { ...r, ambient: [...(b.light === "rune" ? ROOM_NIGHT.rich : ROOM_NIGHT.plain)] as [number, number, number] };
}
