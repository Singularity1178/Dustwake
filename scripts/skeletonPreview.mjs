// Developer tool: renders the skeletons (every view of the stand, the shamble and the attack, townsfolk beside them
// for scale, and the real game in the dungeon) to .preview/skeleton/*.png (no type check, no browser).
// `node scripts/skeletonPreview.mjs [dir] [only,these]` (names: sheet, views, down, left, right, up, scale, dungeon). See tests/support/skeletonSnapshot.ts.
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
execFileSync("node_modules/.bin/esbuild", ["tests/support/skeletonSnapshot.ts", "--bundle", "--platform=node", "--format=cjs", "--outfile=.preview/skeletonRun.cjs", "--log-level=warning"], { stdio: "inherit" });
const run = createRequire(import.meta.url)("../.preview/skeletonRun.cjs");
run.run(process.argv[2] ?? ".preview/skeleton", process.argv[3] ?? "");
