// The music: plays the score (themes.ts) on recorded instruments (bank.ts) and cross-fades as the place changes.
import { BANK } from "./bank";
import { THEMES, type Theme, type ThemeName } from "./themes";

/** How long one theme takes to give way to the next (s). */
export const FADE = 3.5;
/** A new place has to hold this long before the music follows it, so walking a border does not flap (s). */
export const SETTLE = 1.5;
/** Notes are booked this far ahead, enough to ride out a throttled background tab (s). */
const AHEAD = 1.5;
/** Plucked and struck instruments ring on past their written length. */
const RINGS = new Set(["harp", "pizz", "bass", "piano", "congo", "drum"]);
const STEPS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** How long one stroke of a held note overlaps the next (s). */
const XFADE = 1.2;

/** A held note longer than its recording is bowed (or blown) again, each stroke overlapping the last. */
export function strokes(dur: number, has: number): { from: number; len: number }[] {
  const out: { from: number; len: number }[] = [];
  let from = 0;
  for (; has > 2 * XFADE && dur - from > has; from += has - XFADE) out.push({ from, len: has });
  out.push({ from, len: dur - from });
  return out;
}

export interface Note { beat: number; dur: number; /** MIDI notes; for a drum, L = 48 and H = 60 */ keys: number[] }

/** A part's line as notes, and how many beats it lasts. */
export function parse(line: string): { notes: Note[]; beats: number } {
  const notes: Note[] = [];
  let beat = 0;
  for (const word of line.split(/\s+/)) {
    if (word === "|" || !word) continue;
    const [what, len] = word.split(":"), dur = Number(len);
    if (!(dur > 0)) throw new Error(`bad note "${word}"`);
    if (what !== "-") notes.push({ beat, dur, keys: what.split("+").map((n) => {
      if (n === "L") return 48;
      if (n === "H") return 60;
      if (!/^[A-G]\d$/.test(n)) throw new Error(`bad note "${word}"`);
      return 12 * (Number(n[1]) + 1) + STEPS[n[0]];
    }) });
    beat += dur;
  }
  return { notes, beats: beat };
}

interface Cue { at: number; dur: number; inst: string; vol: number; key: number }
/** One whole loop of a theme, in seconds from its start, in time order. */
export function arrange(t: Theme): { cues: Cue[]; length: number } {
  const beats = t.bars * 4, spb = 60 / t.bpm, cues: Cue[] = [];
  for (const part of t.parts) {
    const { notes, beats: len } = parse(part.notes);
    for (let from = 0; from < beats; from += len)
      for (const n of notes) for (const key of n.keys) cues.push({ at: (from + n.beat) * spb, dur: n.dur * spb, inst: part.inst, vol: part.vol, key });
  }
  return { cues: cues.sort((a, b) => a.at - b.at), length: beats * spb };
}

/** A theme that is sounding: its own fader, and where it has got to in its loop. */
interface Deck { name: ThemeName; gain: GainNode; cues: Cue[]; length: number; start: number; i: number; level: number; from: number; to: number; t0: number }

export class Music {
  private ctx: BaseAudioContext | null = null;
  private dry!: AudioNode;
  private wet!: AudioNode;
  private samples: Record<string, [number, AudioBuffer][]> = {};
  private decks: Deck[] = [];
  private want: ThemeName | null = null;
  private wanted = 0;
  private ready = false;

  /** Decode the recordings and play into `out`. */
  async attach(ctx: BaseAudioContext, out: AudioNode): Promise<void> {
    this.ctx = ctx;
    this.dry = out;
    // one shared room: a noise tail dying away
    const rate = ctx.sampleRate, ir = ctx.createBuffer(2, Math.floor(rate * 2.8), rate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 3;
    }
    const room = ctx.createConvolver();
    room.buffer = ir;
    room.connect(out);
    this.wet = room;
    await Promise.all(Object.entries(BANK).map(async ([name, zones]) => {
      this.samples[name] = await Promise.all(zones.map(async ([key, b64]): Promise<[number, AudioBuffer]> => {
        const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
        return [key, await ctx.decodeAudioData(bytes.buffer)];
      }));
    }));
    this.ready = true;
  }

