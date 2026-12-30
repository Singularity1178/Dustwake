// Developer tool: a chase through Westwake as a storyboard, drawn by the real game to .preview/chase/*.png (no type
// check, no browser). `node scripts/chasePreview.mjs [dir] [only,these]`. See tests/support/chaseSnapshot.ts.
import { buildSync } from "esbuild";
import { createRequire } from "node:module";
buildSync({ entryPoints: ["tests/support/chaseSnapshot.ts"], bundle: true, platform: "node", format: "cjs", outfile: ".preview/chaseRun.cjs", logLevel: "warning" });
const run = createRequire(import.meta.url)("../.preview/chaseRun.cjs");
run.run(process.argv[2] ?? ".preview/chase", process.argv[3] ?? "");
