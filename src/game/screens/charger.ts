// The mana charger's screen: opened by E on a charger (content/interactions.ts: `charger`; the `openCharger` event). The
// golem's core on the left and the charger on the right, each as a meter, and four buttons between what they hold.
//
//   A / D, W / S, arrows   choose a button: take on the top row, give on the bottom; 10 at the left, all of it at the right
//   E / Enter / Space      do it
//   Esc / I / Tab          close
//
// The buttons are clicked as well. Presentation only: every change is sim/charger.ts (useCharger).
import type { Screen } from "../ui/screens";
import { type UiHost, UI, frame, panel, selEdge, nav, hintButtons, closeButton } from "../ui/kit";
import { HotSpots } from "../ui/spots";
import { ENERGY_UI, drawBolt, rateText } from "../ui/energyIcon";
import { label, shade } from "../ui/text";
import { ENERGY } from "../content/energy";
import { propDef } from "../content/props";
import { energyNet, manaOf } from "../sim/energy";
import { CHARGE_TEXT, chargerState, useCharger, type ChargeWay } from "../sim/charger";

const PW = 208, PH = 108, PX = (320 - PW) / 2, PY = 34;
const COL = 94, LX = PX + 8, RX = PX + PW - 8 - COL, BW = 94, BH = 14, BY = PY + 60;
/** Energy moved by one press of the smaller buttons. */
export const CHARGE_STEP = 10;
export const CHARGE_BUTTONS: readonly { way: ChargeWay; n: number; text: string }[] = [
  { way: "take", n: CHARGE_STEP, text: `Take ${CHARGE_STEP}` }, { way: "take", n: Infinity, text: "Fill my core" },
  { way: "give", n: CHARGE_STEP, text: `Deposit ${CHARGE_STEP}` }, { way: "give", n: Infinity, text: "Deposit all" },
];

export class ChargerUi {
  readonly screen: Screen;
  propId: string | null = null;
  /** The button the cursor is on (CHARGE_BUTTONS). */
  cursor = 1;
  private readonly spots = new HotSpots();

  constructor(private g: UiHost) {
    this.screen = { id: "charger", opaque: false, t: 0, update: () => this.update(), render: () => this.render() };
  }

  reset() { this.propId = null; this.cursor = 1; }

  open(propId: string) {
    this.propId = propId; this.cursor = 1;
    this.spots.reset();
    this.g.screens.push(this.screen);
    this.g.sfx.open();
  }

  private get prop() { return this.propId ? this.g.area.prop(this.propId) : undefined; }

  /** Press button `i`. Returns whether any energy moved. */
  press(i: number): boolean {
    const g = this.g, b = CHARGE_BUTTONS[i];
    this.cursor = i;
    if (!this.propId) return false;
    const r = useCharger(g.world, g.pl, this.propId, b.way, b.n);
    if (r === "ok") g.sfx.tone(b.way === "take" ? 520 : 390, 0.16, "sine", 0.06, b.way === "take" ? 780 : 260);
    else { g.say(CHARGE_TEXT[r]); g.sfx.thud(); }
    g.drainEvents();
    return r === "ok";
  }

  private update() {
    const g = this.g;
    if (g.hit("escape", "i", "tab") || !this.prop) { g.screens.popToBase(); return; }
    if (this.spots.update(g)) return;
    const was = this.cursor;
    if (nav(g, "arrowleft", "a")) this.cursor &= 2;
    if (nav(g, "arrowright", "d")) this.cursor |= 1;
    if (nav(g, "arrowup", "w")) this.cursor &= 1;
    if (nav(g, "arrowdown", "s")) this.cursor |= 2;
    if (this.cursor !== was) g.sfx.tone(500, 0.04, "square", 0.02);
    if (g.hit("e", "enter", " ")) this.press(this.cursor);
  }

  private meter(x: number, name: string, mana: number, max: number, rate: string) {
    const ctx = this.g.ctx, w = COL - 4, fill = Math.round(w * Math.min(1, mana / max));
    drawBolt(ctx, x, PY + 22, mana > 0 ? ENERGY_UI.fill : ENERGY_UI.dim);
    label(ctx, name, x + 9, PY + 23, UI.title, "left", { case: "title", bold: true });
    frame(ctx, x, PY + 32, COL, 11, ENERGY_UI.back, ENERGY_UI.edge, "#34303c");
    if (fill) {
      ctx.fillStyle = ENERGY_UI.fill; ctx.fillRect(x + 2, PY + 34, fill, 7);
      ctx.fillStyle = ENERGY_UI.hi; ctx.fillRect(x + 2, PY + 34, fill, 1);
      ctx.fillStyle = ENERGY_UI.lo; ctx.fillRect(x + 2, PY + 40, fill, 1);
    }
    label(ctx, `${Math.floor(mana + 1e-6)} / ${max}`, x, PY + 47, ENERGY_UI.text);
    label(ctx, rate, x + COL, PY + 47, UI.mid, "right");
  }

  private render() {
    const g = this.g, ctx = g.ctx, p = this.prop, s = chargerState(g.area, p);
    this.spots.begin();
    shade(ctx, "rgba(0,0,0,0.55)");
    panel(ctx, PX, PY, PW, PH);
    if (!p || !s) return;
    label(ctx, propDef(p.kind).title ?? "MANA CHARGER", PX + 8, PY + 8, "#b99cff", "left", { case: "title", bold: true });
    ctx.fillStyle = "#4a3a78"; ctx.fillRect(PX + 8, PY + 17, PW - 16, 1);
    this.meter(LX, "YOUR CORE", manaOf(g.pl), ENERGY.max, manaOf(g.pl) >= ENERGY.max ? "Full" : rateText(energyNet(g.pl)));
    this.meter(RX, "CHARGER", s.mana, s.holds, s.rate ? rateText(s.rate) : s.mana >= s.holds ? "Full" : "No mana");
    CHARGE_BUTTONS.forEach((b, i) => {
      const x = i & 1 ? RX : LX, y = BY + (i >> 1) * (BH + 3), on = i === this.cursor;
      const can = b.way === "take" ? s.mana > 1e-6 && manaOf(g.pl) < ENERGY.max : manaOf(g.pl) > 1e-6 && s.mana < s.holds;
      frame(ctx, x, y, BW, BH, can ? (on ? "#23404a" : "#18262c") : "#16131a", on ? selEdge(g.t) : can ? ENERGY_UI.edge : "#2a2630", on ? "#e8d8a8" : "#3a3540");
      label(ctx, b.text, x + BW / 2, y + 5, can ? ENERGY_UI.text : UI.dim, "center", { case: "raw", bold: on });
      this.spots.add(`b${i}`, { x, y, w: BW, h: BH }, { click: () => { this.press(i); } });
    });
    const close = () => g.screens.popToBase();
    hintButtons(ctx, this.spots, "keys", [["WASD", "CHOOSE"], ["E", "DO IT", () => { this.press(this.cursor); }], ["ESC", "CLOSE", close]], PX + PW / 2, PY + PH - 10, UI.dim, "center", PW - 16);
    closeButton(ctx, this.spots, PX + PW - 13, PY + 5, close);
    this.spots.glow(ctx, g);
    g.renderNote(PY + PH + 4);
  }
}
