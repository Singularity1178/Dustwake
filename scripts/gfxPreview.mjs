// Developer tool: renders the scenes under each graphics preset and the Display > Graphics pages to .preview/gfx/*.png
// (no type check, no browser). See tests/support/gfxSnapshot.ts.
//   node scripts/gfxPreview.mjs [only]
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
execFileSync("node_modules/.bin/esbuild", ["tests/support/gfxSnapshot.ts", "--bundle", "--platform=node", "--format=cjs", "--outfile=.preview/gfxRun.cjs", "--log-level=warning"], { stdio: "inherit" });
const run = createRequire(import.meta.url)("../.preview/gfxRun.cjs");
run.run(".preview/gfx", process.argv[2] ?? "");
