// What the log says of the player's way through the campaign: the character playing and its level, the area it is
// in, and each run (a new character from its first area to the town past the campaign's end), with the time it took
// to reach each act, its deaths, and the time the game was closed (not counted).
import { type Campaign, FINISH, START } from "./campaign";
import type { FlagRules } from "./guide";
import { isLabRoom, type LabRun, PLAZA } from "./lab";
import type { LogEvent } from "./log";

/** When a run first entered an act. */
export interface Split {
  act: string;
  at: number;
}

export interface Run {
  startedAt: number;
  /** When it reached the town past the campaign's end; null while it runs. */
  endedAt: number | null;
  /** Its character, once a level of a new character says it. */
  character: string | null;
  className: string | null;
  level: number;
  splits: Split[];
  deaths: number;
  /** Its deaths by the area it died in. */
  deathsIn: Record<string, number>;
  /** The times the game was closed or left (no event for `IDLE`): from the run's last event to the next. */
  pauses: [number, number][];
  /** Its last event. */
  lastAt: number;
  /** The areas it went to. */
  visited: string[];
  /** How many times it came into each area (not again from the same area: a death, a portal back), as poenavi
   * counts them for its guide's visits. */
  visits: Record<string, number>;
  /** The last area it came into but towns, and whether it went to town since. */
  lastArea: string | null;
  wentToTown: boolean;
  /** The flags of how far it is (the guide's: `FlagRules`). */
  flags: string[];
}

export interface Progress {
  /** The character of the last level the log says, with its class (the client's words) and level. */
  character: string | null;
  className: string | null;
  level: number | null;
  /** The area the player is in: its id and level, its seed (the same instance of it again, the same seed), and when
   * they went in. */
  area: { id: string; level: number; seed: number; at: number } | null;
  /** When they were last in a town of the campaign: when they left it, or went in if they are there (ms); 0: never. */
  townAt: number;
  /** The runs, oldest first; the last one may be running. */
  runs: Run[];
  /** The last run of the Labyrinth, from its plaza; null before one. */
  lab: LabRun | null;
}

export const emptyProgress = (): Progress => ({ character: null, className: null, level: null, area: null, townAt: 0, runs: [], lab: null });

/** No event for this long: the game is closed, or left; a run's time stops at its last event. */
export const IDLE = 20 * 60 * 1000;

/** A character a run follows: a new one's first levels name it. */
const NEW_CHARACTER = 3;

/** `progress` after `events` (of `campaign`'s game), in order, the guide's flags set by `rules`. Changes and returns
 * `progress`. */
export function advance(progress: Progress, events: LogEvent[], campaign: Campaign, rules?: FlagRules): Progress {
  const start = START[campaign.game];
  const finish = FINISH[campaign.game];
  for (const e of events) {
    const run = progress.runs.at(-1);
    const running = run && run.endedAt === null ? run : undefined;
    // the game closed (it starts again) or left for long: no play
    if (running && e.at > running.lastAt && (e.kind === "start" || e.at - running.lastAt > IDLE)) {
      running.pauses.push([running.lastAt, e.at]);
      running.lastAt = e.at;
    }
    if (e.kind === "start") continue;
    if (e.kind === "level") {
      progress.character = e.name;
      progress.className = e.className;
      progress.level = e.level;
      // a run starts in the first area, its character unknown until its first level: a new one's (a level of a few),
      // or one already played going back there, which starts no run
      if (running && running.character === null) {
        const before = progress.runs.at(-2);
        const same = before && before.endedAt === null && before.character === e.name;
        if (e.level <= NEW_CHARACTER && !same) {
          running.character = e.name;
          running.className = e.className;
        } else {
          progress.runs.pop();
          if (same) goOn(before, running);
        }
      }
      const own = progress.runs.at(-1);
      if (own && own.endedAt === null && own.character === e.name) {
        own.level = e.level;
        own.lastAt = e.at;
      }
      continue;
    }
    if (e.kind === "say") {
      if (running && rules) {
        for (const [flag, rule] of Object.entries(rules.says)) {
          const speakers = Object.values(rule.speaker);
          const lines = rule.line ? Object.values(rule.line) : null;
          if (speakers.includes(e.speaker) && (!lines || lines.some((l) => l && e.text.startsWith(l))) && !running.flags.includes(flag)) running.flags.push(flag);
        }
      }
      continue;
    }
    if (e.kind === "slain") {
      if (running && running.character === e.name) {
        running.deaths++;
        const at = progress.area?.id;
        if (at) running.deathsIn[at] = (running.deathsIn[at] ?? 0) + 1;
        running.lastAt = e.at;
      }
      continue;
    }
    // an area
    if (campaign.areas[e.id]?.town || campaign.areas[progress.area?.id ?? ""]?.town) progress.townAt = e.at;
    progress.area = { id: e.id, level: e.level, seed: e.seed, at: e.at };
    if (e.id === PLAZA) progress.lab = { at: e.at, rooms: [] };
    else if (progress.lab && isLabRoom(e.id)) progress.lab.rooms.push({ id: e.id, seed: e.seed, at: e.at });
    if (e.id === start && (!running || running.character !== null)) {
      progress.runs.push({
        startedAt: e.at,
        endedAt: null,
        character: null,
        className: null,
        level: 1,
        splits: [],
        deaths: 0,
        deathsIn: {},
        pauses: [],
        lastAt: e.at,
        visited: [],
        visits: {},
        lastArea: null,
        wentToTown: false,
        flags: [],
      });
    }
    const current = progress.runs.at(-1);
    // the run follows its own character: not another one played meanwhile (named by its level)
    if (!current || current.endedAt !== null || (current.character !== null && progress.character !== null && progress.character !== current.character)) continue;
    current.lastAt = e.at;
    if (!current.visited.includes(e.id)) current.visited.push(e.id);
    const area = campaign.areas[e.id];
    // an area gone from the campaign (an old log's) is of no act of it
    const act = area?.gone ? undefined : area?.act;
    if (act && !current.splits.some((s) => s.act === act)) current.splits.push({ act, at: e.at });
    // a visit: into an area of the campaign from another one, or into the same again after the town where the guide
    // counts so; the flags it sets
    if (area?.town) current.wentToTown = true;
    else if (area) {
      if (e.id !== current.lastArea || (rules?.recount.includes(e.id) && current.wentToTown)) current.visits[e.id] = (current.visits[e.id] ?? 0) + 1;
      current.wentToTown = false;
      current.lastArea = e.id;
      if (rules) {
        const set = (flag: string) => !current.flags.includes(flag) && current.flags.push(flag);
        for (const [flag, ids] of Object.entries(rules.enter)) if (ids.includes(e.id)) set(flag);
        if (current.visits[e.id] === 1) for (const [flag, ids] of Object.entries(rules.first)) if (ids.includes(e.id)) set(flag);
      }
    }
    if (e.id === finish) current.endedAt = e.at;
  }
  return progress;
}

