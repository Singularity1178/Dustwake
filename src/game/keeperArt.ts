// Shopkeepers' sprites (presentation). Each shop's keeper is dressed for the trade (folkArt.ts: the smith, armourer,
// jeweller, tailor, innkeeper and guild clerk outfits) and takes their face from their name, so every new world has
// its own six people behind the counters.
//
// To change a keeper's art, give KEEPER_ART another painter under the shop's id ("smithy", "armory", "jeweler",
// "tailor", "tavern", "guild": content/shops.ts). It gets a Pen (called twice: albedo, then emissive), the keeper's
// feet (x, y) and a KeeperPose (which way they face, what they are doing: sim/shops.ts KeeperState.state, whether
// they are walking, the animation clock). Nothing else needs to change: view/actors.ts draws every actor whose
// ActorDef art key is "keeper" through `keeperPainter`, in the scene and in scan mode alike.
import type { Pen } from "./util";
import type { Facing } from "./golem";
import { drawText, textWidth } from "./font";
import { FolkGrid, paintFolk, POSE_RATE, SMOOTH, WALK_FRAMES, type Outfit } from "./folkArt";
import { drawRuns, type Runs } from "./art/sculpt";
import { hash01 } from "./content/daycycle";
import { NAMES } from "./content/folk";
import type { FolkLook, FolkPose } from "./sim/folk";

export interface KeeperPose {
  facing: Facing;
  /** "tend" (at the counter), "serve" (with a customer), "tidy" / "back" (to the shelves and back). Never "away": that is not drawn. */
  state: string;
  moving: boolean;
  /** Walking cadence, and the animation clock (seconds). */
  phase: number; t: number;
  /** The keeper's name ("EDDA MARSH"): their face, hair and build follow from it. */
  name?: string;
}
export type KeeperPainter = (p: Pen, x: number, y: number, pose: KeeperPose) => void;

/** The face a name gives. */
function lookOf(name: string, outfit: Outfit): FolkLook {
  const h = (salt: number) => hash01(`keeper:${name}`, salt);
  const fem = (NAMES.given as readonly string[]).indexOf(name.split(" ")[0]) >= 20 ? 1 : 0;
  return {
    skin: Math.floor(h(1) * 6), hair: Math.floor(h(2) * 7), style: fem ? 1 + Math.floor(h(3) * 2) : [0, 0, 3][Math.floor(h(3) * 3)],
    beard: !fem && (outfit === "smith" || h(4) < 0.4) ? 1 + Math.floor(h(5) * 2) : 0,
    build: Math.floor(h(6) * 3), tall: h(7) < 0.4 ? 1 : 0, cloth: 0, trim: 0, hat: 0, acc: 0, fem,
  };
}

/** Each trade's habit while waiting at the counter: now and then, for a few seconds. */
const HABIT: Record<Outfit & string, FolkPose | undefined> = {
  smith: "hammer", armourer: "lean", jeweller: "browse", tailor: "stretch", innkeeper: "warm", clerk: "note",
} as Record<string, FolkPose>;

const cache = new Map<string, Runs>();
function painter(outfit: Outfit): KeeperPainter {
  return (p, x, y, k) => {
    const name = k.name ?? "", off = hash01(name, 9) * 10, habit = HABIT[outfit];
    const pose: FolkPose = k.moving ? "walk" : k.state === "serve" ? "chat" : k.state === "tidy" ? "browse"
      : habit && (k.t + off) % 9 < 2.8 ? habit : "stand";
    const rate = POSE_RATE[pose] ?? 0, n = SMOOTH.has(pose) ? 2 : 1;
    const frame = pose === "walk" ? Math.floor(k.phase * 2) % WALK_FRAMES : rate ? Math.floor((k.t * rate + off) * n) % (2 * n) : 0;
    const blink = (k.t + off) % 3.9 < 0.13;
    const key = `${outfit}|${name}|${k.facing}|${pose}|${frame}|${+blink}`;
    let runs = cache.get(key);
    if (!runs) {
      if (cache.size > 1500) cache.clear();
      const gd = new FolkGrid();
      paintFolk(gd, outfit, lookOf(name, outfit), "adult", { facing: k.facing, head: null, pose, frame, carry: false, lantern: false, pole: false, blink });
      cache.set(key, (runs = gd.runs()));
    }
    p.ox = x; p.oy = y; p.flip = false;
    drawRuns(p, runs);
  };
}

/** What each shop's keeper wears, by shop id; `default` is what a new shop falls back on until it has its own trade's dress. */
const DRESS: Record<string, Outfit> = { smithy: "smith", armory: "armourer", jeweler: "jeweller", tailor: "tailor", tavern: "innkeeper", guild: "clerk", default: "clerk" };
/** A keeper as the portraits paint them (portraitArt.ts): their outfit, and the face their name gives. */
export const keeperDress = (shop: string, name: string): { outfit: Outfit; look: FolkLook } => { const outfit = DRESS[shop] ?? DRESS.default; return { outfit, look: lookOf(name, outfit) }; };

/** Painters by shop id. */
export const KEEPER_ART: Record<string, KeeperPainter> = Object.fromEntries(Object.entries(DRESS).map(([shop, outfit]) => [shop, painter(outfit)]));
export const keeperPainter = (shop: string): KeeperPainter => KEEPER_ART[shop] ?? KEEPER_ART.default;

/** The card stood on a counter out of hours (drawn by the host on the world layer; `x`: its middle, `y`: its foot). */
export function drawClosedSign(ctx: CanvasRenderingContext2D, x: number, y: number) {
  const w = textWidth("CLOSED") + 6, bx = Math.round(x - w / 2), by = y - 10;
  ctx.fillStyle = "#1a1418"; ctx.fillRect(bx, by, w, 10);
  ctx.fillStyle = "#b8ad92"; ctx.fillRect(bx + 1, by + 1, w - 2, 8);
  ctx.fillStyle = "#8f856c"; ctx.fillRect(bx + 1, by + 8, w - 2, 1);
  drawText(ctx, "CLOSED", bx + 3, by + 2, "#3a2a28");
}
