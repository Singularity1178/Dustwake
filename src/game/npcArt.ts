// Hand-authored actors. The same painter runs for the world, the emissive pass,
// vision and exact shadows. Ordinary ink cuts out whatever was glowing behind it.
import { AU, CR, FE, MS, RU } from "./art/propsDungeonPal";
import type { Facing } from "./golem";
import { clamp, lerp, type Pen } from "./util";

export interface NpcPose {
  facing: Facing;
  /** 0 asleep against the wall .. 1 sitting upright. */
  awake: number;
  /** 0 shuttered .. 1 lit, above 1 a flare. */
  eye: number;
  /** The mending hand, 0 at rest .. 1 fully extended. */
  reach: number;
  /** Top of the listener's head relative to the seated body's foot. */
  targetTop?: number;
  t: number;
  /** Look to either side without turning the body; incline the head. */
  gaze?: number;
  bow?: number;
  /** Resonance of the voice grille, 0 while silent. */
  voice?: number;
  /** Palm up, and whether it still holds the gift. */
  offer?: number;
  holding?: boolean;
  /** Hand to the breast. */
  salute?: number;
}

export type NpcArt = (p: Pen, x: number, y: number, pose: NpcPose) => void;

// The sanctum's own house, not the blue watch of modern Westwake. Blued plate
// over dark joints, with the same worn gilt, velvet and damp as the halls.
const INK: Record<string, string> = {
  o: FE.o, x: "#222333", d: "#374058", m: "#55637c", l: "#8194ab", h: "#aec2d1", i: "#d9e0de",
  b: AU.d, B: AU.m, g: AU.l, G: AU.h, Y: AU.g,
  r: CR.d, R: CR.m, v: CR.l, V: CR.h, P: "#d8755b", u: RU.w, U: RU.h, M: MS.m, N: MS.h,
};

/** Cut a part into horizontal runs once. In the black pass only the outline matters. */
function part(...rows: string[]) {
  type Run = [number, number, number, string];
  const paint: Run[] = [], mask: Run[] = [];
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length;) {
      if (row[x] === ".") { x++; continue; }
      const start = x;
      while (x < row.length && row[x] !== ".") {
        const c = row[x], left = x++;
        while (row[x] === c) x++;
        paint.push([left, y, x - left, INK[c]]);
      }
      mask.push([start, y, x - start, INK.o]);
    }
  });
  return (p: Pen, x: number, y: number) => {
    for (const [dx, dy, w, c] of p.emit ? mask : paint) p.r(x + dx, y + dy, w, 1, c);
  };
}

// The high comb of the hall statues. Only a ragged length of horsehair
// remains behind the blade. When bowed we see the top of the helm, not its chin.
const comb = part(
  ".....ooooooo..",
  "...ooPPVVVvvo.",
  "..oVVvvRRvRVvo",
  ".oVvRrrooYGGgo",
  ".ovrro.ogGgBbo",
  "ovoRo..oGGbbo.",
  "o.oo...ogBbo..",
  "..o.....ooo...",
);
const helm = part(
  "....ooooooo....",
  "..oohhYGglmoo..",
  ".oihllYGgmllmo.",
  "ohlddlGGgmdmmdo",
  "oYGxbGgYgggBBbo",
  "oBxooobGbooooxo",
  "odooooooooooodo",
  "oGxoooooooooxBo",
  "oglmdxxxxxdmBbo",
  ".oBlmmdxdmdbbo.",
  "..oBlddxdxdbo..",
  "...oBgBBBbbo...",
  "....ooooooo....",
);
const loweredHelm = part(
  "....oooooo.....",
  "..oohhYGgloo...",
  ".oihhlYGgllloo.",
  "ohhlllhGgmmlmdo",
  "ohllmdlGgmmmddo",
  "ollddmgGgdddxdo",
  "oYGGgBBYgggBBbo",
  "oBxooooBoooooxo",
  "ogdooooooooodBo",
  ".oBmmdxxxdddbo.",
  "..oBgBBBBbbbo..",
  "...ooooooooo...",
);
const fallenHelm = part(
  ".....oooooo....",
  "...oohhlGGgoo..",
  "..oihlllGgmlmo.",
  ".ohhlllmGgmlmmo",
  ".ohlmdllGgmmddo",
  ".oYGlmdGgbdddmo",
  "obBxGGgGgdddxxo",
  "oBoooobGBggBBbo",
  "ogxooooobbbbxxo",
  ".oBdxooooooodbo",
  ".oblmmxxxxdBbo.",
  "..ogBBmdmxbbo..",
  "....oobBboo....",
);

