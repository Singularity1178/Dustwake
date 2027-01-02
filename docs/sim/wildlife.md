# Deer and wolves (v38)

> Index: [docs/index.md](../index.md). Code: `content/wildlife.ts`, `sim/wildlife.ts`, `wildlifeArt.ts`. Tests: `tests/wildlife.test.ts`.

- **Where**: six herds and three packs on the overworld (`WILDLIFE`), in meadows and woods, each pack within a hungry wolf's nose of a herd, none near Westwake.
- **Deer**: graze, look about, drift with the herd, lie down at night. They bolt from wolves, and from the golem or people close by; one bolting sets off the herd. A creeping wolf gets much nearer before it is noticed. A fresh deer outruns a wolf, a winded or bitten one does not.
- **Wolves**: keep by their leader, rest, sniff, howl at night. Hungry, they follow a herd's scent, stalk, run it down (the others swinging wide), feed, then leave the deer alone for a while. A failed chase means a short rest.
- **Golem and people**: wolves never attack them; they move off. A struck wolf runs, and its pack breaks off.
- **Slimes**: unchanged ([slimes.md](slimes.md)): neutral, and nothing hunts them. A deer steps away from one that is very close; a wolf sometimes noses at one and leaves it.
- **Travellers** ([travel.md](travel.md)): deer bolt from the people of a party as from anybody, and take no notice of their horses. Wolves leave horses and camps alone.
- **Collision**: soft, like the slimes. They block nothing.
- **Combat**: deer 20 to 24 health, wolves 32 ([health.md](health.md)). A wolf's bite does 8, a stone punch 8, the slam 24. The watch takes no offence at hunting.
- **Death**: the carcass lies a while, then the actor stays as `gone` (never drawn). Another takes its place at home after `WILD.returnS`, only out of the player's sight. No drops.
- **LOD**: only the player's area is stepped, and only animals near enough (`sim/lod.ts`). Far ones stand as they were left.
- **Saves**: animals are saved as actors (`animal`), so a chase resumes. An older save gains them on load.
- **Not in it**: breeding, meat or hides, attacks on the golem or folk, orders to hunt.
