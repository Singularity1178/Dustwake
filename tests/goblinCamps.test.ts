// The goblins' camps as places (content/wildSites.ts, goblinCamp.ts): few and far apart, clear of everything people have
// built, whole and walkable, with a place for everybody in them. How the goblins behave is tests/goblins.test.ts.
import test from "node:test";
import assert from "node:assert/strict";
import { SITE_SPACING, WILD_SITES, siteApproach, siteCentre, siteCrew, siteRect } from "../src/game/content/wildSites";
import { GOBLIN_CENSUS, TRIBES } from "../src/game/content/goblins";
import { COUNTRY_ORIGIN, OVERWORLD_ID } from "../src/game/content/places";
import { ITEMS, type ItemId } from "../src/game/content/items";
import { PROPS } from "../src/game/content/props";
import { GOBLIN_PROP_ART } from "../src/game/art/propsGoblin";
import { propSprite } from "../src/game/art/props";
import { itemIcon } from "../src/game/art/items";
import { FS, T, TS } from "../src/game/content/tiles";
import { buildOverworld } from "../src/game/overworld";
import { createWorld, getArea, type Actor } from "../src/game/world/world";
import { zoneAt, zonesOf } from "../src/game/world/zones";
import { boxFree } from "../src/game/sim/collision";
import { navGrid } from "../src/game/sim/navigation";
import { installFakeCanvas } from "./support/fakeCanvas";

const world = createWorld(7), area = getArea(world, OVERWORLD_ID), base = area.base;
const gob = world.actors.find((a) => a.person?.tribe)!;

test("camps are few and far between: from each other, from every settlement, and from the roads", () => {
  for (const [i, a] of WILD_SITES.entries()) for (const b of WILD_SITES.slice(i + 1)) {
    const d = Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1]);
    assert.ok(d >= SITE_SPACING.sites, `${a.id} and ${b.id} are ${d.toFixed(0)} apart`);
    assert.ok(a.tribe === b.tribe || d >= SITE_SPACING.tribes, `${a.id} and ${b.id}: two tribes ${d.toFixed(0)} apart`);
  }
  for (const s of WILD_SITES) {
    const x = COUNTRY_ORIGIN.x + s.at[0], y = COUNTRY_ORIGIN.y + s.at[1];
    for (const z of zonesOf(base).filter((q) => q.kind === "settlement")) {
      const d = Math.hypot(Math.max(z.x - x, 0, x - z.x - z.w), Math.max(z.y - y, 0, y - z.y - z.h));
      assert.ok(d >= SITE_SPACING.settlement, `${s.id} is ${d.toFixed(0)} from ${z.id}`);
    }
    const far = SITE_SPACING.road;
    for (let ty = y - far; ty <= y + far; ty++) for (let tx = x - far; tx <= x + far; tx++)
      if (Math.hypot(tx - x, ty - y) < far) assert.notEqual(base.style[ty * base.w + tx], FS.ROAD, `${s.id}: a road ${Math.hypot(tx - x, ty - y).toFixed(0)} off`);
  }
});

test("each camp is a zone of its own with a name, and everything in it is in it", () => {
  for (const s of WILD_SITES) {
    const z = zonesOf(base).find((q) => q.id === s.id)!, c = siteCentre(s), r = siteRect(s);
    assert.deepEqual([z.name, z.kind, z.wake, z.x, z.y, z.w, z.h], [s.name, "wild", "whole", r.x, r.y, r.w, r.h]);
    assert.equal(zoneAt(base, c.x, c.y)?.id, s.id, "and not the country's it stands in");
    const mine = base.props.filter((p) => p.id.startsWith(`${s.id}/`)), kinds = new Set(mine.map((p) => p.kind));
    for (const k of ["goblin_fire", "goblin_hall", "goblin_tent", "goblin_burrow", "goblin_hoard", "goblin_totem", "goblin_perch", "goblin_stakes", "goblin_pen", "goblin_racks", "goblin_rattle", "goblin_nest"]) assert.ok(kinds.has(k), `${s.id} has its ${k}`);
    assert.equal(mine.filter((p) => p.kind === "goblin_fire").length, 1);
    assert.equal(mine.filter((p) => p.kind === "goblin_nest").length, siteCrew(s), "a nest each");
    assert.ok(base.loose.some((l) => l.id.startsWith(`${s.id}/loot.`)), "something worth taking");
  }
  assert.equal(new Set(base.props.map((p) => p.id)).size, base.props.length, "no prop's id twice");
  for (const t of Object.values(TRIBES)) for (const [item] of t.hoard) assert.ok(ITEMS[item as ItemId], `${t.id}: ${item}`);
});

