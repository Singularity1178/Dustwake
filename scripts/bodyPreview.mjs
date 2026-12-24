// Developer tool: renders the dead (every kind of person and golem, stripped a piece at a time), the icons of what comes
// off them, and the real game over a body to .preview/body/*.png (no type check, no browser).
// `node scripts/bodyPreview.mjs [dir] [only,these]` (names: items, bodies, lanterns, screens, world). See tests/support/bodySnapshot.ts.
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
execFileSync(process.execPath, ["node_modules/esbuild/bin/esbuild", "tests/support/bodySnapshot.ts", "--bundle", "--platform=node", "--format=cjs", "--outfile=.preview/bodyRun.cjs", "--log-level=warning"], { stdio: "inherit" });
const run = createRequire(import.meta.url)("../.preview/bodyRun.cjs");
run.run(process.argv[2] ?? ".preview/body", process.argv[3] ?? "");
