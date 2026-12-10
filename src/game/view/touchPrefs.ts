// The on-screen touch controls' two switches, kept across reloads: whether the controls are up (the PAD button,
// MobileControls.tsx) and whether that button is on screen at all (the debug menu, screens/debug.ts).
import { browserStorage } from "../ui/settings";

const KEYS = { pad: "dustwake.touch.pad", button: "dustwake.touch.button" };
const DEFAULTS = { pad: false, button: true };
export type TouchPref = keyof typeof KEYS;

export function readTouchPref(p: TouchPref): boolean {
  try {
    const v = browserStorage()?.getItem(KEYS[p]);
    return v === "1" ? true : v === "0" ? false : DEFAULTS[p];
  } catch { return DEFAULTS[p]; }
}

export function writeTouchPref(p: TouchPref, on: boolean) {
  try { browserStorage()?.setItem(KEYS[p], on ? "1" : "0"); } catch { /* storage refused: the choice lasts this tab */ }
}
