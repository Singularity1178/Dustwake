// Settings and accessibility (pure model; storage injected). One registry: a
// later feature registers its options here (registerSetting) and they appear on
// the settings screen (screens/system.ts) and are saved with the rest. Values
// persist in localStorage ("dustwake.settings") in the browser; tests pass none.
//
// Key remapping covers the play screen's actions (Game.act / Game.held). Menus
// keep their own keys, as before. Colour-blind-safe palettes recolour the vision
// overlay's categories and the UI's alert / selection colours.
import { VISION_MARKS, VISION_MARK_IDS, type VisionMark } from "../content/vision";

export type SettingValue = number | boolean | string;
export type SettingCategory = "audio" | "display" | "access" | "game";

export interface SettingDef {
  id: string;
  label: string;
  category: SettingCategory;
  kind: "slider" | "toggle" | "choice";
  def: SettingValue;
  min?: number;
  max?: number;
  step?: number;
  options?: { value: string; label: string }[];
  help?: string;
  /** What follows a slider's value (a slider that runs to 100 shows "%" without it). */
  unit?: string;
  /** Display only: a subsection of the category (Graphics). Options with none are the category's own (General). */
  section?: "graphics";
  /** Graphics only: which page of the subsection it is on (GRAPHICS_GROUPS). */
  group?: string;
  /** Shown only while this is true (reads the current values), e.g. bloom's strength only while bloom is on. */
  show?: (get: (id: string) => SettingValue) => boolean;
}

export const SETTING_CATEGORIES: { id: SettingCategory; label: string }[] = [
  { id: "audio", label: "Audio" }, { id: "display", label: "Display" }, { id: "access", label: "Accessibility" }, { id: "game", label: "Game" },
];

/** The pages of Display > Graphics, with the note a page shows while some of its options are hidden. */
export const GRAPHICS_GROUPS: { id: string; label: string; note?: (get: (id: string) => SettingValue) => string | null }[] = [
  { id: "light", label: "Lighting", note: (g) => (g("gfxLight") === "classic" ? "Bloom and the vignette belong to Enhanced lighting." : null) },
  { id: "shadow", label: "Shadows", note: (g) => (g("gfxLight") === "classic" ? "Cast and contact shadows belong to Enhanced lighting." : null) },
  { id: "art", label: "World art" },
  { id: "fx", label: "Effects" },
  { id: "detail", label: "Detail", note: (g) => (g("gfxLight") === "classic" ? "The detail options belong to Enhanced lighting." : null) },
];

/** Presets for the graphics options: what each sets (anything it leaves out goes to its default). */
export const GRAPHICS_PRESETS: { id: string; label: string; values: Record<string, SettingValue>; help: string }[] = [
  { id: "classic", label: "Classic", help: "The game as it looked before cast shadows: classic lighting in 6 bands, painted ground shadows, and the narrower wall shade.",
    values: { gfxLight: "classic", gfxSteps: "6", gfxPainted: true, gfxWallShade: "classic" } },
  { id: "low", label: "Low", help: "Classic lighting and painted shadows, no foliage sway and fewer particles: the lightest on the machine.",
    values: { gfxLight: "classic", gfxSteps: "6", gfxPainted: true, gfxSway: false, gfxParticles: 30 } },
  { id: "medium", label: "Medium", help: "Enhanced lighting with contact and sun shadows, and without bloom, the vignette, building and lamp shadows.",
    values: { gfxBloom: false, gfxVignette: false, gfxWallSh: false, gfxLampSh: false, gfxParticles: 60 } },
  { id: "high", label: "High", help: "Everything on, as designed.", values: {} },
  { id: "epic", label: "Epic", help: "High, and all the detail: 18 light bands, deeper shade at the foot of walls and houses, rich contact shadows, houses throwing the shadow of their roofs, exact shadows of the golem and the folk, soft distant shadows, soft light blocking, surface relief, warm sun against cool shade, a wide bloom halo and daylight through open doors. The heaviest on the machine.",
    values: { gfxSteps: "18", gfxWallShade: "deep", gfxContactRich: true, gfxRoofSh: true, gfxActorSh: true, gfxSoftSh: true, gfxSoftBlock: true, gfxRelief: true, gfxSkySplit: true, gfxBloomWide: true, gfxDoorLight: true } },
];
/** The options a preset covers (the sliders for brightness, lamps, shadow and bloom strength and flicker stay as set). */
export const GRAPHICS_PRESET_KEYS = ["gfxLight", "gfxSteps", "gfxBloom", "gfxVignette", "gfxContact", "gfxSun", "gfxWallSh", "gfxLampSh", "gfxPainted", "gfxWallShade", "gfxSway", "gfxParticles",
  "gfxContactRich", "gfxRoofSh", "gfxActorSh", "gfxSoftSh", "gfxSoftBlock", "gfxRelief", "gfxSkySplit", "gfxBloomWide", "gfxDoorLight"];