/** Takes into `run` what its character did since it went back to the first area, `back`: no run of its own. */
function goOn(run: Run, back: Run) {
  if (back.startedAt - run.lastAt > IDLE) run.pauses.push([run.lastAt, back.startedAt]);
  run.pauses.push(...back.pauses);
  for (const id of back.visited) if (!run.visited.includes(id)) run.visited.push(id);
  for (const [id, n] of Object.entries(back.visits)) run.visits[id] = (run.visits[id] ?? 0) + n;
  for (const split of back.splits) if (!run.splits.some((s) => s.act === split.act)) run.splits.push(split);
  for (const flag of back.flags) if (!run.flags.includes(flag)) run.flags.push(flag);
  run.lastArea = back.lastArea;
  run.wentToTown = back.wentToTown;
  run.lastAt = back.lastAt;
  run.endedAt = back.endedAt;
}

/** The run of the character playing, from its first area on; undefined when the log does not have it (it starts later, or
 * the last run is another character's): where they have been is not known then. */
export function runOf(progress: Progress): Run | undefined {
  const run = progress.runs.at(-1);
  return run && (run.character === null || progress.character === null || run.character === progress.character) ? run : undefined;
}

/** The time the game was closed between `from` and `to`, of `run`. */
function pausedWithin(run: Run, from: number, to: number): number {
  let paused = 0;
  for (const [a, b] of run.pauses) paused += Math.max(0, Math.min(b, to) - Math.max(a, from));
  return paused;
}

/** When a run's time stops: its end, else now, or its last event when it has been idle since. */
export const runEnd = (run: Run, now: number) => run.endedAt ?? (now - run.lastAt > IDLE ? run.lastAt : now);

/** The time a run took from its start to `to`, the game's closed times left out. */
export const playedUntil = (run: Run, to: number) => Math.max(0, to - run.startedAt - pausedWithin(run, run.startedAt, to));

/** The time a run has taken. */
export const played = (run: Run, now: number) => playedUntil(run, runEnd(run, now));

/** Each act of a run: when it reached the act (its played time then) and how long it spent in it. */
export function actTimes(run: Run, now: number): { act: string; reached: number; spent: number }[] {
  const end = runEnd(run, now);
  return run.splits.map((s, i) => {
    const next = run.splits[i + 1]?.at ?? end;
    return { act: s.act, reached: playedUntil(run, s.at), spent: playedUntil(run, next) - playedUntil(run, s.at) };
  });
}

/** The fastest finished run but `except`: the one a run is compared with. */
export function bestRun(runs: Run[], except?: Run): Run | undefined {
  let best: Run | undefined;
  for (const r of runs) {
    if (r === except || r.endedAt === null) continue;
    if (!best || played(r, 0) < played(best, 0)) best = r;
  }
  return best;
}
