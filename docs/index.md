# Dustwake documentation

Dustwake is a management sim in the making: a golem in the ruins today, a 300-actor, multi-floor colony tomorrow. These pages describe how the pieces fit together, one system per page.

**The main boundary is that the World does not know presentation exists.** `world/` and `sim/` never touch canvas, audio or `Math.random`, and the tests import them straight into Node. Presentation reads the World, calls sim entry points, and drains `world.events` to play sound and spawn particles. `view/audience.ts` classifies each event as the player's, nearby (same area as the player), or elsewhere: only the player's events drive notes, toasts, screens and shakes; nearby actors get local sound and particles; remote actors are silent. This boundary matters most for this genre. NPCs, animals and jobs will run every tick, including off-screen and in tests, and they have to be saveable. None of that is possible while sim code fires `sfx.*` and `setTimeout` inline.

Phase 0 (groundwork for a management sim) is in: the fixed tick and game speeds, simulation LOD, dynamic areas, save system v2, the v2 UI framework (mouse, hi-res layer, widgets, notifications), the host split, settings and accessibility, the soak and content-lint harness, and these split docs. Each Phase 0 page names the plan item it implements.

### Overview

- [What the game is: the vision, and what it asks of a new feature](overview/vision.md)
- [Layers and boundaries](overview/layers.md)

### Engine

- [Off-screen simulation, large areas, save size](engine/scaling.md)
- [Time and determinism](engine/time.md)
- [Fixed-timestep simulation, game speeds, interpolation, deterministic replay (0.1)](engine/timestep.md)

### World

