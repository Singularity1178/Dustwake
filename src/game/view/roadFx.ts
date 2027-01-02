// What people on the road are heard by, kick up and light (presentation only): hooves and wheels and the dust behind them,
// their lanterns after dark, the smoke over a camp's fire, and somebody playing by it. Who they are, and where, is
// sim/travel.ts's. Only the parties the golem is near are ever asked.
//
// It is there to be half noticed. Nothing here is louder than the golem's own feet, and a whole caravan is no louder than
// two horses.
import type { Game } from "../game";
import { FS, TS } from "../content/tiles";
import { followLight, makeLight } from "../light";
import { lampAt, rigPose } from "../rigArt";
import { liftOf } from "../sim/riding";
import { carriesLight, type Beast } from "../sim/travel";
import { actorNamed } from "../world/presence";
import type { Actor } from "../world/world";

/** How much of `Actor.phase` a beast goes between two hoof falls that are heard, and a wagon between two turns of its wheels (px). */
const FALL = 1.63, TURN = 22;
/** The shortest time between two hoof falls (s, whatever speed the game is running at): more is a din. */
const PATTER = 0.075;
/** A lantern's light. */
const LANTERN = { rad: 78, col: [1, 0.72, 0.4] as [number, number, number], int: 0.62, flick: 0.12 };

/** What is played by the fire: notes of a mode, and rests. Two bars, over and over, with a breath between. */
const MODE = [220, 262, 294, 330, 392, 440, 523, 587];
const TUNES = [
  [0, -1, 2, 3, 4, -1, 3, 2, 0, -1, 2, 0, 1, -1, -1, -1],
  [4, 3, 4, 5, -1, 4, 2, -1, 3, 2, 0, -1, 2, -1, 0, -1],
  [2, 2, 4, -1, 5, 4, 2, -1, 3, 3, 2, 0, 1, -1, 0, -1],
  [5, -1, 4, 5, 6, -1, 5, 4, 2, 4, -1, 2, 0, -1, -1, -1],
];
const BEAT = 0.27;

const shod = (B: Beast) => B.kind === "horse" || B.kind === "mule";

export class RoadFx {
  /** How many hoof falls or turns each has made. */
  private made = new Map<string, number>();
  private patter = 0;
  /** Seconds until one of the beasts is heard. */
  private call = 5;
  private tune = { at: 0, n: 0, which: 0 };
  /** How many of its lights have been lit at once. */
  private lights = 0;
  constructor(private g: Game) {}

  reset() { this.made.clear(); this.lights = 0; this.call = 5; }

  /** One frame: `dt` seconds of it, `edt` of them for the world (none while it stands still). */
  step(dt: number, edt: number) {
    const g = this.g, T = g.world.travel, lamps: { a: Actor; x: number; y: number }[] = [], herd: Actor[] = [];
    this.patter = Math.max(0, this.patter - dt);
    let player: Actor | undefined;
    if (T) for (const P of T.out) {
      for (const id of P.ids) {
        const a = id ? actorNamed(g.world, id) : undefined;
        if (!a || a.area !== g.area.id || a.offstage || Math.abs(a.x - g.cam.x - g.vw / 2) > g.vw / 2 + 110 || Math.abs(a.y - g.cam.y - g.vh / 2) > g.vh / 2 + 110) continue;
        if (a.rig?.lamp) { const at = lampAt(rigPose(a)); lamps.push({ a, x: a.x + at.x, y: a.y + at.y }); }
        else if (a.life && P.light === a.id && carriesLight(g.world, a)) lamps.push({ a, x: a.x + (a.facing === "left" ? -5 : a.facing === "right" ? 5 : -4), y: a.y - 5 + liftOf(g.world, a) * 0.2 });
        if (a.life?.pose === "play") player ??= a;
        if (a.beast) herd.push(a);
        if (edt > 0 && a.moving && (a.beast || a.rig)) this.going(a);
      }
      if (edt > 0 && P.fire) this.smoke(P.fire, edt);
    }
    lamps.forEach((l, k) => this.light(k, l));
    for (let k = lamps.length; k < this.lights; k++) { const L = g.view.lights.get(`road:${k}`); if (L) L.int = 0; }
    this.lights = Math.max(this.lights, lamps.length);
    if (this.made.size > 400) this.made.clear();
    if (edt <= 0) return;
    this.calls(herd, edt);
    this.play(player, dt);
  }

  private light(k: number, l: { a: Actor; x: number; y: number }) {
    const id = `road:${k}`, L = this.g.view.dynamicLight(id, () => makeLight(l.x, l.y, LANTERN.rad, LANTERN.col, 0, LANTERN.flick, id));
    L.x = l.x; L.y = l.y; L.src = l.a.id; L.gy = l.a.y; L.int = LANTERN.int;
    followLight(L, this.g.area);
  }

