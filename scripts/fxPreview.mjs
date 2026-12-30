// Developer tool: renders Westwake, the wild and the halls through the real host to .preview/fx/*.png, for judging
// the lighting and shadow passes (no type check, no browser). See tests/support/fxSnapshot.ts.
//   node scripts/fxPreview.mjs [prefix] [only]
import { buildSync } from "esbuild";
import { createRequire } from "node:module";
buildSync({ entryPoints: ["tests/support/fxSnapshot.ts"], bundle: true, platform: "node", format: "cjs", outfile: ".preview/fxRun.cjs", logLevel: "warning" });
const run = createRequire(import.meta.url)("../.preview/fxRun.cjs");
run.run(".preview/fx", process.argv[2] ?? "", process.argv[3] ?? "");