const REGISTRY: SettingDef[] = [];

/** Add an option (once per id). Later features call this from their own module. */
export function registerSetting(d: SettingDef) {
  if (!REGISTRY.some((x) => x.id === d.id)) REGISTRY.push(d);
}
export const settingDefs = (): readonly SettingDef[] => REGISTRY;
export const settingDef = (id: string) => REGISTRY.find((d) => d.id === id);

const DEFS: SettingDef[] = [
  { id: "volMaster", label: "Master volume", category: "audio", kind: "slider", def: 100, min: 0, max: 100, step: 5 },
  { id: "volSfx", label: "Effects", category: "audio", kind: "slider", def: 100, min: 0, max: 100, step: 5 },
  { id: "volAmbient", label: "Ambience", category: "audio", kind: "slider", def: 100, min: 0, max: 100, step: 5 },
  { id: "uiScale", label: "UI scale", category: "display", kind: "choice", def: "large", options: [{ value: "compact", label: "Compact" }, { value: "normal", label: "Normal" }, { value: "large", label: "Large" }], help: "Size of the whole interface: the HUD and every menu, panel, slot and line of text together. Large is the full size and the default; Normal is three quarters of it, Compact half." },
  // ---- Display > Graphics. Every one of these switches or scales something the renderer already did; nothing here draws.
  // (Lighting: view/worldRenderer.ts and light.ts. Shadows: view/shadows.ts. World art: art/tiles.ts. Resolved into view/gfx.ts by Game.applySettings.)
  { id: "gfxLight", label: "Lighting", category: "display", section: "graphics", group: "light", kind: "choice", def: "enhanced", options: [{ value: "enhanced", label: "Enhanced" }, { value: "classic", label: "Classic" }], help: "Enhanced: the full lighting pass, with cast shadows, contact shadows, soft highlights, bloom and a vignette. Classic: the plain lighting of before it, the ambient light plus the lamps and nothing standing in the light." },
  { id: "gfxRenderer", label: "Renderer", category: "display", section: "graphics", group: "light", kind: "choice", def: "auto", options: [{ value: "auto", label: "Auto" }, { value: "gpu", label: "GPU" }, { value: "cpu", label: "CPU" }], help: "What works out the light and shadows of every frame. GPU: the graphics card, in WebGL shaders, which is much the faster where there are many lamps. CPU: the original engine. Auto uses the graphics card when the browser offers a real one. Both draw the same picture." },
  { id: "gfxSteps", label: "Light bands", category: "display", section: "graphics", group: "light", kind: "choice", def: "10", options: [{ value: "4", label: "4" }, { value: "6", label: "6" }, { value: "10", label: "10" }, { value: "16", label: "16" }, { value: "18", label: "18" }], help: "How many dithered steps of brightness the light is drawn in. Fewer is chunkier and grainier, more is smoother. Classic lighting was drawn in 6; Epic draws 18." },
  { id: "gfxBright", label: "Ambient light", category: "display", section: "graphics", group: "light", kind: "slider", unit: "%", def: 100, min: 60, max: 140, step: 5, help: "Scales the ambient light: the sky by day and the dark of the halls and the night. 100% is as designed." },
  { id: "gfxLamp", label: "Lamp strength", category: "display", section: "graphics", group: "light", kind: "slider", unit: "%", def: 100, min: 50, max: 150, step: 10, help: "Scales every lamp, torch, rune and the golem's own eye light against the ambient. 100% is as designed." },
  { id: "gfxBloom", label: "Bloom", category: "display", section: "graphics", group: "light", kind: "toggle", def: true, show: (g) => g("gfxLight") === "enhanced", help: "A soft halo round flames, lamps, lit windows and runes." },
  { id: "gfxBloomAmt", label: "Bloom strength", category: "display", section: "graphics", group: "light", kind: "slider", unit: "%", def: 100, min: 25, max: 200, step: 25, show: (g) => g("gfxLight") === "enhanced" && !!g("gfxBloom"), help: "How bright the halo is. 100% is as designed." },
  { id: "gfxVignette", label: "Vignette", category: "display", section: "graphics", group: "light", kind: "toggle", def: true, show: (g) => g("gfxLight") === "enhanced", help: "A faint darkening toward the corners of the view." },

  { id: "gfxContact", label: "Contact shadows", category: "display", section: "graphics", group: "shadow", kind: "toggle", def: true, show: (g) => g("gfxLight") === "enhanced", help: "A soft dark patch under props, people and the golem, where they stand on the ground." },
  { id: "gfxSun", label: "Sun and moon shadows", category: "display", section: "graphics", group: "shadow", kind: "toggle", def: true, show: (g) => g("gfxLight") === "enhanced", help: "What stands outdoors throws a shadow along the sun by day and the moon by night. It swings with the hour." },
  { id: "gfxWallSh", label: "Building shadows", category: "display", section: "graphics", group: "shadow", kind: "toggle", def: true, show: (g) => g("gfxLight") === "enhanced", help: "Houses, the town wall and the ruins throw their shadow across the ground outdoors." },
  { id: "gfxLampSh", label: "Lamp shadows", category: "display", section: "graphics", group: "shadow", kind: "toggle", def: true, show: (g) => g("gfxLight") === "enhanced", help: "What stands near a lamp, a brazier or the golem's light throws a shadow away from it." },
  { id: "gfxShadowAmt", label: "Shadow strength", category: "display", section: "graphics", group: "shadow", kind: "slider", unit: "%", def: 100, min: 25, max: 150, step: 25, show: (g) => g("gfxLight") === "enhanced", help: "How dark the shadows are. 100% is as designed." },
  { id: "gfxPainted", label: "Painted ground shadows", category: "display", section: "graphics", group: "shadow", kind: "toggle", def: false, help: "The soft shadow blobs painted under props, people and the golem, as before shadows were cast. They are in addition to cast shadows, so turn them off in Enhanced lighting unless you want both." },

  { id: "gfxWallShade", label: "Wall edge shading", category: "display", section: "graphics", group: "art", kind: "choice", def: "soft", options: [{ value: "soft", label: "Soft" }, { value: "deep", label: "Deep" }, { value: "classic", label: "Classic" }, { value: "off", label: "Off" }], help: "The shade baked into the floor at the foot of walls and beside them. Soft eases out over half a tile and fills inner corners; Deep reaches most of a tile, pools in the corners of rooms and shades the ground round the foot of houses and under their eaves; Classic is the narrower shade of before; Off leaves the floor unshaded." },
  { id: "gfxTownBlend", label: "Blended town ground", category: "display", section: "graphics", group: "art", kind: "toggle", def: true, help: "Westwake's open ground as one continuous blended surface of turf, soil and paving. Off: the floor art picked tile by tile, as before." },
  { id: "gfxSway", label: "Foliage sway", category: "display", section: "graphics", group: "art", kind: "toggle", def: true, help: "Trees and bushes shift in the wind." },

  // ---- Detail (the Epic preset): each one draws more of what the enhanced pass already draws. Off by default (High).
  { id: "gfxContactRich", label: "Rich contact shadows", category: "display", section: "graphics", group: "detail", kind: "toggle", def: false, show: (g) => g("gfxLight") === "enhanced" && !!g("gfxContact"), help: "Deeper contact shadow: every prop stands in a pool of shade under it and just in front of it, deeper under tables, stalls and trees, lamp posts and braziers shade the floor right under their base, and feet, legs and wheels press a crease into the floor." },
  { id: "gfxRoofSh", label: "Traced roof shadows", category: "display", section: "graphics", group: "detail", kind: "toggle", def: false, show: (g) => g("gfxLight") === "enhanced" && !!g("gfxWallSh"), help: "Houses throw the shadow of their walls and roofs, eaves and ridge, instead of a block of one height. The golem, the folk and the props standing in a house's shadow are shaded by it too (never by their own)." },
  { id: "gfxActorSh", label: "Exact actor shadows", category: "display", section: "graphics", group: "detail", kind: "toggle", def: false, show: (g) => g("gfxLight") === "enhanced", help: "The golem, the townsfolk, the guardian and the shopkeepers throw shadows of their real outline in every pose of their animation, instead of a rounded column." },
  { id: "gfxSoftSh", label: "Soft distant shadows", category: "display", section: "graphics", group: "detail", kind: "toggle", def: false, show: (g) => g("gfxLight") === "enhanced" && !!g("gfxLampSh"), help: "A lamp's shadow is crisp where its light is close, and blurrier and fainter the farther the light stands from what throws it, softening toward its tip." },
  { id: "gfxSoftBlock", label: "Soft light blocking", category: "display", section: "graphics", group: "detail", kind: "toggle", def: false, show: (g) => g("gfxLight") === "enhanced", help: "Pillars, rubble and tall props (shelves, statues, forges, stalls, trees) dim the lamplight behind them partly, instead of blocking it or letting it all through." },
  { id: "gfxRelief", label: "Surface relief", category: "display", section: "graphics", group: "detail", kind: "toggle", def: false, show: (g) => g("gfxLight") === "enhanced", help: "Walls, roofs, props and people are lit by which way they face the sun and the lamps, and the floor's stones and boards show a faint relief." },
  { id: "gfxSkySplit", label: "Sky and sun light", category: "display", section: "graphics", group: "detail", kind: "toggle", def: false, show: (g) => g("gfxLight") === "enhanced", help: "Outdoors, shade is lit by the cool sky while direct sunlight is warm, going golden at dawn and dusk." },
  { id: "gfxBloomWide", label: "Wide bloom halo", category: "display", section: "graphics", group: "detail", kind: "toggle", def: false, show: (g) => g("gfxLight") === "enhanced" && !!g("gfxBloom"), help: "A second, wider and fainter halo round flames, lamps and runes." },
  { id: "gfxDoorLight", label: "Doorway daylight", category: "display", section: "graphics", group: "detail", kind: "toggle", def: false, help: "By day, the daylight through an open door spills a little way into the room." },

  { id: "interp", label: "Smooth motion", category: "display", section: "graphics", group: "fx", kind: "toggle", def: true, help: "Draw moving things between simulation ticks." },
  { id: "timeFx", label: "Time speed effects", category: "display", section: "graphics", group: "fx", kind: "toggle", def: true, help: "A look for each game speed so you can tell at a glance: a hush and a Paused label when paused, and a vignette with streaks at the screen edges as time speeds up (subtle at 2x, stronger at 4x and 8x)." },
  { id: "gfxParticles", label: "Particles", category: "display", section: "graphics", group: "fx", kind: "slider", unit: "%", def: 100, min: 0, max: 100, step: 10, help: "How many of the sparks, dust, debris, embers and motes are drawn. Dripping water keeps its sound." },
  { id: "gfxFlicker", label: "Light flicker", category: "display", section: "graphics", group: "fx", kind: "slider", unit: "%", def: 100, min: 0, max: 100, step: 10, help: "How much flames and lamps waver. 0% holds every light steady." },
  { id: "perf", label: "Show performance", category: "display", kind: "toggle", def: false, help: "Frame rate, ticks per frame, simulation time and LOD tiers." },
  { id: "shake", label: "Screen shake", category: "access", kind: "toggle", def: true },
  { id: "shakeAmt", label: "Shake strength", category: "access", kind: "slider", def: 100, min: 0, max: 100, step: 10 },
  { id: "flashes", label: "Bright flashes", category: "access", kind: "toggle", def: true, help: "Off: white flashes and strobes are dimmed to a soft fade." },
  { id: "palette", label: "Overlay colours", category: "access", kind: "choice", def: "default", options: [{ value: "default", label: "Default" }, { value: "deutan", label: "Deuteranopia" }, { value: "protan", label: "Protanopia" }, { value: "tritan", label: "Tritanopia" }, { value: "contrast", label: "High contrast" }], help: "Colour-blind-safe colours for the vision overlay, alerts and selection." },
  { id: "autosave", label: "Autosave", category: "game", kind: "choice", def: "5", options: [{ value: "0", label: "Off" }, { value: "2", label: "2 min" }, { value: "5", label: "5 min" }, { value: "10", label: "10 min" }], help: "Also saves on entering another area. Three older autosaves are kept." },
  { id: "discoveryFog", label: "Underground discovery fog", category: "game", kind: "toggle", def: true, help: "In the halls and in the rock below them, places the golem has never seen are black. Whatever has been seen on screen stays visible. Other areas are unchanged." },
  { id: "pauseOnAlert", label: "Pause on alert", category: "game", kind: "toggle", def: false, help: "An alert in the feed (a worker blocked) pauses the game." },
  { id: "pauseOnMenu", label: "Pause on menu", category: "game", kind: "toggle", def: false, help: "Opening the pack, a crafting station or the Esc menu pauses the world behind it. Off: the world keeps running while one is open, and the HUD stays in view (but out of reach)." },
  { id: "sprintMode", label: "Sprint", category: "game", kind: "choice", def: "hold", options: [{ value: "hold", label: "Hold" }, { value: "toggle", label: "Toggle" }], help: "Hold: the golem sprints while the sprint key (Shift) is held. Toggle: press it once to sprint and again to walk. Sprinting spends energy." },
  { id: "lod", label: "Simulation LOD", category: "game", kind: "toggle", def: true, help: "Step off-screen actors at a lower rate (needed for large populations)." },
];
DEFS.forEach(registerSetting);

