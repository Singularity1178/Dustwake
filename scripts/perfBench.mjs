// Developer tool: times the world render at the largest view under each graphics preset (tests/support/perfSnapshot.ts).
//   node scripts/perfBench.mjs [frames] [only]
import { buildSync } from "esbuild";
import { createRequire } from "node:module";
buildSync({ entryPoints: ["tests/support/perfSnapshot.ts"], bundle: true, platform: "node", format: "cjs", outfile: ".preview/perfRun.cjs", logLevel: "warning" });
const run = createRequire(import.meta.url)("../.preview/perfRun.cjs");
run.run(Number(process.argv[2] ?? 20), process.argv[3] ?? "", process.argv[4] === "detail");
