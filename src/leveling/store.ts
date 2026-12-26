// The game logs the Leveling tab follows: each game's logs/Client.txt found where games are often installed
// (`Pob.levelingFind`, the price patch's places: Steam, the standalone client, Tencent's WeGame) and those the player
// added; each read whole once (the native side keeps only the lines it reads, `LINE_MARKS`), then every second from
// where it left. Which game a log is of is what its areas say (their ids are one campaign's or the other's); its
// progress, `advance`d from the events as they come. The campaigns load the first time the tab shows.
import { signal, Storage } from "nsh";
import { Pob } from "pobt/native";
import type { Campaign } from "./core/campaign";
import type { GuideFile } from "./core/guide";
import type { Facts } from "./core/facts";
import type { Pictured } from "./core/pictured";
import { LINE_MARKS, type LogEvent, parseLog } from "./core/log";
import { advance, emptyProgress, type Progress } from "./core/progress";
import poe1Url from "./data/poe1.json?url";
import poe2Url from "./data/poe2.json?url";
import facts1Url from "./data/facts-poe1.json?url";
import facts2Url from "./data/facts-poe2.json?url";
import guide1Url from "./data/guide-poe1.json?url";
import guide2Url from "./data/guide-poe2.json?url";
import pictured2Url from "./data/bosses-poe2.json?url";

export type GameId = "poe1" | "poe2";

/** A game's log as the native side finds it. */
interface Found {
  root: string;
  log: string;
  tencent: boolean;
}

/** A log followed. */
export interface Watched extends Found {
  /** Its game, once one of its areas says; null before. */
  game: GameId | null;
  progress: Progress;
  /** When it last said something the tab follows (ms); 0 when never. */
  lastAt: number;
  /** Why it cannot be read, while it cannot. */
  error: string | null;
  /** Read once whole. */
  ready: boolean;
}

export const campaigns = signal<Record<GameId, Campaign> | null>(null);

/** poenavi's guides, translated: by game. */
export const guides = signal<Record<GameId, GuideFile> | null>(null);
/** What is in each area (its bosses, quests, where it leads), by game. */
export const facts = signal<Record<GameId, Facts> | null>(null);
/** What is known of the bosses, and the items the guide names; Path of Exile 2's only. */
export const pictured = signal<Partial<Record<GameId, Pictured>>>({});
export const watched = signal<Watched[]>([]);
/** Set once the logs were looked for. */
export const searched = signal(false);
/** Now, every second while a log is followed: what a run's time counts to. */
export const now = signal(Date.now());

const ADDED = "leveling.logs";
/** The marks of the lines read: the log's own, and the names of the NPCs whose lines set a guide's flags. */
let MARKS = JSON.stringify(LINE_MARKS);

/** Where each log is read up to, and its events not yet given to a progress (its game still unknown). */
const offsets = new Map<string, number>();
const pending = new Map<string, LogEvent[]>();

/** The game whose campaign has most of `events`' areas; null when none has any. */
function gameOf(events: LogEvent[], all: Record<GameId, Campaign>): GameId | null {
  let one = 0;
  let two = 0;
  for (const e of events) {
    if (e.kind !== "area") continue;
    if (all.poe1.areas[e.id]) one++;
    if (all.poe2.areas[e.id]) two++;
  }
  return one + two === 0 ? null : one >= two ? "poe1" : "poe2";
}

function update(log: string, change: (w: Watched) => Watched) {
  // what shows the logs runs as they change: a fault of it is its own, and the logs are followed on
  try {
    watched.update((list) => list.map((w) => (w.log === log ? change(w) : w)));
  } catch (e) {
    console.error("leveling: showing a log's progress failed", e);
  }
}

