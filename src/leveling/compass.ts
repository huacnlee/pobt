// The Labyrinth's compasses the player loaded from poelab (poelab.com), kept for the day (Storage "leveling.lab"): one
// of each difficulty, dropped once the day of the game's servers (UTC) is another, and the rooms the player told they
// were in. A compass comes from poelab's page shown in POBT (which asks for it itself), a file of it the player
// downloaded (opened or dropped), or its JSON pasted; POBT itself asks poelab for nothing.
import { readFile } from "fs/promises";
import { signal, Storage } from "nsh";
import type { Lang, Names } from "./core/campaign";
import { type Compass, CompassError, difficultyOf, type LabDifficulty, type LabRun, type PageMessage, parseCompass, readPageMessage } from "./core/lab";
import labUrl from "./data/labyrinth.json?url";

const KEY = "leveling.lab";

/** The names of the Labyrinth's areas, by id (data/labyrinth.json), once loaded. */
export const labNames = signal<Record<string, Names> | null>(null);

interface Kept {
  /** The compasses, by difficulty: each read, the text it was read from (what is kept: read again each run, as the
   * reading of it changes), and the day it was loaded (UTC) for those whose file has none. */
  compasses: Partial<Record<LabDifficulty, { compass: Compass; text: string; day: string }>>;
  /** The difficulty loaded last. */
  last: LabDifficulty | null;
  /** The rooms the player told they were in: the run's start (`LabRun.at`), and the compass's room of each room of the
   * run, by its order. */
  marks: { run: number; rooms: Record<number, number> } | null;
}

export const labKept = signal<Kept>({ compasses: {}, last: null, marks: null });

/** The day of the game's servers at `at`: the Labyrinth changes at midnight UTC. */
export const labDay = (at: number) => new Date(at).toISOString().slice(0, 10);

/** What Storage keeps of the compasses: their texts, never their reading. */
const save = (kept: Kept) => {
  labKept.set(kept);
  const compasses = Object.fromEntries(Object.entries(kept.compasses).map(([d, c]) => [d, { text: c.text, day: c.day }]));
  void Storage.setItem(KEY, JSON.stringify({ ...kept, compasses })).catch(() => {});
};

/** The compasses kept in Storage (`raw`, as it was written, by any version), read again from their texts: those of
 * `today` that read; the others (another day's, a compass kept without its text) dropped. */
export function readKept(raw: string, today: string): Kept {
  const k = JSON.parse(raw) as { compasses?: Record<string, { text?: unknown; day?: unknown }>; last?: LabDifficulty | null; marks?: Kept["marks"] };
  const compasses: Kept["compasses"] = {};
  for (const c of Object.values(k.compasses ?? {})) {
    if (typeof c?.text !== "string" || typeof c.day !== "string") continue;
    try {
      const compass = parseCompass(c.text);
      if ((compass.date ?? c.day) === today) compasses[compass.difficulty] = { compass, text: c.text, day: c.day };
    } catch {
      // a text that does not read is no compass
    }
  }
  const last = k.last && compasses[k.last] ? k.last : null;
  const marks = k.marks && typeof k.marks.run === "number" && k.marks.rooms && typeof k.marks.rooms === "object" ? k.marks : null;
  return { compasses, last, marks };
}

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
      labKept.set(readKept(kept, labDay(Date.now())));
    } catch {
      // what was kept is not read: nothing is
    }
  })();
  return loaded;
}

/** The compass of `difficulty` (the one loaded last without one), when it is of the day `today`. */
export function compassOf(difficulty: LabDifficulty | null, today: string): Compass | null {
  const k = labKept();
  const ofToday = (d: LabDifficulty | null | undefined) => {
    const kept = d ? k.compasses[d] : undefined;
    return kept && (kept.compass.date ?? kept.day) === today ? kept.compass : null;
  };
  // the run's difficulty's, else the one loaded last today (shown as another difficulty's)
  return ofToday(difficulty ?? k.last ?? "Normal") ?? ofToday(k.last);
}

/** The difficulty of a run: its rooms' (the plaza is every difficulty's). */
export const runDifficulty = (run: LabRun | null) => (run?.rooms.length ? difficultyOf(run.rooms[0].id) : null);

/** What the last way of loading a compass said, for the card and poelab's window: a compass loaded (its difficulty
 * and day), why none was, or that poelab's page has no compass link. */
export type LabNotice = { kind: "loaded"; compass: Compass } | { kind: "error"; key: CompassError["key"] | "readFailed" } | { kind: "noLink" };
export const labNotice = signal<LabNotice | null>(null);

/** Keeps the compass `text` holds (a file of it, or its JSON pasted); says why not. */
export function takeCompassText(text: string): Compass | null {
  try {
    const compass = parseCompass(text);
    keepCompass(compass, text, Date.now());
    labNotice.set({ kind: "loaded", compass });
    return compass;
  } catch (e) {
    labNotice.set({ kind: "error", key: e instanceof CompassError ? e.key : "notJson" });
    return null;
  }
}

/** Keeps the compass of a file the player chose or dropped: its bytes, or its path on disk (a `file:` URL). */
export async function takeCompassFile(file: File | string): Promise<Compass | null> {
  let text: string;
  try {
    if (typeof file !== "string") text = await file.text();
    else {
      // file:///C:/Users/… on Windows, file:///home/… elsewhere
      const path = decodeURIComponent(new URL(file).pathname).replace(/^\/([A-Za-z]:)/, "$1");
      text = await readFile(path, "utf8");
    }
  } catch {
    labNotice.set({ kind: "error", key: "readFailed" });
    return null;
  }
  return takeCompassText(text);
}

/** Takes what poelab's page posted (`COMPASS_SCRIPT`): its compass kept, or why there is none. */
export function takePageMessage(data: string): PageMessage {
  const m = readPageMessage(data);
  if (m.kind === "compass") {
    keepCompass(m.compass, m.text, Date.now());
    labNotice.set({ kind: "loaded", compass: m.compass });
  } else labNotice.set(m.kind === "none" ? { kind: "noLink" } : { kind: "error", key: m.key });
  return m;
}

/** Keeps `compass` (read from `text`) for its day, in place of the one of its difficulty. */
export function keepCompass(compass: Compass, text: string, now: number) {
  const k = labKept();
  save({ ...k, compasses: { ...k.compasses, [compass.difficulty]: { compass, text, day: labDay(now) } }, last: compass.difficulty });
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
