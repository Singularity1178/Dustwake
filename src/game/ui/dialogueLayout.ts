// Dialogue window geometry and page layout. Scripts (content/dialogue.ts) author
// each page as a plain paragraph; here it is word-wrapped to the window's real
// text width and split into as many screens as its line capacity needs.
// Pure (no DOM): the dialogue screen draws from it and the tests lint against it.
import type { BeatId, DialoguePage } from "../content/dialogue";
import { BASE_W, BASE_H } from "../view/zoom";
import { wrapText, paginate } from "./textWrap";

/** Font metrics: 3 px glyphs on a 4 px advance, 5 px tall; drawTextS adds a 1 px shadow right and down. */
const ADVANCE = 4, GLYPH_H = 5, SHADOW = 1;

/**
 * The window, in fixed-layer pixels (offsets are from its top left). It stands on its foot: with more answers than there
 * is room for under the text it grows upward (`windowH`), and everything but the answers goes up with its top edge.
 */
export const DIALOGUE_BOX = {
  x: 10, w: BASE_W - 20, h: 58, y: BASE_H - 58 - 6, foot: BASE_H - 6,
  /** The speaker's portrait in its frame, standing a little out of the top of the window. */
  portrait: { x: 8, y: -8, w: 48, h: 60, rim: 3 },
  /** The plate with their name, coming out from behind the portrait, over the top edge. */
  plate: { x: 50, y: -6, h: 12 },
  /** What is said: where the lines start, how wide they may be, the first line's top and the line pitch. */
  textX: 64, textW: 226, textY: 12, lineH: 10,
  /** The bottom row, for the last (usually the only) answer or the "E Next" hint: its top, and the pitch of the answers. */
  answerY: 43, answerH: 10,
} as const;
const B = DIALOGUE_BOX;

/** Characters per line: n characters with their shadow take n * 4 px of the text width. */
export const DIALOGUE_COLS = Math.floor(B.textW / ADVANCE);
/** Lines per screen: the last line (glyph + shadow) must end clear of the rule over the bottom row. */
export const DIALOGUE_LINES = Math.floor((B.answerY - 3 - (GLYPH_H + SHADOW) - B.textY) / B.lineH) + 1;

/** Answers in view at once; a longer list scrolls. */
export const OPTIONS_SHOWN = 5;
/** An answer's text starts this far in (the mark, and its number when there is a choice), and is one line of so many characters. */
export const OPTION_X = { one: 9, many: 20 } as const;
export const OPTION_COLS = Math.floor((B.textW - OPTION_X.many - 12) / ADVANCE);

/** How tall the window has to be for `lines` of text over `options` answers. */
export function windowH(lines: number, options: number): number {
  const rows = Math.max(1, Math.min(OPTIONS_SHOWN, options));
  return Math.max(B.h, B.textY + lines * B.lineH + 1 + rows * B.answerH + (B.h - B.answerY - B.answerH));
}
/** The top of answer `row` of the `rows` in view, in a window `h` tall. They stand on the bottom row. */
export const answerTop = (h: number, row: number, rows: number) => h - (B.h - B.answerY) - (rows - 1 - row) * B.answerH;

/** One screen of the window: wrapped lines plus what the authored page it came from does. */
export interface DialogueScreenPage {
  lines: string[];
  speaker?: string;
  gesture?: DialoguePage["gesture"];
  /** Only on the first screen of an authored page: fires when it shows. */
  beat?: BeatId;
  /** Only on the last screen of an authored page: fires when it is dismissed. */
  then?: BeatId;
  /** The last screen of its authored page: the answers are given here, and it leads where the page leads. */
  last: boolean;
  /** Index of the authored page (in the list passed to layoutDialogue). */
  source: number;
}

/** Wrap and paginate authored pages into screens. Beats stay with the first / last screen of their page. */
export function layoutDialogue(pages: readonly DialoguePage[], cols = DIALOGUE_COLS, perPage = DIALOGUE_LINES): DialogueScreenPage[] {
  const out: DialogueScreenPage[] = [];
  pages.forEach((p, source) => {
    const chunks = paginate(wrapText(p.text, cols), perPage);
    chunks.forEach((lines, i) => {
      const s: DialogueScreenPage = { lines, source, last: i === chunks.length - 1 };
      if (p.speaker) s.speaker = p.speaker;
      if (p.gesture) s.gesture = p.gesture;
      if (i === 0 && p.beat) s.beat = p.beat;
      if (s.last && p.then) s.then = p.then;
      out.push(s);
    });
  });
  return out;
}
