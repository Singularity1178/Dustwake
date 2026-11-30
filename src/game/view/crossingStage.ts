// The surface acts of the crossing (screens/crossing.ts) as a pure function of
// its clock: where the view is and how wide, the rune being drawn and how it is
// going, where the golem's pattern (the wisp) is, and how much of its body has
// been given back. No DOM, no state: the host applies what this returns, the
// renderer draws it, and a skip or a replay needs nothing undone but the host's
// own copies. Timings: content/cutscenes.ts (CROSSING's beats and STAGE).
import { CROSSING_SITES, STAGE } from "../content/cutscenes";
import { RUNE_DUD } from "./runeFx";
import { SURROUND } from "../runeReveal";
import { clamp, lerp } from "../util";

export interface Spot { x: number; y: number }

/** A rune being tried on ground that will not take it. */
export interface Attempt {
  /** Which of CROSSING_SITES. */
  site: number;
  /** Drawing progress (runeReveal.ts), and how brightly what is drawn burns (0..1.3). */
  t: number; glow: number;
  /** Seconds since it failed (-1: still being drawn). */
  failed: number;
  /** How far it has come apart and been gathered up into the wisp, 0..1. */
  scatter: number;
}

export interface Wisp {
  x: number; y: number;
  /** How wide its motes ride about it (px), and how much of it there is (0..1). */
  spread: number; alpha: number;
  /** Which way it is travelling, px per second (its motes trail behind). */
  vx: number; vy: number;
}

export interface CrossingStage {
  /** The middle of the view (world px), and the zoom (1 = plain). */
  focus: Spot; zoom: number;
  attempt: Attempt | null;
  wisp: Wisp | null;
  /** The new rune: drawing progress, glow and the beam off it. */
  rune: { t: number; glow: number; column: number };
  /** The ring sounding out the clear ground, 0..1 across it (-1: none). */
  probe: number;
  /** The golem being given back (view/runeTransit.ts progress), or null: unseen before it, whole after. */
  golem: number | null;
  hidden: boolean;
}

export interface StagePlan {
  /** Beat start times by label. */
  at: Record<string, number>;
  /** Each site's middle (world px), in CROSSING_SITES' order, and the clear ground's. */
  sites: readonly Spot[]; clear: Spot;
  /** The zoom the player had: what the view comes back to. */
  zoom: number;
}

const smooth = (x: number) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const between = (t: number, a: number, b: number) => clamp((t - a) / Math.max(1e-6, b - a), 0, 1);
/** The view's middle sits a little above a rune's, so the golem standing on it is framed as in play. */
export const FRAME_DY = -8;
/** How high the wisp rides over the ground between sites, px. */
const HIGH = 34;

/** The failed drawing's flicker `f` seconds after it gives: the refusal's own uneven guttering (view/runeFx.ts), run to nothing. */
function gutterGlow(f: number): number {
  const D = RUNE_DUD, k = f * (D.gutter / STAGE.gutter);
  if (k < D.surge) return 1.25;
  const flash = D.flashes.find(([from, len]) => k >= from && k < from + len);
  return flash ? flash[2] : 0.22 * (1 - between(f, STAGE.gutter * 0.6, STAGE.gutter + STAGE.scatter));
}

