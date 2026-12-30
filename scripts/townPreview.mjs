// Developer tool: renders the market town, its interiors, the surface's west road and a sheet of every town
// sprite to .preview/town/*.png, lit as in the game (no type check, no browser). See tests/support/townSnapshot.ts.
import { buildSync } from "esbuild";
import { createRequire } from "node:module";
buildSync({ entryPoints: ["tests/support/townSnapshot.ts"], bundle: true, platform: "node", format: "cjs", outfile: ".preview/townRun.cjs", logLevel: "warning" });
const run = createRequire(import.meta.url)("../.preview/townRun.cjs");
run.run(".preview/town");
