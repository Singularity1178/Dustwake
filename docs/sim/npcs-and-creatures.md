# NPCs and creatures

> Index: [docs/index.md](../index.md). Read this before adding anything that lives and moves. How-to: [add a species](../howto/add-a-species.md).

Everything alive in the world, apart from the golem, is one of two things.

**A creature is permanently the way it is.** Nothing that happens in the game changes what it is or how it stands towards anybody. A slime is a slime for good, and a skeleton is a skeleton for good.

**An NPC is somebody, and can change.** An NPC has a name and a life of their own, and how they stand towards the golem is a fact about them *now*, not about their kind. An enemy can become a friend.

## Hostile is not the same as creature

The question is never "does it attack the golem?" but "could it ever be otherwise?"

| | Is | Why |
| --- | --- | --- |
| Slimes | creatures | They will never be anything else |
| Skeletons | creatures | The same, though they attack on sight |
| Deer, sheep, wolves | creatures | Animals: built and kept by the same rule |
| Horses, mules, oxen, a driven cow or ewe | creatures | Animals too, but somebody's: whoever is with them minds what is done to them ([travel.md](travel.md)) |
| Townsfolk, the watch, shopkeepers, travellers | NPCs | People |
| Guard golems | NPCs | Made things, but each has a name, a post and something to say |
| **Goblins** | **NPCs** | A people. They are hostile for now; later they can be won over and recruited ([goblins.md](goblins.md)) |

## When a creature changes, it is an NPC from then on

The game may one day change a creature: give a skeleton sentience, say. That does not make creatures changeable. **That one skeleton is no longer a creature. It is an NPC**, and is made, stepped and saved as one. The rest of its kind are still creatures, and `sim/skeletons.ts` still knows nothing of names or loyalties.

So never give a creature's module a stance, a name, a memory or a conversation. If it needs one, it has stopped being a creature.

## What that means in code

| | Creature | NPC |
| --- | --- | --- |
| Actor | A `kind` of its own with its own state field (`slime`, `skeleton`, `animal`, `beast`) | `kind: "folk"` with `person` (who they are) and `life` (what they are doing) |
| Who there are | Rows of places to stand | Census rows (`content/folk.ts`): each one is somebody, made once per world. Travellers come from `TRIPS` instead (`content/travel.ts`), and are the same people each time they come by |
| What they do | A small state machine in the creature's own module | A routine over the day, a home, places, talk ([folk.md](folk.md)) |
| Towards the golem | Written into the module | Asked each time, of something that can change (`sim/regard.ts: regardOf`) |
| In [golem vision](vision.md) | Named from the start; an outline only | `???` until the golem has found out more; a ring and a badge for friend, neutral or foe |
| When they die | Often nothing left (`noBody`) | A body with their belongings on it ([corpses.md](corpses.md)) |

**A wagon, a cart or a tent is neither.** It is an actor because it moves and takes up room (its state field is `rig`), but it is a thing: no mark in golem vision, no regard, and it cannot be hurt.

A new people gets a body in `content/actors.ts`, archetypes, routines and census rows, and a painter. It does not get a new actor `kind`.