const gorget = part(
  "...ooooooooooooooo...",
  ".ooVvvRRrrrrrrRvvRoo.",
  "oVvRrRvvvRRRRvVRrrRRo",
  "ovrRvVVRrrRRvVVvRvrro",
  ".oRRrrRVVvvvRRrrRrro.",
  "...oorrRr...rrroo....",
);

// Cuirass struck through from the missing shoulder. The seal cut into it
// is the eye in the triangle on the sanctum's banners and the inlaid house seal.
const cuirass = part(
  "...ooooooooooooooo...",
  ".oohhlllllmmmlmmddoo.",
  "ohlllhhhhlllllmmmddxo",
  "olllmlmmllllmmmdddmdo",
  "olhlommmdxxxxxdmmddxo",
  "omllohmdxxGxxxdmmddxo",
  "omlmmooxxYxgxxdmdddxo",
  "odhlmloxGxxxgxxmdddxo",
  "odllmmogxhbhxgxdmdxxo",
  ".ollmGdoxxoxxxgdddxo.",
  ".omlGggGBooggggbdxxo.",
  ".odmmmdddhoxxddxdxxo.",
  "..oGgmmmdohmdddxBbo..",
  "..odbGggboohddBbbxo..",
  "...oxdbBBboxbbdxoo...",
  "....ooxxxxoooxoo.....",
  "......ooooooooo......",
);
const belt = part(
  "..ooooooooooooooooo..",
  ".ohllmddxxxxddmmmddo.",
  "omddddxxdmmmdxxxxddxo",
  "oxbbBBbbGYGgBbbBBbbxo",
  "odxmmxxgGxogbbxddxxdo",
  ".oxxddxbgggbbxdxdxxo.",
  "..ooorvvRrRvrrroooo..",
  "...oRvrgRrRrrbro.....",
  "...ovRrgRrvRrbro.....",
  "...oRRbrRrvrrro......",
  "..oRrbrrRrvRro.......",
  "..oro..oRrroo........",
  ".......oro...........",
);

// The good bell has two chased chevrons. On the other side the same rolled
// edge ends abruptly in a sheared axle and a few bare copper strands.
const bell = part(
  "...ooooooo...",
  "..ohihllmmoo.",
  ".ohhllmllmdo.",
  "ohllmmmllmddo",
  "oYgllmmmmmBbo",
  "obBGgdddBgBxo",
  "omdbBGgBbxxdo",
  "oGglmdBdxmBbo",
  "obBGgddxBgBxo",
  ".oxbBGgBbxxo.",
  "..ooxxbxxoo..",
  "....oooooo...",
);
const ruin = part(
  "....oooooo..",
  "..ooiihhlhoo",
  ".ohhhhllodlo",
  "ohllmmlohlmo",
  "olhollmoomdo",
  "oGgmoollldxo",
  ".obGgoxmdgbo",
  "..oxobBoooxo",
  "..oGbooxldo.",
  ".ogxoxuoBo..",
  "..obxoUoo...",
  "...oooo.....",
);
const leads = part(
  ".Uo.uo.mo",
  ".uo.Uo.do",
  "Uo..uUo.l",
  "uo...uo..",
  ".Uo..Uo..",
  ".uUo.u...",
  "..U......",
);

// The legs stay splayed out in front, one knee higher. The scuffed soles
// and the moss along the iron stay fixed even as the body stirs.
const nearLeg = part(
  "....oooooo...",
  "...ohhhllmoo.",
  "..ohhllllmdo.",
  "..olmlmmdmdo.",
  "..ogGglmdxdo.",
  "..oxbBGggbbo.",
  "...odxxbbxo..",
  "..ohlmmdxdo..",
  ".oollmmddxo..",
  "ohhhllMlmdo..",
  "olllmNMmmdo..",
  "oxxxxxxxdxo..",
  "omxddddxdxo..",
  "odxxxxxxoo...",
  ".ooooooo.....",
);
const farLeg = part(
  "..oooooo....",
  ".ohlllmmoo..",
  "ohllmmdddo..",
  "ommddmmddo..",
  "ogGggBbxxo..",
  ".oxbbbbdoo..",
  "..odmmdddo..",
  "..oolmmddoo.",
  ".ohlMmmdddxo",
  ".omMMdmmdxxo",
  "..oxxdxxxxxo",
  "..odxxxdxxo.",
  "...ooooooo..",
);

