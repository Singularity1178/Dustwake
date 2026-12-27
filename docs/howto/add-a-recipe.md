# How to add a recipe

> Index: [docs/index.md](../index.md). Background: [content/data.md](../content/data.md), [sim/building.md](../sim/building.md), [sim/storage.md](../sim/storage.md).

**A build recipe** (something placed in the world): add a row to `RECIPES` in `content/build.ts` with its `prop` kind, `cost` (`{ item, n }` rows), category and placement rule. The prop kind must exist in `PROPS` (`content/props.ts`) with art in `PROP_ART` (`art/props.ts`). A new game starts with no plans, so every recipe has an `analysis` key: make sure an example stands somewhere to scan (its own kind, or a `learnFrom` kind), or grant the `analysis.<id>` flag where the story teaches it. Give the kind its hit points in `content/durability.ts` too (the content lint asks for them); its damage is then drawn by itself ([durability](../sim/durability.md)).

**A station recipe** (crafted at a bench, smelter or anvil): add a row to `CRAFT_RECIPES` in `content/crafting.ts` with its `station`, tab, inputs and output. Names are drawn in the bitmap font: uppercase letters, digits and the font's punctuation.

**Check it**: `node scripts/lint-content.mjs` (every item, prop and station resolves; every name fits the font), then `npm test` (`tests/build.test.ts`, `tests/crafting.test.ts`). A recipe that changes what saved props refund needs a save migration (see [world/saves.md](../world/saves.md): v9 is the precedent).