/** The play screen's remappable actions. */
export type Action = "up" | "down" | "left" | "right" | "sprint" | "slam" | "interact" | "tend" | "core" | "scan" | "turn" | "pack" | "schematic" | "save" | "load" | "pause";

export const ACTIONS: { id: Action; label: string }[] = [
  { id: "up", label: "Move up" }, { id: "down", label: "Move down" }, { id: "left", label: "Move left" }, { id: "right", label: "Move right" }, { id: "sprint", label: "Sprint" },
  { id: "slam", label: "Slam (both arms)" },
  { id: "interact", label: "Interact / use" }, { id: "tend", label: "Repair / clean" }, { id: "core", label: "Slot / remove core" }, { id: "scan", label: "Vision mode" },
  { id: "turn", label: "Turn what is being placed" },
  { id: "pack", label: "Pack" }, { id: "schematic", label: "Schematic" },
  { id: "save", label: "Quick save" }, { id: "load", label: "Continue (load latest)" }, { id: "pause", label: "Pause / resume" },
];

/** The keys every action had before remapping existed (KeyboardEvent.key, lowercased). */
export const DEFAULT_KEYS: Record<Action, string[]> = {
  up: ["w", "arrowup"], down: ["s", "arrowdown"], left: ["a", "arrowleft"], right: ["d", "arrowright"], sprint: ["shift"], slam: [" "],
  interact: ["e", "enter"], tend: ["f"], core: ["c"], scan: ["z"], turn: ["r"], pack: ["i", "tab"], schematic: ["m"],
  save: ["k"], load: ["l"], pause: ["p"],
};

