# Shops, keepers, talk and the board (v19)

> Index: [docs/index.md](../index.md). What the golem buys and sells there: [trade.md](trade.md).

## Shopkeepers (v65)
A keeper is one of the townsfolk: a name, a home, two traits and a day of their own, of which the shop is only a part. **They never appear or vanish.** They walk to work, go in by the door, and walk home again.

- **Who they are:** a `CENSUS` row with `keeps` (the shop), id `keeper.<shop>`.
- **Their day** is a routine like any other, made by `keeperDay` (`content/folk.ts`) from the shop's hours: up, perhaps the market, the shop, somewhere at noon, the shop again, an evening, bed. In it the act `keep` is the hours at the counter. They keep those hours to the minute, whatever their traits.
- **They leave home early** (`TO_WORK`, nearly an hour; `walk` for a longer way), so the shop opens on time.

| Keeper | Lives in | At noon | In the evening |
| --- | --- | --- | --- |
| Smith | `house_l3`, on Low Street, with its tenant | the tavern | outside the tavern, with the others |
| Armourer | the `bakery`, on Old Lane, with the baker | the square | a stroll |
| Jeweller | `townhouse_h`, by the gardens | the square | a stroll, then company |
| Tailor | `house_l1`, on Low Street | the square or a bench | company |
| Innkeeper | the tavern | does not shut | at work until 02:00 |
| Guild's clerk | lodges at the tavern | does not shut | the tavern |

- **Behind the counter or not.** An actor with a `keeper` record keeps a shop, wherever they are. Their `kind` says which they are being: `keeper` behind the counter (`isKeeper`), where `sim/shops.ts` has them, and `folk` everywhere else, where `sim/folk.ts` does. `takeCounter` and `leaveCounter` change them over.
- **The shop is open while its keeper is at the counter** (`shopOpen`). Otherwise a CLOSED card stands on it. A keeper who is out is somebody in the street: they talk like one, and sell nothing.
- **Another keeper:** a `SHOPS` row, a `keeperDay` routine and its archetype, and a census row with a home that has a bed to spare. `tests/keepers.test.ts` walks all of them through the day.

## Shops in use, shopkeepers, talk and the board (v19)
Westwake's people now go indoors. They walk to a shop's door, go in by it on foot (the room is in the building: [buildings](../world/buildings.md)), browse, queue, deal with the keeper and come out; they talk to each other in words; they read the guild's board. `tests/shops.test.ts` holds all of it, `node scripts/shopPreview.mjs` renders it.

### What was added

- **Data.**
  - `content/shops.ts`: `SHOPS` (per shop: hours with lunch and closing, the keeper's title and lines, what is done there by weight, who it draws), `VISITS` (a visit is steps: where to stand by spot id prefix, the poses struck in turn, a mutter, a deal at the counter, where to drift to afterwards), `SHOP_HABITS` (per archetype: in which blocks of the day they shop, how often, where), `TRIP` (timings) and `BOARD` (the board's spots and the gestures of reading it).
  - `content/talk.ts`: `EXCHANGES` (a few short lines said in turn, by context: meet, pass, watch, well, ale, camp, shop, board, `deal.*`; each side may ask for an archetype or a trait), `PEER_LINES`, `REACTIONS`, `GRIPES`, `NEWS`, `MUTTERS`. People say their own lines to each other too: `peerLines` is the archetype's, traits' and activity's `lines`, plus `PEER_LINES`. What they make of the golem coming up to them is kept apart (`PUZZLED`, `golemLines`: [remarks](dialogue.md#npcs-and-dialogue)), and never said to a neighbour.
  - A shop behaviour, an exchange, a line, a habit is a row. A new *kind* of step (something other than standing somewhere in a pose, or a deal at the counter) is a case in `sim/folk.ts`.
