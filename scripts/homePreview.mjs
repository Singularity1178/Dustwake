// Developer tool: renders people's houses from the inside and a sheet of what is in them to .preview/homes/*.png (no type
// check, no browser), and prints what the layout audit makes of them. `node scripts/homePreview.mjs [sheet] [building ...]`.
// See tests/support/homeSnapshot.ts and docs/world/homes.md.
import { buildSync } from "esbuild";
import { createRequire } from "node:module";
buildSync({ entryPoints: ["tests/support/homeSnapshot.ts"], bundle: true, platform: "node", format: "cjs", outfile: ".preview/homeRun.cjs", logLevel: "warning" });
const run = createRequire(import.meta.url)("../.preview/homeRun.cjs");
run.run(".preview/homes", process.argv.slice(2));