/** "arrowup" -> "Up", " " -> "Space". */
export function keyLabel(k: string): string {
  const named: Record<string, string> = { " ": "Space", arrowup: "Up", arrowdown: "Down", arrowleft: "Left", arrowright: "Right", enter: "Enter", tab: "Tab", escape: "Esc", backspace: "Backspace" };
  return named[k] ?? (k.length === 1 ? k.toUpperCase() : k.charAt(0).toUpperCase() + k.slice(1));
}

/** A colour for every mark of golem vision (content/vision.ts), and those of the alerts and the selection. */
export interface Palette extends Record<VisionMark, string> { alert: string; warn: string; info: string; select: string }

/** Okabe-Ito based sets for the common colour-vision deficiencies, and a high-contrast set. */
export const PALETTES: Record<string, Palette> = {
  default: { ...(Object.fromEntries(VISION_MARK_IDS.map((m) => [m, VISION_MARKS[m].color])) as Record<VisionMark, string>), alert: "#ff6a5a", warn: "#f0c060", info: "#8ac8e8", select: "#f0d890" },
  deutan: { relic: "#f0e442", menu: "#56b4e9", plan: "#cc79a7", lore: "#f3e7c6", use: "#9aa7b0", friendly: "#3d8bff", neutral: "#f2f2f2", hostile: "#e8691a", creature: "#c9a227", alert: "#d55e00", warn: "#e69f00", info: "#56b4e9", select: "#f0e442" },
  protan: { relic: "#f0e442", menu: "#56b4e9", plan: "#b48cff", lore: "#f3e7c6", use: "#9aa7b0", friendly: "#3d8bff", neutral: "#f2f2f2", hostile: "#e69f00", creature: "#a8a060", alert: "#d55e00", warn: "#f0e442", info: "#56b4e9", select: "#ffffff" },
  tritan: { relic: "#ff9ec8", menu: "#00c0c0", plan: "#e07bff", lore: "#ffe3dc", use: "#9fb4b4", friendly: "#4fe0a8", neutral: "#f0f0f0", hostile: "#ff3b3b", creature: "#d99a8c", alert: "#ff3030", warn: "#ff9ec8", info: "#00c0c0", select: "#ffffff" },
  contrast: { relic: "#ffff00", menu: "#00ffff", plan: "#ff40ff", lore: "#ffe0a0", use: "#b8b8b8", friendly: "#00ff40", neutral: "#ffffff", hostile: "#ff2020", creature: "#ff9030", alert: "#ff2020", warn: "#ffff00", info: "#00ffff", select: "#ffffff" },
};

