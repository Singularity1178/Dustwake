// Developer tool: golem vision in several places, with its card, to .preview/vision/*.png (no type check, no browser).
// See tests/support/visionSnapshot.ts.
//   node scripts/visionPreview.mjs [scene,scene]
import { buildSync } from "esbuild";
import { createRequire } from "node:module";
const out = `.preview/visionRun${process.pid}.cjs`;
buildSync({ entryPoints: ["tests/support/visionSnapshot.ts"], bundle: true, platform: "node", format: "cjs", outfile: out, logLevel: "warning" });
const run = createRequire(import.meta.url)(`../${out}`);
run.run(".preview/vision", process.argv[2] ?? "");