const elbow = part(
  "..ooo..",
  ".ohmdo.",
  "olBgBdo",
  "odgxbxo",
  "odBbxxo",
  ".oxxxo.",
  "..ooo..",
);
const fist = part(
  "..oooooo.",
  ".oGggBBbo",
  ".obbbxxxo",
  ".olllmmdo",
  "ohlmmdxdo",
  "oloddxdxo",
  ".ohohomoo",
  "..oxooxo.",
  "..oo.oo..",
);
const slack = part(
  "..oooooo.",
  ".oGggBBbo",
  ".obbbxxxo",
  "ohlllmmdo",
  "olmmmdxdo",
  "oxodxodxo",
  ".ololoxdo",
  ".omomooo.",
  "..ooo....",
);
const turning = part(
  "....oooo..",
  "..ooGgBbo.",
  ".ohlgBbdxo",
  "ohllmbddxo",
  "olmmmdxxo.",
  "oxomdxoo..",
  ".olxomdo..",
  "..oooox...",
);
const mend = part(
  "....ooooo.",
  "..oogGGgbo",
  ".ohlmmbbbo",
  "ohhmmlmdxo",
  "odxdddxxoo",
  "ohhoohhoxo",
  "omdo.omoo.",
  "ooo..ooo..",
);
const palm = part(
  "........o..",
  ".oo....oho.",
  "oihoxxohlo.",
  "odlhllmmdxo",
  ".oxmdmdxgbo",
  "..oxdxxgBbo",
  "...ooogBbo.",
  "......ooo..",
);
const pledge = part(
  "....oo....",
  ".ooohlmoo.",
  "ohhhllmgo.",
  "oxddmmmGbo",
  "ollmmdmgbo",
  ".oxddmdgbo",
  ".olmmdxbo.",
  "..oooooo..",
);

/** An articulated strut, capped at both ends by the joints. */
function strut(p: Pen, x: number, y: number, u: number, v: number, tones: string) {
  const across = Math.abs(u - x) > Math.abs(v - y);
  for (let i = 0; i < tones.length; i++) {
    const k = i - (tones.length >> 1), dx = across ? 0 : k, dy = across ? k : 0;
    p.line(x + dx, y + dy, u + dx, v + dy, INK[tones[i]]);
  }
}

/** The four facets of the aether core (art/items.ts), small enough to cup in one hand. */
function aether(p: Pen, x: number, y: number) {
  for (let i = 0; i < 7; i++) {
    const n = 3 - Math.abs(3 - i);
    p.g(x - n, y + i, n, 1, i < 3 ? "#56a4d4" : "#1555a5");
    p.g(x, y + i, n + 1, 1, i < 3 ? "#246493" : "#0e3276");
    p.gp(x - n, y + i, i <= 3 ? "#c4efff" : "#3286c9");
  }
  p.g(x, y + 1, 1, 5, "#2986c5"); p.g(x - 2, y + 3, 5, 1, "#64ccfd");
  p.gp(x, y + 3, "#e4ffff");
}

const round = Math.round;
const unit = (v: number) => clamp(v, 0, 1);

function visor(p: Pen, x: number, y: number, light: number, lowered: boolean, tilted: boolean) {
  if (light <= 0.04) return;
  const k = unit(light), f = unit(light - 1);
  const ice = `rgb(${round(50 * k + 175 * f)},${round(158 * k + 97 * f)},${round(215 * k)})`;
  const hot = `rgb(${round(161 * k + 94 * f)},${round(237 * k)},${round(255 * k)})`;
  const w = 1 + round(k * 3);
  if (tilted) p.line(x - w, y - 1, x + w, y + 1, ice, true);
  else p.g(x - w, y, w * 2 + 1, 1, ice);
  if (!lowered && k > 0.5) p.g(x - w + 1, y + 1, w * 2 - 1, 1, "#286b9c");
  p.g(x - 1, y, 3, lowered || k < 0.7 ? 1 : 2, hot);
}

/** The Treasury Guardian never gets to its feet. Its left hand (screen right)
 * bears the weight, mends the maintainer, offers the last treasure and salutes. */
