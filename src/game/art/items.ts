// Item icons: the ITEM_ART registry (item id -> 16x16 draw function) and the
// cached icon lookup. Presentation only.
import type { ItemId } from "../content/items";
import { makeSprite, makeCanvas, Sprite, Pen } from "../util";
import { IR, GD } from "./palette";
import { TOOL_TYPE_IDS, type ToolItemId, type ToolType } from "../content/tools";
import { cached } from "./common";

/** Draws one 16x16 item icon. */
export type ItemArt = (p: Pen) => void;

// ---------------------------------------------------------------- pixel maps
// Most icons are drawn as 16 rows of characters, each naming a colour. A dark outline is added round the shape, so a
// map only holds the thing itself and must stay inside columns and rows 1..14. "." is empty.

type Pal = Record<string, string>;

/** Stamps a pixel map with its outline. Characters listed in `glow` also light the emissive layer. */
function stamp(p: Pen, rows: readonly string[], pal: Pal, line: string, glow = "") {
  const solid = (x: number, y: number) => (rows[y]?.[x] ?? ".") !== ".";
  for (let y = 0; y < 16; y++)
    for (let x = 0; x < 16; x++) {
      const ch = rows[y]?.[x] ?? ".";
      if (ch !== ".") glow.includes(ch) ? p.gp(x, y, pal[ch]) : p.p(x, y, pal[ch]);
      else if (solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || solid(x, y + 1)) p.p(x, y, line);
    }
}

/** `stamp` for a smaller map placed anywhere, outline included (it may overlap what is already drawn). */
function stampAt(p: Pen, ox: number, oy: number, rows: readonly string[], pal: Pal, line: string) {
  const solid = (x: number, y: number) => (rows[y]?.[x] ?? ".") !== ".";
  const w = Math.max(...rows.map((r) => r.length));
  for (let y = -1; y <= rows.length; y++)
    for (let x = -1; x <= w; x++) {
      if (solid(x, y)) p.p(ox + x, oy + y, pal[rows[y][x]]);
      else if (solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || solid(x, y + 1)) p.p(ox + x, oy + y, line);
    }
}

const art = (rows: readonly string[], pal: Pal, line: string, glow = ""): ItemArt => (p) => stamp(p, rows, pal, line, glow);

/**
 * Shared ramps. Steel and brass are the iron arm's own colours, so made things match it.
 * Steel: d m l h (dark to light). Brass: b B Y. Wood: q w e. Stone: 1 2 3 4.
 */
const STEEL: Pal = { d: "#2b333f", m: "#485668", l: "#71869a", h: "#adc2d0" };
const BRASS: Pal = { b: "#6f4f20", B: "#b0833a", Y: "#ebc872" };
const TIMBER: Pal = { q: "#3d2817", w: "#6e4a2a", e: "#a0764a" };
const ROCK: Pal = { "1": "#2e2a33", "2": "#4b4552", "3": "#6a6372", "4": "#948c9e" };
const LINE = "#101217", WOOD_LINE = "#1a110b", ROCK_LINE = "#141016";

/**
 * The ruby ramp, shared by the High-Grade Ruby, the crown's main stone (the same
 * gem, still set) and the Ruby Golem Core carved from it.
 */
const RB = { o: "#2a0610", d: "#5c0d1f", m: "#8e1530", l: "#c0233f", h: "#e5566b", s: "#ffb0ba" };
const RUBY: Pal = { D: RB.d, M: RB.m, L: RB.l, H: RB.h, S: RB.s };

// ---------------------------------------------------------------- tools
// One head shape and one hafted shape per tool type. Grades change the metal and the fittings: plain iron is all
// steel, rust is pitted and chipped, tempered is bright with brass fittings. A rune set in a head is a lit gem.

type Grade = "iron" | "rust" | "fine";
const METAL: Record<Grade, Pal> = {
  iron: { ...STEEL, b: "#2b333f", B: "#485668", Y: "#8fa4b6", k: "#14181f" },
  rust: { d: "#43251a", m: "#6e3e26", l: "#945632", h: "#bd7a42", b: "#38201a", B: "#59341f", Y: "#8a5630", k: "#1c100c" },
  fine: { d: "#3a4a5e", m: "#617890", l: "#93b0c6", h: "#e4f2fa", ...BRASS, k: "#14181f" },
};

/** `rune`: where the set gem sits. `pits` / `chips`: rust damage (dark holes, and edge pixels eaten away). */
const HEADS: Record<ToolType, { rows: string[]; rune: [number, number]; pits: [number, number][]; chips: [number, number][] }> = {
  shovel: { rune: [7, 7], pits: [[5, 7], [9, 10], [7, 11]], chips: [[3, 8], [8, 14], [11, 5]], rows: [
    "................",
    "......hllm......",
    "......lkkd......",
    "......BYBb......",
    "...hhhlmmmddd...",
    "...hlllhlmmmd...",
    "...hllmhlmmmd...",
    "...hllmhlmmmd...",
    "...hllmhlmmmd...",
    "...hllmhlmmmd...",
    "...hlmmmmmmdd...",
    "....hlmmmmdd....",
    ".....hlmmdd.....",
    "......hmdd......",
    ".......hd.......",
    "................",
  ] },
  pickaxe: { rune: [7, 6], pits: [[4, 5], [12, 5], [8, 9]], chips: [[1, 10], [10, 3], [3, 7]], rows: [
    "................",
    "................",
    "................",
    ".....hhhhll.....",
    "...hhllllllmm...",
    "..hllmBYBbmmmd..",
    ".hlmd.BkkB.dmmd.",
    ".hld..lkkm..dmd.",
    ".hd...mmmd...dd.",
    ".h....BBbb....d.",
    "......lmmd......",
    "................",
    "................",
    "................",
    "................",
    "................",
  ] },
  axe: { rune: [4, 7], pits: [[3, 5], [5, 8], [12, 5]], chips: [[1, 8], [2, 12], [9, 6]], rows: [
    "................",
    "...h............",
    "..hhl...........",
    ".hhlm...........",
    ".hllmm...BYBb...",
    ".hlmmmm..hllmd..",
    ".hlmmmmmmhkkmd..",
    ".hlmmmmmmlkkmd..",
    ".hlmmmmmmlkkmd..",
    ".hlmmmm..lkkmd..",
    ".hllmm...lmmmd..",
    ".hhlm....BYBb...",
    "..hhl...........",
    "...h............",
    "................",
    "................",
  ] },
};