/** Recolour golem vision's marks (content/vision.ts) to a palette. */
export function applyPalette(id: string): Palette {
  const p = PALETTES[id] ?? PALETTES.default;
  for (const k of VISION_MARK_IDS) VISION_MARKS[k].color = p[k];
  return p;
}

export interface KvSync { getItem(k: string): string | null; setItem(k: string, v: string): void }
const KEY = "dustwake.settings";

export class Settings {
  private values = new Map<string, SettingValue>();
  keymap: Record<Action, string[]> = cloneKeys(DEFAULT_KEYS);
  private listeners: ((id: string) => void)[] = [];

  constructor(private storage: KvSync | null = null) { this.load(); }

  get(id: string): SettingValue {
    if (this.values.has(id)) return this.values.get(id)!;
    return settingDef(id)?.def ?? false;
  }
  num(id: string) { return Number(this.get(id)); }
  bool(id: string) { return !!this.get(id); }
  str(id: string) { return String(this.get(id)); }

  set(id: string, v: SettingValue) {
    const d = settingDef(id);
    if (d?.kind === "slider" && typeof v === "number") v = Math.max(d.min ?? 0, Math.min(d.max ?? 100, Math.round(v / (d.step ?? 1)) * (d.step ?? 1)));
    if (d?.kind === "choice" && !d.options?.some((o) => o.value === v)) return;
    if (this.get(id) === v) return;
    this.values.set(id, v);
    this.save();
    for (const f of this.listeners) f(id);
  }