test("a place for everybody: a bed, a seat by the fire, a post for each lookout; on free ground, and all reached from the way in", () => {
  const free = navGrid(area, gob).free;
  for (const s of WILD_SITES) {
    const spots = (base.spots ?? []).filter((q) => q.zone === s.id), c = siteCentre(s), way = siteApproach(s);
    const crew = GOBLIN_CENSUS.filter((r) => r.zone === s.id);
    assert.equal(crew.length, siteCrew(s));
    for (const r of crew) {
      assert.equal(spots.find((q) => q.id === r.home)?.kind, "bed", r.id);
      if (r.post) assert.equal(spots.find((q) => q.id === r.post)?.kind, "post", r.id);
    }
    assert.equal(new Set(crew.map((r) => r.home)).size, crew.length, "a bed to each");
    assert.ok(spots.filter((q) => q.kind === "camp").length >= crew.length, "room for all of them at the fire");
    for (const k of ["hunt", "forage"]) assert.ok(spots.filter((q) => q.kind === k).length >= 4, `${s.id}: ${k}`);
    // flood the ground from the way in, in steps of 4 px
    const from = { x: c.x + way.x * (s.radius + 4) * TS, y: c.y + way.y * (s.radius + 4) * TS }, reach = (s.radius + 14) * TS, seen = new Set<string>(), queue: [number, number][] = [];
    for (let r = 0; r < 60 && !queue.length; r += 4) for (const [dx, dy] of [[r, 0], [-r, 0], [0, r], [0, -r]]) if (!queue.length && free(from.x + dx, from.y + dy)) { from.x += dx; from.y += dy; queue.push([0, 0]); seen.add("0,0"); }
    for (let q = queue.pop(); q; q = queue.pop()) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const i = q[0] + dx, j = q[1] + dy, k = `${i},${j}`, x = from.x + i * 4, y = from.y + j * 4;
      if (seen.has(k) || Math.hypot(x - c.x, y - c.y) > reach || !free(x, y)) continue;
      seen.add(k); queue.push([i, j]);
    }
    for (const q of spots) {
      if (q.kind !== "bed") assert.ok(boxFree(area, q.x, q.y), `${s.id} ${q.id} is on free ground`);
      const i = Math.round((q.x - from.x) / 4), j = Math.round((q.y - from.y) / 4), near = [-2, -1, 0, 1, 2].some((a) => [-2, -1, 0, 1, 2].some((b) => seen.has(`${i + a},${j + b}`)));
      assert.ok(near, `${s.id} ${q.id} can be walked to`);
    }
  }
});

test("the ground the camps stand on: open floor, nobody else's things cut into, and the same every time it is made", () => {
  const again = buildOverworld();
  for (const s of WILD_SITES) {
    const pick = (d: typeof again) => JSON.stringify(d.props.filter((p) => p.id.startsWith(`${s.id}/`)));
    assert.equal(pick(again), pick(base as typeof again));
    const x = COUNTRY_ORIGIN.x + s.at[0], y = COUNTRY_ORIGIN.y + s.at[1], r = Math.floor(s.radius * 0.7);
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (Math.hypot(dx, dy) <= r) assert.equal(base.grid[(y + dy) * base.w + x + dx], T.FLOOR, `${s.id} ${dx},${dy}`);
  }
});

test("everything of theirs has a sprite, and their gear an icon", () => {
  installFakeCanvas();
  assert.deepEqual(Object.keys(GOBLIN_PROP_ART).sort(), Object.keys(PROPS).filter((k) => k.startsWith("goblin_")).sort());
  for (const k of Object.keys(GOBLIN_PROP_ART)) for (const v of [0, 1, 2]) for (const alt of [false, true]) assert.ok(propSprite(k, v, alt)!.w > 0, `${k} ${v}`);
  for (const id of ["goblin_rags", "goblin_club", "goblin_sling", "dented_pot"] as ItemId[]) assert.ok(itemIcon(id).a, id);
  assert.ok((gob as Actor).person);
});
