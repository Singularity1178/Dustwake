// Developer tool: renders the skeletons (standing, the walk from the side and the front, a swing) to
// .preview/skeleton/sheet.png through the real art on a pixel canvas (no type check, no browser).
// `node scripts/skeletonPreview.mjs [dir]`. See tests/support/skeletonSnapshot.ts.
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
execFileSync("node_modules/.bin/esbuild", ["tests/support/skeletonSnapshot.ts", "--bundle", "--platform=node", "--format=cjs", "--outfile=.preview/skeletonRun.cjs", "--log-level=warning"], { stdio: "inherit" });
const run = createRequire(import.meta.url)("../.preview/skeletonRun.cjs");
run.run(process.argv[2] ?? ".preview/skeleton");