  onChange(f: (id: string) => void) { this.listeners.push(f); }

  /** The graphics preset the options add up to, or "custom". */
  graphicsPreset(): string {
    for (const p of GRAPHICS_PRESETS) if (GRAPHICS_PRESET_KEYS.every((k) => this.get(k) === (p.values[k] ?? settingDef(k)?.def))) return p.id;
    return "custom";
  }
  /** Set every option a preset covers. */
  applyGraphicsPreset(id: string) {
    const p = GRAPHICS_PRESETS.find((x) => x.id === id);
    if (p) for (const k of GRAPHICS_PRESET_KEYS) this.set(k, p.values[k] ?? settingDef(k)!.def);
  }
  /** Every Graphics option back to its default. */
  resetGraphics() { for (const d of REGISTRY) if (d.section === "graphics") this.set(d.id, d.def); }

  keys(a: Action): string[] { return this.keymap[a] ?? DEFAULT_KEYS[a]; }

  /** Make `key` the first key of `a`; it is taken off any other action, so no key does two things in play. */
  bind(a: Action, key: string) {
    for (const other of Object.keys(this.keymap) as Action[]) if (other !== a) this.keymap[other] = this.keymap[other].filter((k) => k !== key);
    this.keymap[a] = [key, ...this.keymap[a].filter((k) => k !== key)].slice(0, 3);
    this.save();
    for (const f of this.listeners) f("keys");
  }
  resetKeys() { this.keymap = cloneKeys(DEFAULT_KEYS); this.save(); for (const f of this.listeners) f("keys"); }
  resetAll() { this.values.clear(); this.resetKeys(); for (const f of this.listeners) f("*"); }

