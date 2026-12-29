// Which theme belongs where the golem stands.
import { UNDER1_ID, UNDER2_ID } from "../content/levels";
import type { ThemeName } from "./themes";

export interface Place { area: string; interior: boolean; zone: { id: string; tended?: boolean } | null; night: boolean }

export function themeFor({ area, interior, zone, night }: Place): ThemeName {
  if (area === UNDER1_ID) return "halls";
  if (area === UNDER2_ID) return "deep";
  if (interior) return "inside";
  if (zone?.id.startsWith("camp_")) return "camp";
  // (the kept roads are tended too, but they are open country)
  if (zone?.tended && !zone.id.includes("road")) return night ? "townNight" : "townDay";
  return night ? "wildNight" : "wildDay";
}

/** Day or night for the music: dusk and dawn keep whichever it was. */
export const nightNow = (sun: number, was: boolean) => (sun > 0.6 ? false : sun < 0.25 ? true : was);
