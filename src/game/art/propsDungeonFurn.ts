// Dungeon furniture, bookshelves, kitchen hearth & tables, barracks cots,
// treasury chests & pottery, and buildable wooden props. Presentation only.
import { shade, type Pen, type Rng } from "../util";
import type { PropArt } from "./common";
import { OK, ST, FE, RU, CR, AU, PA, TC, cast, woodTop, ironBand, booksRow, web } from "./propsDungeonPal";

/** Glazed bottle or flask for the Artificery's reagent shelf (bookshelf v=1). */
function flask(p: Pen, x: number, y: number, w: number, h: number, col: string, tall = false) {
  const top = y + 5 - h;
  p.r(x, top + 1, w, h - 1, col);
  p.r(x, top + 1, 1, Math.max(1, h - 2), shade(col, 1.42));
  if (w >= 3) p.r(x + w - 1, top + 2, 1, Math.max(1, h - 2), shade(col, 0.65));
  p.p(x + (w >> 1), top, tall ? "#b8966a" : "#9c8260"); // cork stopper
  if (h >= 4) p.p(x, top + 2, "#dff4ec"); // crisp glass glint
}

/** Earthenware crocks, stacked plates, and jugs for the Kitchen dresser (bookshelf v=3). */
function crockeryBay(p: Pen, x: number, y: number, s: number, r: Rng) {
  if (s === 0) {
    // top shelf: glazed teal & cream storage jars (echoing kitchen dado tiles)
    for (const [ox, col, h] of [[1, "#4c7a74", 4], [5, "#b89870", 5], [10, "#9a5436", 4]] as const) {
      if (r() < 0.14) continue;
      const ty = y + 6 - h;
      p.r(x + ox, ty, 3, h, col);
      p.r(x + ox, ty, 1, h - 1, shade(col, 1.32));
      p.r(x + ox + 2, ty + 1, 1, h - 1, shade(col, 0.7));
      p.r(x + ox, ty, 3, 1, "#d8ccb2"); // glazed lid rim
    }
  } else if (s === 1) {
    // middle shelf: stacked pale plates & terracotta pitcher
    for (let k = 0; k < 3; k++) {
      const py = y + 5 - k;
      p.r(x + 1, py, 5, 1, k % 2 === 0 ? "#c8bfa8" : "#9c9480");
      p.p(x + 1, py, "#e6dec8");
    }
    // tilted earthenware bowl & jug
    p.r(x + 7, y + 3, 3, 3, TC.m); p.p(x + 7, y + 3, TC.h); p.p(x + 10, y + 4, TC.s);
    p.r(x + 11, y + 2, 2, 4, "#4c7a74"); p.p(x + 11, y + 2, "#80b4ac");
  } else {
    // bottom shelf: heavy lard crocks & copper kettle glint
    p.r(x + 1, y + 2, 4, 4, TC.m); p.r(x + 1, y + 2, 1, 3, TC.h); p.r(x + 4, y + 2, 1, 4, TC.d); p.r(x + 1, y + 2, 4, 1, TC.l);
    p.r(x + 6, y + 3, 3, 3, "#8a5a2c"); p.p(x + 6, y + 3, "#d8a05a"); // copper pot
    if (r() < 0.85) {
      p.r(x + 10, y + 2, 3, 4, "#68625a"); p.p(x + 10, y + 2, "#9a948a"); p.r(x + 10, y + 4, 3, 1, "#4c7a74");
    }
  }
  p.r(x, y, 14, 1, "rgba(0,0,0,0.34)");
}

