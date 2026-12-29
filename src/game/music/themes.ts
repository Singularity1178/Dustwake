// The score. Each part is a line of "note:beats" ("-" rests, "A3+C4" sounds together, "|" is only for the eye).
// Parts repeat until they fill the theme's loop. Everything is written on the white keys (D dorian, A minor,
// C, F lydian), so any two themes can cross-fade into each other without a sour note.
export interface Part { inst: string; vol: number; notes: string }
export interface Theme { bpm: number; bars: number; /** room on the sound, 0..1 */ room: number; parts: Part[] }

const p = (inst: string, vol: number, ...notes: string[]): Part => ({ inst, vol, notes: notes.join(" | ") });
const rest = (bars: number) => Array<string>(bars).fill("-:4");

export const THEMES = {
  /** Main menu: a horn over harp and low strings. */
  title: { bpm: 66, bars: 16, room: 0.4, parts: [
    p("harp", 0.5, "D3:1 A3:1 D4:1 F4:1", "C3:1 G3:1 C4:1 E4:1", "A2:1 E3:1 A3:1 C4:1", "G2:1 D3:1 G3:1 B3:1", "D3:1 A3:1 D4:1 F4:1", "F2:1 C3:1 F3:1 A3:1", "G2:1 D3:1 G3:1 B3:1", "A2:1 E3:1 A3:1 E4:1"),
    p("cello", 0.35, "D2:4", "C2:4", "A2:4", "G2:4", "D2:4", "F2:4", "G2:4", "A2:4"),
    p("horn", 0.4, ...rest(8), "D4:3 E4:1", "E4:2 C4:2", "C4:3 B3:1", "B3:4", "A3:2 D4:2", "C4:3 A3:1", "B3:2 D4:2", "E4:4"),
    p("violins", 0.18, ...rest(8), "F4+A4:4", "E4+G4:4", "E4+A4:4", "D4+G4:4", "F4+A4:4", "F4+C5:4", "G4+B4:4", "E4+A4:4"),
  ] },
  /** Open country by day: flute over harp. */
  wildDay: { bpm: 84, bars: 16, room: 0.25, parts: [
    p("harp", 0.45, "F3:1 C4:1 A4:1 C4:1", "G3:1 D4:1 B4:1 D4:1", "E3:1 B3:1 G4:1 B3:1", "A3:1 E4:1 C5:1 E4:1"),
    p("cello", 0.22, "F2:4", "G2:4", "E2:4", "A2:4"),
    p("flute", 0.32, "-:2 A4:1 C5:1", "D5:3 B4:1", "G4:2 B4:2", "C5:3 -:1", "-:1 A4:1 C5:1 E5:1", "D5:2 G5:2", "E5:1 D5:1 B4:2", "A4:3 -:1", ...rest(2), "-:2 E5:1 D5:1", "C5:4", "A4:1.5 C5:0.5 F5:2", "D5:4", "B4:2 G4:2", "A4:4"),
  ] },
  /** Open country by night: a clarinet, far apart, over slow strings. */
  wildNight: { bpm: 58, bars: 16, room: 0.45, parts: [
    p("harp", 0.3, "A3:1 E4:1 -:2", "-:2 C5:1 -:1", "F3:1 C4:1 -:2", "-:2 A4:1 E4:1"),
    p("violins", 0.16, "A3+E4:8", "A3+C4:8", "F3+C4:8", "G3+D4:8"),
    p("clarinet", 0.28, ...rest(2), "-:1 E4:1 A4:2", "G4:3 -:1", ...rest(2), "C4:2 D4:1 E4:1", "D4:4", ...rest(2), "-:1 A4:1 C5:2", "B4:2 E4:2", ...rest(2), "F4:2 E4:2", "-:4"),
  ] },
  /** A settlement by day: plucked strings and an oboe, walking pace. */
  townDay: { bpm: 100, bars: 16, room: 0.18, parts: [
    p("bass", 0.55, "C2:2 G2:2", "A1:2 E2:2", "F2:2 C2:2", "G2:2 D2:2"),
    p("pizz", 0.35, "-:1 E4+G4:1 -:1 E4+G4:1", "-:1 C4+E4:1 -:1 C4+E4:1", "-:1 A3+C4:1 -:1 A3+C4:1", "-:1 B3+D4:1 -:1 B3+D4:1"),
    p("oboe", 0.25, "E5:1 G5:1 E5:1 D5:1", "C5:2 A4:2", "A4:1 C5:1 F5:1 E5:1", "D5:3 -:1", "G5:1.5 E5:0.5 C5:2", "E5:1 D5:1 C5:1 A4:1", "F4:1 A4:1 C5:1 D5:1", "G4:3 -:1", ...rest(8)),
    p("flute", 0.22, ...rest(8), "G5:1 E5:1 C5:2", "A5:1.5 G5:0.5 E5:2", "F5:1 E5:1 D5:1 C5:1", "D5:2 B4:2", "E5:2 G5:2", "C5:1 E5:1 A5:2", "A5:1 F5:1 E5:1 D5:1", "C5:3 -:1"),
    p("congo", 0.12, "L:1 H:0.5 H:0.5 L:1 H:1"),
  ] },
  /** A settlement by night: an upright piano, somewhere indoors. */
  townNight: { bpm: 70, bars: 8, room: 0.3, parts: [
    p("piano", 0.3, "C3:1 G3:1 E4:2", "A2:1 E3:1 C4:2", "F2:1 C3:1 A3:2", "G2:1 D3:1 B3:2"),
    p("piano", 0.35, "G4:2 E4:1 D4:1", "C4:3 -:1", "A4:2 F4:1 E4:1", "D4:4", "E4:1 G4:1 C5:2", "B4:1 A4:1 E4:2", "F4:2 A4:2", "G4:4"),
    p("cello", 0.14, "C3:4", "A2:4", "F2:4", "G2:4"),
  ] },
  /** Under a roof in a shop or a home: piano and clarinet. */
  inside: { bpm: 76, bars: 8, room: 0.12, parts: [
    p("piano", 0.28, "F2:1 A3+C4:1 C3:1 A3+C4:1", "E2:1 G3+B3:1 B2:1 G3+B3:1", "D2:1 F3+A3:1 A2:1 F3+A3:1", "G2:1 F3+B3:1 D3:1 F3+B3:1"),
    p("clarinet", 0.24, "-:2 C4:1 F4:1", "E4:3 D4:1", "F4:2 A4:2", "G4:4", "A4:2 G4:1 F4:1", "G4:2 E4:2", "D4:1 E4:1 F4:1 A4:1", "G4:3 -:1"),
  ] },
  /** The dungeon halls: low strings, a distant horn, a slow drum. */
  halls: { bpm: 52, bars: 16, room: 0.7, parts: [
    p("cello", 0.35, "D2+A2:8", "C2+G2:8", "D2+A2:8", "E2+B2:8", "F2+C3:8", "E2+B2:8", "D2+A2:8", "D2+A2:8"),
    p("horn", 0.2, ...rest(4), "D3:3 F3:1", "E3:4", ...rest(3), "A3:2 G3:2", "F3:3 E3:1", "D3:4", ...rest(2), "A2:4", "-:4"),
    p("harp", 0.22, "-:2 D4:1 A4:1", "-:4", "-:3 E4:1", "-:4", "-:1 F4:1 -:2", "-:4", "B4:1 -:3", "-:4"),
    p("drum", 0.22, "H:1 -:7"),
  ] },
  /** The old quarry, deeper still: bassoon and plucked bass in a lot of empty space. */
  deep: { bpm: 56, bars: 16, room: 0.8, parts: [
    p("bass", 0.45, "A1:1 -:3", "-:2 E2:1 -:1", "A1:1 -:3", "-:4", "F2:1 -:3", "-:2 C2:1 -:1", "E2:1 -:3", "-:4"),
    p("bassoon", 0.28, ...rest(2), "A2:2 C3:2", "B2:4", ...rest(4), "E3:2 D3:2", "C3:3 B2:1", "A2:4", ...rest(5)),
    p("cello", 0.2, "A1+E2:16", "F1+C2:8", "E1+B1:8"),
    p("harp", 0.18, "-:7 E5:1", "-:5 B4:1 -:2"),
  ] },
  /** Goblin country: hand drums and a sly bassoon. */
  camp: { bpm: 108, bars: 8, room: 0.2, parts: [
    p("congo", 0.45, "L:1 H:0.5 H:0.5 L:0.5 L:0.5 H:1"),
    p("drum", 0.3, "H:2 H:1.5 H:0.5"),
    p("bass", 0.45, "D2:1 -:1 D2:0.5 A1:0.5 C2:1"),
    p("bassoon", 0.3, "D3:1 F3:0.5 E3:0.5 D3:1 A2:1", "D3:0.5 D3:0.5 F3:1 G3:2", "A3:1 G3:0.5 F3:0.5 E3:1 C3:1", "D3:3 -:1", ...rest(4)),
  ] },
} satisfies Record<string, Theme>;

export type ThemeName = keyof typeof THEMES;
