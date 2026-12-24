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
import { FolkGrid, paintFolk, POSE_RATE, SMOOTH, WALK_FRAMES } from "./folkArt";
import { drawRuns, type Runs } from "./art/sculpt";
import { hash01 } from "./content/daycycle";
import { KEEPER_DRESS, keeperLook, type Outfit } from "./content/outfits";
import type { FolkPose } from "./sim/folk";

export { keeperDress } from "./content/outfits";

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
      paintFolk(gd, outfit, keeperLook(name, outfit), "adult", { facing: k.facing, head: null, pose, frame, carry: false, lantern: false, pole: false, blink });
      cache.set(key, (runs = gd.runs()));
    }
    p.ox = x; p.oy = y; p.flip = false;
    drawRuns(p, runs);
  };
}

/** Painters by shop id. */
export const KEEPER_ART: Record<string, KeeperPainter> = Object.fromEntries(Object.entries(KEEPER_DRESS).map(([shop, outfit]) => [shop, painter(outfit)]));
export const keeperPainter = (shop: string): KeeperPainter => KEEPER_ART[shop] ?? KEEPER_ART.default;

/** The card stood on a counter out of hours (drawn by the host on the world layer; `x`: its middle, `y`: its foot). */
export function drawClosedSign(ctx: CanvasRenderingContext2D, x: number, y: number) {
  const w = textWidth("CLOSED") + 6, bx = Math.round(x - w / 2), by = y - 10;
  ctx.fillStyle = "#1a1418"; ctx.fillRect(bx, by, w, 10);
  ctx.fillStyle = "#b8ad92"; ctx.fillRect(bx + 1, by + 1, w - 2, 8);
  ctx.fillStyle = "#8f856c"; ctx.fillRect(bx + 1, by + 8, w - 2, 1);
  drawText(ctx, "CLOSED", bx + 3, by + 2, "#3a2a28");
}