  /** Every frame: which theme the place calls for, and how much time has gone by. */
  update(name: ThemeName, dt: number) {
    if (name !== this.want) { this.want = name; this.wanted = 0; } else this.wanted += dt;
    const lead = this.decks.find((d) => d.to === 1);
    if (this.ready && lead?.name !== name && (!lead || this.wanted >= SETTLE)) this.play(name);
  }

  /** Cross-fade to a theme. One still fading out is brought back where it was; a new one starts at its first bar. */
  play(name: ThemeName) {
    const c = this.ctx;
    if (!c) return;
    const now = c.currentTime;
    for (const d of this.decks) if (d.name !== name && d.to !== 0) this.fade(d, 0, now);
    let deck = this.decks.find((d) => d.name === name);
    if (!deck) {
      const theme: Theme = THEMES[name], gain = c.createGain(), send = c.createGain();
      gain.gain.value = 0;
      send.gain.value = theme.room;
      gain.connect(this.dry);
      gain.connect(send);
      send.connect(this.wet);
      deck = { name, gain, ...arrange(theme), start: now + 0.05, i: 0, level: 0, from: 0, to: 0, t0: now };
      this.decks.push(deck);
    }
    this.fade(deck, 1, now);
    this.pump();
  }

  /** Equal-power fade from wherever the fader is now. */
  private fade(d: Deck, to: number, now: number) {
    const k = Math.min(1, (now - d.t0) / FADE);
    d.level = d.from + (d.to - d.from) * k;
    d.from = d.level; d.to = to; d.t0 = now;
    const g = d.gain.gain;
    g.cancelScheduledValues(now);
    g.setValueAtTime(Math.sin(d.from * Math.PI / 2), now);
    for (let s = 1; s <= 8; s++) g.linearRampToValueAtTime(Math.sin((d.from + (to - d.from) * s / 8) * Math.PI / 2), now + FADE * s / 8);
  }

  /** Book the notes coming up, and clear away whatever has faded out. */
  pump(until = (this.ctx?.currentTime ?? 0) + AHEAD) {
    const c = this.ctx;
    if (!c) return;
    const now = c.currentTime;
    this.decks = this.decks.filter((d) => {
      if (d.to === 0 && now - d.t0 > FADE) { d.gain.disconnect(); return false; }
      for (;;) {
        const cue = d.cues[d.i], at = d.start + cue.at;
        if (at > until) return true;
        if (at >= now - 0.1) this.note(d.gain, cue, Math.max(at, now)); // (long-missed notes are dropped, not bunched)
        if (++d.i >= d.cues.length) { d.i = 0; d.start += d.length; }
      }
    });
  }

  private note(out: AudioNode, cue: Cue, at: number) {
    const c = this.ctx!, zones = this.samples[cue.inst];
    if (!zones) return;
    const [key, buffer] = zones.reduce((a, b) => (Math.abs(b[0] - cue.key) < Math.abs(a[0] - cue.key) ? b : a));
    const rate = 2 ** ((cue.key - key) / 12), rings = RINGS.has(cue.inst), release = rings ? 1.2 : 0.45;
    const parts = rings ? [{ from: 0, len: cue.dur }] : strokes(cue.dur, buffer.duration / rate - release);
    parts.forEach(({ from, len }, i) => {
      const src = c.createBufferSource(), g = c.createGain();
      src.buffer = buffer;
      src.playbackRate.value = rate;
      const attack = i ? XFADE : rings ? 0.005 : 0.08, fall = i < parts.length - 1 ? XFADE : release;
      const t = at + from, end = t + Math.max(attack, i < parts.length - 1 ? len - XFADE : len);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(cue.vol, t + attack);
      g.gain.setValueAtTime(cue.vol, end);
      g.gain.linearRampToValueAtTime(0, end + fall);
      src.connect(g);
      g.connect(out);
      src.start(t);
      src.stop(end + fall);
    });
  }
}