- [Areas](world/areas.md)
- [Player zones: painted, named and typed tiles (v25)](world/player-zones.md)
- [The overworld: one surface made of sites, zones, discovery (v22), navigation and the view at scale, simulation by distance](world/overworld.md)
- [The Aligarch Empire in rough: the atlas on the ground, scale, the plots and how to build one (v46)](world/kingdom.md)
- [Wild sites: goblin camps, and how far apart places in the country stand (v51)](world/wild-sites.md)
- [The Aligarch region: borders, neighbours and walks from Westwake to Bracken, Dale and Marsh End](world/aligarch-region.md)
- [Golem cores: which gems drive which golems, how each is made, and adding one](world/golem-cores.md)
- [Levels: the surface, the dungeon and the deep, stacked one to one, and ladders between them](world/levels.md)
- [The old quarry: underground floor 2, its ways in, what is in it](world/quarry.md)
- [The sanctum: the dungeon as one floor that keeps itself going, its rooms and its rules (v54)](world/sanctum.md)
- [Mana: what it is, the reserve, collectors and lines (lore)](world/mana.md)
- [The dungeon audit](world/dungeon-audit.md)
- [AreaSpec: areas made at runtime, links, compressed grids (0.3)](world/dynamic-areas.md)
- [The entrance (v14)](world/entrance.md)
- [Save system v2: IndexedDB slots, autosave backups, export / import, recovery, budgets (0.4)](world/save-system-v2.md)
- [Save format and migrations](world/saves.md)
- [Breaking the dungeon's fallen stone](world/fallen-stone.md)
- [Trees come back (v52)](world/regrowth.md)
- [Buildings: as big inside as out, walls that break, doors in any wall, what is seen from outside (v62)](world/buildings.md)
- [Westwake, day and night, the crossing](world/town.md)
- [People's homes (v44)](world/homes.md)

### Simulation

- [NPCs and creatures: which is which, and what follows from it](sim/npcs-and-creatures.md)
- [Actors, bodies and power](sim/actors.md)
- [Harvesting and building](sim/building.md)
- [Hit points of buildables: damage, broken, destroyed, repair (v57)](sim/durability.md)
- [Mess: what lies on a floor, cleaning it, rooms getting dirty (v64)](sim/mess.md)
- [NPCs and dialogue](sim/dialogue.md)
- [NPC reactivity: sight, reactions, the watch](sim/reactions.md)
- [Arrest, the fine and the cell (v45)](sim/justice.md)
- [What a settlement knows of the golem (v45)](sim/reputation.md)
- [Word of mouth: who has heard, and how (v48)](sim/word.md)
- [Bodies in each other's way](sim/bodies.md)
- [Townsfolk (v18)](sim/folk.md)
- [Guard golems (v39)](sim/guard-golems.md)
- [Inventory and gear](sim/inventory.md)
- [Simulation level of detail: active / near / far, catch-up on entry (0.2)](sim/lod.md)
- [Orders and navigation](sim/orders.md)
- [The going: grass, earth and mud, and keeping to the roads](sim/terrain.md)
- [Progression](sim/progression.md)
- [Routes over runes and portals (v17)](sim/routes.md)
- [The rune network](sim/runes.md)
- [Health, damage types, death and the watch's attack](sim/health.md)
- [The dead: bodies, and what is on them (v49)](sim/corpses.md)
- [Money: the coins, what they buy, purses (v49)](sim/money.md)
- [The adventurers' guild and quests: the board, the clerk, adding a job (v50)](sim/guild.md)
- [The golem's energy: absorbing, mending, runes (v35)](sim/energy.md)
- [The mana works: what makes, stores and uses mana, how to add to it, the rune circle, the charger (v54, v55, v58, v59)](sim/mana.md)
- [Slimes](sim/slimes.md)
- [Goblins: a people of their own, hostile for now (v51)](sim/goblins.md)
- [Skeletons (v41)](sim/skeletons.md)
- [Deer and wolves (v38)](sim/wildlife.md)
- [Travellers: who is on the roads and why, camps, wayhouses, what a new town needs (v63)](sim/travel.md)
- [Riding and driving: a rider is never part of the animal (v63)](sim/riding.md)
- [Schedules (v30)](sim/schedules.md)
- [Shops, keepers, talk and the board (v19)](sim/shops.md)
- [Buying and selling: the counter, prices, tills, goods still to make (v65)](sim/trade.md)
- [Storage and shared crafting](sim/storage.md)
- [Mining walls: what rock is, what is in it, and digging through it](sim/mining.md)
- [Tasks, effects and the attack](sim/tasks.md)
- [Golem vision and analysis: the marks, the card, what the golem knows of people; discovery fog](sim/vision.md)
- [Auto-Work and work priorities (v26)](sim/work-priorities.md)

### Presentation

- [UI framework v2: mouse, the hi-res layer, the v2 font, widgets, notifications (0.5)](ui/framework.md)
- [Screens](ui/screens.md)
- [The main menu and the loading screen](ui/main-menu.md)
- [The tutorial: the question at the start, the tips](ui/tutorial.md)
- [Settings and accessibility (0.7)](ui/settings.md)
- [The host split: renderer, camera, particles, event reactions (0.6)](view/host-split.md)
- [Render layers and zoom](view/rendering.md)
- [Lighting and shadows](view/lighting.md)
- [GPU lighting](view/gpu-lighting.md) (the WebGL2 pass, the CPU fallback, comparing the two)
- [Graphics options](view/graphics-options.md) (Settings > Display > Graphics)

### Content and art

- [Rocks and the stair, redrawn](art/rocks-and-stair.md)
- [The buried stair, retextured](art/stair-fall.md)
- [The halls, retextured and redressed](art/halls.md)
- [Trees and stumps, redrawn](art/trees-and-stumps.md)
- [People and creatures, redrawn](art/creatures.md)
- [The market square, retextured](art/market-square.md)
- [The rest of Westwake, retextured](art/westwake.md)
- [Houses, rooms and the three villages, rebuilt (v42)](art/villages.md)
- [The stair below (v15, v16)](art/stair-depth.md)
- [Content as data](content/data.md)
- [Inner monologue and the opening](content/monologue.md)

### Testing

- [Testing](testing/index.md)
- **[The latest test results](testing/results.md): read these instead of running a baseline, and update them in every commit**
- [Soak tests and the content linter (0.8)](testing/soak.md), and [what to make of a time budget that fails](testing/soak.md#when-a-time-budget-fails)

### How to add...

- [How to add a notification](howto/add-a-notification.md)
- [How to add a recipe](howto/add-a-recipe.md)
- [How to add a room or an area kind](howto/add-a-room.md)
- [How to add a setting](howto/add-a-setting.md)
- [How to add a species (an actor kind)](howto/add-a-species.md)
- [How to add a test](howto/add-a-test.md)

### History and plans

- [Production rollout (v12)](history/v12-production-rollout.md)
- [Deferred work and next steps](roadmap.md)
