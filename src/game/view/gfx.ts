// The graphics options, resolved (Settings > Display > Graphics). Presentation only: nothing here is saved with a world,
// and nothing in the sim reads it.
//
// ui/settings.ts holds the options as the player sets them (ids, labels, defaults, presets). Game.applySettings calls
// applyGfx whenever one changes, and the renderer reads the plain numbers and flags below each frame, so it never
// parses a setting string in its hot path. Every option switches or scales something that was already drawn:
//   lighting / bloom / vignette / shadows   view/worldRenderer.ts, light.ts (Lighting.compose), view/shadows.ts
//   painted ground shadows                  view/actors.ts, view/worldRenderer.ts (the blobs drawn before shadows were cast)
//   golem sprites                           golemStyle.ts
//   wall edge shading, blended town ground  art/tiles.ts (bakeStyle: needs the floor re-baked, AreaView.rebake)
//   foliage sway, light flicker, particles  view/worldRenderer.ts, game.ts, view/particles.ts
import type { Settings } from "../ui/settings";
import { setGolemStyle } from "../golemStyle";
import { bakeStyle, type WallShade } from "../art/tiles";

export interface Gfx {
  /** Enhanced lighting (cast + contact shadows, soft shoulder, bloom, vignette) rather than the plain compose. */
  enhanced: boolean;
  /** Dithered brightness steps. */
  steps: number;
  /** Multipliers on the ambient light and on every lamp. */
  ambient: number; lamps: number;
  /** Bloom strength factor (0: off) and the vignette. */
  bloom: number; vignette: boolean;
  /** Which shadows are cast, and how strong. */
  contact: boolean; sun: boolean; walls: boolean; lampShadows: boolean; shadowK: number;
  /** The soft blobs painted under things, as before shadows were cast. */
  painted: boolean;
  /** Foliage sways; lights flicker this much (0..1); this share of particles is drawn (0..1). */
  sway: boolean; flicker: number; particles: number;
}

export const GFX_DEFAULTS: Readonly<Gfx> = {
  enhanced: true, steps: 10, ambient: 1, lamps: 1, bloom: 1, vignette: true,
  contact: true, sun: true, walls: true, lampShadows: true, shadowK: 1, painted: false,
  sway: true, flicker: 1, particles: 1,
};

/** The live values (the defaults until a Game applies its settings). */
export const gfx: Gfx = { ...GFX_DEFAULTS };

/** Read the options into `gfx`, the golem style and the floor bake style. Returns true if the floor's bake style changed. */
export function applyGfx(s: Settings): boolean {
  gfx.enhanced = s.str("gfxLight") !== "classic";
  gfx.steps = Number(s.str("gfxSteps")) || 10;
  gfx.ambient = s.num("gfxBright") / 100;
  gfx.lamps = s.num("gfxLamp") / 100;
  gfx.bloom = s.bool("gfxBloom") ? s.num("gfxBloomAmt") / 100 : 0;
  gfx.vignette = s.bool("gfxVignette");
  gfx.contact = s.bool("gfxContact");
  gfx.sun = s.bool("gfxSun");
  gfx.walls = s.bool("gfxWallSh");
  gfx.lampShadows = s.bool("gfxLampSh");
  gfx.shadowK = s.num("gfxShadowAmt") / 100;
  gfx.painted = s.bool("gfxPainted");
  gfx.sway = s.bool("gfxSway");
  gfx.flicker = s.num("gfxFlicker") / 100;
  gfx.particles = s.num("gfxParticles") / 100;
  setGolemStyle(s.str("gfxGolem"));
  const shade = (["soft", "classic", "off"].includes(s.str("gfxWallShade")) ? s.str("gfxWallShade") : "soft") as WallShade;
  const blend = s.bool("gfxTownBlend");
  const changed = bakeStyle.wallShade !== shade || bakeStyle.townBlend !== blend;
  bakeStyle.wallShade = shade;
  bakeStyle.townBlend = blend;
  return changed;
}
