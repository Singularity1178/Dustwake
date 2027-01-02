// Developer tool: pictures of the people of the road, their beasts, wagons and camps, in .preview/travel/*.png (no type
// check, no browser). `node scripts/travelPreview.mjs [name,name]`. See tests/support/travelSnapshot.ts.
import { buildSync } from "esbuild";
import { createRequire } from "node:module";
buildSync({ entryPoints: ["tests/support/travelSnapshot.ts"], bundle: true, platform: "node", format: "cjs", outfile: ".preview/travelRun.cjs", logLevel: "warning" });
createRequire(import.meta.url)("../.preview/travelRun.cjs").run(process.argv[2] ?? "");
