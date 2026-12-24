// Fuel for an actor's body. This is NOT the gear slot called "core", nor the
// aether core consumed by the tutorial circle.
//
// A core is made from a gem or crystal, and the kind of stone sets its tier
// (docs/world/golem-cores.md): common stones tier 1, rare ones tier 2. A body
// runs on any core of its family at or above its own tier (content/actors.ts:
// `power`), so a rare core in a common golem works; it is only a waste.
import type { ItemId } from "./items";

/**
 * What a core looks like in the body that holds it: the window in its hatch,
 * the glow through its back vent, its sparks and its light on the floor.
 * `color` alone is enough: workerArt.ts (coreRamp) works the rest out from it.
 * The others are for a core painted by hand. Colours are #rgb or #rrggbb.
 */
export interface CoreLook {
  /** The core at full glow. */
  color: string;
  /** The bright spot in it. */
  hot?: string;
  /** Seated but unlit: the stone, and its shaded corner. */
  unlit?: string;
  dark?: string;
  /** Its sparks: two bright ones, and one as it dies. */
  sparks?: [string, string, string];
  /** Its light on the floor (0..1 each). */
  light?: [number, number, number];
}

export interface PowerCoreDef {
  family: string;
  tier: number;
  look: CoreLook;
  effects?: { speed?: number; harvest?: number };
  /** A stand-in for testing: flat-coloured, and only the debug menu gives it out. */
  placeholder?: true;
}

const placeholder = (tier: number, color: string): PowerCoreDef => ({ family: "golem", tier, look: { color }, placeholder: true });

export const POWER_CORES: Partial<Record<ItemId, PowerCoreDef>> = {
  ruby_core: {
    family: "golem", tier: 2,
    look: { color: "#ff2442", hot: "#ffa0aa", unlit: "#640f26", dark: "#3a0c16", sparks: ["#ff5a70", "#ffc0c8", "#8a3040"], light: [1, 0.38, 0.34] },
  },
  // common stones
  quartz_core: placeholder(1, "#e6e8f0"),
  garnet_core: placeholder(1, "#c43a18"),
  amethyst_core: placeholder(1, "#a050f0"),
  agate_core: placeholder(1, "#e09040"),
  // rare stones
  sapphire_core: placeholder(2, "#2c60ff"),
  emerald_core: placeholder(2, "#20d068"),
  diamond_core: placeholder(2, "#80f0ff"),
};

/** The look of the core in a socket (undefined: the socket is empty). */
export const coreLook = (item: ItemId | null | undefined): CoreLook | undefined => (item ? POWER_CORES[item]?.look : undefined);
