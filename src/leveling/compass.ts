// The Labyrinth's compasses the player loaded from poelab (poelab.com), kept for the day (Storage "leveling.lab"): one
// of each difficulty, dropped once the day of the game's servers (UTC) is another, and the rooms the player told they
// were in. POBT asks poelab for the one file the player gives, when they give it, and nothing else.
import { signal, Storage } from "nsh";
import type { Lang, Names } from "./core/campaign";
import { type Compass, CompassError, difficultyOf, isCompassUrl, type LabDifficulty, type LabRun, parseCompass } from "./core/lab";
import labUrl from "./data/labyrinth.json?url";

const KEY = "leveling.lab";

/** The names of the Labyrinth's areas, by id (data/labyrinth.json), once loaded. */
export const labNames = signal<Record<string, Names> | null>(null);

interface Kept {
  /** The compasses, by difficulty, with the day each was loaded (UTC) for those whose file has none. */
  compasses: Partial<Record<LabDifficulty, { compass: Compass; day: string }>>;
  /** The difficulty loaded last. */
  last: LabDifficulty | null;
  /** The rooms the player told they were in: the run's start (`LabRun.at`), and the compass's room of each room of the
   * run, by its order. */
  marks: { run: number; rooms: Record<number, number> } | null;
}

export const labKept = signal<Kept>({ compasses: {}, last: null, marks: null });

/** The day of the game's servers at `at`: the Labyrinth changes at midnight UTC. */
export const labDay = (at: number) => new Date(at).toISOString().slice(0, 10);

const save = (kept: Kept) => {
  labKept.set(kept);
  void Storage.setItem(KEY, JSON.stringify(kept)).catch(() => {});
};

let loaded: Promise<void> | undefined;

/** Reads the names and what was kept, once; a compass of another day is dropped. */
export function loadLab(): Promise<void> {
  loaded ??= (async () => {
    const [names, kept] = await Promise.all([
      fetch(labUrl).then((r) => r.json() as Promise<{ areas: Record<string, Names> }>),
      Storage.getItem(KEY).catch(() => null),
    ]);
    labNames.set(names.areas);
    if (!kept) return;
    try {
      const k = JSON.parse(kept) as Kept;
      const today = labDay(Date.now());
      const compasses = Object.fromEntries(Object.entries(k.compasses ?? {}).filter(([, c]) => (c.compass.date ?? c.day) === today));
      labKept.set({ compasses, last: k.last && compasses[k.last] ? k.last : null, marks: k.marks ?? null });
    } catch {
      // what was kept is not read: nothing is
    }
  })();
  return loaded;
}

/** The compass of `difficulty` (the one loaded last without one), when it is of the day `today`. */
export function compassOf(difficulty: LabDifficulty | null, today: string): Compass | null {
  const k = labKept();
  const kept = k.compasses[difficulty ?? k.last ?? "Normal"];
  return kept && (kept.compass.date ?? kept.day) === today ? kept.compass : null;
}

/** The difficulty of a run: its rooms' (the plaza is every difficulty's). */
export const runDifficulty = (run: LabRun | null) => (run?.rooms.length ? difficultyOf(run.rooms[0].id) : null);

/** The compass `input` gives: poelab's compass link, asked for once, or its JSON as the player copied it. Throws
 * `CompassError`: "notCompass" for what is neither, "fetchFailed" when the link is not answered, "blocked" when it is
 * answered with no compass (poelab's site asks a browser to show it is one). */
export async function readCompass(input: string): Promise<Compass> {
  const text = input.trim();
  if (text.startsWith("{")) return parseCompass(text);
  if (!isCompassUrl(text)) throw new CompassError("notCompass");
  let body: string;
  try {
    const response = await fetch(text);
    body = await response.text();
    if (!response.ok && !body.trimStart().startsWith("{")) throw new CompassError("blocked");
  } catch (e) {
    throw e instanceof CompassError ? e : new CompassError("fetchFailed");
  }
  if (!body.trimStart().startsWith("{")) throw new CompassError("blocked");
  return parseCompass(body);
}

/** Keeps `compass` for its day, in place of the one of its difficulty. */
export function keepCompass(compass: Compass, now: number) {
  const k = labKept();
  save({ ...k, compasses: { ...k.compasses, [compass.difficulty]: { compass, day: labDay(now) } }, last: compass.difficulty });
}

/** The rooms the player told of `run`. */
export const marksOf = (run: LabRun | null) => {
  const m = labKept().marks;
  return run && m && m.run === run.at ? m.rooms : {};
};

/** The player tells they are in `room` of the compass: the last room of `run`. */
export function markRoom(run: LabRun, room: number) {
  if (!run.rooms.length) return;
  const k = labKept();
  save({ ...k, marks: { run: run.at, rooms: { ...marksOf(run), [run.rooms.length - 1]: room } } });
}

/** A Labyrinth area's name in `lang` (in English where the data has none). */
export const labAreaName = (id: string, lang: Lang): string | undefined => {
  const n = labNames()?.[id];
  return n ? (n[lang] ?? n.en) : undefined;
};