/** Reads what `log` gained since it was last read. */
async function poll(log: string) {
  const all = campaigns();
  if (!all) return;
  const answer = JSON.parse((await Pob.levelingRead(log, String(offsets.get(log) ?? 0), MARKS)) || '{"error":"no answer"}') as { next?: number; lines?: string[]; error?: string };
  if (answer.error !== undefined || answer.next === undefined) {
    update(log, (w) => ({ ...w, error: answer.error ?? "", ready: true }));
    return;
  }
  // a log written anew (shorter than where it was read up to) is read from its start: what it said before is gone
  const anew = answer.next < (offsets.get(log) ?? 0);
  offsets.set(log, answer.next);
  const events = parseLog((answer.lines ?? []).join("\n"));
  update(log, (w) => {
    if (!events.length && w.ready && !w.error) return w;
    const queued = [...(pending.get(log) ?? []), ...events];
    const game = w.game ?? gameOf(queued, all);
    const progress = anew ? emptyProgress() : w.progress;
    if (game) {
      pending.delete(log);
      advance(progress, queued, all[game], guides()?.[game].flags);
    } else pending.set(log, queued);
    const lastAt = events.length ? events[events.length - 1].at : w.lastAt;
    // a new object, so what shows it shows it again
    return { ...w, game, progress: { ...progress }, lastAt, error: null, ready: true };
  });
}

function follow(found: Found) {
  if (watched().some((w) => w.log.toLowerCase() === found.log.toLowerCase())) return;
  watched.update((list) => [...list, { ...found, game: null, progress: emptyProgress(), lastAt: 0, error: null, ready: false }]);
  void poll(found.log);
}

let started = false;
let reading = false;

/** Loads the campaigns, finds the logs and follows them, once. */
export async function startLeveling() {
  if (started) return;
  started = true;
  const load = (url: string) => fetch(url).then((r) => r.json());
  const [poe1, poe2, guide1, guide2, facts1, facts2, pictured2] = await Promise.all([poe1Url, poe2Url, guide1Url, guide2Url, facts1Url, facts2Url, pictured2Url].map(load));
  pictured.set({ poe2: pictured2 });
  facts.set({ poe1: facts1, poe2: facts2 } as Record<GameId, Facts>);
  guides.set({ poe1: guide1, poe2: guide2 } as Record<GameId, GuideFile>);
  const speakers = [guide1, guide2].flatMap((g: GuideFile) => Object.values(g.flags.says).flatMap((r) => Object.values(r.speaker))).map((n) => `] ${n}: `);
  MARKS = JSON.stringify([...LINE_MARKS, ...speakers]);
  campaigns.set({ poe1, poe2 } as Record<GameId, Campaign>);
  const found = JSON.parse((await Pob.levelingFind()) || "[]") as Found[];
  const added = JSON.parse((await Storage.getItem(ADDED).catch(() => null)) ?? "[]") as string[];
  for (const f of found) follow(f);
  for (const log of added) follow(JSON.parse(Pob.levelingInspect(log)) as Found);
  searched.set(true);
  setInterval(() => {
    now.set(Date.now());
    if (reading) return;
    reading = true;
    void Promise.all(watched().map((w) => poll(w.log))).finally(() => (reading = false));
  }, 1000);
}

/** Asks for a log and follows it; kept for the next runs. The log, or null when none was chosen. */
export async function addLog(): Promise<string | null> {
  const log = await Pob.levelingPick();
  if (!log) return null;
  const added = JSON.parse((await Storage.getItem(ADDED).catch(() => null)) ?? "[]") as string[];
  if (!added.includes(log)) await Storage.setItem(ADDED, JSON.stringify([...added, log])).catch(() => {});
  follow(JSON.parse(Pob.levelingInspect(log)) as Found);
  return log;
}

/** Stops following a log the player added. */
export async function removeLog(log: string) {
  const added = JSON.parse((await Storage.getItem(ADDED).catch(() => null)) ?? "[]") as string[];
  await Storage.setItem(ADDED, JSON.stringify(added.filter((l) => l !== log))).catch(() => {});
  watched.update((list) => list.filter((w) => w.log !== log));
  offsets.delete(log);
  pending.delete(log);
}

/** Whether the player added `log` (not found by POBT). */
export async function isAdded(log: string): Promise<boolean> {
  const added = JSON.parse((await Storage.getItem(ADDED).catch(() => null)) ?? "[]") as string[];
  return added.includes(log);
}
