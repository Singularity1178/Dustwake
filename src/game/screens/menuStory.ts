// What the main menu's picture knows of the player's game: a handful of facts read off the newest save as stored, without
// building its world (that would take as long as loading it). A save it cannot make sense of simply says less.
import { FLAGS } from "../content/flags";
import { RUNE_NODES } from "../content/runes";
import { UNDER2_ID, isUnderground } from "../content/levels";
import { OVERWORLD_ID } from "../content/places";
import { powered } from "../sim/actorStats";
import { parseRecord, type SaveStore, type SlotMeta } from "../world/saveStore";
import type { Actor } from "../world/world";

export interface MenuStory {
  meta: SlotMeta;
  hour: number;
  /** Where the golem was: out under the sky, and what to call it. */
  above: boolean;
  place: string;
  /** Workers with a core that runs them. */
  workers: number;
  /** The translocation circle is lit; the iron arm is on; the eye is mended. */
  circle: boolean;
  arm: boolean;
  eye: boolean;
}

/** The saves a player thinks of as saves: not the copies kept behind them. Newest first. */
export const mainSaves = (store: SaveStore) => store.list().filter((m) => m.ok && !m.slot.endsWith(".bak") && !/^auto\.\d+$/.test(m.slot));

export function readStory(store: SaveStore): MenuStory | null {
  const meta = mainSaves(store)[0], text = meta && store.raw(meta.slot);
  if (!text) return null;
  const area = meta.area, story: MenuStory = {
    meta, hour: meta.hour, above: area === OVERWORLD_ID, workers: 0, circle: false, arm: false, eye: false,
    place: area === OVERWORLD_ID ? "Above ground" : area === "dungeon" ? "In the halls" : area === UNDER2_ID ? "Under the halls" : isUnderground(area) ? "Underground" : "Indoors",
  };
  try {
    const w = JSON.parse(parseRecord(text, meta.slot).data) as { flags?: string[]; playerId?: string; actors?: Actor[] };
    const flags = new Set(w.flags ?? []), me = w.actors?.find((a) => a.id === w.playerId);
    story.circle = flags.has(RUNE_NODES.dungeon.flag);
    story.eye = flags.has(FLAGS.golemEye);
    story.arm = !!me?.upgrades?.includes(FLAGS.golemArm) || flags.has(FLAGS.golemArm);
    story.workers = (w.actors ?? []).filter((a) => a.definition === "worker_golem" && powered(a)).length;
  } catch { /* an older shape: the card's own facts are enough */ }
  return story;
}
