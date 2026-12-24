// Developer tool: draws the whole overworld as a map (tests/support/kingdomSnapshot.ts): coast, frontier, woods, rivers,
// roads, and every plot with its name. No type check, no browser.
//   node scripts/kingdomPreview.mjs [tiles per pixel = 2] [out = .preview/kingdom.png] [x,y,w,h in tiles]
import { createRequire } from "node:module";
import { build } from "esbuild";
await build({ entryPoints: ["tests/support/kingdomSnapshot.ts"], bundle: true, platform: "node", format: "cjs", outfile: ".preview/kingdomRun.cjs", logLevel: "warning" });
const [k, out, crop] = process.argv.slice(2);
createRequire(import.meta.url)("../.preview/kingdomRun.cjs").run(Number(k) || 2, out || undefined, crop?.split(",").map(Number));
