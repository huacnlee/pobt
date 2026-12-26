// The game's own pictures of Path of Exile 2's campaign on the act's map (`Pob.levelingArt`: read from the player's
// client, kept in the cache; POBT ships none): asked for as the map first wants them, a page's at once. With no client
// here, or a picture it has not, the map draws POBT's icons and no painting.
import { signal } from "nsh";
import { Pob } from "pobt/native";

const files = signal<Record<string, string>>({});
const asked = new Set<string>();

/** Asks for the pictures of `names` (`painting/OldForest`, `map/Boss`, `reward/Book`) not asked for before. */
export function wantArt(names: string[]) {
  const wanted = names.filter((n) => !asked.has(n));
  if (!wanted.length) return;
  for (const n of wanted) asked.add(n);
  void Pob.levelingArt(JSON.stringify(wanted))
    .then((found) => files.set({ ...files(), ...(JSON.parse(found || "{}") as Record<string, string>) }))
    .catch(() => {});
}

/** A picture's file, once it is there. Tracked. */
export const artOf = (name: string | undefined): string | undefined => (name ? files()[name] : undefined);

/** Forgets a picture that would not show. */
export function dropArt(name: string) {
  const { [name]: _, ...rest } = files();
  files.set(rest);
}
