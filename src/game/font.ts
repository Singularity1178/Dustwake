// The capital font: 3x5, fixed width, uppercase only. It is the world's own
// voice and lettering: dialogue, the golem's monologue, speech bubbles and signs
// on the world's pixel grid, the drafted schematic, the title. Interface text
// (the HUD, menus, the pack, orders, key hints) is not drawn with this: it goes
// through ui/text.ts in the mixed-case v2 face (ui/font2.ts). ui/text.ts falls
// back to this font where there is no hi-res layer to draw on.
const G: Record<string, string> = {
  A: "010101111101101", B: "110101110101110", C: "011100100100011", D: "110101101101110",
  E: "111100110100111", F: "111100110100100", G: "011100101101011", H: "101101111101101",
  I: "111010010010111", J: "001001001101010", K: "101101110101101", L: "100100100100111",
  M: "101111111101101", N: "110101101101101", O: "010101101101010", P: "110101110100100",
  Q: "010101101110011", R: "110101110101101", S: "011100010001110", T: "111010010010010",
  U: "101101101101111", V: "101101101101010", W: "101101111111101", X: "101101010101101",
  Y: "101101010010010", Z: "111001010100111",
  "0": "111101101101111", "1": "010110010010111", "2": "110001010100111", "3": "110001010001110",
  "4": "101101111001001", "5": "111100110001110", "6": "011100111101111", "7": "111001010010010",
  "8": "111101111101111", "9": "111101111001110",
  ".": "000000000000010", ",": "000000000010100", ":": "000010000010000", "-": "000000111000000",
  "/": "001001010100100", "'": "010010000000000", "(": "010100100100010", ")": "010001001001010",
  "+": "000010111010000", "=": "000111000111000", "?": "110001010000010", "!": "010010010000010",
  ">": "100010001010100", "<": "001010100010001", "#": "101111101111101", " ": "000000000000000",
  "^": "010101000000000", "*": "000101010101000",
};

/** Characters the bitmap font can draw (uppercase only). Anything else renders as "?". */
export const FONT_GLYPHS: ReadonlySet<string> = new Set(Object.keys(G));

/** Is cell (`col`, `row`) of a character's 3 x 5 grid inked? (For lettering drawn some other way than `drawText`'s.) */
export const glyphCell = (ch: string, col: number, row: number) => (G[ch] ?? G["?"])[row * 3 + col] === "1";

export function textWidth(s: string, scale = 1) {
  return s.length * 4 * scale - scale;
}

export function drawText(
  ctx: CanvasRenderingContext2D,
  s: string,
  x: number,
  y: number,
  color: string,
  scale = 1,
  align: "left" | "center" | "right" = "left"
) {
  s = s.toUpperCase();
  let sx = Math.round(x);
  if (align === "center") sx = Math.round(x - textWidth(s, scale) / 2);
  else if (align === "right") sx = Math.round(x - textWidth(s, scale));
  ctx.fillStyle = color;
  for (let i = 0; i < s.length; i++) {
    const g = G[s[i]] ?? G["?"];
    for (let j = 0; j < 15; j++) {
      if (g[j] === "1") ctx.fillRect(sx + (j % 3) * scale, Math.round(y) + Math.floor(j / 3) * scale, scale, scale);
    }
    sx += 4 * scale;
  }
}

/** Text with 1px dark shadow */
export function drawTextS(
  ctx: CanvasRenderingContext2D,
  s: string,
  x: number,
  y: number,
  color: string,
  scale = 1,
  align: "left" | "center" | "right" = "left",
  shadow = "#000"
) {
  drawText(ctx, s, x + scale, y + scale, shadow, scale, align);
  drawText(ctx, s, x, y, color, scale, align);
}
