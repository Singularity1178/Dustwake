// Developer tool: walls of every kind and shape, whole, faded and with things behind them, to .preview/walls/*.png (no type
// check, no browser). See tests/support/wallSnapshot.ts.
//   node scripts/wallPreview.mjs [scene,scene]
import { buildSync } from "esbuild";
import { createRequire } from "node:module";
buildSync({ entryPoints: ["tests/support/wallSnapshot.ts"], bundle: true, platform: "node", format: "cjs", outfile: ".preview/wallRun.cjs", logLevel: "warning" });
const run = createRequire(import.meta.url)("../.preview/wallRun.cjs");
run.run(".preview/walls", process.argv[2] ?? "");
