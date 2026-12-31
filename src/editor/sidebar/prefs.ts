// Which groups of the sidebar's stats the user has folded, kept for every build and both games.
import { signal, Storage } from "nsh";
import type { GroupId } from "./lines";

export type Prefs = { folded: GroupId[] };

const KEY = "editor.sidebar";

export const prefs = signal<Prefs>({ folded: [] });
let touched = false;
void Storage.getItem(KEY)
  .then((json) => {
    if (json && !touched) prefs.set({ folded: (JSON.parse(json) as Partial<Prefs>).folded ?? [] });
  })
  .catch(() => {});

export function toggleFolded(group: GroupId) {
  touched = true;
  const { folded } = prefs();
  prefs.set({ folded: folded.includes(group) ? folded.filter((g) => g !== group) : [...folded, group] });
  void Storage.setItem(KEY, JSON.stringify(prefs())).catch(() => {});
}