/** The staging at cutscene time `t` (from the "surface" beat on). */
export function stageAt(t: number, plan: StagePlan): CrossingStage {
  const A = plan.at, S = CROSSING_SITES, framed = (p: Spot): Spot => ({ x: p.x, y: p.y + FRAME_DY });
  const out: CrossingStage = { focus: framed(plan.clear), zoom: 1, attempt: null, wisp: null, rune: { t: 0, glow: 0, column: 0 }, probe: -1, golem: null, hidden: true };
  const open = A["open ground"], clearAt = A["clear ground"];

  if (t < open) {
    // ---- the search: arrive, draw, fail, gather up, fly on
    let i = 0;
    while (i + 1 < S.length && t >= A[S[i + 1].arrive]) i++;
    const site = S[i], here = plan.sites[i], last = i + 1 >= S.length;
    const next = last ? plan.clear : plan.sites[i + 1], leave = last ? open : A[S[i + 1].arrive];
    const panFrom = leave - (last ? STAGE.lastPan : STAGE.pan);
    const start = A[site.arrive], pen = start + STAGE.enter, fail = A[site.fail];
    const pan = smooth(between(t, panFrom, leave));
    // a slow drift while it watches the pen, then the flight to the next place
    const drift = { x: here.x + (t - start) * 3 - 4, y: here.y };
    out.focus = framed({ x: lerp(drift.x, next.x, pan), y: lerp(drift.y, next.y, pan) });
    const failed = t >= fail ? t - fail : -1;
    const scatter = between(failed, STAGE.gutter, STAGE.gutter + STAGE.scatter);
    if (t >= pen && scatter < 1) {
      const k = between(t, pen, fail);
      out.attempt = { site: i, t: site.reach * Math.pow(k, 0.85), glow: failed < 0 ? 0.62 + 0.12 * Math.sin(t * 19) : gutterGlow(failed), failed, scatter };
    }
    // the wisp: down onto the site as the pen starts, spent into the drawing, gathered back out of it, away
    if (t < pen) {
      const k = smooth(between(t, start, pen));
      out.wisp = { x: here.x, y: here.y - HIGH * (1 - k), spread: lerp(20, 5, k), alpha: 1, vx: 0, vy: HIGH / STAGE.enter };
    } else if (failed >= STAGE.gutter) {
      const dx = next.x - here.x, dy = next.y - here.y, v = (6 * between(t, panFrom, leave) * (1 - between(t, panFrom, leave))) / (leave - panFrom);
      out.wisp = {
        x: lerp(here.x, next.x, pan), y: lerp(here.y - HIGH * smooth(scatter), next.y - HIGH, pan),
        spread: 14, alpha: smooth(scatter), vx: dx * v, vy: dy * v,
      };
    }
    return out;
  }

  // ---- clear ground
  const inscribe = A.inscribe, summon = A.summon, formed = A.formed;
  const drawn = summon - STAGE.pulse, pen = open + STAGE.enter, held = clearAt - STAGE.hold;
  if (t < pen) {
    // the wisp comes down onto it just as it did on every other site
    const k = smooth(between(t, open, pen));
    out.wisp = { x: plan.clear.x, y: plan.clear.y - HIGH * (1 - k), spread: lerp(20, 5, k), alpha: 1, vx: 0, vy: HIGH / STAGE.enter };
  } else if (t >= clearAt && t < inscribe) {
    // the ground is good: the pattern gathers over the middle, ready to make it
    const settle = smooth(between(t, clearAt, inscribe));
    out.wisp = { x: plan.clear.x, y: plan.clear.y - HIGH * 0.6 * (1 - settle) - 4, spread: lerp(16, 6, settle), alpha: smooth(between(t, clearAt, clearAt + 0.3)), vx: 0, vy: 0 };
  }
  out.probe = t >= clearAt && t - clearAt < STAGE.probe ? between(t, clearAt, clearAt + STAGE.probe) : -1;
  // everything round the middle first, at the pen's own pace; then, once the ground is declared good, the middle
  const middle = between(t, inscribe, drawn);
  out.rune.t = t < inscribe ? SURROUND * Math.pow(between(t, pen, held), 0.85) : middle >= 1 ? 1 : SURROUND + (1 - SURROUND) * middle;
  if (t < pen) out.rune.glow = 0;
  else if (t < clearAt) out.rune.glow = 0.62 + 0.12 * Math.sin(t * 19);
  else if (t < inscribe) out.rune.glow = 0.65 + 0.6 * Math.sin(Math.PI * between(t, clearAt, clearAt + STAGE.probe));
  else if (t < drawn) out.rune.glow = 0.65 + 0.1 * middle + 0.05 * Math.sin(t * 13);
  else if (t < summon) out.rune.glow = 0.75 + 0.9 * Math.sin(Math.PI * between(t, drawn, summon));
  else out.rune.glow = 0.8 + 0.18 * Math.sin(t * 5);
  if (t >= summon) {
    const k = between(t, summon, formed);
    out.hidden = false;
    out.golem = t < formed ? k : null;
    out.rune.column = t < formed ? 0.9 * smooth(k / 0.08) * (1 - 0.55 * smooth((k - 0.2) / 0.6)) : 0.4 * (1 - between(t, formed, formed + STAGE.settle));
  } else if (t >= drawn) out.rune.column = smooth(between(t, drawn + 0.2, summon)) * 0.9;
  // pull back as the ground is found, to see the whole circle, close in on the middle as it is made and the body
  // forms on it, and give the player their own view back
  const wide = smooth(between(t, clearAt, clearAt + 0.8)) * (1 - smooth(between(t, inscribe, summon + 0.4)));
  out.zoom = lerp(1, STAGE.wide, wide);
  if (t >= A["look right"]) out.zoom = lerp(1, plan.zoom, smooth(between(t, A["look right"], A["first light"])));
  return out;
}