export function drawGuardian(p: Pen, x: number, y: number, g: NpcPose) {
  p.ox = round(x); p.oy = round(y); p.flip = false;
  const k = unit(g.awake), bow = g.bow ?? 0, gaze = g.gaze ?? 0;
  const reach = unit(g.reach), offer = g.offer ?? 0, oath = g.salute ?? 0;
  const lift = unit(reach + offer + oath);
  const rise = unit(k * 1.5), chin = unit((k - 0.28) * 1.4);
  const brace = Math.sin(Math.PI * rise);
  const breath = unit(6 * chin - 5) * (1 - lift) * (1 - bow) * (1 + Math.sin(g.t * 1.35));
  const tx = round(2 * (1 - rise) - reach);
  const drop = round(4 * (1 - rise) + bow + reach - brace - 0.36 * breath);

  belt(p, -10, -15);
  cuirass(p, tx - 10, drop - 29);
  if (k > 0.2 && g.eye > 0.1) {
    // Only a coal behind the split. The blue gem is not the Guardian's power source.
    p.gp(tx, drop - 21, Math.sin(g.t * 1.35) > 0.45 ? "#e6944c" : "#b85529");
  }
  gorget(p, tx - 10, drop - 29);

  const tear = drop - 30 - round(2 * (1 - rise));
  leads(p, tx - 16 + round(brace), tear + 10);
  ruin(p, tx - 17, tear);

  // Elbow leads the arc. Only the repair follows the listener: the salute
  // goes to the seal, the open palm just below and clear of it.
  const arc = 4 * lift * (1 - lift);
  const sx = tx + 12, sy = drop - 25 + round(2 * (1 - rise) - lift);
  const ex = round(14 + 2 * arc + brace - 2 * oath + Math.min(0, gaze) * 3 * reach);
  const ey = round(-14 + drop - 3 * lift);
  const hx = round(12 + 2 * arc - (10 - 6 * gaze) * reach - 5 * offer - 11 * oath);
  // The maintainer paints in front. Stop the tips at its brow even if it
  // walked right up against the knees before starting the conversation.
  const contactY = clamp((g.targetTop ?? 0) - 3, -21, -10);
  const hy = round(lerp(-5 - 2 * k, contactY, reach) - 6 * offer - 13 * oath - (2 + 3 * reach) * arc);
  const wx = hx + round(3 * lift), wy = hy - round(3 * (1 - lift));
  strut(p, sx, sy, ex, ey, "oldxxdo");
  nearLeg(p, -14, -15); farLeg(p, 1, -13);
  strut(p, ex, ey, wx, wy, "olmmddo");
  elbow(p, ex - 3, ey - 3);
  bell(p, sx - 6, sy - 6);
  if (lift < 0.28) (k < 0.2 ? slack : fist)(p, hx - 4, hy - 4);
  else if (lift < 0.58) turning(p, hx - 4, hy - 4);
  else if (oath > offer && oath > reach) pledge(p, hx - 5, hy - 4);
  else if (offer > reach) {
    if (g.holding) aether(p, hx - 1, hy - 8 + round((1 - offer) * 7));
    palm(p, hx - 5, hy - 3);
  } else {
    mend(p, hx - 4, hy - 4);
    if (reach > 0.78) {
      p.g(hx - 3, hy + 2, 2, 2, "#50aed0"); p.g(hx + 1, hy + 2, 2, 2, "#50aed0");
      p.gp(hx - 2, hy + 3, "#bff4ff"); p.gp(hx + 1, hy + 3, "#bff4ff");
      if (Math.sin(g.t * 26) > 0) p.g(hx - 1, hy + 4, 2, 1, "#7fe8ff");
    }
  }

  const nod = unit(1 - chin + bow * 0.72 + 0.25 * lift);
  const lowered = nod > 0.52, tilted = rise < 0.5;
  const headX = tx + round(2 * (1 - chin) + gaze * chin);
  const headY = -38 + drop + round(3 * nod - Math.sin(chin * Math.PI));
  comb(p, headX - 10 + round(nod) + (tilted ? 1 : 0), headY - 5);
  const helmet = tilted ? fallenHelm : lowered ? loweredHelm : helm;
  helmet(p, headX - 7, headY);
  visor(p, headX + round(gaze * chin), headY + (lowered ? 8 : 6), g.eye, lowered, tilted);
  if (!lowered && g.voice && g.eye > 0.5) {
    // Unlike the maintainer, this body was built to speak.
    const c = `rgb(34,${round(50 + 48 * g.voice)},${round(72 + 52 * g.voice)})`;
    for (const dx of [-2, 0, 2]) p.gp(headX + dx, headY + 9, c);
  }
}

export const NPC_ART: Record<string, NpcArt> = {
  guardian: drawGuardian,
};
