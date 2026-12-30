# Arrest, the fine and the cell (v45)

> Index: [docs/index.md](../index.md). Code: `content/justice.ts` (every number and line), `sim/justice.ts`, `sim/interlude.ts` (time nobody needs to sit through), `sim/sturdy.ts` (things that take a beating). Tests: `tests/justice.test.ts`.

A guard who would have attacked the golem now arrests it first. Warnings come before that, as they always did ([reactions](reactions.md#called-out)).

## Being taken

1. Whoever is after it runs it down and orders it to halt, within `reach`. Nobody strikes.
2. **Standing still** gives itself up. **Walking on** for `patience` seconds with one of them at its shoulder is resisting.
3. Somebody puts the charge and the penalty to it, in the dialogue window.

| How bad (`gravityOf`) | Penalty |
| --- | --- |
| 1: trespass, damage, a warning ignored | 15 silver or 3 hours |
| 2: somebody hurt | 60 silver or 6 hours |
| 3: somebody dead | none: they come to kill |

## Who does the talking

The golem can only answer another golem. The watch have to find that out.

| Do they know it [cannot speak](reputation.md)? | Who asks first |
| --- | --- |
| No | a person: whoever took it, or one within `near` px if a guard golem took it. A guard golem asks only if no person is there |
| Yes, and a guard golem is within `near` px | it walks over |
| Yes, and none is near | one is sent for |
| Yes, and the settlement has none | a person |

To a person the golem can answer only "...": the rest is there, gray, with the reason. That silence gives them the idea that a golem might talk to a golem (`kinOf`), so a guard golem is called over or sent for, once. With none to call, silence means the cell.

"They know" is any of those there to arrest it, within `near` px.

Sending for one takes a quarter of an hour on the clock and a few seconds on the screen: the picture goes dark, two lines say what is going on, and the guard golem walks into view.

## The answers

- **Pay the fine.** The [money](money.md) is taken and the matter is closed. Without enough of it the answer is barred: "NOT ENOUGH COIN". A labourer earns 5 silver a day, so it is three days' work for a small offence and twelve for hurting somebody.
- **The cell.** It is marched off after `lead` seconds, the last moment to bolt.
- **Resist.** Also: walking off (`leash`), or hitting anybody. They fight, and whoever was there or [has been told](word.md) offers nothing for `resisting` hours. One who has not heard still tries to arrest it.
- **Silence.** Asked `asks` times with the window closed on them, they take it as going quietly (a person tries a guard golem first).

An arrest is saved (`World.arrest`, v47), and so is each guard's part in it. A load in the middle of one carries on.

## The cell

At the north-west of the [Gate Watch's house](../world/homes.md). Whichever settlement arrests the golem, this is where it is put. One of the watch who is off the gates sits with it (`postJailer`). `World.custody` is saved.

**The jailer** is relieved every `turn` hours on the clock (`tickRelief`). The next one comes in by the street door, or gets up from where they are in the house, walks over, and they swap. If the jailer is gone (dead, say), the chair stays empty for `missing` hours unless somebody else is up in the house; then somebody comes to see.

- **Wait.** The time left is at the bottom right. When it is up, the door is opened and nobody minds the golem until it has left the building.
- **Lie on the cot.** The rest of the sentence goes by at once (`serveTime`).
- **Hit the door.** It has `strength` 260 and the first arm does about 8 a blow. The jailer shouts at the first blow and the second. After `tolerate` blows they come over, mend it and add 2 hours. They do that `mends` times, the last with a final warning. After `last` more blows they open the door and come in fighting (`storm`), along with every other guard in the house. The golem is then resisting, not a prisoner.
- **Hit the wall.** The same to the jailer as the door, and mended with it (`breaking.ts: rebuild`). Its barred window holds as long as the wall round it. A hole is a way out, and going through it an escape; it brings the jailer over at once, and if the golem has not used it by then it is bricked up. So is whatever hole was left there last time, before the golem is locked up again.
- **Hit a guard through the bars.** They come in at once. If it killed the jailer, whoever comes next finds them and comes in to kill.
- **Get out.** Being on the wrong side of the bars before its time is an escape, however it got there (`outOfCell`). Everyone of the watch in the house is after it at once, as for resisting; the rest hear of it [from them](word.md). If nobody saw it go, one of them looks in after `missing` hours. The door itself gives only with nobody there to mend it, or to a much stronger arm.

## Pieces to use elsewhere

- **`interlude(w, lines, then)`**: the picture goes dark, `then` is applied out of sight, the words are read, the picture comes back. A key skips the words. `passTime(w, hours)` goes with it. Neither knows about the watch.
- **`strength` on a prop** (`content/props.ts`): it takes blows, keeps its damage, and opens or breaks when that is used up.
- **`barred` on an answer** and **`TERMS`**: [dialogue](dialogue.md#answers-that-cannot-be-given).

## Adding to it

- What something is called when it is charged: a `CHARGES` row, by stimulus.
- Another penalty: a page and a beat in `DIALOGUE.arrest`, and a case in `answerArrest`.
- Somewhere else to be held: `JAIL` is one row now (a house, by its id, and the spots and fittings in it). A second one needs a choice by zone in `imprison`.