function drawHead(p: Pen, t: ToolType, grade: Grade, rune?: { m: string; l: string }) {
  const { rows, rune: [rx, ry], pits, chips } = HEADS[t];
  const grid = rows.map((r) => r.split(""));
  if (grade === "rust") {
    for (const [x, y] of chips) grid[y][x] = ".";
    for (const [x, y] of pits) { grid[y][x] = "k"; grid[y][x + 1] = "h"; }
  }
  stamp(p, grid.map((r) => r.join("")), METAL[grade], LINE);
  if (grade === "fine") p.p(rx - (t === "axe" ? 2 : 3), t === "pickaxe" ? ry - 2 : ry - 1, "#ffffff");
  if (rune) {
    // a brass bezel with the lit stone in it
    p.r(rx - 1, ry, 4, 2, BRASS.b); p.r(rx, ry - 1, 2, 4, BRASS.b);
    p.p(rx - 1, ry, BRASS.Y); p.p(rx, ry - 1, BRASS.Y);
    p.g(rx, ry, 2, 2, rune.m); p.gp(rx, ry, rune.l);
  }
}

/** Hafted tools lie on the diagonal: grip bottom left, working end up and to the right (the shovel's blade is low). */
const HAFTED: Record<ToolType, string[]> = {
  shovel: [
    "................",
    "..........eee...",
    ".........e...w..",
    ".........e...w..",
    ".........ew..w..",
    "..........ewwq..",
    ".........ewq....",
    "...hh...ewq.....",
    "..hllhBYwq......",
    ".hllmhmBb.......",
    ".hlmhmmmd.......",
    ".hlhmmmmd.......",
    ".hmmmmmd........",
    ".hmmmdd.........",
    "..dddd..........",
    "................",
  ],
  pickaxe: [
    "................",
    "....hhhhhl......",
    "..hhlllllllh....",
    "....ddmmmmmlh...",
    ".........BYmlh..",
    ".........eBBml..",
    "........ewqdmll.",
    ".......ewq..dml.",
    "......ewq...dml.",
    ".....ewq.....ml.",
    "....ewq......dm.",
    "...ewq........d.",
    "..BYq...........",
    ".bBB............",
    "..b.............",
    "................",
  ],
  axe: [
    "................",
    "......hl........",
    ".....hlmm..ew...",
    "....hlmmmmBYq...",
    "...hlmmmmmBBd...",
    "...hlmmmmewmmd..",
    "...hlmmdewq.dd..",
    "....hhdewq......",
    "......ewq.......",
    ".....ewq........",
    "....ewq.........",
    "...ewq..........",
    "..BYq...........",
    ".bBB............",
    "..b.............",
    "................",
  ],
};

function drawTool(p: Pen, t: ToolType, grade: "iron" | "fine") {
  // plain tools bind the haft with iron, tempered ones with brass
  stamp(p, HAFTED[t], { ...METAL[grade], ...TIMBER }, LINE);
  if (grade === "fine") { const [x, y] = t === "shovel" ? [2, 10] : t === "pickaxe" ? [6, 2] : [4, 4]; p.p(x, y, "#ffffff"); }
}

const RUNE_GEM = { swift: { m: "#2ac8a0", l: "#b0ffe8" }, glow: { m: "#c8d8ff", l: "#ffffff" } };

const TOOL_ART: Record<ToolItemId, ItemArt> = (() => {
  const out: Partial<Record<ToolItemId, ItemArt>> = {};
  for (const t of TOOL_TYPE_IDS) {
    out[`head_${t}`] = (p) => drawHead(p, t, "iron");
    out[`head_${t}_rusted`] = (p) => drawHead(p, t, "rust");
    out[`head_${t}_fine`] = (p) => drawHead(p, t, "fine");
    out[`head_${t}_swift`] = (p) => drawHead(p, t, "fine", RUNE_GEM.swift);
    out[`head_${t}_glow`] = (p) => drawHead(p, t, "fine", RUNE_GEM.glow);
    out[t] = (p) => drawTool(p, t, "iron");
    out[`${t}_fine`] = (p) => drawTool(p, t, "fine");
  }
  return out as Record<ToolItemId, ItemArt>;
})();

// ---------------------------------------------------------------- runes
// A rough standing stone with a pointed crown, its sigil (the one the golem wears) lit in the face.

const RUNESTONE = [
  "................",
  ".......43.......",
  "......4332......",
  ".....433332.....",
  "....43333322....",
  "....43222221....",
  "....32222221....",
  "...432222221....",
  "...3322222221...",
  "...3222222221...",
  "...3222222221...",
  "....322222221...",
  "....32222221....",
  "...3221111111...",
  "....1111111.....",
  "................",
];

/**
 * A golem core: a stone dome in an eight-sided iron collar with a bayonet lug each side and a socket pin, a mass-made
 * part. The collar is the same for every core; `gem` is the dome's flat base colour, and shading goes on top of it.
 */
function coreIcon(p: Pen, gem: string) {
  stamp(p, [
    "................",
    ".....hhhhll.....",
    "....hlllllmm....",
    "...hlmddddmmm...",
    "..hlmdddddddmm..",
    "..hlddddddddmd..",
    ".hllddddddddmmd.",
    ".hmmddddddddmdd.",
    ".llmddddddddmdd.",
    "..lmddddddddmd..",
    "..lmmddddddmdd..",
    "...mmmddddmdd...",
    "....mmmmdddd....",
    ".....dBYBbd.....",
    "......lmmd......",
    "................",
  ], { ...STEEL, B: BRASS.B, Y: BRASS.Y, b: BRASS.b, d: "#232a34" }, LINE);
  p.r(6, 4, 4, 8, gem); p.r(5, 5, 6, 6, gem); p.r(4, 6, 8, 4, gem);
}
/**
 * The stones the deep gives (content/geology.ts), as ramps: line, shade, body, lit, bright, shine. The rough gem and the
 * core cut from it are painted from the same one, so that they are plainly the same stone.
 */
