// Developer tool: renders the goblins (every pose of each sort, townsfolk beside them for scale), their camps by day and
// by night, and a fight, to .preview/goblin/*.png (no type check, no browser).
// `node scripts/goblinPreview.mjs [dir] [only,these]` (names: sheet, kinds, dead, items, camps, night, fight). See tests/support/goblinSnapshot.ts.
import { buildSync } from "esbuild";
import { createRequire } from "node:module";
buildSync({ entryPoints: ["tests/support/goblinSnapshot.ts"], bundle: true, platform: "node", format: "cjs", outfile: ".preview/goblinRun.cjs", logLevel: "warning" });
const run = createRequire(import.meta.url)("../.preview/goblinRun.cjs");
run.run(process.argv[2] ?? ".preview/goblin", process.argv[3] ?? "");
