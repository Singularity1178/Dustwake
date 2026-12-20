// Developer tool: worker golem sprite sheets, or `node scripts/preview.mjs guardian` for the Treasury Guardian.
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
const body = process.argv[2] === "guardian" ? "guardian" : "worker";
execFileSync("node_modules/.bin/esbuild", [`tests/support/${body}PreviewSheets.ts`, "--bundle", "--platform=node", "--format=cjs", "--outfile=.preview/run.cjs", "--log-level=warning"], { stdio: "inherit" });
const run = createRequire(import.meta.url)("../.preview/run.cjs");
run.sheets(".preview");