export const FURN_PROP_ART: Record<string, PropArt> = {
  bookshelf: (v, _alt, M) =>
    M(16, 28, (p, r) => {
      cast(p, 0, 27, 16, 1);
      // outer aged-oak carcass (subtle dark border, not harsh flat stripes when placed side by side)
      p.r(0, 0, 16, 28, OK.o);
      p.r(1, 1, 14, 26, OK.d);
      // moulded top cornice seen from above
      p.r(1, 1, 14, 3, OK.w);
      p.r(1, 1, 14, 1, OK.s); p.r(1, 2, 14, 1, OK.l); p.r(12, 2, 3, 1, OK.m);
      p.r(1, 4, 14, 1, OK.c);
      // side stile highlights (left catches light, right shaded)
      p.r(1, 5, 1, 21, OK.l); p.r(14, 5, 1, 21, OK.c);
      // kickboard base plinth
      p.r(1, 26, 14, 1, OK.m); p.r(1, 26, 3, 1, OK.l); p.r(12, 26, 3, 1, OK.c);
      for (let s = 0; s < 3; s++) {
        const y = 5 + s * 7;
        // deep recessed wooden back panel with faint vertical board seam
        p.r(2, y, 12, 6, "#140c07");
        p.r(5, y, 1, 6, "#1c120b"); p.r(10, y, 1, 6, "#1c120b");
        if (v === 1) {
          // Artificery reagent / alchemy shelf
          const rowCols = [
            ["#3a7a62", "#9a6c30", "#644482"],
            ["#385e82", "#8a3c32", "#4e7a44"],
            ["#6e6250", "#3a7a62", "#9a7a38"],
          ][s];
          for (let k = 0; k < 3; k++) {
            if (r() < 0.14) continue;
            const fx = 2 + k * 4 + (s === 1 && k === 1 ? 1 : 0);
            const fh = 3 + (((s + k) % 2) ? 1 : 2);
            flask(p, fx, y + 1, k === 1 && s === 0 ? 2 : 3, fh, rowCols[k], k === 2);
          }
          p.r(2, y, 12, 1, "rgba(0,0,0,0.34)");
        } else if (v === 3) {
          crockeryBay(p, 1, y, s, r);
        } else {
          booksRow(p, 2, y + 1, 12, 5, r, v === 2 ? 0.36 : 0.04);
        }
        // bevelled shelf plank edge
        p.r(1, y + 6, 14, 1, OK.w); p.r(1, y + 6, 5, 1, OK.l); p.r(11, y + 6, 4, 1, OK.d);
      }
      if (v === 2) {
        // cleanly sagging snapped middle shelf & dusty corner cobweb
        p.r(2, 18, 12, 1, "#140c07");
        p.r(2, 18, 5, 1, OK.l); p.r(7, 19, 3, 1, OK.w); p.p(9, 19, OK.s); p.r(10, 18, 4, 1, OK.d);
        web(p, [[2, 5, 0.34], [3, 5, 0.24], [4, 5, 0.16], [2, 6, 0.26], [3, 6, 0.18], [2, 7, 0.16]]);
      } else if (v === 3) {
        web(p, [[13, 5, 0.28], [12, 5, 0.2], [13, 6, 0.22]]);
      }
      // subtle dust speckles along top cornice
      for (const dx of [3, 8, 12]) if (r() < 0.7) p.p(dx, 2, "#9a8d74");
    }),

  shelfrow: (v, _alt, M) =>
    M(16, 22, (p, r) => {
      cast(p, 0, 21, 16, 1);
      p.r(0, 0, 16, 22, OK.o);
      // wide chamfered oak top slab (free-standing library stack)
      woodTop(p, 1, 1, 14, 4, r, false);
      p.r(1, 5, 14, 1, OK.c);
      p.r(1, 6, 1, 14, OK.l); p.r(14, 6, 1, 14, OK.c);
      for (let s = 0; s < 2; s++) {
        const y = 6 + s * 7;
        p.r(2, y, 12, 6, "#140c07");
        p.r(6, y, 1, 6, "#1c120b");
        booksRow(p, 2, y + 1, 12, 5, r, v * 0.14);
        p.r(1, y + 6, 14, 1, OK.w); p.r(1, y + 6, 6, 1, OK.l); p.r(11, y + 6, 4, 1, OK.d);
      }
      p.r(1, 20, 14, 1, OK.d); p.r(1, 20, 3, 1, OK.m);
      if (v === 2) {
        // loose book lying flat atop the dusty stack & tiny web
        p.r(9, 1, 4, 3, "#6e262b"); p.r(9, 1, 4, 1, PA.h); p.p(10, 2, AU.l);
        web(p, [[2, 6, 0.28], [3, 6, 0.2], [2, 7, 0.22]]);
      }
    }),

  shelf_fallen: (_v, _alt, M) =>
    M(34, 18, (p, r) => {
      cast(p, 1, 13, 32, 3);
      // spilled swollen books & open pages tumbling out in front of the toppled case
      const bcols = ["#6e262b", "#2a3e68", "#35582e", "#765c29", "#5c2d5c"];
      for (let i = 0; i < 8; i++) {
        const bx = 2 + ((i * 4 + ((r() * 2) | 0)) % 28), by = 11 + ((r() * 5) | 0);
        const c = bcols[(r() * bcols.length) | 0];
        p.r(bx, by + 2, 4, 1, "rgba(0,0,0,0.34)");
        p.r(bx, by, 4, 2, c); p.r(bx, by, 1, 2, shade(c, 1.3));
        p.r(bx + 1, by, 3, 1, PA.l);
      }
      // open face-down book on the left
      p.r(6, 14, 6, 3, PA.l); p.r(7, 14, 4, 1, PA.g); p.r(9, 14, 1, 3, PA.d); p.r(6, 16, 6, 1, PA.m);
      // toppled oak bookcase carcass (panelled back seen from above, slightly askew)
      p.r(2, 1, 30, 12, OK.o);
      p.r(3, 2, 28, 2, OK.h); p.r(3, 2, 22, 1, OK.s); p.r(24, 3, 7, 1, OK.m); // side stile on top edge
      // slatted backboards with grain and horizontal shelf nail lines
      p.r(3, 4, 28, 7, OK.m);
      for (const py of [6, 9]) p.r(3, py, 28, 1, OK.d);
      p.r(3, 4, 28, 1, OK.w); p.r(3, 7, 24, 1, OK.w);
      for (const sx of [9, 16, 23]) {
        p.r(sx, 2, 1, 10, OK.c);
        p.p(sx + 1, 4, OK.h); p.p(sx + 1, 7, OK.l);
      }
      // cracked-out hole in the middle backboard revealing dark shelf cavity & splintered planks
      p.r(17, 5, 5, 4, "#140c07");
      p.line(17, 5, 20, 6, OK.s); p.line(19, 8, 22, 7, OK.l);
      p.p(18, 7, "#2a3e68"); p.p(19, 7, PA.h); // trapped book visible inside
      // splintered right end edge
      p.p(31, 3, OK.s); p.p(32, 4, OK.o); p.p(31, 6, OK.h);
      p.r(3, 11, 28, 1, OK.c);
      // dust haze along the upper plank
      for (const dx of [5, 11, 14, 26, 28]) p.p(dx, 5, "#8e7e68");
    }),

  table: (v, _alt, M) =>
    M(28, 16, (p, r) => {
      cast(p, 1, 14, 26, 2);
      // lower stretcher bar & four chamfered oak legs
      p.r(4, 13, 20, 1, OK.o); p.r(4, 12, 20, 1, OK.d);
      for (const lx of [2, 23]) {
        p.r(lx, 10, 3, 6, OK.o);
        p.r(lx + 1, 11, 1, 4, lx < 10 ? OK.w : OK.m);
      }
      // front apron skirt in shadow
      p.r(0, 0, 28, 12, OK.o);
      p.r(1, 9, 26, 2, OK.d); p.r(1, 9, 26, 1, OK.c); p.r(1, 10, 8, 1, OK.m);
      // wood-grain plank tabletop
      woodTop(p, 1, 1, 26, 8, r, true);
      if (v === 1) {
        // scholar's open illuminated leather folio + inkwell & quill + parchment sheet
        p.r(4, 2, 10, 6, "#3a1a1c"); // red-brown leather cover peeking out
        p.r(5, 2, 8, 5, PA.h); p.r(5, 2, 3, 1, PA.g); p.r(9, 2, 4, 4, PA.l);
        p.r(8, 2, 1, 5, PA.d); // gutter spine crease
        p.r(6, 3, 2, 1, CR.m); p.p(6, 5, PA.d); p.r(10, 3, 2, 1, PA.d); p.r(10, 5, 2, 1, PA.d); // script lines
        p.p(8, 7, CR.h); // ribbon bookmark
        // inkwell & white quill feather
        p.r(15, 3, 2, 2, FE.o); p.p(15, 3, FE.h); p.line(16, 2, 18, 1, PA.g);
        // loose parchment note on the right
        p.r(20, 3, 4, 4, PA.h); p.p(20, 3, PA.g); p.r(20, 7, 4, 1, "rgba(0,0,0,0.28)");
        p.r(21, 4, 2, 1, PA.d); p.p(21, 6, PA.m);
      }
    }),

  maptable: (_v, alt, M) =>
    M(30, 18, (p, r) => {
      cast(p, 1, 16, 28, 2);
      // heavy drafted trestle undercarriage & stretcher
      p.r(5, 14, 20, 2, OK.o); p.r(5, 14, 20, 1, OK.d);
      for (const lx of [2, 25]) {
        p.r(lx, 11, 3, 7, OK.o);
        p.r(lx + 1, 12, 1, 5, lx < 10 ? OK.l : OK.m);
      }
      // carved tabletop carcass with brass corner brackets
      p.r(0, 0, 30, 13, OK.o);
      p.r(1, 10, 28, 2, OK.d); p.r(1, 10, 28, 1, OK.c); p.r(1, 11, 10, 1, OK.m);
      woodTop(p, 1, 1, 28, 9, r, false);
      for (const [bx, by] of [[1, 1], [27, 1], [1, 8], [27, 8]]) {
        p.r(bx, by, 2, 1, bx < 10 ? AU.h : AU.m);
      }
      if (!alt) {
        // architectural blueprint schematic spread flat with brass weights & rolled companion tube
        p.r(4, 3, 14, 7, "rgba(0,0,0,0.3)");
        p.r(3, 2, 14, 7, "#1e385c");
        p.r(4, 3, 12, 5, "#2b5080"); p.r(4, 3, 12, 1, "#38649c");
        // crisp white-cyan drafting plan lines (unmistakably readable as the schematic!)
        p.r(5, 4, 10, 1, "#b4d0f0"); p.r(5, 7, 10, 1, "#90b4dc");
        for (const gx of [5, 8, 11, 14]) p.r(gx, 4, 1, 4, "#b4d0f0");
        p.p(9, 5, "#e0f0ff"); p.p(10, 6, "#e0f0ff");
        // brass corner weights pinning down the scroll
        p.p(3, 2, AU.g); p.p(16, 2, AU.h); p.p(3, 8, AU.m); p.p(16, 8, AU.m);
        // rolled blueprint scroll + brass compass beside it
        p.r(19, 3, 9, 3, "#1b304e"); p.r(20, 3, 7, 1, "#4472aa"); p.r(20, 4, 7, 1, "#2a4c7a");
        p.r(19, 3, 1, 3, "#d8e4f0"); p.r(27, 3, 1, 3, "#b0c0d4"); p.p(23, 3, CR.h); p.p(23, 4, CR.m); // red tie ribbon
        p.p(21, 7, AU.g); p.p(22, 8, AU.l); p.p(20, 8, AU.m); // brass dividers
      } else {
        // blueprint taken: yellowed scraps, brass weight, dark ink ring
        p.r(4, 3, 6, 4, PA.m); p.r(4, 3, 4, 1, PA.h); p.p(6, 5, PA.d);
        p.r(19, 5, 5, 3, PA.l); p.p(20, 6, PA.d);
        p.r(13, 3, 2, 2, "#141016"); p.p(12, 4, AU.m); p.p(16, 2, AU.l);
      }
    }),

  lectern: (_v, _alt, M) =>
    // Carved stone stem + angled oak reading desk with brass book-stop lip (preserves itemZ: 12).
    M(14, 22, (p) => {
      cast(p, 1, 20, 12, 2);
      // stepped dressed stone foot
      p.r(1, 18, 12, 4, ST.o);
      p.r(2, 19, 10, 1, ST.g); p.r(9, 19, 3, 1, ST.l);
      p.r(2, 20, 10, 1, ST.d); p.r(2, 20, 3, 1, ST.m);
      // fluted stone pedestal column & collar
      p.r(4, 9, 6, 10, ST.o);
      p.r(5, 10, 1, 8, ST.g); p.r(6, 10, 1, 8, ST.h); p.r(7, 10, 1, 8, ST.m); p.r(8, 10, 1, 8, ST.d);
      p.r(3, 16, 8, 2, ST.o); p.r(4, 16, 6, 1, ST.h);
      // angled carved oak book desk with brass lip
      p.r(0, 2, 14, 9, OK.o);
      p.r(1, 3, 12, 6, OK.w); p.r(1, 3, 12, 1, OK.s); p.r(1, 4, 1, 5, OK.l); p.r(12, 4, 1, 5, OK.d);
      p.r(1, 9, 12, 1, AU.m); p.r(1, 9, 5, 1, AU.h); // brass retaining ledge
      // weathered open tome resting across the slope
      p.r(2, 4, 10, 5, "#462020");
      p.r(3, 4, 8, 4, PA.h); p.r(3, 4, 3, 1, PA.g); p.r(7, 4, 4, 4, PA.l);
      p.r(6, 4, 1, 4, PA.d); p.p(4, 6, PA.d); p.p(8, 5, PA.d); p.p(9, 7, PA.d);
    }),

  chair: (_v, _alt, M) =>
    M(10, 14, (p) => {
      cast(p, 0, 12, 10, 2);
      // slatted carved oak backrest with corner posts & small finials
      p.r(1, 0, 8, 7, OK.o);
      p.r(1, 0, 2, 6, OK.o); p.p(2, 0, OK.s); p.r(2, 1, 1, 5, OK.l);
      p.r(7, 0, 2, 6, OK.o); p.p(7, 0, OK.h); p.r(7, 1, 1, 5, OK.d);
      p.r(3, 1, 4, 2, OK.w); p.r(3, 1, 4, 1, OK.h); // top crest rail
      p.r(3, 4, 4, 2, OK.m); p.r(4, 3, 2, 3, OK.w); p.p(4, 3, OK.l); // central splat
      // recessed dark air gaps either side of splat
      p.p(3, 3, OK.o); p.p(6, 3, OK.o); p.p(3, 5, OK.c); p.p(6, 5, OK.c);
      // bevelled oak seat
      p.r(0, 6, 10, 5, OK.o);
      p.r(1, 7, 8, 2, OK.l); p.r(1, 7, 8, 1, OK.h); p.r(6, 8, 3, 1, OK.w);
      p.r(1, 9, 8, 1, OK.d);
      // front legs & rung
      p.r(1, 11, 2, 3, OK.o); p.p(1, 11, OK.w); p.p(1, 12, OK.m);
      p.r(7, 11, 2, 3, OK.o); p.p(7, 11, OK.m); p.p(7, 12, OK.d);
      p.r(3, 12, 4, 1, OK.c);
    }),

  chair_fallen: (_v, _alt, M) =>
    M(14, 10, (p) => {
      cast(p, 0, 8, 14, 2);
      // backrest knocked sideways on the right
      p.r(7, 1, 7, 8, OK.o);
      p.r(8, 2, 5, 6, OK.m); p.r(8, 2, 5, 1, OK.h); p.r(12, 2, 1, 6, OK.d);
      p.p(9, 4, OK.o); p.p(9, 6, OK.o); p.r(10, 3, 1, 4, OK.w);
      // seat upright on its left edge
      p.r(1, 3, 7, 6, OK.o);
      p.r(2, 4, 5, 4, OK.l); p.r(2, 4, 5, 1, OK.s); p.r(2, 7, 5, 1, OK.d);
      // two splayed legs jutting out left/up
      p.r(0, 2, 3, 2, OK.o); p.p(1, 2, OK.h);
      p.r(4, 1, 3, 2, OK.o); p.p(5, 1, OK.l);
      p.r(0, 6, 2, 2, OK.o); p.p(1, 6, OK.m);
    }),

  /**
   * Barracks cot — exact 16x30 across all 4 variants (verified by tests/dungeonAudit.test.ts).
   * v bit 0: rough/unmade (blanket dragged diagonally half off, damp stain, split ticking with spilled straw,
   * cracked rail & footboard). v bit 1: head lies to the south (for south wall row).
   */
  bed: (v, _alt, M) => {
    const rough = (v & 1) === 1, south = (v & 2) === 2;
    return M(16, 30, (p, r) => {
      const R = (x: number, y: number, w: number, h: number, c: string) => p.r(x, south ? 30 - y - h : y, w, h, c);
      // timber frame outline & side rails with grain
      p.r(0, 0, 16, 30, OK.o);
      p.r(1, 2, 1, 26, OK.l); p.r(14, 2, 1, 26, OK.d);
      for (let y = 5; y < 26; y += 6) { p.p(1, y, OK.w); p.p(14, y, OK.c); }
      // panelled headboard (at head end) and footboard, plus 4 corner turned bedposts
      R(1, 1, 14, 3, OK.w); R(1, 1, 14, 1, OK.s); R(2, 2, 12, 1, OK.l); R(2, 3, 12, 1, OK.c);
      R(1, 27, 14, 2, OK.m); R(1, 27, 14, 1, OK.l); R(1, 28, 14, 1, OK.d);
      // corner post finials
      for (const px of [0, 14]) {
        R(px, 0, 2, 2, OK.o); R(px, 0, 1, 1, px === 0 ? OK.s : OK.h);
        R(px, 28, 2, 2, OK.o); R(px, 28, 1, 1, px === 0 ? OK.h : OK.w);
      }
      // tufted straw ticking mattress
      p.r(2, 4, 12, 23, "#544a38");
      for (let y = 4; y < 27; y++) {
        p.p(2, y, "#645944"); p.p(13, y, "#3e3628");
        if (y % 4 === 0) for (let x = 4; x < 12; x += 3) p.p(x, y, "#3c3426"); // quilt tuft dimples
      }
      for (let i = 0; i < 24; i++) p.p(2 + ((r() * 12) | 0), 4 + ((r() * 23) | 0), r() < 0.5 ? "#463d2e" : "#615642");
      // plump indented linen pillow (knocked askew on rough cot)
      const px = rough ? 4 : 3, py = rough ? 5 : 4;
      R(px, py, 10, 6, "#2c261d");
      R(px + 1, py + 1, 8, 4, "#867c66");
      R(px + 1, py + 1, 8, 1, "#b0a68c"); R(px + 1, py + 1, 2, 3, "#9c9278");
      R(px + 3, py + 2, 4, 2, "#746a56"); // head dent crease
      R(px + 1, py + 4, 8, 1, "#5c5444");
      // woven slate-indigo garrison wool blanket with folded collar hem & vertical creases
      for (let y = 11; y < 27; y++) for (let x = 2; x < 14; x++) {
        const diag = (x - 2) + (y - 11) * 0.78;
        if (rough && diag < 9.2) continue;
        if (!rough && y > 24 && r() < 0.22) continue;
        const turnback = !rough && (y === 11 || y === 12);
        const stripe = !rough && (y === 14 || y === 23);
        const edgeFold = rough && diag < 10.6;
        let c: string;
        if (turnback) c = y === 11 ? "#8a96a6" : "#667486"; // turned-down top sheet fold
        else if (edgeFold) c = "#62728a"; // crumpled diagonal fold ridge
        else if (stripe) c = x < 9 ? "#74664e" : "#564a38"; // faded woven garrison stripe
        else {
          const weave = (x + y) & 1;
          const pleat = rough && ((x * 2 - y) % 5 === 0);
          c = pleat ? "#506076" : x < 5 ? (weave ? "#46566c" : "#3d4c60") : x > 11 ? "#242e3c" : weave ? "#3a485c" : "#313e50";
        }
        if (r() < 0.08) c = "#4f4a44"; // 20 years of dust
        R(x, y, 1, 1, c);
      }
      // soft shadow under blanket fold
      if (!rough) R(2, 13, 12, 1, "rgba(0,0,0,0.28)");
      if (rough) {
        // old damp stain & ripped ticking seam spilling golden straw
        R(3, 12, 5, 3, "#3b3224"); R(4, 13, 3, 1, "#2a2318");
        R(3, 17, 5, 2, "#221c14");
        R(4, 16, 1, 1, "#c8b26a"); R(5, 17, 2, 1, "#a69050"); R(7, 16, 1, 1, "#d8c27a"); R(6, 18, 1, 2, "#b49e5a");
        // cracked side rail & split footboard with bright pale splinters
        R(0, 18, 1, 1, OK.s); R(0, 19, 1, 2, OK.c); R(1, 19, 1, 1, OK.h);
        R(8, 27, 1, 2, OK.o); R(9, 27, 1, 1, OK.s); R(7, 28, 1, 1, OK.h);
      }
    });
  },

  footlocker: (_v, alt, M) =>
    M(14, 11, (p) => {
      cast(p, 0, 10, 14, 1);
      if (alt) {
        // open military footlocker: raised dark lid, deep interior, forgotten cloth scrap
        p.r(0, 0, 14, 5, OK.o);
        p.r(1, 1, 12, 3, OK.d); p.r(1, 1, 12, 1, OK.w);
        p.r(3, 1, 1, 3, FE.m); p.r(10, 1, 1, 3, FE.d);
        p.r(0, 4, 14, 7, OK.o);
        p.r(1, 5, 12, 2, "#100a06");
        p.r(3, 6, 4, 1, "#3a485c"); p.p(4, 6, "#566882"); // old folded tunic corner
        p.r(1, 7, 12, 3, OK.m); p.r(1, 7, 12, 1, OK.l); p.r(9, 8, 4, 2, OK.d);
        ironBand(p, 0, 8, 14, 2, false);
        p.r(3, 7, 1, 3, FE.l); p.r(10, 7, 1, 3, FE.d);
        p.p(6, 7, AU.m); p.p(7, 7, AU.d);
      } else {
        p.r(0, 1, 14, 10, OK.o);
        // bevelled plank lid
        p.r(1, 2, 12, 3, OK.l); p.r(1, 2, 12, 1, OK.s); p.r(9, 3, 4, 2, OK.w);
        p.r(1, 5, 12, 1, OK.c);
        // lower box front with wood shading
        p.r(1, 6, 12, 4, OK.m); p.r(1, 6, 4, 3, OK.w); p.r(10, 6, 3, 4, OK.d); p.r(1, 9, 12, 1, OK.c);
        // twin forged iron straps with glint & rivets
        for (const sx of [3, 10]) {
          p.r(sx, 1, 1, 10, sx < 6 ? FE.l : FE.m);
          p.p(sx, 2, FE.g); p.p(sx, 6, FE.h); p.p(sx, 9, FE.c);
        }
        // corner iron bumpers & brass hasp lock
        p.p(1, 2, FE.l); p.p(12, 2, FE.d); p.p(1, 9, FE.d); p.p(12, 9, FE.c);
        p.r(6, 5, 2, 3, AU.o); p.r(6, 5, 2, 2, AU.l); p.p(6, 5, AU.g); p.p(7, 6, AU.o);
      }
    }),

  pew: (_v, _alt, M) =>
    M(38, 13, (p, r) => {
      cast(p, 1, 11, 36, 2);
      // three carved recessed oak trestle feet
      for (const lx of [2, 18, 34]) {
        p.r(lx, 9, 3, 4, OK.o); p.r(lx + 1, 10, 1, 2, lx < 20 ? OK.m : OK.d);
      }
      // panelled backrest rail
      p.r(1, 0, 36, 6, OK.o);
      p.r(2, 1, 34, 1, OK.h); p.r(2, 2, 34, 3, OK.m); p.r(28, 2, 8, 3, OK.d);
      for (const sx of [10, 19, 28]) { p.r(sx, 2, 1, 3, OK.c); p.p(sx + 1, 2, OK.l); }
      // worn wide oak seat plank
      p.r(1, 5, 36, 5, OK.o);
      woodTop(p, 2, 6, 34, 3, r, true);
      p.r(2, 9, 34, 1, OK.d);
      // raised shaped chapel armrest end-cheeks on left & right
      for (const ex of [0, 35]) {
        p.r(ex, 0, 3, 10, OK.o);
        p.r(ex + 1, 1, 1, 8, ex === 0 ? OK.s : OK.w);
        p.p(ex + 1, 5, ex === 0 ? OK.h : OK.m);
        p.p(ex + 1, 9, OK.c);
      }
    }),

  hearth: (_v, alt, M) =>
    // Grand soot-blackened stone kitchen fireplace with mantel crocks, swung crane kettle, and dying coals.
    M(36, 28, (p, r) => {
      cast(p, 0, 26, 36, 2);
      // coursed stone chimney-breast body
      p.r(0, 3, 36, 24, ST.o);
      p.r(1, 4, 34, 22, ST.d);
      for (let j = 0; j < 5; j++) {
        const by = 4 + j * 4;
        for (let i = 0; i < 6; i++) {
          const bx = 1 + i * 6 + (j % 2 ? 3 : 0);
          if (bx >= 34) continue;
          const bw = Math.min(5, 34 - bx);
          const lit = bx < 12;
          const c = lit ? (r() < 0.5 ? ST.l : ST.m) : bx > 25 ? ST.x : (r() < 0.5 ? ST.m : ST.d);
          p.r(bx, by, bw, 3, c);
          p.r(bx, by, bw, 1, lit ? ST.h : ST.l);
          p.p(bx, by + 1, lit ? ST.h : c);
        }
      }
      // soot smudge rising above the fire arch
      for (let y = 4; y < 10; y++) for (let x = 10; x < 26; x++) {
        const d = Math.abs(x - 17.5) / 8 + (9 - y) * 0.14;
        if (d < 1.1 && r() < 0.72) p.p(x, y, d < 0.6 ? "rgba(12,8,8,0.58)" : "rgba(18,14,14,0.34)");
      }
      // heavy overhanging oak & limestone mantel shelf
      p.r(0, 1, 36, 4, ST.o);
      p.r(1, 1, 34, 1, ST.g); p.r(26, 1, 9, 1, ST.l);
      p.r(1, 2, 34, 1, ST.h); p.r(24, 2, 11, 1, ST.m);
      p.r(1, 3, 34, 1, ST.d); p.r(1, 4, 34, 1, ST.c);
      // abandoned spice crock & pewter mug up on the mantel
      p.r(4, 0, 3, 2, TC.m); p.p(4, 0, TC.h);
      p.r(29, 0, 2, 2, FE.l); p.p(29, 0, FE.g); p.p(31, 1, FE.m);
      // arched stone voussoirs framing the firebox
      p.r(7, 10, 22, 16, ST.c);
      p.r(8, 8, 20, 2, ST.c);
      for (const vx of [8, 12, 16, 20, 24]) {
        p.r(vx, 8, 3, 2, vx < 18 ? ST.l : ST.m); p.p(vx, 8, vx < 16 ? ST.h : ST.l);
      }
      p.r(16, 7, 4, 3, ST.h); p.p(16, 7, ST.g); // keystone
      // deep blackened vaulted firebox interior
      p.r(8, 11, 20, 14, "#0a0706"); p.r(10, 10, 16, 1, "#0a0706");
      p.r(9, 12, 18, 8, "#140e0c"); // faint soot-coated fireback glow zone
      if (!alt) p.r(11, 17, 14, 4, "#24110a"); // subtle ember bounce on fireback
      // wrought-iron chimney crane hook & blackened tilted iron cauldron swung right
      p.r(19, 12, 8, 1, FE.m); p.p(26, 12, FE.l); p.r(22, 13, 1, 3, FE.l);
      p.r(19, 16, 7, 5, FE.o); p.r(20, 16, 5, 1, FE.m); p.r(20, 17, 5, 3, "#1f2228");
      p.p(20, 17, FE.l); p.p(21, 18, "#4a2414"); // warm fire glint on kettle belly
      // heaped wood ash bed & crossed charred firewood logs
      p.r(9, 21, 18, 4, "#3b3634");
      for (let i = 0; i < 20; i++) p.p(9 + ((r() * 18) | 0), 21 + ((r() * 4) | 0), r() < 0.45 ? "#5c5652" : "#262220");
      p.r(10, 20, 9, 2, "#1c140e"); p.r(11, 20, 5, 1, "#38281c");
      p.r(14, 19, 8, 2, "#140d09"); p.p(15, 19, "#2e2016");
      if (!alt) {
        // softly glowing dying embers
        const coals: [number, number, string][] = [
          [11, 22, "#8e2c08"], [13, 23, "#c84c10"], [15, 22, "#ff7c20"], [16, 21, "#ffb442"],
          [17, 23, "#ffd470"], [19, 22, "#d45412"], [21, 23, "#963008"], [14, 21, "#b4400c"], [22, 22, "#6c2006"],
        ];
        for (const [cx, cy, cc] of coals) p.gp(cx, cy, cc);
      }
      // projecting hearthstone apron lip along the floor
      p.r(0, 25, 36, 3, ST.o);
      p.r(1, 25, 34, 1, ST.h); p.r(10, 25, 16, 1, "#524c50"); // soot-dulled center slab
      p.r(1, 26, 34, 1, ST.d); p.p(12, 25, ST.c); p.p(24, 25, ST.c);
    }),

  longtable: (_v, _alt, M) =>
    // Grand oak refectory trestle table (shared with Westwake tavern). Center left open for silver goblet!
    M(52, 17, (p, r) => {
      cast(p, 2, 15, 48, 2);
      // heavy longitudinal stretcher & three chamfered trestle legs
      p.r(5, 14, 42, 2, OK.o); p.r(5, 14, 42, 1, OK.d);
      for (const lx of [3, 24, 46]) {
        p.r(lx, 11, 3, 6, OK.o);
        p.r(lx + 1, 12, 1, 4, lx < 20 ? OK.l : OK.m);
      }
      p.r(0, 0, 52, 13, OK.o);
      p.r(1, 10, 50, 2, OK.d); p.r(1, 10, 50, 1, OK.c); p.r(1, 11, 18, 1, OK.m);
      woodTop(p, 1, 1, 50, 9, r, true);
      // battered pewter trenchers / plates set along the long table
      for (const px of [6, 16, 34, 43]) {
        p.r(px, 3, 5, 4, FE.o);
        p.r(px, 3, 5, 3, FE.l); p.r(px, 3, 3, 1, FE.g);
        p.r(px + 1, 4, 3, 1, FE.d); p.p(px + 4, 5, FE.m);
      }
      // tipped pewter tankard, bread knife, and glazed terracotta flagon
      p.r(29, 6, 4, 2, FE.o); p.r(29, 6, 3, 1, FE.h); p.p(32, 7, FE.m); // tankard
      p.r(12, 5, 3, 1, FE.g); p.p(11, 5, OK.c); // knife
      p.r(39, 1, 3, 4, TC.o); p.r(39, 2, 2, 2, TC.m); p.p(39, 2, TC.h); p.p(40, 1, "#d8ccb2"); // stoneware pitcher
      // dark dried wine / grease ring on the worn boards
      p.p(21, 7, OK.c); p.p(22, 7, OK.d); p.p(21, 8, OK.d);
    }),

  bench: (_v, _alt, M) =>
    // Solid bevelled oak slab bench (shared with Westwake streets & tavern).
    M(46, 7, (p) => {
      cast(p, 1, 6, 44, 1);
      // end trestle legs & subtle center brace
      for (const lx of [2, 22, 41]) {
        p.r(lx, 4, 3, 3, OK.o); p.p(lx + 1, 4, lx < 20 ? OK.w : OK.m); p.p(lx + 1, 5, OK.d);
      }
      p.r(0, 0, 46, 5, OK.o);
      p.r(1, 1, 44, 1, OK.s); p.r(34, 1, 11, 1, OK.h);
      p.r(1, 2, 44, 1, OK.l); p.r(14, 2, 18, 1, OK.h); // worn pale seating center
      p.r(1, 3, 44, 1, OK.d); p.r(1, 3, 10, 1, OK.m);
      // tenon peg dots & faint plank splits
      for (const px of [3, 23, 42]) p.p(px, 2, OK.c);
      p.p(12, 1, OK.m); p.p(31, 2, OK.m);
    }),

  chest: (v, alt, M) => {
    if (v === 2) {
      // smashed & looted treasury coffer: lid wrenched off sideways, front plank splintered
      return M(20, 14, (p) => {
        cast(p, 0, 12, 19, 2);
        // battered open coffer body
        p.r(0, 3, 14, 11, OK.o);
        p.r(1, 4, 12, 4, "#0d0805"); p.r(2, 4, 10, 1, OK.c);
        p.p(4, 7, AU.m); p.p(9, 6, AU.h); // forgotten glinting coins inside!
        p.r(1, 8, 12, 5, OK.m); p.r(1, 8, 5, 4, OK.w); p.r(10, 8, 3, 5, OK.d);
        p.p(5, 8, OK.s); p.p(6, 9, "#0d0805"); p.p(7, 8, OK.h); // pried jimmy mark
        ironBand(p, 0, 10, 14, 2, true);
        p.r(2, 8, 1, 5, FE.l); p.r(11, 8, 1, 5, FE.d);
        // wrenched-off arched lid leaning beside it
        p.r(12, 5, 8, 8, OK.o);
        p.r(13, 6, 6, 6, OK.d); p.r(13, 6, 2, 6, OK.l); p.r(13, 6, 6, 1, OK.h);
        p.r(13, 8, 6, 1, FE.m); p.p(14, 8, FE.h); p.r(13, 11, 6, 1, RU.m);
      });
    }
    return M(16, 14, (p) => {
      cast(p, 0, 12, 16, 2);
      if (alt) {
        // open coffer (looted in treasury, or opened storage chest)
        p.r(0, 0, 16, 6, OK.o);
        p.r(1, 1, 14, 4, OK.d); p.r(1, 1, 14, 1, OK.l); p.r(1, 2, 14, 1, OK.c);
        for (const sx of [3, 12]) { p.r(sx, 1, 1, 4, sx < 6 ? FE.l : FE.m); p.p(sx, 1, FE.g); }
        p.r(0, 5, 16, 9, OK.o);
        p.r(1, 6, 14, 3, "#0d0805"); p.r(1, 6, 14, 1, "#1e140c");
        p.r(1, 9, 14, 4, OK.m); p.r(1, 9, 5, 3, OK.w); p.r(11, 9, 4, 4, OK.d);
        ironBand(p, 0, 9, 16, 2, false);
        p.r(3, 9, 1, 4, FE.h); p.r(12, 9, 1, 4, FE.d);
        p.r(6, 9, 4, 2, AU.o); p.r(7, 9, 2, 1, AU.h);
      } else {
        // closed heavy domed iron-bound oak coffer (also player-built STORAGE CHEST)
        p.r(0, 1, 16, 13, OK.o);
        // rounded domed lid
        p.r(1, 2, 14, 1, OK.s); p.r(10, 2, 5, 1, OK.h);
        p.r(1, 3, 14, 2, OK.l); p.r(11, 3, 4, 2, OK.w);
        p.r(1, 5, 14, 1, OK.m);
        p.r(1, 6, 14, 1, OK.c); // lid seam
        // lower body planks
        p.r(1, 7, 14, 6, OK.m); p.r(1, 7, 4, 5, OK.w); p.r(11, 7, 4, 6, OK.d);
        p.r(1, 10, 14, 1, OK.d); p.r(1, 12, 14, 1, OK.c);
        // iron banding, vertical straps & corner brackets
        for (const sx of [3, 12]) {
          p.r(sx, 1, 2, 12, FE.d);
          p.r(sx, 2, 1, 10, sx < 6 ? FE.h : FE.l);
          p.p(sx, 2, FE.g); p.p(sx, 8, FE.g);
        }
        p.r(1, 6, 2, 1, FE.m); p.r(14, 6, 1, 1, FE.c);
        // ornate bevelled gold/brass hasp lockplate & dark keyhole
        p.r(6, 5, 4, 5, AU.o);
        p.r(6, 6, 4, 3, AU.m); p.r(6, 6, 3, 1, AU.g); p.p(6, 7, AU.h);
        p.p(7, 7, "#0b0704"); p.p(8, 7, "#0b0704"); p.p(7, 8, "#0b0704");
      }
    });
  },

  pot: (v, _alt, M) => {
    if (v === 1) {
      // curved broken terracotta amphora shards with cast shadows
      return M(14, 8, (p) => {
        p.r(1, 6, 12, 2, "rgba(0,0,0,0.3)");
        p.r(0, 3, 5, 4, TC.o); p.r(1, 4, 3, 2, TC.m); p.p(1, 4, TC.h); p.p(3, 5, TC.s);
        p.r(5, 5, 4, 3, TC.o); p.r(6, 5, 2, 2, TC.d); p.p(6, 5, "#d8ccb2"); // cream glaze edge
        p.r(9, 2, 5, 5, TC.o); p.r(10, 3, 3, 3, TC.m); p.r(10, 3, 2, 1, TC.h); p.p(12, 5, TC.s);
        p.p(8, 3, TC.l);
      });
    }
    return M(10, 12, (p) => {
      cast(p, 1, 10, 8, 2);
      // rounded stoneware amphora belly
      p.r(1, 3, 8, 8, TC.o); p.r(0, 5, 10, 5, TC.o); p.r(2, 11, 6, 1, TC.o);
      p.r(1, 5, 8, 5, TC.m); p.r(2, 4, 6, 7, TC.m);
      // upper-left shoulder specular highlight & right shade
      p.r(1, 5, 2, 4, TC.l); p.r(2, 4, 2, 4, TC.h); p.p(2, 5, "#e6a888");
      p.r(7, 5, 2, 5, TC.s); p.r(6, 9, 2, 2, TC.d); p.r(2, 10, 6, 1, TC.d);
      // decorative painted slip band around belly
      p.r(1, 6, 8, 1, "#d0c2a4"); p.r(6, 6, 3, 1, "#8e7e64");
      // narrow neck & flared lip with dark interior mouth
      p.r(2, 0, 6, 4, TC.o);
      p.r(2, 1, 6, 1, TC.l); p.p(2, 1, TC.h); p.r(3, 1, 4, 1, "#180d07");
      p.r(3, 2, 4, 2, TC.s); p.p(3, 2, TC.l);
      // small ear handle on the right
      p.p(9, 4, TC.o); p.p(8, 4, TC.s);
    });
  },

  ladder: (_v, _alt, M) =>
    M(12, 30, (p) => {
      for (const rx of [1, 8]) {
        p.r(rx, 0, 3, 30, OK.o);
        p.r(rx + 1, 0, 1, 30, rx === 1 ? OK.l : OK.m);
        for (let y = 2; y < 30; y += 7) p.p(rx + 1, y, rx === 1 ? OK.s : OK.d);
      }
      for (let y = 3; y < 29; y += 5) {
        if (y === 13) {
          // one snapped rung dangling splintered
          p.r(3, y, 2, 2, OK.o); p.p(3, y, OK.h); p.p(4, y + 1, OK.s);
          p.r(7, y + 1, 2, 1, OK.m);
          continue;
        }
        p.r(3, y, 6, 2, OK.o); p.r(3, y, 6, 1, OK.l); p.r(3, y, 3, 1, OK.h);
      }
    }),

  bucket: (_v, _alt, M) =>
    M(8, 8, (p) => {
      p.r(1, 7, 6, 1, "rgba(0,0,0,0.34)");
      // curved wire bail handle
      p.r(2, 0, 4, 1, FE.h); p.p(1, 1, FE.l); p.p(6, 1, FE.d);
      // tapered stave pail body
      p.r(0, 2, 8, 5, OK.o); p.r(1, 6, 6, 2, OK.o);
      p.r(1, 3, 6, 4, OK.w); p.r(1, 3, 2, 3, OK.h); p.r(5, 3, 2, 4, OK.d);
      p.p(3, 3, OK.c); p.p(5, 3, OK.c);
      // dark wet water surface inside rim
      p.r(1, 2, 6, 1, "#182834"); p.r(2, 2, 2, 1, "#446c86");
      // iron hoop
      p.r(0, 4, 8, 1, FE.m); p.r(1, 4, 2, 1, FE.h); p.r(6, 4, 2, 1, FE.d);
    }),

  barricade: (_v, _alt, M) =>
    M(18, 18, (p) => {
      cast(p, 0, 16, 18, 2);
      // three rough-barked sharpened log stakes with pale freshly-hewn chisel points
      for (const [i, x] of ([1, 7, 13] as const).entries()) {
        const top = i === 1 ? 0 : 1;
        p.r(x, top + 2, 4, 15 - top, OK.o);
        p.r(x + 1, top + 3, 1, 13 - top, OK.l);
        p.r(x + 2, top + 3, 1, 13 - top, OK.d);
        p.p(x + 1, top + 6, OK.m); p.p(x + 2, top + 12, OK.c);
        // angled pale pointed tip
        p.r(x + 1, top + 1, 2, 2, OK.s); p.p(x + 1, top, "#dfc494"); p.p(x + 2, top + 2, OK.h);
      }
      // heavy horizontal cross-rail
      p.r(0, 8, 18, 5, OK.o);
      p.r(1, 9, 16, 1, OK.h); p.r(1, 10, 16, 1, OK.w); p.r(1, 11, 16, 1, OK.d);
      // braided hemp rope X-lashings
      for (const x of [2, 8, 14]) {
        p.r(x, 8, 2, 5, "#6b5a3c");
        p.p(x, 9, "#c4b082"); p.p(x + 1, 10, "#9e8a60"); p.p(x, 11, "#c4b082");
      }
    }),
};
