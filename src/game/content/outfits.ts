// Who is dressed as what (data). Pure; no DOM, no World. folkArt.ts draws it; sim/corpses.ts reads it to know what
// comes off a body. The colours are the art's own.
import type { Garb } from "./folk";
import { NAMES } from "./folk";
import { hash01 } from "./daycycle";
import type { FolkLook } from "../sim/folk";

/** What a person can be dressed as: a townsperson's garb, or a shopkeeper's (keeperArt.ts). */
export type Outfit = Garb | "smith" | "armourer" | "jeweller" | "tailor" | "innkeeper" | "clerk";

export type HatKind = "helm" | "hood" | "cap" | "straw" | "kerchief" | "band" | "shawl" | "flatcap" | "skullcap" | "chaperon" | "furcap" | "feather" | "none";
export function hatKind(garb: Outfit, l: FolkLook): HatKind {
  switch (garb) {
    case "watch": return "helm";
    case "hunter": return "hood";
    case "beekeeper": case "forager": return "straw";
    case "fleece": return l.hat === 1 ? "shawl" : "flatcap";
    case "soot": return "band";
    case "fen": return "hood";
    case "labourer": return l.hat === 2 ? "none" : "cap";
    case "apprentice": return l.hat === 0 ? "cap" : "none";
    case "adventurer": return l.hat === 0 ? "hood" : l.hat === 1 ? "band" : "none";
    case "resident": return l.fem ? (l.hat === 0 ? "kerchief" : "none") : (l.hat === 0 ? "flatcap" : "none");
    case "elder": return l.fem ? (l.hat < 2 ? "shawl" : "none") : (l.hat === 0 ? "flatcap" : "none");
    case "carter": return l.hat === 2 ? "straw" : "flatcap";
    case "traveller": return l.hat === 2 ? "none" : "hood";
    case "merchant": return l.fem && l.hat === 1 ? "shawl" : "chaperon";
    case "soldier": return "helm";
    case "courier": return "cap";
    case "scholar": return "skullcap";
    case "furs": return "furcap";
    case "doublet": return "feather";
    case "plaid": return l.hat === 0 ? "none" : "band";
    case "smith": return "band";
    case "jeweller": return "skullcap";
    case "innkeeper": return l.fem ? "kerchief" : "none";
    case "armourer": case "tailor": case "clerk": case "goblin": return "none"; // (what a goblin has on its head is goblinArt.ts's)
  }
}

/** What each shop's keeper wears, by shop id; `default` is what a new shop falls back on until it has its own trade's dress. */
export const KEEPER_DRESS: Record<string, Outfit> = { smithy: "smith", armory: "armourer", jeweler: "jeweller", tailor: "tailor", tavern: "innkeeper", guild: "clerk", default: "clerk" };

/** The face a keeper's name gives. */
export function keeperLook(name: string, outfit: Outfit): FolkLook {
  const h = (salt: number) => hash01(`keeper:${name}`, salt);
  const fem = (NAMES.given as readonly string[]).indexOf(name.split(" ")[0]) >= 20 ? 1 : 0;
  return {
    skin: Math.floor(h(1) * 6), hair: Math.floor(h(2) * 7), style: fem ? 1 + Math.floor(h(3) * 2) : [0, 0, 3][Math.floor(h(3) * 3)],
    beard: !fem && (outfit === "smith" || h(4) < 0.4) ? 1 + Math.floor(h(5) * 2) : 0,
    build: Math.floor(h(6) * 3), tall: h(7) < 0.4 ? 1 : 0, cloth: 0, trim: 0, hat: 0, acc: 0, fem,
  };
}
/** A keeper's outfit, and the face their name gives. */
export const keeperDress = (shop: string, name: string): { outfit: Outfit; look: FolkLook } => {
  const outfit = KEEPER_DRESS[shop] ?? KEEPER_DRESS.default;
  return { outfit, look: keeperLook(name, outfit) };
};