  load() {
    let raw: string | null = null;
    try { raw = this.storage?.getItem(KEY) ?? null; } catch { raw = null; }
    if (!raw) return;
    try {
      const o = JSON.parse(raw) as { values?: Record<string, SettingValue>; keys?: Partial<Record<Action, string[]>> };
      for (const [k, v] of Object.entries(o.values ?? {})) this.values.set(k, v);
      const kept = new Set<string>(), fresh: Action[] = [];
      for (const a of Object.keys(DEFAULT_KEYS) as Action[]) {
        const ks = o.keys?.[a];
        if (Array.isArray(ks) && ks.every((k) => typeof k === "string")) { this.keymap[a] = ks.slice(0, 3); for (const k of this.keymap[a]) kept.add(k); }
        else fresh.push(a);
      }
      // an action newer than this record does not take a key the player had already given to something else
      for (const a of fresh) this.keymap[a] = this.keymap[a].filter((k) => !kept.has(k));
    } catch { /* a damaged settings record: defaults */ }
  }
  save() {
    try { this.storage?.setItem(KEY, JSON.stringify({ values: Object.fromEntries(this.values), keys: this.keymap })); } catch { /* storage full or blocked */ }
  }
}

const cloneKeys = (k: Record<Action, string[]>) => Object.fromEntries(Object.entries(k).map(([a, ks]) => [a, [...ks]])) as Record<Action, string[]>;

/** localStorage when there is one (the browser), else nothing (Node). */
export function browserStorage(): KvSync | null {
  try { return (globalThis as { localStorage?: KvSync }).localStorage ?? null; } catch { return null; }
}
