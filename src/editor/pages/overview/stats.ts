// Which of Path of Building's numbers the Overview's header shows: the user's choice, kept for every build; until they
// make one, those the service names (how the main skill hits, the pools, what keeps the build alive).
import { signal, Storage } from "nsh";
import type { Overview, Stat } from "./data";

const KEY = "editor.overview.stats";
/** POB's ids of the stats chosen; null for the default ones. */
export const chosenStats = signal<string[] | null>(null);
void Storage.getItem(KEY)
  .then((json) => json && chosenStats() === null && chosenStats.set(JSON.parse(json) as string[]))
  .catch(() => {});

export function chooseStats(list: string[] | null) {
  chosenStats.set(list);
  void (list ? Storage.setItem(KEY, JSON.stringify(list)) : Storage.removeItem(KEY)).catch(() => {});
}

/** What stands apart in the header already: the resistances. */
const apart = (o: Overview) => new Set(o.resists.map((r) => r.stat));

export const defaults = (o: Overview): Stat[] => {
  const no = apart(o);
  return [...o.headline, ...(o.offence ?? []), ...o.defence, ...(o.guard ?? [])].filter((s) => !no.has(s.stat));
};

/** The stats there are to choose from. */
export function offered(o: Overview): Stat[] {
  const no = apart(o);
  const all = o.stats ?? [];
  const has = new Set(all.map((s) => s.stat));
  return [...all, ...defaults(o).filter((s) => !has.has(s.stat))].filter((s) => !no.has(s.stat));
}

export function shownStats(o: Overview): Stat[] {
  const chosen = chosenStats();
  if (!chosen) return defaults(o);
  const by = new Set(chosen);
  return offered(o).filter((s) => by.has(s.stat));
}