- **Shop trips come off the clock, like the routine** (`sim/shops.ts: tripsOf`, read by `planAt`). Inside a block of the routine in which the archetype shops, a hash per person, day and block decides whether there is a trip, when, to which shop (the archetype's weights, times the shop's `wellOff` multiplier for people whose house is lit by light runes, times its trait multipliers) and to do what. A trip is cut to the shop's hours (`openRun`) and dropped if too little is left. `planAt` returns it as a plan of its own (`key` `day:block:sN`, `act: "shop"`, `trip`), and the rest of the block after it as another (`day:block+N`, starting when the trip ends), so the existing "came in by the door if the plan has only just begun" logic brings people out of a shop's door. Nothing about a trip is saved or caught up: arriving at any hour finds the right people inside, mid-visit (`settle`), and none at night.
- **A visit** (`sim/folk.ts`, "in a shop"). The first stretch of a trip (`TRIP.lead`) is the walk there. (The town is larger since v62, so trips are a little longer: `TRIP.len` 2.1 to 3 hours, 0.35 of one for the walk.) Inside, the step is a function of the clock (`shopStepAt`); `shopGoal` gives each step a place (never one somebody holds: `browse` and `queue` joined `EXCLUSIVE_KINDS`), `shopStop` / `shopBeat` strike the step's poses in short beats. At the counter the customer takes the `customer` spot or the first free `queue.N` behind it and moves up as it clears; served, they have a `deal.*` exchange with the keeper (only one there is time left for), then leave the counter to the next. Customers keep to their side of a counter (`roundTheCounter`). From one shop to another the way is through the street.
- **Shopkeepers** (`sim/shops.ts`). One Actor per shop, with a saved `keeper` record; made with the surface (`populateKeepers`, from `getArea`; the actor is the record, there is no flag), named from the seed by hash. Since v65 they are townsfolk with a home and a day ([above](#shopkeepers-v65)). Stepped while the golem is about ([lod](lod.md)); coming near sets them where the hour says. With nobody at the counter the golem gets the shop's `closedNote`, and the host stands a CLOSED card on it. Behind it they greet the golem and arriving customers, serve (`keeperServe`), tidy the `tidy` spots behind the counter between customers and come back when someone waits, and say a closing line. E on a keeper is `RULES.keeper` -> `keeperTalk`: the script `shopkeeper` (`content/dialogue.ts`), which is what they make of a golem at their counter (`greet`) and a look at their wares. Soft, like townsfolk (`actorBox`).
- **Talk** (`sim/folk.ts`). A chat is now an exchange when one fits (`pickExchange` by `talkContext`, by weight, the talkative leaning to longer ones), said line by line: the lead keeps the place and the clock, each line is a `folkSay` event (speaker, listener, text) and holds the floor for `sayTime(line)`, so bubbles within a talk never overlap. Tokens fill in names, the greeting of the hour, the speaker's own line (`@say`), their way of answering (`@re`), a grumble, gossip. Each side remembers its last exchange (`Life.lastEx`) and last own line (`lastSay`): never the same twice running. With no exchange that fits, the old pictogram chat runs. The pictogram (`folkChat`) is still emitted with every line: the host shows words only within earshot of the golem (`FOLK_EARSHOT`) and for at most `FOLK_MAX_LINES` other speakers at once, and the pictogram otherwise, so a busy square is never a wall of text. Never a dialogue screen.
- **The board.** For townsfolk, a look only (the golem takes jobs off it: [the guild](guild.md)). In the guild, the `board`, `desk` and `between` visits stand people at `idle.board.*` reading (`read`, `point`, `note`, `nod` / `shake` by mood) and muttering; two people there talk about a posting (context `board`). Outdoors, anyone who stops at the square's `idle.board` reads the notices. Nothing is posted, taken or assigned.
- **Presentation.** `folkArt.ts`: six poses (`pay` with a coin, `point`, `read`, `note` with a slate, `nod`, `shake`: `view/actors.ts` turns the head a quarter turn each way). `keeperArt.ts`: the keeper.

### Seams (recruitment)

- **Keeper art: `src/game/keeperArt.ts`.** Each shop's keeper is dressed for the trade (see [People and creatures, redrawn](../art/creatures.md)). To change one, give `KEEPER_ART` another painter under the shop's id (`smithy`, `armory`, `jeweler`, `tailor`, `tavern`, `guild`); it gets a `Pen`, the feet and a `KeeperPose` (facing, state, moving, clocks, name). `view/actors.ts: drawKeeper` draws every `keeper`-keyed actor through `keeperPainter`, in the scene and in scan mode.
- **Talking to a keeper:** `RULES.keeper` (`content/interactions.ts`) and `keeperTalk`. A keeper with business of their own with the golem has another script (`KeeperDef.dialogue`): the guild's clerk ([the guild](guild.md)). **A townsperson's purchase:** `keeperServe` / `KeeperState.with`, and the `deal.*` exchanges. No money changes hands in it.
- **The board:** `BOARD` (its spots and gestures), and `assignDuty(a, { act: "board", area: OVERWORLD_ID, x, y, facing: "up", until })` sends anyone to read it (tested). The jobs on it are [the guild's](guild.md); what the board looks like up close is `screens/board.ts`.

### Stuck walkers (found while testing)

With many more walks to doors, people were seen treading on the spot against a stall's corner: a string-pulled path, left by a step round someone, could clip an obstacle, and the leg was replanned for ever. `walk` now slides along what is in the way, and gives a leg up as `stuck` after two seconds without progress (`Life.stall`); on the way to a door the walker steps to clear ground and tries again. The long-run test fails if anyone walks without moving for 12 s.

### Saves (v19)

`SAVE_VERSION` is 19. Actors may be keepers (`keeper`), and `life` may carry `step`, `beat`, `dealt`, `lastEx`, `lastSay`, `stall`, and an exchange in `chat` (all optional). `MIGRATIONS[18]` only bumps the version: `deserialize` calls `populateKeepers` for every area the save has, and plans are read off the clock, so a v18 save's shops are kept and used on load. A shop room also brings the town into being (so a debug teleport straight into a shop does not find it empty).

### Performance

Measured by the test (Node, this machine): a tick of the town with the golem in it 0.14 ms, of the guild 0.07 ms, of the evening tavern 0.07 ms, against a 16.7 ms frame. The per-tick cost added is one `planAt` per person (trips are cached per person and day: `tripCache`, derived, not saved) and one keeper. Sprites stay cached by pose.

### Tests and tools

- `tests/shops.test.ts`: the data resolves (every step of every visit has a place in every shop offering it; every deal has an exchange anyone can have); every shop spot is free floor reachable from the door; every line is in the font's glyphs and within a bubble, exchanges alternate sides; hours; trips (pure, inside their blocks, in opening hours, apprentices at the smithy, adventurers at the guild and armoury, residents at the tailor, the well-off at the jeweller); a visit from inside (door, shelves, counter, the deal's lines in turn, coin, out) and from the street (in by the door, out of it later); arriving at any hour; keepers (hours, greeting, tidying, lunch, scan, talk); whole days in every room and the street (nobody stuck, no place held by two, queues, talk in turn and never the same exchange twice running); the board and the duty seam; saves (v18 -> v19, mid-visit round trip, determinism); timing; art.
- `node scripts/shopPreview.mjs [dir] [names]` -> `.preview/shops/*.png` through the real host: `poses`, `interiors`, `deal` (a deal frame by frame), `board`, `street`, `door`, `closed`, `scan`. It ages speech bubbles every tick, as the browser does (the host ages them while drawing).
- **Old assumptions changed on purpose:**
  - `tests/town.test.ts`: the census's townsfolk are no longer the only people. Everyone in Westwake is a census row or one of six keepers, each in their own shop, none with a pack or a dialogue script. The census itself is unchanged (seventeen).
  - `tests/folk.test.ts`: the plan at a block's midpoint is that block, a shop trip inside it, or the rest of it after one; the `pin` helper brings its person to the golem's area (at 10:00 some are now inside shops); `migrate(v17)` ends at 19.
  - Every `SAVE_VERSION` pin names 19.

**Left for later:** other adventurers taking the jobs; recruitment; needs and moods; weather (people's lines mention rain, nothing falls). Text bubbles are budgeted by the host, not by the sim.