const GEMS = {
  quartz: { o: "#2c3040", d: "#6c748c", m: "#a4acc0", l: "#d4dae8", h: "#f2f5fc", s: "#ffffff" },
  garnet: { o: "#260806", d: "#561009", m: "#8c2412", l: "#c43a18", h: "#ec7a50", s: "#ffd0b0" },
  amethyst: { o: "#1c0c2e", d: "#46207a", m: "#7434b8", l: "#a050f0", h: "#cc96ff", s: "#f2e0ff" },
  agate: { o: "#30180a", d: "#74401c", m: "#b46a2c", l: "#e09040", h: "#f4c488", s: "#fff0d4" },
  sapphire: { o: "#081236", d: "#122a7c", m: "#1c44c0", l: "#2c60ff", h: "#7ca4ff", s: "#dce8ff" },
  emerald: { o: "#04261a", d: "#0a5230", m: "#129048", l: "#20d068", h: "#7cf0a8", s: "#dcffe8" },
  diamond: { o: "#1c3c4c", d: "#4c94ac", m: "#7cc8dc", l: "#a8ecfc", h: "#dcfaff", s: "#ffffff" },
} as const;
type Gem = keyof typeof GEMS;
/** A core cut from one of them: the ruby core's collar and rune, the dome in the stone's own colours, lit from inside. */
const cutCore = (gem: Gem): ItemArt => (p) => {
  const g = GEMS[gem];
  coreIcon(p, g.m);
  p.r(6, 4, 3, 1, g.h); p.r(5, 5, 2, 1, g.h); p.r(4, 6, 1, 2, g.l); p.p(5, 6, g.s);
  p.r(11, 7, 1, 3, g.d); p.r(10, 10, 1, 1, g.d); p.r(7, 11, 3, 1, g.d);
  p.g(7, 6, 1, 5, g.h); p.g(8, 7, 1, 1, g.s); p.g(9, 8, 1, 1, g.s); p.g(8, 9, 1, 1, g.h);
  p.gp(5, 6, g.s);
};
const rough = (gem: Gem, rows: string[]) => { const g = GEMS[gem]; return art(rows, { ...ROCK, d: g.d, m: g.m, l: g.l, h: g.h, s: g.s }, g.o); };
/** The gems as they come out of the rock: crystals still on their bed, nodules broken open, and rare ones loose and whole. */
const ROUGH_GEMS: Record<Gem, ItemArt> = {
  // a stand of clear points on their bed
  quartz: rough("quartz", [
    "................",
    ".......s........",
    "......shl.......",
    "......shld......",
    "..s...shmd......",
    ".shl..shmd..s...",
    ".shmd.shmd.shl..",
    ".shmd.slmd.shmd.",
    "..hmd.hlmd.hmd..",
    "..hlmdhlmdhlmd..",
    "...lmdhlmdlmd...",
    "..44lmhlmdmd32..",
    ".4333llmmmd3221.",
    "..322332232211..",
    "................",
    "................",
  ]),
  // the same habit, violet, paling to its foot
  amethyst: rough("amethyst", [
    "................",
    "..........s.....",
    "....s....shl....",
    "...shl...shmd...",
    "...shmd..slmd...",
    "...slmd..hlmd...",
    "...hlmdd.hlmd.s.",
    ".s.hlmmd.hlmdshl",
    "shlhllmdhhlmdhmd",
    "hmdhhlmdhhlmdhmd",
    ".hmdhllmhhllmmd.",
    "..4hhhllhhhllm2.",
    ".433hh3hh33h3221",
    "..32232233222211",
    "................",
    "................",
  ]),
  // a nodule, broken across: bands round a hollow
  agate: rough("agate", [
    "................",
    "................",
    ".....44443......",
    "...444hhhh43....",
    "..44hhllllhh3...",
    ".44hllmmmmllh3..",
    ".4hhlmddddmlhh2.",
    ".4hlmdhsshdmlh2.",
    ".4hlmdhshhdmlh2.",
    ".3hhlmddddmlhh2.",
    ".33hllmmmmllh21.",
    "..32hhllllhh21..",
    "...322hhhh221...",
    ".....222211.....",
    "................",
    "................",
  ]),
  // round dark stones, still set in a broken piece of their rock
  garnet: rough("garnet", [
    "................",
    "................",
    ".......4443.....",
    ".....44hhl432...",
    "...443hslmd322..",
    "..4433hllmd3322.",
    "..433llmmd33222.",
    ".4hhl3ddd33hl21.",
    ".hsllm3333hslm1.",
    ".hllmmd33hllmd1.",
    ".llmmdd32llmdd..",
    ".3mddd3222ddd1..",
    "..33322222211...",
    "....2222111.....",
    "................",
    "................",
  ]),
  // a barrel of blue, stepped where it grew
  sapphire: rough("sapphire", [
    "................",
    "................",
    "......hhhl......",
    ".....hsshlm.....",
    "....hlllllmm....",
    "....slllllmd....",
    "...hhlllllmmd...",
    "...slllllmmmd...",
    "...sllllmmmdd...",
    "...hllllmmmdd...",
    "....llllmmdd....",
    "....lllmmmdd....",
    ".....mmmddd.....",
    "......mddd......",
    "................",
    "................",
  ]),
  // a six-sided column, snapped at the foot
  emerald: rough("emerald", [
    "................",
    ".......hhhhl....",
    "......hssshlm...",
    "......lhhhlmd...",
    ".....hslllmmd...",
    ".....hsllmmd....",
    "....hsllmmmd....",
    "....hsllmmd.....",
    "...hsllmmmd.....",
    "...hsllmmd......",
    "..hsllmmmd......",
    "..hlllmmd.......",
    "..4llmmd2.......",
    ".4334d3221......",
    "................",
    "................",
  ]),
  // eight faces, as it grew
  diamond: rough("diamond", [
    "................",
    ".......ss.......",
    "......shlm......",
    ".....sshlmm.....",
    "....sshhlmmm....",
    "...sshhhllmmm...",
    "..sshhhhlllmmm..",
    ".hhhhhhlllmmmmm.",
    ".ddllllmmmmddddd",
    "..ddlllmmmmddd..",
    "...ddllmmmddd...",
    "....ddlmmddd....",
    ".....ddmddd.....",
    "......dddd......",
    ".......dd.......",
    "................",
  ]),
};

// ---------------------------------------------------------------- what people wear
// In the colours they are worn in (folkArt.ts). Cloth: c d dark, C base, L light.

