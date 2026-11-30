// Geometry of the translocation circle (the future surface<->dungeon link).

/** Half-size of the diamond carved between the four glyph points (circle.ts art). */
export const SOCKET_R = 50;
export const SOCKET_COUNT = 4;

/**
 * Where the four pedestals stand from the circle's middle, in socket order (north, east, south, west): wholly clear of
 * the carvings (outermost ring: 57 px), so none of them hides any of the rune. A pedestal and its glyph rise about
 * 26 px above its foot, so the south one stands furthest out.
 */
export const PEDESTAL_AT: readonly { x: number; y: number }[] = [{ x: 0, y: -70 }, { x: 72, y: 0 }, { x: 0, y: 86 }, { x: -72, y: 0 }];

export function socketPositions(c: { x: number; y: number }) {
  return PEDESTAL_AT.map((o) => ({ x: c.x + o.x, y: c.y + o.y }));
}

export const RITUAL_SPOTS = {
  socket: { dy: 6, r: 18 },
  center: { r: 13 },
  gap: { dx: 38, dy: 38, r: 20 },
  /**
   * Coming within sqrt(900) px of (c.x, c.y + 2) after activation starts the first jump. Wide enough that the golem
   * is still clear of the socket in the middle as the aether core goes into it (content/tasks.ts: CORE_SLOT).
   */
  teleport: { dy: 2, r2: 900, delay: 3 },
};
