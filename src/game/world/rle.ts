// Run-length coding for tile grids (pure). An area with large edits, and any area
// whose spec keeps its full grid (player-built), saves its tiles this way instead
// of as a list of changed cells (world/save.ts). Format: base64 of a byte string,
// one run after another: the value byte, then the run length as an unsigned
// LEB128 varint. A 96x72 grid of mostly-floor compresses to a few hundred bytes.

// Two of the world's levels are ten million tiles each and nearly all of one thing, and an autosave goes over them while
// the game is played, so long stretches are passed over four tiles at a time (`words`).

/** A grid's bytes four at a time, if they lie so that they can be read that way. */
const words = (a: ArrayLike<number>): Uint32Array | null => (a instanceof Uint8Array && !(a.byteOffset & 3) ? new Uint32Array(a.buffer, a.byteOffset, a.length >> 2) : null);

/** The cells at which a grid differs from another of its size, in order. */
export function differing(a: Uint8Array, b: Uint8Array): number[] {
  const out: number[] = [], p = words(a), q = words(b);
  let i = 0;
  if (p && q) for (; i < p.length * 4; i += 4) if (p[i >> 2] !== q[i >> 2]) for (let k = i; k < i + 4; k++) if (a[k] !== b[k]) out.push(k);
  for (; i < a.length; i++) if (a[i] !== b[i]) out.push(i);
  return out;
}

export function rleEncode(a: ArrayLike<number>): string {
  const out: number[] = [], four = words(a);
  for (let i = 0; i < a.length;) {
    const v = a[i];
    let n = 1;
    while (i + n < a.length && a[i + n] === v) {
      n++;
      if (four && !((i + n) & 3)) { const all = (v * 0x01010101) >>> 0; let k = (i + n) >> 2; while (k < four.length && four[k] === all) k++; n = Math.max(n, k * 4 - i); }
    }
    out.push(v & 255);
    let r = n;
    while (r >= 128) { out.push((r & 127) | 128); r = Math.floor(r / 128); }
    out.push(r);
    i += n;
  }
  let s = "";
  for (let i = 0; i < out.length; i += 4096) s += String.fromCharCode(...out.slice(i, i + 4096));
  return btoa(s);
}

/** Decode; `n` (if given) is the expected cell count, and a mismatch throws (a damaged save). */
export function rleDecode(s: string, n?: number): Uint8Array {
  const bin = atob(s);
  // (the size is known: straight into place)
  if (n !== undefined) {
    const out = new Uint8Array(n);
    let at = 0;
    for (let i = 0; i < bin.length;) {
      const v = bin.charCodeAt(i++);
      let run = 0, mul = 1, b = 0;
      do {
        if (i >= bin.length) throw new Error("rle: truncated run");
        b = bin.charCodeAt(i++);
        run += (b & 127) * mul;
        mul *= 128;
      } while (b & 128);
      if (v) out.fill(v, at, at + run);
      at += run;
    }
    if (at !== n) throw new Error(`rle: ${at} cells, expected ${n}`);
    return out;
  }
  const vals: number[] = [];
  for (let i = 0; i < bin.length;) {
    const v = bin.charCodeAt(i++);
    let run = 0, mul = 1, b = 0;
    do {
      if (i >= bin.length) throw new Error("rle: truncated run");
      b = bin.charCodeAt(i++);
      run += (b & 127) * mul;
      mul *= 128;
    } while (b & 128);
    for (let k = 0; k < run; k++) vals.push(v);
  }
  return Uint8Array.from(vals);
}