/** The watch's blue, its gold, its mail; a soldier's crimson, over the same; linen and homespun for everybody else. */
const WATCH: Pal = { n: "#22375c", c: "#2a4574", C: "#33548a", L: "#4f74ac", g: "#8a6a24", G: "#d2a844", Y: "#ffe890", s: "#5c646e", S: "#848c96", h: "#aab2ba" };
const THRONE: Pal = { ...WATCH, n: "#4c0e1a", c: "#68141e", C: "#8a1c24", L: "#b2443e" };
const HOMESPUN: Pal = { d: "#5a4530", c: "#7a6242", C: "#9a8058", L: "#bda277", v: "#e4d8b8", b: "#4e341e", B: "#c8a050" };
const BREECHES: Pal = { d: "#292422", c: "#383230", C: "#4c4642", L: "#665e58", b: "#2a1c12", w: "#4a3422", W: "#6a4c32", G: "#d2a844" };
const MARCHING: Pal = { ...BREECHES, d: "#201f26", c: "#302e36", C: "#3e3c44", L: "#5a5862", b: "#1c1410", w: "#33251d", W: "#4e3a2c" };
const TROUSERS: Pal = { d: "#38301f", c: "#4e4430", C: "#665a42", L: "#80735a", p: "#8a6a44", w: "#3a281a", W: "#5c4128", b: "#2e2014" };
const CLOTH_LINE = "#17121a";

const HELM = [
  "................",
  ".......rR.......",
  "......rRr.......",
  ".......mm.......",
  ".....hhlmmd.....",
  "....hhllmmmd....",
  "...hhlllmmmdd...",
  "...hlllllmmmd...",
  "...hllllmmmmd...",
  "..ddddddddddkk..",
  ".mmllmmmmmmddkk.",
  "...md..BY..dk...",
  "...md..B...dk...",
  "...m.......k....",
  "................",
  "................",
];
const TABARD = [
  "................",
  "....sS.....Ss...",
  "...sSCLn.nCCSs..",
  "..sSSCCLnCCCsSs.",
  ".sSShGCCLCCGhsSs",
  ".sShsGCCYCCGssSs",
  ".sSs.GCYGYCG.sSs",
  ".ss..GCCYCCG..ss",
  ".....GCCgCCG....",
  ".....bbbYbbb....",
  ".....GLCCCcG....",
  "....GLCCcCCcG...",
  "....GLCCcCCcG...",
  "....GCCCcCccG...",
  "....GGGGGGGgg...",
  "................",
];
const BREECHES_AND_BOOTS = [
  "................",
  "....wwwGGwww....",
  "....LCCCCCcc....",
  "....LCCCcCcd....",
  "....LCCddCcd....",
  "....LCc..Ccd....",
  "....LCc..Ccd....",
  "....LCc..Ccd....",
  "...WWWw..WWww...",
  "...Wwww..Wwww...",
  "...Wwwb..Wwwb...",
  "...Wwwb..Wwwb...",
  "..WWwwb.WWwwb...",
  ".WWwwwb.Wwwwb...",
  ".bbbbbb.bbbbb...",
  "................",
];
const SPEAR = [
  "................",
  "............hh..",
  "...........hlm..",
  "..........hlmd..",
  "..........lmd...",
  ".........rRd....",
  "........rRr.....",
  ".......ewr......",
  "......ew........",
  ".....ew.........",
  "....ew..........",
  "...ew...........",
  "..ew............",
  ".ew.............",
  ".w..............",
  "................",
];

