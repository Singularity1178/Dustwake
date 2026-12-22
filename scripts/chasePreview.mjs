// Developer tool: a chase through Westwake as a storyboard, drawn by the real game to .preview/chase/*.png (no type
// check, no browser). `node scripts/chasePreview.mjs [dir] [only,these]`. See tests/support/chaseSnapshot.ts.
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
execFileSync("node_modules/.bin/esbuild", ["tests/support/chaseSnapshot.ts", "--bundle", "--platform=node", "--format=cjs", "--outfile=.preview/chaseRun.cjs", "--log-level=warning"], { stdio: "inherit" });
const run = createRequire(import.meta.url)("../.preview/chaseRun.cjs");
run.run(process.argv[2] ?? ".preview/chase", process.argv[3] ?? "");
