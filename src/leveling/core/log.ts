// The game's log (logs/Client.txt beside the game) read for what the Leveling tab follows: each area the game makes
// for the player, by its id (`Generating level 12 area "1_1_7_1"`, in every language and realm alike), the
// character's levels and deaths (the game's messages, in the client's language), and each start of the game. No NSH
// in it: `bun test src/leveling/core`.

export type LogEvent =
  /** The game made an area for the player: its id (WorldAreas.Id), level and seed (the same when the player goes
   * back into an area the game keeps). */
  | { kind: "area"; at: number; id: string; level: number; seed: number }
  /** A character reached a level: its name, its class as the client words it. */
  | { kind: "level"; at: number; name: string; className: string; level: number }
  /** A character died. */
  | { kind: "slain"; at: number; name: string }
  /** The game started (its log starts again): the time it was closed before is no play. */
  | { kind: "start"; at: number }
  /** An NPC or a boss said something: its name, and what. */
  | { kind: "say"; at: number; speaker: string; text: string };

/** What a line's text must have for `parseLine` to read it: the native side keeps only such lines of the log. */
export const LINE_MARKS = ["Generating level ", "***** LOG FILE OPENING *****", "] : "];

const AREA = /Generating level (\d+) area "([^"]+)"(?: with seed (\d+))?/;
// A message of the game (not a player's: those have a name or a channel before their ": ") is "] : <text>".
const MESSAGE = /\] : (.+)$/;
// An NPC's or a monster's line: "] Queen of Filth: Rot!", "] 污秽女王: 腐烂！" (a player's has a channel's sign before
// its name, # @ $ & %, or none in the local chat, which the log keeps only when the local chat is on: a player named as
// a speaker the guide listens to is not told apart).
const SAY = /\] ([^\s#@$&%:\[][^:]*?): (.+)$/;
// "Name (Class) is now level 12"; Tencent's "名字（职业）目前等级： 12"; other languages put the level after the class
// in their own words ("Name (Class) …12…").
const LEVELS = [/^(.+?) \(([^()]+)\) is now level (\d+)$/, /^(.+?)（([^（）]+)）目前等级：\s*(\d+)$/, /^(\S.*?)\s?[(（]([^()（）]+)[)）]\D*?(\d{1,3})\D{0,12}$/];
// "Name has been slain."; Tencent's "名字 被击败了。", and by whom: "名字 被 污秽女王 击败了。"
const SLAIN = [/^(.+) has been slain\.$/, /^(.+?) 被击败了。$/, /^(.+?) 被 .+ 击败了。$/];

/** The time a line starts with (`2026/10/25 10:22:03`, the computer's time), in ms; NaN when it has none. */
export function timeOf(line: string): number {
  const m = /^(\d{4})\/(\d\d)\/(\d\d) (\d\d):(\d\d):(\d\d)/.exec(line);
  if (!m) return NaN;
  const [, y, mo, d, h, mi, s] = m.map(Number);
  return new Date(y, mo - 1, d, h, mi, s).getTime();
}

/** What a line of the log says, of what the Leveling tab follows; null for the rest. */
export function parseLine(line: string): LogEvent | null {
  const at = timeOf(line);
  if (Number.isNaN(at)) return null;
  const area = AREA.exec(line);
  if (area) return { kind: "area", at, id: area[2], level: Number(area[1]), seed: Number(area[3] ?? 0) };
  if (line.includes("***** LOG FILE OPENING *****")) return { kind: "start", at };
  const message = MESSAGE.exec(line.trimEnd())?.[1];
  if (!message) {
    const say = /\[INFO Client \d+\]/.test(line) ? SAY.exec(line.trimEnd()) : null;
    return say ? { kind: "say", at, speaker: say[1], text: say[2] } : null;
  }
  for (const re of LEVELS) {
    const m = re.exec(message);
    if (!m) continue;
    const level = Number(m[3]);
    if (level >= 1 && level <= 100) return { kind: "level", at, name: m[1].trim(), className: m[2].trim(), level };
  }
  for (const re of SLAIN) {
    const m = re.exec(message);
    if (m) return { kind: "slain", at, name: m[1].trim() };
  }
  return null;
}

/** The events of `text`'s lines, in order. */
export function parseLog(text: string): LogEvent[] {
  const out: LogEvent[] = [];
  for (const line of text.split(/\r?\n/)) {
    const e = parseLine(line);
    if (e) out.push(e);
  }
  return out;
}