const CLOTHES = {
  watch_helm: art(HELM, { ...STEEL, k: "#1d232c", r: "#a03830", R: "#dc5a46", B: BRASS.B, Y: BRASS.Y }, LINE),
  watch_tabard: art(TABARD.map((r) => r.slice(0, 15) + "."), { ...WATCH, b: "#5a3c22" }, CLOTH_LINE),
  watch_breeches: art(BREECHES_AND_BOOTS, BREECHES, CLOTH_LINE),
  watch_spear: art(SPEAR, { ...STEEL, ...TIMBER, h: "#e2e9f0", r: "#a03830", R: "#dc5a46" }, LINE),
  soldier_helm: art(HELM, { ...STEEL, k: "#1d232c", r: "#a03830", R: "#dc5a46", B: BRASS.B, Y: BRASS.Y }, LINE),
  soldier_surcoat: art(TABARD.map((r) => r.slice(0, 15) + "."), { ...THRONE, b: "#5a3c22" }, CLOTH_LINE),
  soldier_breeches: art(BREECHES_AND_BOOTS, MARCHING, CLOTH_LINE),
  soldier_spear: art(SPEAR, { ...STEEL, ...TIMBER, h: "#e2e9f0", r: "#a03830", R: "#dc5a46" }, LINE),
  goblin_club: art([
    "................",
    ".......l........",
    ".........wwe....",
    "........weeee...",
    ".......wweeewl..",
    "......lwweeew...",
    ".......wwweww...",
    ".......qwwww....",
    "......qww.wl....",
    ".....qww........",
    "....qww.........",
    "...qww..........",
    "..qww...........",
    ".qww............",
    ".qq.............",
    "................",
  ], { ...STEEL, ...TIMBER, l: "#b4bec8" }, WOOD_LINE),
  goblin_sling: art([
    "................",
    "...cc...........",
    "..c..c..........",
    "..c..c..........",
    "...c.c..........",
    "....cc..........",
    ".....cc.........",
    ".....c.c........",
    "......c.c.......",
    "......c..c......",
    ".......c..cbb...",
    "........cb343b..",
    ".........b334b..",
    "..........bbb...",
    "................",
    "................",
  ], { ...ROCK, c: "#c8b48a", b: "#6e4a2a" }, WOOD_LINE),
  goblin_rags: art([
    "................",
    "....hm...hm.....",
    "...hmm..hmmd....",
    "..hmmmmmmmmdd...",
    "..hmmmmpmmmdd...",
    "..hmssmmmmmd....",
    "...hsssmmpmd....",
    "...hmssmmmmd....",
    "...qqqqqqqqq....",
    "...hmmmmmssd....",
    "...hmpmmmssd....",
    "...hmmmmmmmd....",
    "...hm.mmm.md....",
    "...h...m...d....",
    "................",
    "................",
  ], { h: "#96754f", m: "#7a5a3c", d: "#553c28", p: "#4a3422", s: "#94805a", q: "#33241a" }, CLOTH_LINE),
  dented_pot: art([
    "................",
    "................",
    "................",
    ".....llllll.....",
    "....lhllmmmm....",
    "...lhllldmmmd...",
    "...lhlldddmmd...",
    "...llllldmmmd...",
    "...lllllmmmmd...",
    "...llllmmmmmd...",
    ".mmmmmmmmmmmmdd.",
    ".d.dddddddddd.d.",
    "................",
    "................",
    "................",
    "................",
  ], STEEL, LINE),
  lantern: art([
    "................",
    "......mmmm......",
    ".....m....m.....",
    ".....m....m.....",
    "......dmmd......",
    ".....mlhmmd.....",
    "....mlllmmmd....",
    "....dOFFFOkd....",
    "....mFHHFOmd....",
    "....lFHHHFmd....",
    "....lFHHHFmd....",
    "....mOFHFOmd....",
    "....dOFFOOkd....",
    "....mlllmmmd....",
    "...mmmmmmmddd...",
    "................",
  ], { ...STEEL, k: "#1d232c", O: "#ff8a30", F: "#ffc060", H: "#fff0b0" }, LINE, "OFH"),
  felt_hat: art([
    "................",
    "................",
    "................",
    "......LLCC......",
    ".....LLCCCc.....",
    "....LLCCCCcc....",
    "....LCCCCCcd....",
    "....LCCCCCcd....",
    "....bbbbBBbb....",
    "...LCCCCCCccd...",
    ".LLLCCCCCCCccdd.",
    ".cCCCCCCCCCCcdd.",
    "...ccccccccdd...",
    "................",
    "................",
    "................",
  ], { ...HOMESPUN, d: "#3e362e", c: "#544a40", C: "#6a5e54", L: "#867a6e" }, CLOTH_LINE),
  homespun_tunic: art([
    "................",
    "....LC...Cc.....",
    "...LCCvvvCCc....",
    "..LCCCCvCCCcc...",
    ".LCCCCCvCCCCcd..",
    ".LCcCCCCCCCdcd..",
    ".LCcCCCCCCcdcd..",
    ".vv.LCCCCCc.vv..",
    "....LCCCCCc.....",
    "....bbbBBbb.....",
    "....LCCcCCc.....",
    "...LCCCcCCcd....",
    "...LCCCcCCcd....",
    "...CCCCcCccd....",
    "................",
    "................",
  ], HOMESPUN, CLOTH_LINE),
  homespun_trousers: art([
    "................",
    "....bbbbbbbb....",
    "....LCCCCCcc....",
    "....LCCCcCcd....",
    "....LCCddCcd....",
    "....LCc..Ccd....",
    "....LCc..Ccd....",
    "....LCc..ppd....",
    "....LCc..ppd....",
    "....LCc..Ccd....",
    "....LCc..Ccd....",
    "....ccd..ccd....",
    "...WWww..Www....",
    "..WWwww.WWwww...",
    "..bbbbb.bbbbb...",
    "................",
  ], TROUSERS, CLOTH_LINE),
};

