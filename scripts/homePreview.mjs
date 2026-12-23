// Developer tool: renders people's houses from the inside and a sheet of what is in them to .preview/homes/*.png (no type
// check, no browser), and prints what the layout audit makes of them. `node scripts/homePreview.mjs [sheet] [building ...]`.
// See tests/support/homeSnapshot.ts and docs/world/homes.md.
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
execFileSync("node_modules/.bin/esbuild", ["tests/support/homeSnapshot.ts", "--bundle", "--platform=node", "--format=cjs", "--outfile=.preview/homeRun.cjs", "--log-level=warning"], { stdio: "inherit" });
const run = createRequire(import.meta.url)("../.preview/homeRun.cjs");
run.run(".preview/homes", process.argv.slice(2));