  /** A hoof comes down, or a wheel has gone round: heard if the golem is near, and seen in the dust. */
  private going(a: Actor) {
    const g = this.g, n = Math.floor(a.phase / (a.rig ? TURN : FALL)), was = this.made.get(a.id);
    if (n === was) return;
    this.made.set(a.id, n);
    if (was === undefined) return;
    const tx = Math.floor(a.x / TS), ty = Math.floor((a.y - 1) / TS), paved = g.area.style[ty * g.area.w + tx] === FS.ROAD;
    const near = g.volAt(a.x, a.y), fast = (a.beast?.speed ?? 0) > 52;
    if (near > 0.06) {
      if (a.rig) this.roll(near, paved, n);
      else if (this.patter <= 0) { this.patter = PATTER; this.hoof(near, paved, a.beast!); }
    }
    // (dry earth, and a little of what lies on the stones)
    if (Math.random() > (fast ? 0.75 : a.rig ? 0.5 : 0.22) * (paved ? 0.35 : 1)) return;
    const back = a.facing === "left" ? 1 : a.facing === "right" ? -1 : 0, wide = a.rig ? 15 : 9;
    for (let i = fast ? 2 : 1; i > 0; i--) g.spawn({
      x: a.x + back * wide * Math.random() + (Math.random() - 0.5) * (back ? 4 : 12), y: a.y + (Math.random() - 0.3) * 3, z: 1, vx: back * (3 + Math.random() * 5), vy: (Math.random() - 0.5) * 3,
      vz: 4 + Math.random() * 5, life: 0.5 + Math.random() * 0.4, kind: "dust", col: paved ? "#8a8478" : Math.random() < 0.5 ? "#8f7c5c" : "#a08c68", g: 12,
    });
  }

  private hoof(near: number, paved: boolean, B: Beast) {
    const sfx = this.g.sfx, k = near * (shod(B) ? 1 : B.kind === "ewe" ? 0.25 : 0.6);
    if (k < 0.05) return;
    // (iron on stone, or a soft knock on earth; cattle and sheep go unshod)
    if (paved && shod(B)) { sfx.noise(0.03, 0.045 * k, "bandpass", 1300 + Math.random() * 500, 5); sfx.tone(500 + Math.random() * 170, 0.035, "triangle", 0.016 * k, 290); }
    else { sfx.noise(0.05, 0.045 * k, "lowpass", 380 + Math.random() * 160, 1); sfx.tone(120 + Math.random() * 30, 0.05, "sine", 0.03 * k, 70); }
  }

  private roll(near: number, paved: boolean, n: number) {
    const sfx = this.g.sfx;
    sfx.noise(0.42, (paved ? 0.03 : 0.018) * near, "lowpass", paved ? 230 : 160, 1);
    // (an axle that wants grease)
    if (n % 4 === 0) sfx.tone(250 + Math.random() * 70, 0.14, "sawtooth", 0.005 * near, 190);
  }

  /** Now and then one of them snorts, lows or bleats. */
  private calls(herd: Actor[], dt: number) {
    if ((this.call -= dt) > 0) return;
    this.call = 7 + Math.random() * 13;
    const g = this.g, about = herd.filter((a) => g.volAt(a.x, a.y) > 0.2), a = about[Math.floor(Math.random() * about.length)];
    if (!a) return;
    const k = g.volAt(a.x, a.y), sfx = g.sfx;
    if (a.beast!.kind === "ewe") for (let i = 0; i < 6; i++) sfx.tone(410 + Math.random() * 20, 0.06, "sawtooth", 0.009 * k, 385, i * 0.062);
    else if (!shod(a.beast!)) { sfx.tone(124, 0.9, "sawtooth", 0.014 * k, 92); sfx.tone(248, 0.7, "sine", 0.018 * k, 186, 0.05); }
    else if (Math.random() < 0.6) sfx.noise(0.1, 0.055 * k, "bandpass", 1000, 2, 0, 430);
    else for (let i = 0; i < 5; i++) sfx.tone(210 - i * 9, 0.05, "sawtooth", 0.01 * k, 165, i * 0.07);
  }

  /** The smoke of a camp, which is seen before the camp is; and the crackle under it. */
  private smoke(fire: string, dt: number) {
    const g = this.g, p = g.area.prop(fire);
    if (!p?.lit || Math.abs(p.x - g.cam.x - g.vw / 2) > g.vw / 2 + 40 || Math.abs(p.y - g.cam.y - g.vh / 2) > g.vh / 2 + 70) return;
    for (let n = this.rolls(2.6, dt); n > 0; n--)
      g.spawn({ x: p.x + (Math.random() - 0.5) * 5, y: p.y, z: 17 + Math.random() * 4, vx: 3 + Math.random() * 4, vy: (Math.random() - 0.5) * 1.5, vz: 8 + Math.random() * 6, life: 2 + Math.random() * 1.8, kind: "smoke", col: Math.random() < 0.5 ? "#6e6a70" : "#585460", g: -1, size: 2, emit: false });
    const near = g.volAt(p.x, p.y);
    if (near > 0.15) for (let n = this.rolls(3, dt); n > 0; n--) g.sfx.noise(0.015 + Math.random() * 0.02, 0.03 * near, "highpass", 2200 + Math.random() * 3000);
  }

  /** Somebody has a lute on their knee. */
  private play(a: Actor | undefined, dt: number) {
    const near = a ? this.g.volAt(a.x, a.y) : 0, t = this.tune;
    if (near < 0.05) { t.n = 0; t.at = 0.6; return; }
    if ((t.at -= dt) > 0) return;
    const line = TUNES[t.which % TUNES.length], k = line[t.n % line.length], sfx = this.g.sfx;
    if (k >= 0) { sfx.tone(MODE[k], 0.5, "triangle", 0.028 * near); sfx.tone(MODE[k] * 2, 0.22, "sine", 0.008 * near); }
    if (t.n % 8 === 0) sfx.tone(MODE[0] / 2, 0.8, "sine", 0.022 * near);
    t.n++;
    t.at += BEAT;
    if (t.n >= line.length * 2) { t.n = 0; t.at = 1.2 + Math.random() * 1.6; t.which = Math.floor(Math.random() * TUNES.length); }
  }

  /** How many of something that happens `perSecond` times a second happen in `dt`. */
  private rolls(perSecond: number, dt: number) { const x = perSecond * dt, n = Math.floor(x); return n + (Math.random() < x - n ? 1 : 0); }
}
