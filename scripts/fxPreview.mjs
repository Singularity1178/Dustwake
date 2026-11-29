// Developer tool: renders Westwake, the wild and the halls through the real host to .preview/fx/*.png, for judging
// the lighting and shadow passes (no type check, no browser). See tests/support/fxSnapshot.ts.
//   node scripts/fxPreview.mjs [prefix] [only]
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
execFileSync("node_modules/.bin/esbuild", ["tests/support/fxSnapshot.ts", "--bundle", "--platform=node", "--format=cjs", "--outfile=.preview/fxRun.cjs", "--log-level=warning"], { stdio: "inherit" });
const run = createRequire(import.meta.url)("../.preview/fxRun.cjs");
run.run(".preview/fx", process.argv[2] ?? "", process.argv[3] ?? "");