/** Item icon registry: item id -> draw function. Adding an item = adding an entry. */
export const ITEM_ART: Record<ItemId, ItemArt> = {
  ...CLOTHES,
  ...TOOL_ART,
  // Three broken lumps of dark rock, rust-red metal running through them with a bright fleck on each.
  iron_ore: art([
    "................",
    "................",
    "........443.....",
    ".......43rR32...",
    "......43rRr221..",
    "...443332r2221..",
    "..43333212Rr21..",
    "..4rR33212r221..",
    "..3Rrr2211111...",
    "..32r22144332...",
    ".4321214333R21..",
    ".32111332rRr21..",
    "......32Rr2221..",
    "......111111....",
    "................",
    "................",
  ], { ...ROCK, r: "#9a4e2a", R: "#e08c4c" }, ROCK_LINE),
  // Two cast bars with sloped sides, stacked crosswise, the upper one catching the light.
  iron_ingot: art([
    "................",
    "................",
    "................",
    ".....hhhhhhh....",
    "....hSlllllhm...",
    "...hlllllllhmd..",
    "...mmmmmmmmmmd..",
    "...dddddddddmd..",
    "..hhhhhhhhhhhd..",
    ".hSlllllllllhm..",
    ".hllllllllllhmd.",
    ".mmmmmmmmmmmmdd.",
    ".mmmmmmmmmmmmd..",
    ".dddddddddddd...",
    "................",
    "................",
  ], { ...STEEL, S: "#eef6fb" }, LINE),
  // A soft green glob with a bright shine and two bubbles in it, a drip beside it.
  slime_gel: art([
    "................",
    "................",
    "................",
    "......mmmm......",
    "....mmhhmmmm....",
    "...mhhlmmmmmm...",
    "...mhmmmmmlmm...",
    "..mmmmmmmmmmmm..",
    "..mmmmlmmmmmmd..",
    "..mmmmmmmmmmdd..",
    "..dmmmmmmmmddd..",
    "...dddmmddddd...",
    ".....dddddd..m..",
    ".............d..",
    "................",
    "................",
  ], { d: "#37823a", m: "#58b348", l: "#a8ea84", h: "#e4ffd8" }, "#16301a"),
  // A glowing cap on a pale stalk, a young one leaning at its foot.
  mushroom: art([
    "................",
    "................",
    ".....cccc.......",
    "...cchhlccc.....",
    "..cchwhlccccc...",
    "..chhhlcclccd...",
    ".ccclccccccddd..",
    ".dddddddddddde..",
    "..egsgsgsgsge...",
    ".....sqqu.......",
    ".....sqqu.ccc...",
    ".....sqqu.hlcc..",
    "....ssqqu.ddde..",
    "....sqqquu.su...",
    ".....uuuu..uu...",
    "................",
  ], { c: "#26aa94", h: "#8efce6", w: "#dcfff8", l: "#56d8c2", d: "#1c7466", e: "#12443c", g: "#5fe6cf", s: "#c3d6ca", q: "#9cbcb0", u: "#5f766c" }, "#0c2420"),
  // A mound of turned earth: clods, pebbles and a bit of pale root.
  dirt: art([
    "................",
    "................",
    "................",
    "................",
    ".......ee.......",
    "......eewwq.....",
    "....e.ewwwwq....",
    "...eewwq4wwwq...",
    "...ewwwwq3wwqq..",
    "..eww43wwwwtqq..",
    "..ewwq2wwqwwtq..",
    ".eewwwwwwwwqwqq.",
    ".ewtwwq43wwwwqq.",
    ".qqqqqqqqqqqqqq.",
    "................",
    "................",
  ], { e: "#8a6c48", w: "#64492f", q: "#42301f", t: "#b8a078", ...ROCK }, "#1a110b"),
  // A big brilliant-cut stone: a lit table, crown facets, a bright girdle and a pavilion narrowing to the culet.
  large_ruby: (p) => {
    stamp(p, [
      "................",
      "................",
      "....HHHHHHHL....",
      "...HSSHHHLLLM...",
      "..HSHHHHLLLMMM..",
      ".LHHDLLLLLLDMMD.",
      ".SSSHHHHHHHLLLM.",
      ".DLLMDLLLMDMMDD.",
      "..LLMMLHLMMMDD..",
      "...LMMHLLMMDD...",
      "....MMLLMMDD....",
      ".....MLMMDD.....",
      "......LMDD......",
      ".......MD.......",
      "................",
      "................",
    ], RUBY, RB.o);
    p.gp(4, 3, "#ffffff"); p.gp(5, 3, "#fff0f2");
  },
  // The same stone carved down to a rune-cut dome with a modest glow, in a golem core's collar. (The aether core is a
  // free crystal, all light.)
  ruby_core: (p) => {
    coreIcon(p, RB.m);
    // the dome's cut
    p.r(6, 4, 3, 1, RB.h); p.r(5, 5, 2, 1, RB.h); p.r(4, 6, 1, 2, RB.l); p.p(5, 6, RB.s);
    p.r(11, 7, 1, 3, RB.d); p.r(10, 10, 1, 1, RB.d); p.r(7, 11, 3, 1, RB.d);
    // the carved rune, lit from inside
    p.g(7, 6, 1, 5, "#ff5068"); p.g(8, 7, 1, 1, "#ff8090"); p.g(9, 8, 1, 1, "#ff8090"); p.g(8, 9, 1, 1, "#ff5068");
    p.gp(5, 6, "#ffd0d8");
  },
  quartz_core: cutCore("quartz"), garnet_core: cutCore("garnet"), amethyst_core: cutCore("amethyst"), agate_core: cutCore("agate"),
  sapphire_core: cutCore("sapphire"), emerald_core: cutCore("emerald"), diamond_core: cutCore("diamond"),
  ...ROUGH_GEMS,
  // Three shards of set mana, broken off together, their light still in them.
  mana_crystal: (p) => {
    stamp(p, [
      "................",
      "........s.......",
      ".......shl......",
      ".......shm......",
      "......shlmd.....",
      "..s...shlmd.....",
      ".shl..shlmd.s...",
      ".shm.shllmd.sl..",
      ".hlmdshllmdshmd.",
      "..hlmhhlmmdhlmd.",
      "..hlmdhlmddhmd..",
      "...lmdhlmdhlmd..",
      "...4lmlmmdlmd2..",
      "..43344dd33222..",
      "...3222222221...",
      "................",
    ], { ...ROCK, d: "#4a2d86", m: "#7a4cd0", l: "#a57cf0", h: "#cdb0ff", s: "#f4ecff" }, "#1c1036");
    p.g(8, 3, 1, 7, "#b48cff"); p.g(7, 5, 1, 4, "#8d5fe0"); p.gp(8, 2, "#f4ecff"); p.g(2, 7, 1, 3, "#8d5fe0"); p.g(12, 8, 1, 3, "#8d5fe0"); p.gp(2, 6, "#e0ccff"); p.gp(12, 7, "#e0ccff");
  },
  // A slim carving chisel on the diagonal: turned wooden grip, brass ferrules, a bevelled blade with one lit nick.
  chisel: (p) => {
    stamp(p, [
      "................",
      ".............h..",
      "............hhm.",
      "...........hhmd.",
      "..........hlmd..",
      ".........hlmd...",
      "........hlmd....",
      ".......Ylmd.....",
      "......YBBd......",
      ".....eBbb.......",
      "....eewq........",
      "...eewwq........",
      "..eewwq.........",
      "..YBwq..........",
      "...bb...........",
      "................",
    ], { ...STEEL, ...BRASS, ...TIMBER }, LINE);
    p.gp(12, 3, "#9ff4ff"); p.p(14, 2, "#e4f2fa");
  },
  // The iron arm as the golem wears it (golem.ts): the brass-rimmed shoulder cap, a strut, the elbow joint, the gauntlet.
  arm: (p) => {
    const C: Record<string, string> = { O: "#101217", D: "#2b333f", M: "#485668", L: "#71869a", H: "#adc2d0", b: "#6f4f20", B: "#b0833a", Y: "#ebc872" };
    ["....OOOOOO......", "..OOHHHLLMOO....", ".OHHLLLLMMMDO...", ".OHLLYBMMMDDO...", ".OBBBBBBBbbbO...", "..OOOLMDOOOO....",
      "....OLMDO.......", "....OYYBOO......", "....OBBbbMO.....", ".....OHLMMDO....", ".....OHLMMDO....", "....OBBBBbbbO...",
      "....OHHLLMMDO...", "....OHYLYMYDO...", "....OLMMMMDDO...", ".....OOOOOOO....",
    ].forEach((row, y) => { for (let x = 0; x < row.length; x++) if (row[x] !== ".") p.p(x + 1, y, C[row[x]]); });
  },
  // An old iron key: a trefoil bow, a collared shank and a two-toothed bit, rust creeping over it.
  key: art([
    "................",
    "....hhl.........",
    "...hl.lm........",
    "..hhm.mml.......",
    ".hl.mrm.lm......",
    ".hm..m..mm......",
    "..lmmrmmm.......",
    "...mm.mllh......",
    ".......mrlh.....",
    "........mllh....",
    ".........mrlh...",
    "..........mllhl.",
    ".........hlmrlm.",
    "........hlm.mm..",
    ".........m......",
    "................",
  ], { h: "#d0a86a", l: "#a07a44", m: "#6c4e2c", r: "#8e4426" }, "#1e1208"),
  // The aether core: a free crystal, all light. A tall faceted diamond, tip to tip, lit from the top left: four
  // quadrant facets (a bright upper left, a deep lower right), a luminous rim, a girdle through the middle and a
  // glint near the top. No base or stand; every pixel glows.
  core: (p) => {
    const HALF = [1, 2, 3, 3, 4, 5, 6, 6, 5, 4, 3, 3, 2, 1]; // half-width per row, rows 1..14
    const FACET = {
      ul: { fill: "#8aeeff", mid: "#6adcfa", rim: "#e4ffff" },
      ur: { fill: "#3cb4f0", mid: "#4cc4f6", rim: "#8ae4ff" },
      ll: { fill: "#2a8ee0", mid: "#36a2ea", rim: "#5cc0f4" },
      lr: { fill: "#1a62b4", mid: "#2276c8", rim: "#3a94dc" },
    };
    HALF.forEach((n, i) => {
      const y = 1 + i, upper = i < 7;
      for (let d = 0; d < n; d++) {
        for (const left of [true, false]) {
          const x = left ? 7 - d : 8 + d;
          const f = FACET[`${upper ? "u" : "l"}${left ? "l" : "r"}` as keyof typeof FACET];
          const rim = d === n - 1, centre = d === 0, girdle = i === 6 || i === 7;
          // the rim is the brightest ring; one step in is the body of the facet; the centre line and a diagonal catch light
          let c = rim ? f.rim : f.fill;
          if (!rim && (centre || d === n - 2 || (upper ? (n - 1 - d) === 2 : false))) c = f.mid;
          if (girdle && !rim) c = upper ? f.rim : f.mid;
          p.g(x, y, 1, 1, c);
        }
      }
    });
    p.g(7, 8, 2, 1, "#ffffff"); // the heart where the facets meet
    p.g(6, 3, 1, 2, "#ffffff"); p.gp(5, 5, "#e8ffff"); p.gp(9, 11, "#a8e8ff");
  },
  // The plan of the circle: a blueprint held open between its two rolled ends, the ring and its four seats drawn on it.
  schematic: art([
    "................",
    "................",
    ".HPp........HPp.",
    ".HPpBBBBBBBBHPp.",
    ".HPpbbbwwbbbHPp.",
    ".HPpbbwwwwbbHPp.",
    ".HPpbwbbbbwbHPp.",
    ".HPpwwbccbwwHPp.",
    ".HPpwwbccbwwHPp.",
    ".HPpbwbbbbwbHPp.",
    ".HPpbbwwwwbbHPp.",
    ".HPpbbbwwbbbHPp.",
    ".HPpnnnnnnnnHPp.",
    ".HPp........HPp.",
    "................",
    "................",
  ], { H: "#f0e6cc", P: "#cdbd98", p: "#8e7c5a", B: "#4c70ac", b: "#2c4c84", n: "#1a3260", w: "#b8d0f4", c: "#7ee8ff" }, "#0e1424"),
  // The broken crown: its main stone is the High-Grade Ruby (same ramp, still set), a small sapphire beside it,
  // an empty setting, one point snapped short and a crack through the band.
  crown: (p) => {
    stamp(p, [
      "................",
      "................",
      ".......Y........",
      "......YYb.......",
      ".......g........",
      "..Y...Ygb.......",
      ".YYb..Ygb.......",
      "..gb.YggBb....b.",
      "..Ygbbgggbbb.Bg.",
      "..Yggbbgbbbgggb.",
      "..YYYYYYYYYYYYg.",
      "..gggggggggggBg.",
      "..ggggggggggggb.",
      "..bBBBBBBBBBBbb.",
      "...bbbbbbbbbbb..",
      "................",
    ], { Y: "#f4d878", g: "#c49a3c", B: "#8a6624", b: "#5e4416" }, "#241804");
    p.r(6, 10, 4, 4, RB.o); p.r(7, 10, 2, 3, RB.l); p.p(7, 10, RB.s); p.p(8, 12, RB.d);
    p.r(3, 11, 2, 2, "#2442a8"); p.p(3, 11, "#8ab0ff");
    p.r(11, 11, 2, 2, "#2a1c06"); p.p(12, 12, "#8a6624");
    p.line(11, 8, 10, 10, "#241804"); p.line(10, 10, 11, 14, "#241804");
    p.gp(7, 10, "#ffd8de");
  },
  goblet: (p) => {
    p.o(4, 2, 8, 6, IR.l, "#2a2e34"); p.r(5, 3, 2, 3, IR.h);
    p.r(7, 8, 2, 4, IR.m); p.o(4, 12, 8, 3, IR.l, "#2a2e34");
  },
  coin: (p) => {
    p.o(5, 7, 7, 7, GD.m, "#3a2a08"); p.r(6, 8, 2, 2, GD.l); p.r(8, 10, 2, 2, GD.d);
  },
  // A woodpile seen end on: three round logs, bark round each sawn face and its growth rings.
  wood: (p) => {
    for (const [x, y] of [[1, 8], [8, 8], [4, 2]] as [number, number][])
      stampAt(p, x, y, [
        "..ee...",
        ".eEEEw.",
        "eEErEEw",
        "eErErEq",
        "wEErEEq",
        ".wEEEq.",
        "..qqq..",
      ], { ...TIMBER, E: "#d2a468", r: "#8a5e36" }, WOOD_LINE);
  },
  // A rough boulder broken into flat faces, with a smaller chip beside it.
  stone: art([
    "................",
    "................",
    "......44443.....",
    "....444443332...",
    "...44443333322..",
    "...4433332222...",
    "..443333122221..",
    "..433332212221..",
    ".4433322221211..",
    ".4333222221111..",
    ".33322212443....",
    ".3222211443321..",
    ".2221111332221..",
    "..1111..221111..",
    "................",
    "................",
  ], ROCK, ROCK_LINE),
  // A stack of sawn boards, tops and end grain showing, the grain running along them.
  planks: (p) => {
    for (const [x, y] of [[1, 10], [2, 6], [1, 2]] as [number, number][]) {
      p.r(x, y, 13, 5, WOOD_LINE);
      p.r(x + 1, y + 1, 11, 1, "#e0bc84"); p.r(x + 1, y + 2, 11, 2, "#b08652"); // top edge, face
      p.r(x + 3, y + 2, 4, 1, "#8a6238"); p.r(x + 6, y + 3, 4, 1, "#946c40"); p.p(x + 2, y + 3, "#5b3d24");
      p.r(x + 10, y + 1, 2, 3, "#8a6238"); p.p(x + 10, y + 2, "#c89a60"); p.p(x + 11, y + 1, "#a87c4a"); // sawn end
    }
  },
  // Three dressed blocks, two with one set across them: lit top, front and shaded side, with chisel dressing.
  cut_stone: (p) => {
    for (const [x, y] of [[1, 9], [8, 9], [4, 3]] as [number, number][])
      stampAt(p, x, y, [
        "..44444",
        ".444442",
        "3333322",
        "3233322",
        "3333322",
        "222221.",
      ], ROCK, ROCK_LINE);
  },
  // Runes: a pointed standing stone with a glowing sigil.
  rune_swift: (p) => {
    stamp(p, RUNESTONE, ROCK, ROCK_LINE);
    for (const x of [5, 8]) {
      p.g(x, 6, 1, 1, "#5cf0c8"); p.g(x + 1, 7, 1, 1, "#5cf0c8"); p.g(x + 2, 8, 1, 1, "#c8fff0"); p.g(x + 1, 9, 1, 1, "#5cf0c8"); p.g(x, 10, 1, 1, "#5cf0c8");
    }
    p.g(5, 12, 5, 1, "#1e7a64");
  },
  rune_glow: (p) => {
    stamp(p, RUNESTONE, ROCK, ROCK_LINE);
    p.g(7, 5, 2, 7, "#c8d8ff"); p.g(5, 8, 6, 1, "#c8d8ff"); p.g(6, 7, 4, 3, "#fff8d8"); p.g(7, 7, 2, 3, "#ffffff");
    for (const [x, y] of [[5, 6], [10, 6], [5, 10], [10, 10]]) p.g(x, y, 1, 1, "#8a9ad0");
  },
  // A woven back basket: a bent-wood handle, a thick rim, over-and-under weave and two leather straps with buckles.
  basket: (p) => {
    stamp(p, [
      "................",
      ".....eeeeww.....",
      "....ew....ww....",
      "...ew......wq...",
      "...ew......wq...",
      ".eeeeeeeeeeeeww.",
      ".wwqwwqwwqwwqqq.",
      "..eewqeewqeewq..",
      "..wqeewqeewqeq..",
      "..eewqeewqeewq..",
      "..wqeewqeewqeq..",
      "...ewqeewqeeq...",
      "...qeewqeewqq...",
      "....qqqqqqqq....",
      "................",
      "................",
    ], { e: "#cda466", w: "#a07a42", q: "#6a4a26" }, WOOD_LINE);
    for (const x of [4, 10]) {
      p.r(x, 6, 2, 8, "#5a2c1c"); p.r(x, 6, 1, 8, "#86462a");
      p.r(x, 9, 2, 2, BRASS.B); p.p(x, 9, BRASS.Y);
    }
  },
};

