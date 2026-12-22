// Developer tool: renders the villages, their workshops, a sheet of every house and a sheet of every village sprite to
// .preview/village/*.png (no type check, no browser). `node scripts/villagePreview.mjs [houses] [villages] [rooms] [sprites]`.
// See tests/support/villageSnapshot.ts and docs/art/villages.md.
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
execFileSync("node_modules/.bin/esbuild", ["tests/support/villageSnapshot.ts", "--bundle", "--platform=node", "--format=cjs", "--outfile=.preview/villageRun.cjs", "--log-level=warning"], { stdio: "inherit" });
const run = createRequire(import.meta.url)("../.preview/villageRun.cjs");
run.run(".preview/village", process.argv.slice(2));
