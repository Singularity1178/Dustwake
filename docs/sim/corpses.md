# The dead: bodies, and what is on them (v49)

> Index: [docs/index.md](../index.md). Killing somebody is [health.md](health.md); coin is [money.md](money.md).

Whoever dies leaves a body where they stood. **E** on it opens it: what they wore, what they carried and what money they had can all be taken.

`content/corpses.ts` has the data, `sim/corpses.ts` the rules, `corpseArt.ts` the look, `screens/loot.ts` the screen, `view/fallen.ts` the drop to the ground.

## What is left

`kill` (`sim/combat.ts`) calls `leaveBody`, which adds a `Corpse` to `World.corpses`: who it was, how they looked, and what is still on them. It is a record, not an actor. It does nothing, blocks nobody, and stays for good: nobody who dies is made again, so there are never more bodies than there were people.

Slimes, skeletons, deer, sheep and wolves leave none (`noBody` in `content/combat.ts`). If one of them carried anything it drops loose, as before.

**Clothes and purses are worked out at death**, not kept on the living. An outfit follows from the trade (`WARDROBE`) and a purse from the world seed (`PURSES`), as health does, so nothing is saved for people who are alive. A hat comes only off somebody drawn wearing one. What a body really had (a worker's pack, core and rune) goes with it as it was.

| Who | Has on |
|---|---|
| Town watch | helm, tabard, breeches, spear in the right hand, lantern in the left |
| Soldiers on the road | helm, surcoat, breeches, spear in the right hand |
| Everybody else | felt hat (if they wore one), homespun tunic, homespun trousers |
| Guard golems, labour golems | nothing |
| Worker golems | whatever they were given |

## Body plans

`BODY_PLANS` says which slots a kind of body has. A **person** has helm, torso, legs, back and two arms. A **golem** has a core socket, two arms and a rune. The **worker golem** has its core and its rune. `PLAN_BY_DEFINITION` gives each actor its plan; anyone not named is a person.

The player golem's own nine slots are unchanged. Clothes are marked `wear.cut: "human"`, so no golem can put them on ("MADE FOR A PERSON"). They have no use yet. The lantern does: see [gear](inventory.md).

## Taking

Things only come off a body. `takeFromBody` (a slot, or a pocket by number), `takeCoins` and `takeAll` make the same checks. As much as fits is taken, and the rest stays on the body.

## The look

No body is drawn by hand. A person is painted by `folkArt.ts`, standing, and turned a quarter turn onto the ground (`Sculpt.lay`, which turns the light too). `FolkArtPose.worn` says which layers are still on: helm or hat, torso, legs, spear, lantern. What is gone shows plain linen under it. A golem goes through its own painter with a pen that turns every rectangle and puts out its lights. So a new garb, hat or look needs nothing done for its body.

`node scripts/bodyPreview.mjs` draws every kind of body a piece barer at a time, the icons, the screens, and the golem with the lantern (`.preview/body/*.png`).

## Adding to it

- **A race**: a `BODY_PLANS` row, named in `PLAN_BY_DEFINITION`. A slot nobody had before also needs a row in `content/gear.ts` and a silhouette in `art/slots.ts`.
- **An outfit**: a `WARDROBE` row and its items.
- **Something that leaves no body**: `noBody` on its `BODIES` row.

## Not in it

Burying or moving a body, bodies rotting, anybody minding that one is lying there or that it is being robbed, and carcasses for hunting.

`tests/corpses.test.ts`.
