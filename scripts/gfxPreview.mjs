// Developer tool: renders the scenes under each graphics preset and the Display > Graphics pages to .preview/gfx/*.png
// (no type check, no browser). See tests/support/gfxSnapshot.ts.
//   node scripts/gfxPreview.mjs [only]
import { buildSync } from "esbuild";
import { createRequire } from "node:module";
buildSync({ entryPoints: ["tests/support/gfxSnapshot.ts"], bundle: true, platform: "node", format: "cjs", outfile: ".preview/gfxRun.cjs", logLevel: "warning" });
const run = createRequire(import.meta.url)("../.preview/gfxRun.cjs");
run.run(".preview/gfx", process.argv[2] ?? "");
