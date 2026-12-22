// Prop sprites of Bracken, Dale and Marsh End, by village (art/villages/*), and the two things in them the host draws a
// frame at a time: bees round a hive and an eel's track on the water. Registered into PROP_ART by art/props.ts.
// Presentation only.
import type { PropArt } from "./common";
import { BRACKEN_ART } from "./villages/bracken";
import { DALE_ART } from "./villages/dale";
import { heronLook, MARSHEND_ART } from "./villages/marshend";
import { SIGN_ART } from "./villages/signs";
import { ROOM_ART } from "./villages/rooms";
export { eelRipple } from "./villages/marshend";

export const VILLAGE_ART: Record<string, PropArt> = { ...SIGN_ART, ...BRACKEN_ART, ...DALE_ART, ...MARSHEND_ART, ...ROOM_ART };

/** The variant to draw of a creature that is only scenery (no mind in the sim, nowhere to go); null for anything else. */
export function livelyLook(kind: string, v: number, x: number, y: number, t: number): number | null {
  return kind === "heron" ? heronLook(v, x, y, t) : null;
}

export function hiveFlight(scene: CanvasRenderingContext2D, left: number, top: number, time: number, seed: number) {
  for (let bee = 0; bee < 3; bee++) {
    const beat = time * (2.1 + bee * 0.13) + seed + bee * 23;
    const east = Math.round(left + Math.cos(beat) * 13 + Math.sin(beat * 2.6) * 4);
    const south = Math.round(top - 15 + Math.sin(beat * 1.6) * 10 + Math.cos(beat * 4) * 2);
    scene.fillStyle = "#191414"; scene.fillRect(east, south, 3, 2);
    scene.fillStyle = "#efbb44"; scene.fillRect(east + 1, south, 1, 1);
    if (Math.sin(beat * 28) > 0) { scene.fillStyle = "#d8ddbf"; scene.fillRect(east, south - 1, 2, 1); }
  }
}
