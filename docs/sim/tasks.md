# Tasks, effects and the attack

> Index: [docs/index.md](../index.md).

## Work: tasks and effects as data
The old `Action` held a closure. Now a `Task` is `{kind, dur, effect, target}`, and a fire point per kind comes from `content/tasks.ts`. `tickTask` advances any actor's task and applies its `Effect` through `applyEffect`, which is the single place interactions change the world. Every tutorial interaction runs this way. Because tasks are plain data:
- in-progress work is saved;
- any actor can perform it (`stepWorld` ticks non-player actors; tested with a fixture actor);
- actors have a queue (`enqueueTask`). The tutorial never queues, but the tests do.

Which task an interaction starts is decided by **rules in `content/interactions.ts`**: the first rule whose `{items, flags}` requirement is met wins. Delayed consequences, like a container's item arriving 0.25s later, use `schedule()` on **simulation time** instead of `setTimeout`.

"Repair this tile" and "build a torch here" become new `Effect` ops plus rules. Multi-step orders use the job layer above; a job board and automatic work allocation are deliberately not built yet.

## Attack: the punch
The attack is not a task: a task holds the body still, and the golem punches while it walks. A left click on the world (`view/hudHi.ts`; Shift-click is use / select) reaches the sim as `PlayerInput.attack` with `aim`, the direction from the golem to the cursor. `sim/punch.ts` keeps the swing as `Actor.punch` (plain data, saved, so a punch saved mid-swing lands after loading). Numbers are `content/combat.ts: PUNCH`.

- **The chain.** Each arm has a beat (0.75 s: the attack plays at `ATTACK_SPEED` 0.40x, and every punch time in `PUNCH` is divided by it, so the blow still lands on the animation's beat; walking is not scaled). With the iron arm, punches alternate stone, iron, one per beat; a chain left alone for `PUNCH.chain` after it is ready starts over with the stone arm. Without it, every punch is the stone arm and the missing arm's beat is waited out, so one arm attacks exactly half as often. A click during the recovery is buffered (one deep, latest aim wins).
- **Movement and facing.** Locomotion is untouched. The golem faces its aim for the punch's cooldown, whichever way it walks. Starting any task, changing area or dying drops the punch.
- **The blow.** At `PUNCH.hit` the fist arrives at `punchPoint` (along the aim) and `sim/tasks.ts: strike` applies it to everything within `PUNCH.radius` of that point, looked up at impact: tiles with `SLAM_RULES` (the cracked wall: `breakTile` with `golem.arm`, `withstand` without), fallen stone, slimes, animals, NPCs, and every harvestable, one blow of work each. Witnesses take it in through `witness`, but only if it landed on something: a punch at the air is neither seen nor heard by anybody. Emits `punchSwing` on the throw and `punch` on arrival.
- **Art.** `GolemPose.punch` (arm, extension, aim) and `golem.ts: punchExt`, the draw-back, snap and recovery curve. Both arms rest in one shared guard pose (the fist's own ext-0 pose), so the punch passes from arm to arm without either moving; `sim/punch.ts: punchGuard` eases the arms up from rest when a punch opens the chain and down once it runs out. Redrawn sprites only; the Original sprite set has no punch animation.

## The slam
Space (`PlayerInput.slam`, the `slam` action in Settings > Controls) brings both arms down on the ground. `sim/slam.ts` starts it if the golem has the iron arm and is not at other work. It is a task (`SLAM_TASK`), so the body stands still: pressed on the move or mid-punch, the golem drops that and stops where it is.

- **The blow** lands at `SLAM_HIT` of the task, at `strikePoint` in front of the golem, through the same `strike` as the punch but with `SLAM_RADIUS` (28 px; a punch has 12). Everybody in reach takes `ATTACKS.golemSlam` (24), and every harvestable `SLAM_WORK` (3) punches' worth of work. It breaks cracked walls. Fallen stone is still worked one tile a blow. `slamming(a)` in `content/combat.ts` is how the rest of the sim tells a slam from a punch.
- **What people make of it.** It is always witnessed, hit or miss: `disturbance` with somebody close by, else `slam` ([reactions.md](reactions.md)).
- **Art.** `GolemPose.pound` is how much of the slam has gone by; `golemSlam.ts` turns that into a pose (`slamAt`) and the arm's joints (`slamArm`), and `golem.ts` paints them from each side. The arms are two fixed lengths and two angles, so they never stretch, and the elbow's angle is never negative, so it cannot bend backwards. Redrawn sprites only, like the punch: the Original set stands still for it.
