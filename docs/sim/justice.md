# Arrest, the fine and the cell (v45)

> Index: [docs/index.md](../index.md). Code: `content/justice.ts` (every number and line), `sim/justice.ts`, `sim/interlude.ts` (time nobody needs to sit through), `sim/sturdy.ts` (things that take a beating). Tests: `tests/justice.test.ts`.

A guard who would have attacked the golem now arrests it first. Warnings come before that, as they always did ([reactions](reactions.md#called-out)).

## Being taken

1. Whoever is after it runs it down and orders it to halt, within `reach`. Nobody strikes.
2. **Standing still** gives itself up. **Walking on** for `patience` seconds with one of them at its shoulder is resisting.
3. Somebody puts the charge and the penalty to it, in the dialogue window.

| How bad (`gravityOf`) | Penalty |
| --- | --- |
| 1: trespass, damage, a warning ignored | 5 silver or 3 hours |
| 2: somebody hurt | 20 silver or 6 hours |
| 3: somebody dead | none: they come to kill |

## Who does the talking

| | Who | What the golem can answer |
| --- | --- | --- |
| A guard golem within `near` px | it walks over | everything |
| None near, and the watch know the golem [cannot speak](reputation.md) | one is sent for | everything |
| None near, and they do not know | the guard | only "...": the rest is there, gray, with the reason |

"They know" is the guard who took it, or half of that settlement's watch (`sendFor`).

Sending for one takes a quarter of an hour on the clock and a few seconds on the screen: the picture goes dark, two lines say what is going on, and the guard golem walks into view.

## The answers

- **Pay the fine.** There is no money yet, so it is barred: "NO COIN". `canPay` and `payFine` in `sim/justice.ts` are the only two places to change when there is.
- **The cell.** It is marched off after `lead` seconds, the last moment to bolt.
- **Resist.** Also: walking off (`leash`), or hitting anybody. They fight, and that settlement offers nothing for `resisting` hours.
- **Silence.** Asked `asks` times with the window closed on them, they take it as going quietly.

An arrest is not saved. A load in the middle of one drops it.

## The cell

At the north-west of the [Gate Watch's house](../world/homes.md). Whichever settlement arrests the golem, this is where it is put. One of the watch who is off the gates sits with it (`postJailer`). `World.custody` is saved.

- **Wait.** The time left is at the bottom right. When it is up, the door is opened and nobody minds the golem until it has left the building.
- **Lie on the cot.** The rest of the sentence goes by at once (`serveTime`).
- **Hit the door.** It has `strength` 260 and the first arm does about 8 a blow. The jailer shouts at the first blow and the second. After `tolerate` blows they come over, mend it and add 2 hours (8 at most).
- **Break out.** Possible only with nobody there to stop it, or a much stronger arm. Everyone in the watch is after it at once, as for resisting.

## Pieces to use elsewhere

- **`interlude(w, lines, then)`**: the picture goes dark, `then` is applied out of sight, the words are read, the picture comes back. A key skips the words. `passTime(w, hours)` goes with it. Neither knows about the watch.
- **`strength` on a prop** (`content/props.ts`): it takes blows, keeps its damage, and opens or breaks when that is used up.
- **`barred` on an answer** and **`TERMS`**: [dialogue](dialogue.md#answers-that-cannot-be-given).

## Adding to it

- What something is called when it is charged: a `CHARGES` row, by stimulus.
- Another penalty: a page and a beat in `DIALOGUE.arrest`, and a case in `answerArrest`.
- Somewhere else to be held: `JAIL` is one row now. A second one needs a choice by zone in `imprison`.
