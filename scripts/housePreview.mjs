// Developer tool: a street of houses, closed, walked into, looked into and broken into, to .preview/houses/*.png (no type
// check, no browser). See tests/support/houseSnapshot.ts.
//   node scripts/housePreview.mjs [scene,scene][:preset,preset]
import { buildSync } from "esbuild";
import { createRequire } from "node:module";
buildSync({ entryPoints: ["tests/support/houseSnapshot.ts"], bundle: true, platform: "node", format: "cjs", outfile: ".preview/houseRun.cjs", logLevel: "warning" });
const run = createRequire(import.meta.url)("../.preview/houseRun.cjs");
run.run(".preview/houses", process.argv[2] ?? "");
