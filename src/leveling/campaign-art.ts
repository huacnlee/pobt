// The game's own pictures of Path of Exile 2's campaign on the Leveling tab (`Pob.levelingArt`: read from the player's
// client, kept in the cache; POBT ships none): asked for as something first wants them, all of a moment's at once. With
// no client here, or a picture it has not, what wants it draws POBT's icons and no painting.
import { signal } from "nsh";
import { Pob } from "pobt/native";

const files = signal<Record<string, string>>({});
const asked = new Set<string>();
let queued: string[] = [];

/** Asks for the pictures of `names` (`painting/OldForest`, `node/Town`, `act/1BloatedMiller`, `reward/Book`) not asked
 * for before. */
export function wantArt(names: string[]) {
  const wanted = names.filter((n) => !asked.has(n));
  if (!wanted.length) return;
  for (const n of wanted) asked.add(n);
  if (!queued.length) setTimeout(ask, 0);
  queued.push(...wanted);
}

function ask() {
  const wanted = queued;
  queued = [];
  void Pob.levelingArt(JSON.stringify(wanted))
    .then((found) => files.set({ ...files(), ...(JSON.parse(found || "{}") as Record<string, string>) }))
    .catch(() => {});
}

/** The file of the first of `names` the client has, once it is there. Tracked. */
export const artOf = (...names: (string | undefined)[]): string | undefined => {
  const all = files();
  for (const n of names) if (n && all[n]) return all[n];
};

/** Forgets a picture that would not show. */
export function dropArt(uri: string) {
  files.set(Object.fromEntries(Object.entries(files()).filter(([, file]) => file !== uri)));
}