export function itemIcon(id: ItemId): Sprite {
  return cached("item" + id, () => makeSprite(16, 16, 8, 15, 3, (p) => ITEM_ART[id](p)));
}

// ---------------------------------------------------------------- dropped items
// An item lying on the ground is drawn smaller than its 16x16 icon (the icon is sized for a pack slot; on the ground it
// stood taller than the things that drop it, a slime's gel was bigger than the slime). Every item shrinks by the same
// factor, the pixels with it, from the one icon, so there is no second set of art to keep in step.

/** Side of a dropped item's sprite, in px (its icon is 16). */
export const LOOSE_SIZE = 12;

/** Less of a destination pixel than this is covered by the icon and it is left clear (so thin parts do not turn to dust). */
const SHRINK_COVER = 0.5;

/**
 * `s` resampled to `w` x `h`, its anchor kept at the same fraction of its size (so what stood on the ground still does).
 * Each new pixel is the average of the old pixels under it, weighted by how much of each it covers and by their
 * opacity, so an outline that was one pixel wide stays a darkened edge and not a hole; it is drawn if at least
 * `SHRINK_COVER` of it lay on the icon. Both layers go through the same weights, so the glow stays on the pixels it was on.
 */
export function shrinkSprite(s: Sprite, w: number, h: number = w): Sprite {
  const read = (c: HTMLCanvasElement) => c.getContext("2d", { willReadFrequently: true })!.getImageData(0, 0, s.w, s.h).data;
  const A = read(s.a), E = read(s.e);
  const out = [makeCanvas(w, h), makeCanvas(w, h)];
  const oa = out[0].ctx.createImageData(w, h), oe = out[1].ctx.createImageData(w, h);
  const kx = s.w / w, ky = s.h / h;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const x0 = x * kx, x1 = x0 + kx, y0 = y * ky, y1 = y0 + ky;
      let tot = 0, cov = 0;
      const a = [0, 0, 0], e = [0, 0, 0];
      for (let j = Math.floor(y0); j < Math.min(s.h, Math.ceil(y1)); j++)
        for (let i = Math.floor(x0); i < Math.min(s.w, Math.ceil(x1)); i++) {
          const wt = (Math.min(x1, i + 1) - Math.max(x0, i)) * (Math.min(y1, j + 1) - Math.max(y0, j)), o = (j * s.w + i) * 4, al = A[o + 3] / 255;
          tot += wt;
          if (al <= 0) continue;
          cov += wt * al;
          for (let c = 0; c < 3; c++) { a[c] += wt * al * A[o + c]; e[c] += wt * al * E[o + c]; }
        }
      if (cov / tot < SHRINK_COVER) continue;
      const o = (y * w + x) * 4;
      for (let c = 0; c < 3; c++) { oa.data[o + c] = Math.round(a[c] / cov); oe.data[o + c] = Math.round(e[c] / cov); }
      oa.data[o + 3] = oe.data[o + 3] = 255;
    }
  out[0].ctx.putImageData(oa, 0, 0);
  out[1].ctx.putImageData(oe, 0, 0);
  return { a: out[0].c, e: out[1].c, w, h, ax: Math.round((s.ax * w) / s.w), ay: Math.round((s.ay * h) / s.h) };
}

/** An item as it lies on the ground. */
export function looseIcon(id: ItemId): Sprite {
  return cached("loose" + id, () => shrinkSprite(itemIcon(id), LOOSE_SIZE));
}
