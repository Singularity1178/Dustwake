# Layers and boundaries

> Index: [docs/index.md](../index.md).

## Layers
```
src/game/
  core/        pure helpers (seeded RNG, hashing)                    no DOM
  content/     data: tiles, items, props, mana, flags, tasks,         no DOM
               interaction rules, actors, power, jobs, vision, ritual geometry, NPCs, dialogue,
               monologue lines, cutscene scripts, the day/night cycle (daycycle.ts),
               tools (tools.ts), dig sites (digging.ts), stations (crafting.ts), entrances (geography.ts), townsfolk (folk.ts),
               shops, visits and shopping habits (shops.ts), what townsfolk say to each other (talk.ts)
  map.ts       dungeon builder -> AreaData (deterministic)           no DOM
  works.ts     the dungeon's working rooms, mana lines, collectors    no DOM
  world/       runtime state that is simulated and saved              no DOM
    area.ts      Area: one area's mutable state + change notifications
    world.ts     World: areas, actors, flags, clock, rng, schedule, events
    areas.ts     area registry (id -> builder)
    save.ts      versioned save/load, per-area diffs, migrations
    jobs.ts      saved order, target and navigation records
  sim/         rules that change the World                            no DOM
    tasks.ts     performing work: Task -> Effect, queue, scheduler
    interact.ts  derived interactables, rule-driven interaction
    ritual.ts    translocation-circle puzzle
    dialogue.ts  dialogue engine: segment choice, answers and where they lead, beats, NPC effects
    monologue.ts inner monologue: when the golem thinks a line (event triggers, conditions, once/cooldown)
    gear.ts      worn gear by slot (helm, back, arms, core mount, runes): usable/locked slots, wear / take off with a fit check, rune effects (speed, glow)
    crafting.ts  crafting at a station: craft task + effect, tools carried, re-validation
    jobs.ts      durable orders, registry handlers, receipts and retries
    navigation.ts body-specific cached grids, swept walking and yielding
    storage.ts   actor/prop inventory transactions and nearby craft sources
    power.ts     walk-up insertion/removal, tier and family checks, the core slot seam
    analysis.ts  golem vision: the mode, what is marked and with what, reading plans, recipe gates
    regard.ts    how somebody stands towards the golem: friend, neutral or hostile
    knowledge.ts what the golem has found out about the people it meets
    structure.ts what a wall is and how much of it is left
    debug.ts     debug kits (Ctrl+6) and the Ctrl+0 debug menu's actions (summon, flags, places, teleport) as pure sim functions, so tests run them
    daytime.ts   the calendar clock (world.day): advancing it, dayPhase events
    tools.ts     which tools are working for an actor (heads on arms, hafted tools carried by a wielder)
    digging.ts   the dig stroke, dig sites, opening an entrance
    routes.ts    routes between areas over runes and portals (every first hop of the shortest route)
    folk.ts      townsfolk: people from the census, plans off the clock, places held one at a time, heads, chat, settling,
                 shop visits step by step, exchanges said in turn, reading the board
    shops.ts     shops: opening hours, each person's shop trips off the clock, the keepers behind the counters
    trade.ts     buying and selling over a counter: what a keeper has in the till, whether there is a deal
    step.ts      stepPlayer / stepWorld, locomotion
  view/        the world renderer, event reactions, camera, particles, the HUD, Area presentation, actor drawing, event audience, vision overlay, browser persistence, zoom, the rune's glow by state (runeFx.ts)
  ui/          screen stack, overlay kit + UiHost, text wrap, the dialogue window (layout, drawing, who is speaking),
               monologue log, cutscene timeline (no DOM)
  screens/     overlay screens and cards, talking to the host only through UiHost
  game.ts      host: input, screen stack, the fixed timestep, settings, saves, the UI layers, render loop
  art/         procedural sprites by family: sculpt (the painter for people and creatures), palette, common (cache), tiles (bake +
               tile sprites), decals, props (+ propsSurface / propsDungeon), items,
               rocks (standing rock), stairs (the one stair's steps)
  light.ts golem.ts npcArt.ts folkArt.ts keeperArt.ts portraitArt.ts wildlifeArt.ts slimeArt.ts skeletonArt.ts workerArt.ts circle.ts schematic.ts font.ts audio.ts   procedural art/audio (light.ts also applies the golem's glow;
               workerArt.ts is BODY_ART: bodies with power and work, the worker golem; workerAnim.ts is its animation sequencer)
tests/         headless sim tests (npm test)
```

**The main boundary is that the World does not know presentation exists.** `world/` and `sim/` never touch canvas, audio or `Math.random`, and the tests import them straight into Node. Presentation reads the World, calls sim entry points, and drains `world.events` to play sound and spawn particles. `view/audience.ts` classifies each event as the player's, nearby (same area as the player), or elsewhere: only the player's events drive notes, toasts, screens and shakes; nearby actors get local sound and particles; remote actors are silent. This boundary matters most for this genre. NPCs, animals and jobs will run every tick, including off-screen and in tests, and they have to be saveable. None of that is possible while sim code fires `sfx.*` and `setTimeout` inline.
