// Headless simulation tests: compile tests (and the DOM-free modules they
// import) to CommonJS with the project's TypeScript, then run them with Node's
// built-in test runner. No browser, canvas or extra dependencies.
//
//   npm test                    every group, without the slow tests
//   npm test -- ui folk         only those groups (scripts/test-groups.mjs)
//   npm test -- watch           only tests/watch.test.ts
//   npm run test:all            everything, slow tests too
//   npm run test:all -- folk    a group or file with its slow tests
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import { ALONE, GROUPS } from "./test-groups.mjs";

const args = process.argv.slice(2);
const all = args.includes("--all");
const picked = args.filter((a) => a !== "--all");

const have = readdirSync("tests").filter((f) => f.endsWith(".test.ts")).map((f) => f.slice(0, -".test.ts".length));
const listed = Object.values(GROUPS).flat();
const wrong = [
  ...have.filter((n) => !listed.includes(n)).map((n) => `tests/${n}.test.ts is in no group`),
  ...listed.filter((n) => !have.includes(n)).map((n) => `"${n}" is listed but tests/${n}.test.ts does not exist`),
  ...listed.filter((n, i) => listed.indexOf(n) !== i).map((n) => `"${n}" is listed twice`),
];
if (wrong.length) fail(`scripts/test-groups.mjs is out of date:\n  ${wrong.join("\n  ")}`);

const names = new Set();
for (const p of picked) {
  if (Object.hasOwn(GROUPS, p)) GROUPS[p].forEach((n) => names.add(n));
  else if (have.includes(p)) names.add(p);
  else fail(`"${p}" is neither a group (${Object.keys(GROUPS).join(", ")}) nor a test file name`);
}
const run = picked.length ? [...names] : have;

// Incremental (tsconfig.test.json): .test-out is kept between runs, so only what changed is recompiled.
const require = createRequire(import.meta.url);
execFileSync(process.execPath, [require.resolve("typescript/bin/tsc"), "-p", "tsconfig.test.json"], { stdio: "inherit" });
mkdirSync(".test-out", { recursive: true });
writeFileSync(".test-out/package.json", '{"type":"commonjs"}');

/** Run these test files, `jobs` at a time; true if all passed. */
function runFiles(list, jobs) {
  if (!list.length) return true;
  const files = list.map((n) => join(".test-out/tests", `${n}.test.js`));
  const env = { ...process.env, TEST_SLOW: all ? "1" : "" };
  // Without the slow tests, also name any test that ran long (the first reporter is the one Node would have used).
  const report = all ? [] : [
    `--test-reporter=${process.stdout.isTTY ? "spec" : "tap"}`, "--test-reporter-destination=stdout",
    "--test-reporter=./scripts/slow-report.mjs", "--test-reporter-destination=stderr",
  ];
  return spawnSync(process.execPath, ["--test", `--test-concurrency=${jobs}`, ...report, ...files], { stdio: "inherit", env }).status === 0;
}

// Node alone leaves one core idle (on two cores that means one file at a time).
const together = runFiles(run.filter((n) => !ALONE.includes(n)), availableParallelism());
const alone = runFiles(run.filter((n) => ALONE.includes(n)), 1);
if (!all) console.log("\nSlow tests were skipped. `npm run test:all` runs them too.");
process.exit(together && alone ? 0 : 1);

function fail(message) {
  console.error(message);
  process.exit(1);
}
