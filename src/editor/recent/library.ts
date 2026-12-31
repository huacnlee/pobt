// The builds used last of each game, kept so the home shows them before Path of Building runs.
import { signal, Storage } from "nsh";
import type { BuildEntry, Game } from "../session";

export type LastBuild = BuildEntry & { usedAt: number; opened: boolean };

const KEY = "builds.last";
const KEEP = 7;

const kept = signal<Partial<Record<Game, LastBuild[]>>>({});
void Storage.getItem(KEY)
  .then((raw) => raw && kept.set({ ...(JSON.parse(raw) as Partial<Record<Game, LastBuild[]>>), ...kept() }))
  .catch(() => {});

/** The builds of `game` used last, the latest first, as they were listed last. Reactive. */
export const lastBuilds = (game: Game): LastBuild[] => kept()[game] ?? [];

/** Keeps the first of `builds`, every build of `game` by how recently it was used. */
export function keepLast(game: Game, builds: LastBuild[]): void {
  kept.set({ ...kept(), [game]: builds.slice(0, KEEP) });
  void Storage.setItem(KEY, JSON.stringify(kept())).catch(() => {});
}
