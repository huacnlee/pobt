// The game's own pictures of Path of Exile 2's campaign on the Leveling tab (`Pob.levelingArt`: read from the player's
// client, kept in the cache; POBT ships none): asked for as something first wants them, all of a moment's at once. With
// no client here, or a picture it has not, what wants it draws POBT's icons and no painting. One that could not be read
// (the client is being updated, its files are in use) is asked for again a few times, a minute apart.
import { signal } from "nsh";
import { Pob } from "pobt/native";

const AGAIN = 60_000;
const TRIES = 5;

const files = signal<Record<string, string>>({});
/** How many times each picture was asked for. */
const tries = new Map<string, number>();
let queued: string[] = [];
let later: string[] = [];

/** Asks for the pictures of `names` (`painting/OldForest`, `node/Town`, `act/1BloatedMiller`, `reward/Book`) not asked
 * for before. */
export function wantArt(names: string[]) {
  queue([...new Set(names)].filter((n) => !tries.has(n)));
}

function queue(names: string[]) {
  if (!names.length) return;
  for (const n of names) tries.set(n, (tries.get(n) ?? 0) + 1);
  if (!queued.length) setTimeout(ask, 0);
  queued.push(...names);
}

function ask() {
  const wanted = queued;
  queued = [];
  void Pob.levelingArt(JSON.stringify(wanted))
    .catch(() => "")
    .then((answer) => {
      const found = JSON.parse(answer || "{}") as Record<string, string>;
      if (Object.values(found).some(Boolean)) files.set({ ...files(), ...found });
      again(wanted.filter((n) => found[n] === undefined));
    });
}

function again(names: string[]) {
  const left = names.filter((n) => (tries.get(n) ?? 0) < TRIES);
  if (!left.length) return;
  if (!later.length)
    setTimeout(() => {
      const due = later;
      later = [];
      queue(due);
    }, AGAIN);
  later.push(...left);
}

/** The file of the first of `names` the client has, once it is there. Tracked. */
export const artOf = (...names: (string | undefined)[]): string | undefined => {
  const all = files();
  for (const n of names) if (n && all[n]) return all[n];
};

/** Forgets a picture that would not show (its file went with an earlier version of the client), and asks for it again. */
export function dropArt(uri: string) {
  const gone = Object.keys(files()).filter((n) => files()[n] === uri);
  if (!gone.length) return;
  files.set(Object.fromEntries(Object.entries(files()).filter(([, file]) => file !== uri)));
  again(gone);
}
