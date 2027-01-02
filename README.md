# Dustwake

> A golem wakes in the ruins.

> **Phone testing (not a planned feature):** tap the `PAD` button at the top right to turn on-screen controls on or off. They send the same keys as the keyboard: a d-pad (arrows), `E`, `Space`, `Esc`, `Q` / `R` / `I`, and a MORE panel with the other keys (`C Z M X T F G K L P / Tab Enter Backspace PgUp PgDn 1`-`7`) and the Ctrl+0..6 debug keybinds. The controls start off. The button is shown by default; hide or show it from the debug menu (`Ctrl+0`, VIEW, TOUCH PAD BUTTON). Both choices are remembered in the browser.

## Controls

| Key | Action |
| --- | --- |
| `W` `A` `S` `D` / arrow keys | Move |
| `Shift` | Sprint, faster than the town watch can run, for 1 energy a second (it takes 0.5 energy to start). Held by default; Settings > Game > Sprint makes it a toggle |
| Hold a movement key (any menu) | Keeps the cursor going: pack, storage, transfer, management, crafting, smithing, the debug menu (items, flags, travel places), and the system menu. After a short pause it repeats steadily and quickens the longer it is held; it stops at the ends of a list (a fresh press wraps). `Q` / `R` tab switching, `PgUp` / `PgDn` and the debug menu's `A` / `D` quantity repeat too. Actions never do: holding `E`, `Q`, `G`, `X` or `F` crafts, drops, summons or travels once |
| `E` / `Enter` | Interact / use |
| `F` | Repair something damaged close by or, if nothing is, clean the floor round the golem. Walk off to stop. Only the dungeon can be cleaned so far: its rubbish never comes back, but dust, dirt and webs gather in a room that is not kept up ([docs/sim/mess.md](docs/sim/mess.md)) |
| `E` on glowing mushrooms | Pick them. They can be absorbed for a little energy |
| Left click (hold to keep attacking) | Attack: a punch toward the cursor, thrown while moving; the legs keep walking the way you are going. Holding the button repeats the punch at the cursor until you let go. With one arm, one punch every 0.6 s; with the iron arm on, the arms chain (first, then second), one punch every 0.3 s. A click during the recovery is remembered. Works even right next to something you could interact with (that stays on `E`). Punching the air bothers nobody |
| `Space` | Slam, once both arms are on: the golem raises both arms and brings them down on the ground, hitting everyone and every tree, rock and log around the spot (24 damage, three punches' worth of work on each). It stands still for it: pressed on the move, it stops first. A slam in town is disturbing the peace whether it hits anybody or not |
| Health and energy (top left) | The golem does not regenerate by itself (its core mends it with energy, below), and is stone: a guard's spear does it little harm. People have health too (never shown) and can be killed by punches. The town watch attacks if you hit someone, carry on after their warning, or are reported to them ([docs/sim/reactions.md](docs/sim/reactions.md)); at 0 health the golem falls and you are asked to load a save ([docs/sim/health.md](docs/sim/health.md)). Under the health is the golem's **energy** (teal): it starts at 0 and trickles in very slowly; while the golem is hurt its core spends energy to mend it, 1 a second for 1 health a second, and carving a rune costs some ([docs/sim/energy.md](docs/sim/energy.md)) |
| Skeletons | Twelve skeletons, bare undead bone with empty black sockets and built like the townsfolk they were, wander the dungeon until they see anything not undead *moving*, and then come for it. They have one pace, a dragging shamble (14 px/s, slower than anyone walks), whatever they are doing; with a quarry in sight their arms grope out ahead, and in reach they rear back and throw themselves at it without ever breaking step. They leave slimes alone. A slam breaks one in two or three blows ([docs/sim/skeletons.md](docs/sim/skeletons.md)) |
| Slimes | Plant slimes hop about the woods and rock slimes about the dungeon. They are harmless; two punches kill one and it drops slime gel ([docs/sim/slimes.md](docs/sim/slimes.md)) |
| `I` / `Tab` | Open the golem menu: Inventory, Core, Quests and Skills tabs ([docs/ui/screens.md](docs/ui/screens.md#the-golem-menu)) |
| `E` (pack open) | Use / read the selected item, or put on gear: it goes to the first free usable slot of its kind (the Foraging Basket on the back: 48 slots; a rune into a rune slot; a tool head onto an arm: the right arm, and the left once the iron arm is on). On a worn slot `E` takes the item off, if everything still fits without it. A locked slot does nothing |
| Movement keys (pack open) | Move the cursor over the paper doll (helm, back, right/left arm, core, four rune slots, all always shown; greyed slots with a padlock are locked and say why in the description panel) and the pack grid. `A` / left off the pack's first column steps onto the doll, `D` / right off the doll's right-hand edge goes back to the pack |
| `R` (menu open) | Next tab: **Inventory**, **Core**, **Quests** (or click one). Core shows the golem's energy, its own core (it cannot be replaced yet) and one absorb slot: `E` on a magical pack item (slime gel, mana crystals, glowing mushrooms) puts the stack in the slot, and the golem absorbs it a unit at a time, which raises how fast energy fills; `E` on the slot takes back what is still waiting ([docs/sim/energy.md](docs/sim/energy.md)). **Skills** does nothing yet |
| `W` `S` / `A` `D` / `F` (Quests tab) | Choose a quest / change the filter (all, active, done) / change the sort. What is listed is what the golem has taken on. **Abandon** does nothing yet |
| `E` on the guild's board | Read the jobs. Move from paper to paper, `E` or a click brings one up with all there is to know about it; **Accept** takes it down, `Esc` lets it be. Taking a job down needs membership, and agrees nothing yet: hand the listing to the guild clerk, who accepts it, and who takes what it asked for and pays when it is done ([docs/sim/guild.md](docs/sim/guild.md)) |
| `Q` (pack open) | Drop one of the selected pack item in front of the golem |
| `M` | Read schematic (once found) |
| Build window (the hammer on the left edge, or right-click, **Build...**) | The golem knows how to build from the start, but no plans: each shows ? until its plan is read off an example (`Z`, then `E`). Pick a plan by category, or narrow the list with search, sort (type, name, cost) and **Can build only**; right-click a plan, or its star, to mark it a favorite. With a plan in hand each click on the map sets down a blueprint, any distance off, and costs nothing yet. **Repeat** keeps the plan in hand. Right-click or `Esc` puts it away |
| `R` with a plan in hand | Turn it: south, west, north or east. What hangs on a wall goes round to another side of it |
| Drag with a wall in hand | Lay out a run of wall; with `Shift`, the four walls of a room. Every wall there is in the game can be built, and is known from the start |
| `E` on a blueprint | Put the materials it needs into it, a unit at a time out of your pack; the last one finishes it. A worker on Auto-Work with Constructing does the same, and fetches what is missing |
| Remove (in the build window) | Click a blueprint to call it off (what was put in comes back out), or anything else that can go to mark it for taking apart; click it again to let it be. Hold the button down to mark all it is taken over. After the tutorial the dungeon's own walls can go too, once nothing hangs on them. `E` on a marked thing, or a worker on Constructing, takes it apart for a full refund, crafted materials included. Everything buildable can go, the dungeon's braziers, banners, tables, chairs, torches and workbench too; a prop that still holds something the story needs (the workbench's chisel) refuses until you take it |
| `E` on a workbench (the dungeon's, or a crafting bench you built) | Open the crafting screen (a grid of item icons, with the chosen one's name, description and needs beside it. `W`/`A`/`S`/`D` choose, `E` to the CRAFT button, `E` again to craft, `/` or `T` search by name, product, ingredient or tool, `G` show only what you can make, `Esc` close; the smelter and anvil use the same screen): planks from wood, cut stone from stone, the Foraging Basket from planks (6; worn on the back it widens the pack to 48 slots; it is not found lying about, it is only made here), and runes carved from cut stone (the rune chisel must be in your pack; it is not used up), and full tools: a tool head on a wooden haft, for a worker's hands. The golem works at the bench, then the plans come back. Only the smelter opens greyed out, until you have studied one |
| `E` on the smelter | Open the smelting screen (same keys as the bench): iron ore and a wood fire into iron ingots. It opens greyed out until the golem knows how to smelt, which it learns by studying a smelter: `Z`, then `E` on it. That scan also gives the plan to build one |
| `E` on the core bench (artificery) | Open the core bench: golem cores, and nothing else. Every core costs energy as well as a stone (the ruby one 75) |
| `E` on the damaged mana charger (artificery) | Take energy from it into the golem's core, or deposit some: 10 at a time or all that will go. It holds 200, is full in a new game, and fills at 0.20 a second off the workshop's own collector; repaired, twice both |
| `E` on the rune circle in the halls | Set the aether core into it, or, while it is short of something, the golem thinks what: NOT ENOUGH MANA, MISSING CORE, or both. Repair collectors and mana lines and its lines glow brighter; once it has enough mana they beat and motes rise off them ([the circle](docs/sim/mana.md#the-circle)) |
| Right-click a damaged thing, then **Repair** | The golem repairs it, for free, until it is whole. Anything that can be built can be damaged by punches and slams. Most things are **broken** under 20% and cannot be used until they are repaired to that again; slight things (chairs, tables, banners, barricades) are destroyed at 0. Hover shows `Workbench 15% (broken)`, **Inspect** the hit points |
| `E` on the anvil | Open the smithing screen. Four tabs (`Q` / `R`, or `1`-`4`): **FORGE** tool heads from ingots (shovel, pick, axe); **REPAIR** a rusted head found in the ruins; **MODIFY**: temper a head, or a tool on its haft, so it works faster; **RUNES**: set a Rune of Swift or Glow into a tempered head (it then works while the head is on your arm), or pry it back out. The last three list what can be done to what you carry: a head on your arm has to come off first. Scanning the anvil (`Z`, `E`) gives the plan to build one |
| `E` on the buried stair head (surface) | Dig. Earth needs a shovel head on an arm and comes out as dirt; under it lies fallen stone, which needs a pickaxe head and comes out as stone. Without the tool the golem only says what it would take |
| Walk into the open stair | Once it is dug out: on the surface, push north into the stairwell from its south end to go down into the halls; in the halls, walk south out of the Vestibule along the short hall, up the stair and off its top to come out |
| `E` on a storage chest | Open the storage screen: your pack on the left, the chest on the right. Movement keys move the cursor, `A` / `D` off the edge cross to the other side, `E` moves the whole stack under the cursor, `Q` one item, `R` renames the chest (type, `Enter` keeps, `Esc` cancels, empty goes back to the default name), `Esc` / `I` / `Tab` close. A chest is named as the orders call it (DUNGEON CHEST 1, DUNGEON CHEST 2) until renamed; the name is saved and shown in orders. As much as fits moves; a full side, an empty slot and the story's undroppable items say so and change nothing |
| `E` on a worker golem | While it has never had a core in it, nothing opens: the golem only thinks INTEGRITY INTACT, MISSING POWER SOURCE (slot a core in with `C`). Once a core has been slotted in, this opens its management screen, even after the core is taken out again: power, order, phase and why it is blocked, what it carries and has equipped. On the main view `W` `A` `S` `D` move between the buttons; in a form `W` / `S` choose a field, `A` / `D` change its value and `E` opens the list of its values; `E` confirms, `C` slots a core in or takes it out, `Esc` goes back then closes. The worker golem is a small clay body that animates by what it is doing: slot a core in and it boots up and stands, left idle it settles back into a dormant crouch, take the core out and it powers down (and turns its head aside as it sags), give it work and it stands and swings, walks and hauls. Going through a rune it does nothing of its own: it walks up to the rune, comes apart into motes that the circle takes in, and is put back together out of them at the far end. Between areas it finds its own way: by a rune that will carry it, or on foot along a road, through a door or by the dug-out surface stair, whichever is open and nearer; with the rune dark it takes the stair. Buttons, under ORDERS: the first four are work orders, the last two (GO TO, FOLLOW ME) say where to be. GATHER (resource; source: a place the golem has been or one of your zones; where to put it: a storage chest, any chest in one of your zones, or INVENTORY, the worker's own pack, which is always on the list; amount or repeat), CRAFT (zone, workstation, recipe, amount or repeat; see below), AUTO-WORK (a switch, lit while on: the worker chooses its own work by a priority list from the Work menu; with one list it simply turns on and off, with several it asks which, with TURN OFF at the top while on; any order you give turns it off and is done instead), CUSTOM ORDERS (placeholder, does nothing yet), GO TO (one of your zones, or anywhere the golem has been that it can get to), FOLLOW ME / STOP FOLLOWING ME (an order: it replaces the one it had, and stopping leaves it with none). Under CURRENT ORDER: pause / resume / retry, cancel. Under MANAGE: MODIFY (changes its equipment only: your pack on the left, and on the right a picture of the body with its equipment slots round it as icons, for a worker golem a core socket and a rune slot; its own pack is not shown; `W` `A` `S` `D` move between pack and slots, `E` on an item equips it, `E` on a filled slot takes it off, and whatever comes off comes back to your pack; `C` slots a core in or takes it out, `Esc` back; the golem does a core swap itself, then the screen returns), TRANSFER (your pack beside its pack, items only: `E` gives / takes a stack, `Q` one item, `Esc` back), SCHEDULE (put it on one of the Work menu's schedules; they do not change what it does yet), RENAME (`R` too: type, `Enter` keeps, `Esc` cancels, empty clears; the name goes before its kind, e.g. BOB - WORKER GOLEM). CRAFT's ZONE is ANYWHERE unless you pick one; WORKSTATION is ANY WORKSTATION, any of one kind (ANY ANVIL) or a station by name, all limited to the zone, and the recipes listed are those the covered stations offer. With "any", it goes to the nearest station where the recipe can be made now. Something is in a zone when the tile it stands on is. Only valid targets are offered; a refusal says why |
| `E` on a teleport rune | Travel to its linked rune: the golem comes apart into motes that the circle takes in, and the far circle builds it again. A rune carries only while it is lit and the rune at its other end answers. Let the circle in the halls run short of mana and the surface rune burns down to embers: `E` on it then makes it flare, gutter and die back, and nobody goes anywhere (the stair still works) |
| Walk into a shop door | Go through. No key: keep pushing the way you are going. Doors open into the room behind them (walk down onto the sill at the bottom of a room to leave) |
| Walk the old road from the hunters' camp | The surface is one continuous land. The old road is a path the hunters have worn from their camp in the north-west wood to the Throne Road: follow it down across open country, and in through Westwake's East Gate: nothing loads and nothing fades, and the name of each place shows as you walk into it. Workers and townsfolk walk the same ground; far from you they are simulated, not stepped (docs/world/overworld.md) |
| Punch a stump | Break it up, whether you felled the tree or found it in the woods: one blow gives 1 wood and removes the stump for good. Workers gathering wood or on Auto-Work (Lumbering) break stumps up too |
| Punch a tree, rock, log or iron vein | Harvest wood / stone / iron ore (ore takes two blows a piece bare-handed; a tool head of the right kind on an arm doubles the work of each blow, a tempered one triples it): a punch works every tree, rock and log its fist reaches, one blow of work each (so one punch can work several at once). What it yields drops on the ground beside it: `E` picks it up. They aren't interactable: `E` does nothing on them and the vision mode doesn't highlight them |
| `Z` | Golem vision, once the Treasury Guardian has mended your eye: an analysis laid over everything in your line of sight. Each thing is outlined and badged by what can be done with it (window: opens a screen, pulsing diamond: a plan still to analyze, tick: analyzed, speech bubble: has something to say, star: important), people by how they stand towards you (green heart: friend, white circle: neutral, red blades: foe). Point at anything in sight, walls too, for its name, health and mana; of people it says only what you have found out. `E` on a buildable analyzes its pattern. The top-right readout counts what is still to read and what has been ([docs/sim/vision.md](docs/sim/vision.md)) |
| Punch (or slam) a cracked wall | Break it down once the iron arm is attached. Without the arm it takes the hit and holds. `E` only pushes it (with a hint) |
| `E` on someone | Go up to them: whoever it is (the Treasury Guardian, townsfolk, shopkeepers, guard golems) has their say in the dialogue window, with their portrait. `E` / `Space` / `Enter` finish the line, then go on or give the answer under the cursor; `W` / `S` or the arrows choose among answers, `1`-`9` or a click give one straight away; `Esc` leaves. The golem cannot speak, so nearly always its one answer is `...`; a shopkeeper can also be asked for their wares |
| Mouse wheel | Zoom 1x / 1.5x / 2x, unless a list or slider under the pointer takes it |
| Settings > Game > Dungeon discovery fog | On by default. In the halls, ground the golem has never had a line to on screen is black; once seen it stays visible ([docs/sim/vision.md](docs/sim/vision.md#discovery-fog)) |
| `Esc` / `I` / `Tab` | Close menu |
| `K` | Quick save (the quick slot of the save store: IndexedDB in the browser) |
| `L` | Continue: load the newest save of any slot (also on the main menu) |
| `Esc` (play screen) | System menu: GAME (resume, quick save, continue, dev tools for generated floors and caves, timing graphs), SAVES (every slot: save, load, export to a file, import, delete), SETTINGS, CONTROLS (remap keys), LOG (notification history). Closes a context menu, a management window, the inspector or the selection first |
| `P` / `1`-`5` | `P` pauses and resumes. `1`-`5` set the game speed directly: `1` pause, `2` 1x, `3` 2x, `4` 4x, `5` 8x (also the speed bar at the bottom right, mouse only: `W` / `S` / `E` never touch it). Each speed has a look so you can tell at a glance: a hush and a "Paused" label in the middle of the screen when paused, faint edge streaks at 2x, a darker, streakier screen at 4x and a strong one at 8x (none of them tint the picture) (Settings > Display > Time speed effects, on by default; `src/game/view/timeFx.ts`) |
| Icons on the left edge (play screen) | The management menus: Build, Zones, People, Work, Research, Relations, Factions, Log. Point at the column and it slides out with their names; click one to open its window; click it again, the x, right-click or `Esc` to close. Mouse only. Build, Zones and Work are working (see above and below); the other windows are placeholders for now (their category tabs switch, nothing else works) |
| Work menu, PRIORITIES | A grid: one row per priority list, one column per work type (hover an icon for its name and what it is). Each number is 1-9, 9 done first; blank means not done; equal numbers go left to right. **Left click** raises and **right click** lowers (both come round through blank), the **wheel** raises or lowers and stops at the ends. **+ New** adds a list, click a name to rename it, the bin deletes it (the last one stays). Used by AUTO-WORK; only Constructing, Mining and Lumbering are done so far, the others are dimmed. Details: [work priorities](docs/sim/work-priorities.md) |
| Work menu, SCHEDULE | One row per schedule, one box per hour of the day. Pick **Rest**, **Anything** or **Work** below, then click or drag to paint; click it again to put it down. A box can hold two (top half first). **Right click** or drag erases the second, then back to Anything. **Left click** with nothing picked swaps the order. Put a worker on a schedule from its management screen. Schedules do not change behaviour yet. |
| Zones menu | **Add / Remove Zone**: left-drag creates a zone, or expands the one the drag starts on; right-drag erases or trims; `Esc` returns. **Configure Zones**: search, sort, select, delete. **Configure Types**: add and remove type labels. **Hide / Show Zones**. `Shift`-click a visible zone to select it, then rename it or change its type in the panel at the bottom left |
| Mouse | Left click punches; in golem vision, point at something to read it; `Shift`-click what `E` would use to use it; `Shift`-click an actor or zone to select it, `Shift`-drag a box to select several actors; right-click for a context menu (inspect, use, select, pack, build, schematic, pause, menu); the wheel zooms, or scrolls the list under the pointer. Every menu and screen takes the mouse as well as the keyboard (see [Mouse in menus](#mouse-in-menus)) |
| Gamepad | Stick / D-pad move (and move the menu focus), A use, B back, Y pack, LB / RB tabs, LT / RT speed, Start menu |
| `Esc` (during a cutscene) | Skip it: the opening, and the first jump through the translocation rune (any time from the moment the golem starts to come apart to the chapter card). The hint sits in the lower black bar. The world ends up the same as if you had watched: the same hour, the same thoughts on record |
| `R` | Wake again (restart): at the chapter card that closes the first crossing to the surface |

### Mouse in menus

On every screen the thing under the pointer is outlined if a click does something to it, the key hints are buttons, and an **x** in the corner closes the screen.

| Screen | Mouse |
| --- | --- |
| Pack | Click selects a slot (pack or paper doll); double-click or right-click does what `E` does (read, wear, take off, place). Drop is the `Q` button only |
| Storage chest | Click selects; double-click moves the stack; right-click moves one. Click the chest's name to rename it |
| A body | Click selects; double-click or right-click takes. Click the coins to take the money |
| Worker golem | Open it by clicking the golem when it is the thing `E` would use (or right-click it, then **Use**). Click a button to run it; in a form, click a value to open its list, or use `<` / `>` or the wheel to step through it (right-click steps back). Click the name to rename |
| Worker transfer | Click selects; double-click gives or takes the stack; right-click moves one |
| Worker MODIFY | Click selects; double-click or right-click equips a pack item or takes off what is in a slot |
| Bench, smelter, anvil | Click a tab or a recipe; double-click or the **Craft** button makes it; the wheel scrolls the list |
| Build window | Click a category, a plan, search, sort or the filter; right-click a plan (or click its star) to mark it a favorite; the wheel scrolls |
| A plan or Remove in hand | The ghost follows the pointer; click sets a blueprint down, or calls one off or marks a thing to be taken apart; right-click puts it away |
| Debug menu | Click tabs, rows and `<` / `>`; double-click applies; the wheel scrolls the list or changes the quantity |
| Dialogue | Click to finish the line or go on; click **Leave** to leave |
| Main menu, cutscenes | Click a row of the menu; click **With tips** or **No tips**; click the skip hint, or the chapter card's buttons |

Choose **New game** on the main menu to begin; **Continue** goes on with the newest save. `Esc` in play has **Main menu** to come back ([docs/ui/main-menu.md](docs/ui/main-menu.md)). A new game first asks whether to play with the tutorial: short tips that come up as you meet each thing, and never stop the game ([docs/ui/tutorial.md](docs/ui/tutorial.md)). Then the opening plays by itself: the golem wakes, runs its diagnostics and reports. You have control once the black bars slide away (about 12 seconds in). `Esc` skips it.

Worker golem sprites: `node scripts/preview.mjs` renders pose sheets and animation strips (boot, settle, shutdown, wake, blows) to `.preview/*.png` without a browser.

Debug menu (testing only): `Ctrl+0` opens (and closes) a tabbed menu over the play screen; the world is paused behind it. `Q` / `R` or `1`-`6` switch tab, `W` / `S` (or `PgUp` / `PgDn`) move, `E` does what the row says, `A` / `D` turn a setting back and on (they never set off anything else), `Tab` closes and `Esc` goes back a step (search, folder, menu). `/` searches everything on the tab. What cannot be undone (clear pack, load, new game, the fixture) asks for `E` twice. **ITEMS**: every item in the game; `A` / `D` set the quantity (`Shift` for tens, `M` for a full stack), `E` summons it into the pack (what does not fit lands on the ground; the iron arm installs itself), `G` drops it on the ground in front, `X` deletes from the pack, `F` wears it (gear), `C` (`Shift+C` back) steps the filter: held, materials, tools, tool heads, gear, cores, story. **PLAYER**: iron arm, mended eye, super speed (off / x3 / x6 / x12), noclip, all gear slots, the gear / build / story kits, learn all plans, fill materials, wear a basket, clear the pack. **FLAGS**: every progression flag, rune site, build plan and NPC awake state, toggled with `E`; `C` filters by kind, or to those that are on. **TELEPORT**: folders for the dungeon, Westwake, each village, the roads and country, and the Empire's towns, with houses and people in folders of their own (`E` or `D` opens one, `A` leaves it; the one the golem is in says HERE). People are listed by name and trade once their area has been visited. A search shows matches from every folder, and GO BACK returns to where the last teleport left from. **VIEW**: coordinate HUD, NPC hitboxes, pathfinding and sight overlays, zoom, the touch pad button. **WORLD**: time of day (`E` steps the clock to the next mark of the day), clock speed (x1 / x20 / x60), unlock everything, save, load, a new game without the intro, the foundation fixture. The logic is in `src/game/sim/debug.ts` (tested in `tests/debugMenu.test.ts`), the screen in `src/game/screens/debug.ts`.

Debug keys (testing only): `Ctrl+1` toggle iron arm, `Ctrl+2` core + chisel + schematic, `Ctrl+3` super speed, `Ctrl+4` build + masonry knowledge, the basket worn on the golem's back (the one in the pack if it has one), 40 each of wood, stone, planks and cut stone (enough to try every buildable), `Ctrl+5` toggle the mended eye (`golem.eye`), which golem vision needs, `Ctrl+6` toggle the gear kit: build + masonry knowledge, the basket worn, the rune chisel, wood, stone, planks and cut stone topped up to 40, both runes (Swift, Glow; one of each, never a second), and every locked gear slot unlocked (the left arm and the other three rune slots); press again to lock them (what they hold goes back to the pack).

## Iron, tools and the way in

The halls lie one floor deep under the wood. All that ever stood above them was a gate court round the head of the stair. It is gone under the grass, and only what was warded is left up there: a glyph cut in the lintel of the old stair. That stair is the way in, and it is buried. To open it:

1. **Learn to smelt.** In the artificery, study the smelter (`Z`, then `E`). Study the anvil too.
2. **Find iron.** Twelve rust-veined rocks stand on the surface, mostly in the rocky ground. Punch them: two blows a piece, three pieces each. They do not grow back.
3. **Smelt** ore and wood into ingots at the smelter.
4. **Make a shovel head** at the anvil: forge one (2 ingots), or repair the rusted one lying by the smelter's coal bin (1 ingot). Put it on an arm from the pack (`E`).
5. **Dig** at the stair head, south of the rune (a square of kerb stones in the grass, between two low banks): `E`, eight strokes. Then the shovel rings on stone.
6. **Forge a pick head** (3 ingots), fit it, and break through: eight more strokes. With one arm slot the pick takes the shovel's place; with the iron arm on, the left arm takes a head too.
7. **Walk in.** The stairwell is open, the glyph on its lintel wakes, and daylight reaches the Vestibule below.

Tool heads are for a golem's arms. A full tool (a head on a wooden haft, made at the workbench from a head and 2 wood) is for hands: carried by a worker, it speeds that worker's gathering; in your own pack it is cargo. An axe head works wood, a pick head rock and ore, a shovel head only digs. Dirt has no use yet. Tools do not wear out; "repair" is for the rusted heads time left behind (there is an old axe head in the armory too).

Developer preview: `node scripts/entrancePreview.mjs` renders the stair head at every dig stage, the open stair below, the smelter's and the anvil's screens and a sheet of the new sprites to `.preview/entrance/*.png`.

**How it looks.** Standing rock is cut stone, not blobs: a rock to be broken is an angular block with a lit top, a front face and a side in shade, usually with a piece already split from it; an iron vein is a broken tooth of dark ironstone with rust-red seams running through it (and rust washed down the face below); boulders are broad, worn and mossed, outcrops are bedrock with ledges. Only loose stone is round: rubble, cairns, and the fall that chokes the stair. That fall is cut rock bedded in earth at both ends: at the stair head the packed earth gives way to boulders, thinning to open gaps as you go down, and then the rock lying on the flight is cleared from the top step downward until the stair is open. The stair is one flight drawn at both its ends with the same stone steps: a lit lip, the tread falling into the shadow of the step above, a wall down each side. It has the same depth at both ends, too. From the surface you look down into it: each step lower is shallower, narrower and darker, down into the dark under the lintel. In the halls you look up it: a short flagged hall leaves the Vestibule, and from two newel posts (one broken off short) the flight climbs toward the daylight, each step deeper, wider and lighter than the one below, between two cheek walls whose faces show tall beside the lowest step and are gone by the highest (the east one lit, the west in shade, as in the well above). No steps stand out in the Vestibule: where the hall opens there is only the earth that poured in with the fall, and it stays once the stair is dug out, trodden along the hall to the first step.

Rock and stair preview: `node scripts/rockPreview.mjs` renders a labelled sheet of every rock sprite and dig stage, the surface where veins stand among rocks, the stair head stage by stage and the hall and flight in the halls (choked and open, lit and full-bright, and close up with the golem against a cheek wall) to `.preview/rocks/*.png`; `node scripts/rockPreview.mjs pick` adds contact sheets of candidate rock shapes by seed (how the shapes in `src/game/art/rocks.ts: ROCK_SEEDS` were chosen).

## The sanctum: a base that keeps itself going

The dungeon was planned as a base that needs nothing from outside. Four rooms across the north kept it going, and all of them have had twenty years without anyone to mend them:

- **The mana reserve**: a large cluster of crystals that stores the base's mana. Most of it is damaged or broken, and every line out of it has parted.
- **The quarry's head**: the way down to where the base cut its own stone. The hoist and the ladder are broken. Repaired (right-click, **Repair**, for free), they lead to the old quarry on the floor below.
- **The stores**: looted.
- **The fungus garden**: food, and the spring the base drew its water from. Half of it is flooded, half has dried out.

Falls of stone shut them off. A pick head breaks those up, so they are for when the golem comes home with iron from the surface.

## Under the dungeon: levels, the old quarry and mining

The world is in floors, stacked tile for tile: the surface, underground floor 1 with the dungeon in it, and underground floor 2 with the old quarry in it. Both go on under the whole land, as rock that is generated as you dig into it. The dungeon is a place on its floor like any other: dig out through any wall of it, or tunnel in from outside. Whatever is under a place is really under it, so a tunnel dug a hundred tiles west comes up a hundred tiles west.

- **Walls can be mined.** Underground, hit a wall with a pick head on your arm. Rock gives stone. Seams and crystals in it give iron ore, mana crystals, quartz, agate, garnet, amethyst, sapphire, emerald or diamond. Point at one to see what it is.
- **The old quarry** lies straight under its head. It was left twenty years ago in the middle of a day's work, and parts of it are shut behind falls.
- **Ladders go one floor at a time.** You can build a **LADDER DOWN** or **LADDER UP** anywhere (6 wood, 2 stone), once you have studied the quarry's ladder: the other end opens on the same tile of the next floor. From the surface that is always the dungeon's floor, even where there is no dungeon, and a second ladder from there reaches the quarry's.
- **Gems make golem cores** at the core bench: two of a common stone, or one of a rare one. A **mana crystal** can be absorbed like slime gel, for twice the energy.

Mana is in everything, a little of it. **Collectors** (small crystals on stands, set up where there is most) draw it out of the air, and **lines** laid along the floors carry it to whatever uses it, and what is left over to the reserve. It works like a power grid: what is made on a line is shared by what uses it. The rune circle needs 1 mana a second, and a whole collector makes 0.5, so the golem has to repair some of them, and the lines between, before it can leave. All of these are repaired like anything else, for free: stand beside one, right-click it and choose **Repair**. **Inspect** says what it makes, uses or stores. New ones can be built too, but nothing in play teaches the plans yet: to try it, switch on `know.mana` under FLAGS in the debug menu (`Ctrl+0`).

More: [the sanctum](docs/world/sanctum.md) (the plan of the place and its rules), [mana](docs/world/mana.md) (the lore), [the mana works](docs/sim/mana.md) (how the parts work).

## Day and night

The world keeps a clock. A full day is 24 minutes of play (one second to the in-game minute): night until 05:00, dawn to 07:00, day to 19:00, dusk to 21:00. The golem wakes at 22:30. The clock runs whenever the world does (it stops behind the pack, menus and the debug menu) and is saved with the game. The hour shows bottom right, just above the speed bar, with a sun, a moon or the sun on the horizon, whenever the golem is under the open sky, and everywhere once it has first been up (before that it has no way to know).

What follows the hour:

- **The sky.** Under the open sky the light goes from the old night look through a rose dawn to full daylight and back through an amber dusk. Lamps count for less against daylight: the golem's own glow is a pool of light at night and barely there at noon. The rooms behind the town's doors get the day through their windows and door, more dimly, and the doorway shows daylight instead of the night. The halls underground do not change at all.
- **Westwake's lights**, each kind in its own way:
  - light runes (street lamps, door sconces) sense the dark: they wake by themselves as the sun fails and sleep as it returns, a ripple down the street within minutes;
  - fire (torch posts, lanterns, wall torches, the watch braziers) is lit by hand some time after dusk and doused some time after dawn, one by one over an hour or so;
  - windows light when the house comes home, go dark at bedtime (some early, some past one in the morning), and a few are up again before dawn;
  - the charter stone's rune in the market square never goes out, as its inscription says.

  Chimneys smoke thickest at breakfast and supper, and the town bell sounds at dawn and at dusk.
- **The halls' broken roof.** The shaft of light in the throne room is moonlight by night and a sunbeam by day.
- **The wild.** Fireflies and crickets by night; pollen, butterflies and birdsong by day.
- **The golem** remarks on its first dusk.

Only the town is tended. Torches in the halls keep no hours, and whatever the golem builds itself stays lit until it is taken down.

Testing: the debug menu's WORLD tab has TIME OF DAY (`E` steps the clock to the next mark: midnight, dawn, 06:00, sunrise, noon, dusk, 20:00, nightfall) and CLOCK SPEED (x1 / x20 / x60, for watching the town light up and go dark). `node scripts/dayPreview.mjs` renders the town, the surface, the roof crack and a room at four hours, plus the crossing cutscene, to `.preview/day/*.png` through the real game without a browser. The maths is `src/game/content/daycycle.ts`, the clock `src/game/sim/daytime.ts`, the tests `tests/daycycle.test.ts`.

## The crossing (the first rune jump)

Stepping onto the charged translocation circle for the first time, the golem stands back from the middle; the aether core floating there rises and drives down into the socket, and stays in it for good. The golem takes the middle, comes apart into motes, the circle takes them in, and a cutscene plays (`Esc` skips it at any point):

1. **Link.** Between runes. The golem's pattern runs out to the rune it is bound for, which has eroded to fragments. It strikes twice; the far rune cannot take hold and falls to dust. DESTINATION ANCHOR: ERODED. NO LINK. The pattern gathers itself and goes looking for the nearest open ground.
2. **Search.** The surface, with nobody on it. A new circle is begun three times and broken each time by what is in its way: long grass, then boulders, then trees. The obstruction lights up red and the half-drawn lines burn out.
3. **Inscription.** Clear ground. The pen starts as it did everywhere else, and everything round the middle is written. Only then is the ground declared good, and the middle is made last: the base a traveller stands on.
4. **Arrival.** The new rune gives the golem back, mote by mote, from the feet up.
5. **First light.** It looks about (ON RECORD: THE GATE COURT. OBSERVED: FOREST.), and the night ends while it stands there. This is the real clock: the first crossing always comes up at 04:00, the cutscene runs it on to about 06:40, and that dawn is the morning you then play in. A chapter card (title, time, relics) closes it: any key to walk on, `R` to wake again; left alone it hands over by itself.

Skipped or watched, the world is left the same: the new rune written, the clock at the first morning, the golem's lines on record.

Every later trip, the golem's or a worker's, uses the same passage: the body breaks into glowing motes from the head down, the circle draws them in, and the far circle rebuilds it from the feet up (a little over a second, during which it holds still). A passage called off or refused part way rebuilds the body where it stood.

## Foundation fixture

Open with `?debug` and call `window.dustwake.foundations()` in the browser console. A lesser golem gathers six wood in a separate yard, travels through the rune network and deposits it into a 32-slot storage chest. Save/load works while it walks or works. `window.dustwake.order(actorId, order)` uses the walk-up order command; job shapes are in `src/game/sim/jobs.ts`.

The fixture's areas are not part of the normal game. The worker management and storage screens work in it (`E` on the golem or the chest).

## Villages of the Wolds

Three working villages supply Westwake. Read the signs with `E`. The same emblem hangs over each public workshop: walk up through its door to find a crafting bench. At the ordinary game speed, a repaired golem without speed runes takes about a minute from the nearest gate to each village green.

- **Bracken:** leave by the East Gate, turn north on the Throne Road and follow the amber bee east into the woods. The charcoal burners work west of the Honey House; the hives are among the flower beds to the east.
- **Dale:** leave by the West Bar. Follow the white fleece north past the drovers' shelter. Between the sheep folds are the wool hall, sorting yard and mutton stalls.
- **Marsh End:** take the Throne Road south from the East Gate. Follow the blue eel southwest, cross the timber bridge over Westwake Brook and head down the boardwalk to the Eel House. Deep water blocks movement.

## The Empire (laid out, not built)

Past the villages the three roads run on into the rest of the Aligarch Empire: its coast, rivers, woods and hills, and the roads to the capital. Its towns are only marked out. Each is an outline on the ground with its name and rough size written inside. Elmsford is about three minutes' walk west of Westwake, and **Solmere**, the capital, about eleven to the south-west. To jump to one: `Ctrl+0`, TELEPORT, its name. The map, the scale and how to build a place: [docs/world/kingdom.md](docs/world/kingdom.md).

## On the roads

The Empire's roads are in use, everywhere on the map. Carters haul wool, grain, salt and iron, farmers walk to market, families visit, pilgrims, soldiers, post riders and foreign merchants go by, each from somewhere to somewhere and for a reason they will tell each other (and grumble at a golem). Short ways are walked; long ones are ridden or driven, with a stop at noon and a camp at night: a fire, tents, horses tied and fed. In Westwake they unload, water their horses, see the stalls and sleep at the inn. Where a town is not built yet, a wayhouse on its plot takes them in. To find some: `Ctrl+0`, TELEPORT, the nearest party, camp or wayhouse. How it works: [docs/sim/travel.md](docs/sim/travel.md) and [docs/sim/riding.md](docs/sim/riding.md).

## Westwake (the market town)

The Treasury Guardian remembers "a village west of here". Follow the old road from the hunters' camp to the Throne Road, and it comes to the east gate of **Westwake**: the same village, a long time later, grown into a provincial market town of the Aligarch Empire. To jump straight there while testing: `Ctrl+0`, TELEPORT, any `WESTWAKE` row.

The town is lived in and its shops are in use (see "Townsfolk" and "Shops, shopkeepers and talk" below), and the golem can buy and sell in them. A worker golem of your own can be sent there: once the golem has walked into the town its GO TO list has WESTWAKE START, and it walks there by the stair or the rune and then overland. How it is built: [docs/world/town.md](docs/world/town.md).

- **How it reads.** Oldest first: the *old quarter* in the north-west (thatch and daub round the village well, a statue from the sanctum's gate court set up as a keepsake); the *market square* and the *High Street* (the charter years: the Charter Stone, dressed stone, slate, the Guild's chapter house); *Low Street* and the lanes behind it (where the work is: smithy, tavern, stable, the stone yard). The town wall and gate towers are built from the old gate court's own stone.
- **Light is the map.** Steady blue-white *light runes* stand along the paved streets and hang in the shops that can pay for them; everyone else burns fire, or sits in the dark. The line runs along the south side of the square. High-end (rune-lit): the Adventurers' Guild, the Gilded Buckler (armoury), the Bright Facet (jeweller), the Silver Needle (tailor). Ordinary (fire-lit): the Black Anvil (blacksmith) and the Sunken Crown (tavern).
- **Six doors open.** Blacksmith, armoury, jeweller, tailor, tavern and the Adventurers' Guild each have a full interior.
- **Labour golems.** Only plain hauling golems exist here. Three work by day, carrying stone, timber and crates out of the stone yard, and stand before their numbered pads at night. The town is built round them: yokes cut too wide for a man, hauler doors on the stable and the market store, broad flat tracks along the haul road, the bellows crank in the smithy, the tavern's cellar hatch.
- **Walled all round.** The town wall is a closed ring with a gate at each end of the High Street: the east gate (the way in from the ruins) and the West Bar, both standing open and kept by the watch. Outside the wall the country goes on ([docs/world/overworld.md](docs/world/overworld.md)).
- Most signs and landmarks can be read with `E`.

Developer preview: `node scripts/townPreview.mjs` renders the town at night, every interior, the surface's west road and a sheet of every town sprite to `.preview/town/*.png` without a browser (real bake, real sprites, real light tracing).

Dungeon preview and audit: `node scripts/dungeonPreview.mjs` renders the whole tutorial dungeon to `.preview/dungeon/*.png` through the real game on a pixel canvas (tiles, decals, every prop, rubble, the cracked wall, pillars, the NPCs, flames, the roof crack's shaft, the real lighting) in three modes: `lit` (what the game shows), `dim` (the same lights over a raised ambient, so dark corners can be read) and `flat` (full-bright, no lighting). It cuts the map into nine regions with tile coordinates along the edges, takes in-game close-ups of the rooms as the golem meets them, and runs the town's layout audit over the dungeon, printing what it finds. `node scripts/dungeonPreview.mjs hall=26,0,22,18,3,dim` renders one region (tiles `x,y,w,h`, scale, mode, hour) and `node scripts/dungeonPreview.mjs crack=@49,10,3,lit` one close-up with the golem standing at a tile. What the audit fixed, and what it leaves alone on purpose, is in [docs/world/dungeon-audit.md](docs/world/dungeon-audit.md) and kept by `tests/dungeonAudit.test.ts`.

Layout audit: `node scripts/townAudit.mjs` checks the town and its six interiors for the mistakes that are easy to make by hand: a prop whose collision box sits in a wall or off the map, two solid props in each other, something hung on a wall that is not there, a light buried in masonry, a standing place that is blocked or cannot be walked to, ground sealed off from everywhere, something on a doorstep or drawn across a door, a ground decal painted over a roof. It prints what it finds (and exits 1); `node scripts/townAudit.mjs map` prints an ASCII plan of the tiles, and `node scripts/townAudit.mjs shot name=town:x,y,w,h,scale,flat,grid` renders a gridded close-up (tile coordinates) to `.preview/audit/name.png`. The same audit runs in the test suite (`tests/townWall.test.ts`), so the town stays clean.

## Townsfolk

Westwake and the north-west wood are lived in (save v18): thirty-seven people in the town and three at a hunters' camp, each with a name, an archetype (the watch, labourers, apprentices, adventurers, residents and elders; two hunters and a forager), two traits and a look of their own, all drawn from the world's seed, so every new game has its own town.

- **They keep the hours.** Each lives by a routine on the day clock, shifted by their traits (an early riser is up first, a night owl and anyone fond of ale stay longer at the tavern). The watch holds the gates and walks its beats day and night (below), and two of each company light the fire lights one by one at dusk or douse them at dawn; labourers haul in the stone yard and dig the building site; apprentices work the smithy yard's anvils; residents do their chores and errands; elders sit on the benches; at dusk the town gathers at the tavern door and goes in to drink. At night the houses are shut and the night watch is out. At the camp (a lit campfire, a lean-to, a pelt rack, in the clearing in the north-west wood) the hunters stalk from blind to blind and draw their bows, the forager stoops and gathers, and at night all three sleep on their bedrolls round the fire.
- **The watch.** Two companies of seven, one by day (06:00 to 18:00) and one by night. The company on watch keeps two sentries at each gate and three guards on the beats. Every three hours one gate is relieved: two from the beats march over, and the sentries they replace take up their round. A sentry does not leave until the relief is beside them (or four hours pass), and the two say a word at the handover. While posted they stand to attention, lean on their spears, look up the road, stretch late at night and mutter, and hail the golem as it passes.
- **They live alongside the golem.** They glance at it, wave, step back or come closer to look, and step out of its way: they never block it. `E` on someone: they turn to it and wonder at it in the dialogue window ("..?", "What is it?", "Whose golem is this?"), and `...` is all it can answer, which ends it. To them it is just a golem that has turned up from nowhere: golems do not talk, so nobody makes conversation with it, and nobody knows it came from the halls. Among themselves they talk in speech bubbles, or little pictograms when they are far off. In vision mode they are violet ("someone"). Whoever is at home is behind their own front door, and can be found there: speak to them in their own house and what you get is what any intruder gets, not a conversation.
- **One at a time, and natural.** A stool, a bench, an anvil, a bedroll or a hunting blind holds one person; with none free, the next one waits. A head turns at most a quarter turn from the body.
- Arriving at any hour finds people where they would plausibly be: only the area the golem is in is lived step by step, and everyone else is set down where the hour says when the golem comes back.

Developer preview: `node scripts/folkPreview.mjs` renders a sprite sheet of every archetype, look, facing and pose, a sheet of heads, the town, the tavern and the camp at several hours, vision mode, and close-ups (the smithy's anvils, a bench, the camp asleep) to `.preview/folk/*.png`; `node scripts/folkPreview.mjs dir heads,close_smithy` renders only those. The rules are in [docs/sim/folk.md](docs/sim/folk.md); the tests are `tests/folk.test.ts`.

## People's homes

Every house that somebody lives in can be walked into, in Westwake and the villages. Go in at any hour and it is as the hour says: abed at two, washing at five, a pot on and the table laid at supper. A room has a bed for everyone who lives there and the tools of their trade.

- **You were not invited.** People who are awake tell you to get out, beg you to, run, or fetch the watch. People who are asleep stay asleep if you stand still; walk about beside the bed and they wake.
- **The watch come in to turn you out.** They tell you to leave, once for all of them, and give you a few seconds. Go, and that is the end of it. Stay, or hurt somebody, and they fight.
- Leave when you are told and you may be let off, with the door bolted behind you.

How it works: [docs/world/homes.md](docs/world/homes.md). Developer preview: `node scripts/homePreview.mjs` renders the rooms to `.preview/homes/*.png`.

## Shops, shopkeepers and talk

Westwake's six shops are in use. Through the day people walk to a shop's door, go in, and come out later: apprentices are in and out of the smithy, adventurers live between the guild's board and the armoury's racks, residents keep the tailor busy, the well-off (the houses lit by light runes) find the jeweller, labourers take a pint at midday. Inside they browse the shelves, point, queue at the counter, haggle and hand coin across, or look, shake their heads and leave. Arrive at any hour and the shop is as the hour says: a few customers at midday, nobody at night.

- **Shopkeepers.** Each shop has a keeper behind its counter: dressed for the trade, with a face that follows their name (`src/game/keeperArt.ts`). They keep hours (lunch, closing; the tavern runs past midnight), greet whoever comes in, serve the customer in front of them, tidy the shelves between customers, and wonder what a golem is doing in the shop if it comes up to the counter (E: the dialogue window). They live in the town like everybody else: they walk to work in the morning and home at night, and have a bite and an evening out. While they are out a CLOSED card stands on the counter.
- **Buying and selling.** `*BROWSE WARES*` in a keeper's window opens the counter: what they sell and what they would give for what you have. Pick something to see all about it, set how many, and press BUY: the golem writes its order on a slip of paper. A keeper has only so much money in a day, and pays more for things in their own trade. Some shops have only dirt to sell until their own goods are made ([docs/sim/trade.md](docs/sim/trade.md)).
- **They notice what you do.** People who can see you may stop and stare at a slam, want to know what you are doing when you harvest in town, run if you hit them, or run to tell the watch. A punch that hits nothing is nobody's business; a slam always is. Guards warn you first, and turn on you if you carry on or hit someone. A report sends the watch to where you were seen, more of them the worse it was: told of a lesser thing they come to have a word, told of somebody hurt they come to fight. Break their line of sight and they search where they think you went, then give up ([docs/sim/reactions.md](docs/sim/reactions.md)).
- **Talk.** Townsfolk talk to each other in words: short exchanges in speech bubbles, said in turn. A greeting in passing, a nod to the watch, gossip at the well, grumbles from the grumpy, haggling over a counter. Who they are and where they are decides what is said; the same exchange is never had twice running. Far from the golem, or when the street is busy, talk shows as pictograms as before.
- **The guild board.** People read it: stand before it, point, take a note, nod or shake their heads, discuss a posting. So with the notices in the square. For them it is only a look; the jobs on it are the golem's to take ([docs/sim/guild.md](docs/sim/guild.md)).

All of it is data (`src/game/content/shops.ts`, `src/game/content/talk.ts`): a shop behaviour, an exchange or a line is a row. `node scripts/shopPreview.mjs` renders shops with people in them, a deal frame by frame, the board and the street to `.preview/shops/`.

## Getting about: runes, the stair and the road

There are three kinds of way between places, and a worker golem under orders uses all of them, as you do.

- **Runes.** A rune carries only while it is lit *and* something answers at the other end. The circle in the halls is lit by its core, its carved ring and enough mana. The surface rune, written by the golem on its first crossing, is there for good, but it is only the far anchor of that circle: cut the circle below off from its mana and it goes dark, and the surface rune with it (still carved, but burning as embers). `E` on it then plays its refusal: it flares past full, gutters in weakening flashes with sparks off the carvings, and dies back, and the golem is told that nothing answers. Give it its mana back and both carry again.
- **The stair.** Once dug out (above), it is walked both ways whether the runes are lit or not.
- **The old road and the shop doors.** Always open.

A worker finds its own route over all three. Where two ways lead to the same place (the rune and the stair, between the halls and the surface) it takes the nearer one it can walk to and keeps to it; if the rune will not carry it, it walks. Its GO TO list offers every place the golem has been that it can reach. If nothing leads where it was sent, its order shows BLOCKED: NO WAY THERE.

A gather order can end in a storage chest or in INVENTORY, the worker's own pack (8 slots). INVENTORY is always offered, so the golem can be put to work before any chest is built: it gathers the amount and stands where it finished (TRANSFER takes the goods off it). A full pack stops it with BLOCKED: PACK FULL until you make room and choose RETRY ORDER.

Developer preview: `node scripts/runePreview.mjs` renders the surface rune left alone in each of its states (not yet written, linked, severed) and a frame from each beat of a refusal to `.preview/rune/*.png`, through the real game without a browser. The rules are in [docs/sim/routes.md](docs/sim/routes.md); the tests are `tests/routes.test.ts` and `tests/runeHost.test.ts`.

## Inner monologue

The golem sometimes thinks a short line. These show as a small diagnostic log in the top-left corner: no box, and nothing pauses. Lines and their triggers are data in `src/game/content/monologue.ts`. A row needs `text` and, optionally, an event trigger (`on`), a requirement (`when`) and named conditions (`if`, defined in `src/game/sim/monologue.ts`). Lines fire once unless the row sets `once: false` (with an optional `cooldown`). Scripts fire lines with `think(...)`, and interaction rules with the `{ op: "think", line }` effect. What has been thought is saved (save v11). The opening's beats, including its thoughts, are data in `src/game/content/cutscenes.ts`. See [docs/content/monologue.md](docs/content/monologue.md).

## Running locally

```bash
npm install
npm run dev
```

Open the printed local URL in your browser.

## Building

```bash
npm run build
```

The build uses [`vite-plugin-singlefile`](https://github.com/richardtallent/vite-plugin-singlefile), so the output is a single self-contained `dist/index.html` that can be opened directly in a browser.

## Tests

The results as of the last commit: [docs/testing/results.md](docs/testing/results.md). Read them instead of running a baseline; every commit updates them.

```bash
npm test                  # every test but the slow ones
npm test -- ui            # one group: world, folk, play, ui, gfx, core
npm test -- watch         # one file: tests/watch.test.ts
npm run test:all          # everything, slow tests too
```

Which files are in which group, and what counts as slow: [docs/testing/index.md](docs/testing/index.md).

Headless simulation tests (no browser): compiled with the project's TypeScript and run with Node's built-in test runner. Phase 0 added `tests/timestep.test.ts` (fixed tick; the same save and input stream give identical worlds at 1x, 2x and 8x; LOD tiers, beats, catch-up), `tests/areaSpec.test.ts` (generated floors created, saved, loaded and left; v20 saves; run-length grids), `tests/saveStore.test.ts` (slots, autosave backups, recovery, export / import, size and load-time budgets), `tests/uiFramework.test.ts` (the v2 font, widgets with mouse and keyboard, settings, notifications), `tests/hostPhase0.test.ts` (speeds, the system menu, saves, the mouse and floors through the host) and `tests/soak.test.ts` (a 300-actor soak that must hold the frame budget and every invariant, and the content linter).

```bash
node scripts/soak.mjs --residents 300 --days 1 --walk   # a long soak: budget, stuck walkers, items, places, save round trip
node scripts/lint-content.mjs                          # every content row against every lint rule
```

`tests/folk.test.ts` covers the townsfolk, `tests/shops.test.ts` the shops in use (trips, visits, keepers and their hours, talk in turn, the guild board, saves, timing).

## Project layout

```
src/
  App.tsx            canvas mount, game loop, input wiring
  game/
    core/            seeded RNG, hashing, the fixed-timestep clock and game speeds (clock.ts) (pure)
    content/         items, props, tiles, mana, flags, tasks, interaction rules,
                     inventory tiers, gear slots, rune network, harvest yields, tools, dig sites and entrances, build + station recipes,
                     NPC definitions, townsfolk (archetypes, traits, routines, census), dialogue scripts + beats, inner-monologue lines,
                     cutscene scripts (data)
    map.ts           the dungeon as it is drawn, on a sheet of its own: the twelve old halls, and the works added to them
    underOne.ts      underground floor 1: rock under the whole land, and the dungeon set down in it
    deep.ts          underground floor 2: the ground under the whole land, and the old quarry in it
    ground.ts        the rock of both, laid a block at a time as somebody digs
    works.ts         the rest of the dungeon: the mana reserve, the quarry's head, the stores, the fungus garden, the mana lines and collectors
    surface.ts       surface area builder (ruins above the buried dungeon; the hunters' camp)
    town.ts          Westwake area builder (streets, buildings, street light, yards, standing places)
    townInteriors.ts the six shop interiors (one small area each)
    world/           Area, World, area registry, save/load (simulated + saved state); runtime areas from specs (areaSpec.ts),
                     the save store: slots, autosave backups, recovery, export / import (saveStore.ts), run-length grids (rle.ts)
    sim/             tasks/effects, interactions, inventory, gear (slots, locks, rune effects), crafting (bench, smelter, anvil), tools, digging and entrances,
                     runes, building, collision, ritual puzzle, dialogue engine, inner monologue,
                     stepping, UI commands (incl. storage moves and worker orders), jobs, routes between areas over runes and portals (routes.ts), the order screen's option lists (orders.ts), townsfolk (folk.ts), debug kits,
                     simulation LOD (lod.ts), deterministic replay (replay.ts), the soak harness (soak.ts), the content linter (contentLint.ts) (no DOM)
    view/            area view: baked background + light registry; zoom model; the rune's glow by state (runeFx.ts); the world renderer
                     (worldRenderer.ts), event reactions (reactions.ts), camera, particles, render interpolation (interp.ts), the hi-res HUD
                     (hudHi.ts), browser saves (persistence.ts: IndexedDB), files, gamepad
    ui/              screen stack, shared overlay kit + UiHost (frames, text field), the v2 widget kit (gui.ts), the v2 font (font2.ts),
                     settings and accessibility (settings.ts), the notification feed (notify.ts),
                     text wrapping, the dialogue window (dialogueLayout.ts, dialogueBox.ts) and who is speaking (speaker.ts), monologue log,
                     cutscene timeline (no DOM)
    game.ts          host: input (keys, mouse, remapping), screen stack, the fixed timestep and game speeds, settings, saves,
                     the hi-res UI layer, monologue log + cutscene letterbox, render loop
    art/             procedural pixel art, by what it draws:
      palette.ts       shared colour ramps
      common.ts        sprite cache, registry types, shared stone blob
      tiles.ts         background bake (floors, walls, ground) + tile sprites (rubble, pillars, door, bars)
      rocks.ts         standing rock (rocks, iron veins, boulders, outcrops): faceted chunks, shaded by face
      stairs.ts        the stair's steps and the flight's depth, shared by its head and its flight
      decals.ts        decals painted into the bake
      tilesTown.ts     the town's pavings, floors and wall materials (per pixel)
      town.ts          the town's buildings (roof + street front, painted once and cached) and ground decals
      propsTown.ts     town prop sprites: light runes, signs, market, yards, shop fittings
      props.ts         PROP_ART registry + propSprite (draw functions in propsSurface.ts / propsDungeon.ts)
      items.ts         ITEM_ART registry, itemIcon
      slots.ts         faint silhouettes for empty gear slots
    golem.ts         golem drawing
    npcArt.ts        NPC drawing (NPC_ART, keyed by NpcDef art id)
    folkArt.ts       townsfolk drawing (one painter for look, garb and pose; speech bubbles)
    keeperArt.ts     shopkeepers, dressed by trade (KEEPER_ART); the CLOSED card
    portraitArt.ts   the portraits in the dialogue window: people from their looks, made things to their sprites' proportions
    schematic.ts     schematic plan drawing (the overlay is screens/schematic.ts)
    light.ts         lighting and glow
    audio.ts         synthesized sound effects
    font.ts          bitmap font
    circle.ts        rune circle art
    util.ts          canvas helpers
    screens/         screens split out of game.ts, behind ui/kit.ts UiHost: build menu + tools,
                     crafting, pack, storage, worker management, schematic, dialogue; the opening cutscene (intro.ts,
                     behind CutsceneHost); the main menu (mainMenu.ts, menuScene.ts),
                     loading (loading.ts); transit and chapter cards (cards.ts)
tests/               headless sim tests (tests/support/uiSnapshot.ts renders the build,
                     crafting, storage, worker and dialogue screens to PNG at 320x180 without a browser;
                     tests/support/golemSnapshot.ts renders the golem's poses to PNG;
                     tests/support/folkSnapshot.ts the townsfolk, for scripts/folkPreview.mjs;
                     tests/support/skeletonSnapshot.ts the skeletons, for scripts/skeletonPreview.mjs)
docs/index.md        one page per system (engine, world, sim, presentation, content, testing), how-to pages, history
```

See [docs/index.md](docs/index.md) for how the pieces fit together.

## Phase 0: groundwork for a management sim

- **Fixed timestep and game speeds** (`core/clock.ts`): the sim steps at 1/60 s whatever the frame rate; pause / 1x / 2x / 4x / 8x; the picture is interpolated between ticks; the same save and input stream give an identical world at 1x and 8x (`sim/replay.ts`).
- **Simulation LOD** (`sim/lod.ts`): active / near / far tiers, far areas caught up on entry from `area.lastTicked`; a 300-actor soak must hold the frame budget in `npm run test:all`.
- **Dynamic areas** (`world/areaSpec.ts`): areas made at runtime from saved specs (test floors, caves), linked under a parent; save v20.
- **Save system v2** (`world/saveStore.ts`): IndexedDB, several slots, autosave with rolling backups, export / import, checksums and recovery, compressed grids, size and load-time budgets; v19 saves still load.
- **UI framework v2**: mouse (hover, click, drag-select, wheel, right-click), a 2x UI layer, a mixed-case proportional font, widgets (lists, tables, tabs, sliders, toggles, graphs, modals) with keyboard and gamepad parity, a notification feed with pause-on-alert.
- **Host split**: the world renderer, event reactions, camera and particles moved out of `game.ts` into `view/`.
- **Settings and accessibility**: volumes, shake, flashes, UI scale, key remapping, colour-blind-safe palettes, one registry. Display has a Graphics subsection (lighting, shadows, world art, effects, with presets; `docs/view/graphics-options.md`). The lighting runs as WebGL2 shaders where the browser has a graphics card (Display > Graphics > Lighting > Renderer), with the CPU engine as the fallback and the reference: `docs/view/gpu-lighting.md`.
- **Soak and content-lint harness** (`sim/soak.ts`, `sim/contentLint.ts`) and **split docs** (`docs/index.md`).

## Status

An early prototype — a short vertical slice rather than a finished game.

## Interface text: two faces

The world speaks in carved capitals; the interface writes in mixed case.

- **Capital font** (`src/game/font.ts`): dialogue, the golem's monologue, speech bubbles and signs, the schematic, the title. It is a voice, and stays one.
- **v2 font** (`src/game/ui/font2.ts`): everything a keeper reads to run the dungeon. The system menu, context menus and speed bar already used it; the HUD (notices, things just got, the clock), the pack, storage, transfer, worker orders, crafting, the build menu, the debug menu and every key hint now do too.

Screens laid out on the 320x180 grid write through `src/game/ui/text.ts`, which draws on the high-resolution layer, measures in base pixels, turns capital content into sentences and titles at draw time, and draws key hints as key caps. The **UI scale** setting (Compact / Normal / Large) scales the whole interface, panels, slots, sprites and text together: Large (the default) is the interface as designed, Normal is 3/4 of it and Compact 1/2. Details: [docs/ui/framework.md](docs/ui/framework.md). `npm test` renders every one of these screens at all three scales (`tests/uiText.test.ts`, shots in `.test-out/shots/text/`).
