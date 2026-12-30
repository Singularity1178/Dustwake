// Developer tool: renders the villages, their workshops, a sheet of every house and a sheet of every village sprite to
// .preview/village/*.png (no type check, no browser). `node scripts/villagePreview.mjs [houses] [villages] [rooms] [sprites]`.
// See tests/support/villageSnapshot.ts and docs/art/villages.md.
import { buildSync } from "esbuild";
import { createRequire } from "node:module";
buildSync({ entryPoints: ["tests/support/villageSnapshot.ts"], bundle: true, platform: "node", format: "cjs", outfile: ".preview/villageRun.cjs", logLevel: "warning" });
const run = createRequire(import.meta.url)("../.preview/villageRun.cjs");
run.run(".preview/village", process.argv.slice(2));
