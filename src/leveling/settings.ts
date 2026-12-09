// What the player chose on the Leveling tab, kept for the next runs (Storage): the route of each act that has two
// (Path of Exile 1's Act 3 and 8), the overlay and its look, and speaking the guide.
import { signal, Storage } from "nsh";

export interface LevelingSettings {
  /** The route of an act, by act ("standard" when not chosen). */
  routes: Record<string, string>;
  /** The overlay is open. */
  overlay: boolean;
  /** How solid the overlay's backdrop is, 0 (the game seen through) to 1. */
  overlayOpacity: number;
  /** The overlay shows the map (folded: the area and its short guide alone). */
  overlayMap: boolean;
  /** The overlay's height with its map, kept while it is folded. */
  overlayHeight: number;
  /** Speak each area's short guide as the player goes in. */
  voice: boolean;
}

const KEY = "leveling.settings";
const DEFAULTS: LevelingSettings = { routes: {}, overlay: false, overlayOpacity: 0.3, overlayMap: true, overlayHeight: 480, voice: false };

export const levelingSettings = signal<LevelingSettings>(DEFAULTS);

let loaded: Promise<void> | undefined;

/** Reads what was kept, once. */
export function loadLevelingSettings(): Promise<void> {
  loaded ??= (async () => {
    const read = async <T>(key: string, fallback: T): Promise<T> => {
      try {
        const s = await Storage.getItem(key);
        return s ? { ...fallback, ...(JSON.parse(s) as T) } : fallback;
      } catch {
        return fallback;
      }
    };
    levelingSettings.set(await read(KEY, DEFAULTS));
  })();
  return loaded;
}

export function changeLevelingSettings(change: Partial<LevelingSettings>) {
  const next = { ...levelingSettings(), ...change };
  levelingSettings.set(next);
  void Storage.setItem(KEY, JSON.stringify(next)).catch(() => {});
}
