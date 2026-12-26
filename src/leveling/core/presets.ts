// The player's own ways through a campaign: each a name, the route chosen of the acts that have two, and their notes on
// areas; written as text to share, and read back. No NSH in it.
import type { Campaign } from "./campaign";
import { ROUTES } from "./guide";

export interface Preset {
  name: string;
  /** The route of an act, by act ("standard" when not chosen). */
  routes: Record<string, string>;
  /** The player's note on an area, by its id. */
  notes: Record<string, string>;
}

/** A game's presets, and which one is used. */
export interface Presets {
  used: number;
  list: Preset[];
}

/** The longest a name and a note may be. */
export const NAME_MAX = 60;
export const NOTE_MAX = 1000;
/** What marks a preset's text as one. */
const FORMAT = "pobt-leveling-route";

/** `preset` as text to share. */
export const writePreset = (game: Campaign["game"], preset: Preset): string => JSON.stringify({ format: FORMAT, version: 1, game, ...preset }, null, 2);

const isObject = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);

/** The preset in `text`; or why not: "format" (no preset's text), "game" (the other game's). What it has of areas and
 * routes the campaign does not is left out. */
export function readPreset(text: string, campaign: Campaign): Preset | "format" | "game" {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return "format";
  }
  if (!isObject(raw) || raw.format !== FORMAT || raw.version !== 1) return "format";
  if (raw.game !== campaign.game) return "game";
  const strings = (x: unknown) => (isObject(x) ? Object.entries(x).filter((e): e is [string, string] => typeof e[1] === "string" && !!e[1].trim()) : []);
  return {
    name: typeof raw.name === "string" ? raw.name.trim().slice(0, NAME_MAX) : "",
    routes: Object.fromEntries(strings(raw.routes).filter(([act, route]) => campaign.game === "poe1" && ROUTES[act]?.includes(route))),
    notes: Object.fromEntries(strings(raw.notes).filter(([id]) => Object.hasOwn(campaign.areas, id)).map(([id, note]) => [id, note.slice(0, NOTE_MAX)])),
  };
}
