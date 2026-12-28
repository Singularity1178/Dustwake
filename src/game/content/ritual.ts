// Geometry of the translocation circle (the surface<->dungeon link).

/** Half-size of the diamond carved in it (circle.ts art). */
export const DIAMOND_R = 50;

export const RITUAL_SPOTS = {
  center: { r: 13 },
  gap: { dx: 38, dy: 38, r: 20 },
  /**
   * Coming within sqrt(900) px of (c.x, c.y + 2) after activation starts the first jump. Wide enough that the golem
   * is still clear of the socket in the middle as the aether core goes into it (content/tasks.ts: CORE_SLOT).
   */
  teleport: { dy: 2, r2: 900, delay: 3 },
};
