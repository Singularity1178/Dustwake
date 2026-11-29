// Developer tool: compares the GPU lighting pass with the CPU engine in a real (headless) browser, frame for frame,
// and times both (src/game/view/gpu/gpuCheck.ts; docs/view/gpu-lighting.md).
//
//   npm run build
//   node scripts/gpuCheck.mjs [scenes] [presets] [--images] [--frames=N] [--zoom=Z]
//
//   node scripts/gpuCheck.mjs                      every scene under every preset
//   node scripts/gpuCheck.mjs night epic --images  Westwake at night on Epic, with .preview/gpu/*.png written
//
// It needs a Chromium and playwright-core, neither of which the game depends on:
//   npm install --no-save playwright-core && npx playwright-core install chromium-headless-shell
// or point CHROME_PATH at a Chrome / Chromium you already have. On a machine with no graphics driver (CI, a
// container) the browser's WebGL is software-rendered: the pictures are compared just the same, but the timings then
// say nothing about a real graphics card.
//
// Exits non-zero if the GPU pass did not run, or a frame differs from the CPU engine's by more than the two engines'
// rounding can explain (see LIMITS).
import { mkdirSync, writeFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

/** At least this share of pixels (%) within 2 levels, and within 8 (one dithered band off, where the light sits on a band's edge). */
const LIMITS = { within2: 99, within8: 99.9 };

const args = process.argv.slice(2), flags = args.filter((a) => a.startsWith("--")), words = args.filter((a) => !a.startsWith("--"));
const flag = (name, def) => { const f = flags.find((x) => x.startsWith(`--${name}=`)); return f ? Number(f.split("=")[1]) : def; };
const images = flags.includes("--images");
const opts = { scenes: words[0] ?? "", presets: words[1] ?? "", frames: flag("frames", 20), zoom: flag("zoom", 2), images };

const html = resolve("dist/index.html");
if (!existsSync(html)) { console.error("dist/index.html is missing: run `npm run build` first."); process.exit(2); }

let chromium;
try { ({ chromium } = await import("playwright-core")); } catch {
  console.error("playwright-core is not installed. This is an optional developer tool:\n  npm install --no-save playwright-core && npx playwright-core install chromium-headless-shell");
  process.exit(2);
}

const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.CHROME_PATH || undefined,
  args: ["--no-sandbox", "--ignore-gpu-blocklist", "--enable-webgl", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});
let failed = false;
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const said = [];
  page.on("console", (m) => { if (m.type() === "warning" || m.type() === "error") said.push(m.text()); });
  page.on("pageerror", (e) => said.push(String(e)));
  await page.goto(pathToFileURL(html).href + "?debug");
  await page.waitForFunction(() => !!window.dustwake, null, { timeout: 30000 });
  const rows = await page.evaluate((o) => window.dustwake.gpuCheck(o), opts);
  const info = await page.evaluate(() => window.dustwake.gpu());
  console.log(`WebGL: ${info.gpu ? `${info.gpu.renderer} (${info.gpu.float}${info.gpu.software ? ", software-rendered" : ""})` : "none"}`);
  console.log("scene          preset    view      engine  same%    <=2%     <=8%     max  mean    cpu ms   gpu ms");
  for (const r of rows) {
    const ok = r.backend === "gpu" && r.steady && r.within2 >= LIMITS.within2 && r.within8 >= LIMITS.within8;
    if (!ok) failed = true;
    console.log(`${r.scene.padEnd(14)} ${r.preset.padEnd(9)} ${`${r.w}x${r.h}`.padEnd(9)} ${r.backend.padEnd(7)} ${r.same.toFixed(3).padStart(7)}  ${r.within2.toFixed(3).padStart(7)}  ${r.within8.toFixed(3).padStart(7)}  ${String(r.max).padStart(3)}  ${r.mean.toFixed(4)}  ${r.cpuMs.toFixed(2).padStart(6)}   ${r.gpuMs.toFixed(2).padStart(6)}  ${ok ? "ok" : r.backend !== "gpu" ? "GPU PASS DID NOT RUN" : !r.steady ? "SCENE NOT STEADY" : "DIFFERS"}`);
    if (r.png) {
      mkdirSync(".preview/gpu", { recursive: true });
      for (const k of ["cpu", "gpu", "diff"]) writeFileSync(`.preview/gpu/${r.scene}_${r.preset}_${k}.png`, Buffer.from(r.png[k].split(",")[1], "base64"));
    }
  }
  if (!rows.length) { console.error("no scene matched"); failed = true; }
  if (images) console.log("frames written to .preview/gpu/");
  for (const s of said) console.log(`  [page] ${s.slice(0, 1600)}`);
} finally {
  await browser.close();
}
process.exit(failed ? 1 : 0);
