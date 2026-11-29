// Developer tool: times the world render at the largest view under each graphics preset (tests/support/perfSnapshot.ts).
//   node scripts/perfBench.mjs [frames] [only]
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
execFileSync("node_modules/.bin/esbuild", ["tests/support/perfSnapshot.ts", "--bundle", "--platform=node", "--format=cjs", "--outfile=.preview/perfRun.cjs", "--log-level=warning"], { stdio: "inherit" });
const run = createRequire(import.meta.url)("../.preview/perfRun.cjs");
run.run(Number(process.argv[2] ?? 20), process.argv[3] ?? "", process.argv[4] === "detail");
