import { test } from "node:test";
import assert from "node:assert/strict";
import { THEMES, type Theme } from "../src/game/music/themes";
import { arrange, parse, strokes } from "../src/game/music/music";
import { BANK } from "../src/game/music/bank";
import { nightNow, themeFor } from "../src/game/music/place";

test("every part fills its loop exactly, on recorded instruments, in the shared key", () => {
  for (const [name, theme] of Object.entries(THEMES) as [string, Theme][]) {
    for (const part of theme.parts) {
      const { notes, beats } = parse(part.notes);
      assert.equal((theme.bars * 4) % beats, 0, `${name}/${part.inst} is ${beats} beats`);
      const zones = BANK[part.inst];
      assert.ok(zones, `no recordings of ${part.inst}`);
      if (part.inst === "congo" || part.inst === "drum") continue;
      for (const key of notes.flatMap((n) => n.keys)) {
        const near = Math.min(...zones.map(([k]) => Math.abs(k - key)));
        assert.ok(near <= 9, `${name}/${part.inst}: ${key} is ${near} semitones from a recording`);
      }
    }
    const { cues, length } = arrange(theme);
    assert.ok(cues.length > 0 && cues.every((c) => c.at < length));
  }
});

test("the theme follows the place and the hour", () => {
  const at = { area: "surface", interior: false, zone: null, night: false };
  assert.equal(themeFor(at), "wildDay");
  assert.equal(themeFor({ ...at, night: true }), "wildNight");
  assert.equal(themeFor({ ...at, zone: { id: "westwake", tended: true } }), "townDay");
  assert.equal(themeFor({ ...at, zone: { id: "throneroad", tended: true } }), "wildDay");
  assert.equal(themeFor({ ...at, zone: { id: "camp_mudear" } }), "camp");
  assert.equal(themeFor({ ...at, area: "dungeon" }), "halls");
  assert.equal(themeFor({ ...at, area: "under2" }), "deep");
  assert.equal(themeFor({ ...at, area: "shop", interior: true }), "inside");
  assert.equal(nightNow(0.4, true), true);
  assert.equal(nightNow(0.4, false), false);
});

test("a held note longer than its recording is covered without a gap", () => {
  assert.deepEqual(strokes(3, 5), [{ from: 0, len: 3 }]);
  const long = strokes(17, 6);
  assert.ok(long.length > 1 && long.every((s) => s.len <= 6));
  for (let i = 1; i < long.length; i++) assert.ok(long[i].from < long[i - 1].from + long[i - 1].len);
  assert.equal(long.at(-1)!.from + long.at(-1)!.len, 17);
});
