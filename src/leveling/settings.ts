// What the player chose on the Leveling tab, kept for the next runs (Storage): the overlay and its look,
// speaking the guide, the rewards shown, and how each area's map is turned. The routes chosen are a preset's
// (presets.ts).
import { signal, Storage } from "nsh";
import { REWARDS, type RewardKind } from "./core/facts";

export interface LevelingSettings {
  /** The overlay is open. */
  overlay: boolean;
  /** How solid the overlay's backdrop is, 0 (the game seen through) to 1. */
  overlayOpacity: number;
  /** The overlay shows the map (folded: the area and its short guide alone). */
  overlayMap: boolean;
  /** The overlay's height with its map, kept while it is folded. */
  overlayHeight: number;
  /** The overlay hides while another program's window is in front of the game (Windows). */
  overlayFollow: boolean;
  /** The kinds of reward shown on the act's map, an area's page and the overlay. */
  rewards: RewardKind[];
  /** Speak each area's short guide as the player goes in. */
  voice: boolean;
  /** Check the character being played as the game goes on, and say what is wrong (watch.ts). */
  watch: boolean;
  /** The overlay's map is clear where it is black: the game shows through it. */
  overlayClear: boolean;
  /** How an area's map pictures are turned to face as the game's map does, by "<game>:<area id>": quarter turns
   * clockwise (0 to 3), and mirrored left to right. */
  mapTurns: Record<string, MapTurn>;
}

/** A map picture's turn: `r` quarter turns clockwise, `m` mirrored left to right (before turning). */
export interface MapTurn {
  r: number;
  m: boolean;
}

const KEY = "leveling.settings";
const DEFAULTS: LevelingSettings = { overlay: false, overlayOpacity: 0.1, overlayMap: true, overlayHeight: 480, overlayFollow: false, rewards: [...REWARDS], voice: false, watch: true, overlayClear: true, mapTurns: {} };

export const levelingSettings = signal<LevelingSettings>(DEFAULTS);

let loaded: Promise<void> | undefined;

/** Reads what was kept, once. */
export function loadLevelingSettings(): Promise<void> {
  loaded ??= (async () => {
    const read = async <T>(key: string, fallback: T): Promise<T> => {
      try {
        const s = await Storage.getItem(key);
        return s ? { ...fallback, ...(JSON.parse(s) as Partial<T>) } : fallback;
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
