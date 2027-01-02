// The player's route presets of each game (core/presets.ts), kept in Storage: the one used says the routes the guide
// takes and the notes shown on areas.
import { signal, Storage } from "nsh";
import { NOTE_MAX, type Preset, type Presets } from "./core/presets";
import { levelingSettings, loadLevelingSettings } from "./settings";
import type { GameId } from "./store";

const KEY = "leveling.presets";
export const blankPreset = (): Preset => ({ name: "", routes: {}, notes: {} });

export const presets = signal<Record<GameId, Presets>>({ poe1: { used: 0, list: [blankPreset()] }, poe2: { used: 0, list: [blankPreset()] } });

let loaded: Promise<void> | undefined;

/** Reads what was kept, once; before presets, the routes chosen were a setting. */
export function loadPresets(): Promise<void> {
  loaded ??= (async () => {
    await loadLevelingSettings();
    const kept = await Storage.getItem(KEY).catch(() => null);
    if (kept) {
      presets.set({ ...presets(), ...(JSON.parse(kept) as Partial<Record<GameId, Presets>>) });
      return;
    }
    const routes = (levelingSettings() as { routes?: Record<string, string> }).routes ?? {};
    presets.set({ ...presets(), poe1: { used: 0, list: [{ ...blankPreset(), routes }] } });
  })().catch((e) => console.error("leveling: the presets kept could not be read", e));
  return loaded;
}

function keep(game: GameId, next: Presets) {
  presets.set({ ...presets(), [game]: next });
  void Storage.setItem(KEY, JSON.stringify(presets())).catch(() => {});
}

export const presetUsed = (game: GameId): Preset => presets()[game].list[presets()[game].used];

export function changePreset(game: GameId, change: Partial<Preset>) {
  const p = presets()[game];
  keep(game, { ...p, list: p.list.map((x, i) => (i === p.used ? { ...x, ...change } : x)) });
}

export const usePreset = (game: GameId, used: number) => keep(game, { ...presets()[game], used });

/** Adds a preset and uses it. */
export const addPreset = (game: GameId, preset: Preset) => keep(game, { used: presets()[game].list.length, list: [...presets()[game].list, preset] });

/** Takes the preset used away; the last one is emptied. */
export function removePreset(game: GameId) {
  const p = presets()[game];
  const list = p.list.filter((_, i) => i !== p.used);
  keep(game, { used: 0, list: list.length ? list : [blankPreset()] });
}

/** The player's note on an area, in the preset used. */
export const noteOn = (game: GameId, id: string): string => presetUsed(game).notes[id] ?? "";

export function setNote(game: GameId, id: string, note: string) {
  const { [id]: _, ...others } = presetUsed(game).notes;
  changePreset(game, { notes: note.trim() ? { ...others, [id]: note.slice(0, NOTE_MAX) } : others });
}
