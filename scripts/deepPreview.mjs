// Developer tool: renders the old quarry, the rock round it and the ways down to it to .preview/deep/*.png through the real
// host on a pixel canvas (no type check, no browser). See tests/support/deepSnapshot.ts for what it takes.
//
//   node scripts/deepPreview.mjs                                  the quarry whole and in parts, close-ups, the pit and the hole
//   node scripts/deepPreview.mjs cave=quarry:0,-23,26,20,3,dim    one region (tiles x,y,w,h, scale, lit|dim|flat, hour)
//   node scripts/deepPreview.mjs shaft=quarry@36,19,3,lit         one in-game close-up (the golem at tile x,y)
import { build } from "esbuild";
import { createRequire } from "node:module";
await build({ entryPoints: ["tests/support/deepSnapshot.ts"], bundle: true, platform: "node", format: "cjs", outfile: ".preview/deepRun.cjs", logLevel: "warning" });
const run = createRequire(import.meta.url)("../.preview/deepRun.cjs");
process.exitCode = run.run(".preview/deep", process.argv.slice(2));
