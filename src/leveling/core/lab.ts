// The Labyrinth of Path of Exile 1, as Exile UI (Lailloken/Exile-UI, MIT) follows it with poelab's compass: the day's
// layout of a difficulty, poelab.com's compass file (the .json its daily lab page links under the layout), made a
// graph of rooms; and the room the player is in, followed from the log. The log names each room the
// game makes by its area's id (`Generating level 68 area "3_Labyrinth_OH_branch_door" with seed 1963727259`), in
// every language and realm alike; the compass names its rooms in English ("estate walkways"), the name of the area in
// the game's files (data/labyrinth.json). A room is told apart from others of its name by the way the player came:
// one of the room's exits they came from, the first room from the plaza; a room gone back to has the seed it had.
// No NSH in it: `bun test src/leveling/core`.

export type LabDifficulty = "Normal" | "Cruel" | "Merciless" | "Uber";

/** A room of the compass. */
export interface LabRoom {
  /** The compass's id of it. */
  id: string;
  /** Its name in English, as the compass words it ("estate walkways", "aspirant's trial"). */
  name: string;
  /** Where poelab draws it, in the picture of its layout (x to the right, y down). */
  x: number;
  y: number;
  /** The rooms its doors lead to, as indexes of `Compass.rooms`. */
  exits: number[];
  /** The rooms a secret passage of it leads to. */
  secret: number[];
  /** Its doors as the compass gives them: where each is in the room ("NW", "N", "NE", "E", "SE", "S", "SW", "W"; "C"
   * a secret passage) and the room it leads to. */
  doors: { dir: string; to: number }[];
  /** What is in it: "darkshrine", "golden-key", "golden-door", "silver-key", "silver-door", "argus", "Trap gauntlet" … */
  contents: string[];
  /** An Aspirant's Trial: Izaro's room, which ends a section. */
  trial: boolean;
}

/** A day's layout of one difficulty. */
export interface Compass {
  difficulty: LabDifficulty;
  /** Its day ("2026-12-09", the day of the game's servers, UTC); null when the file has none. */
  date: string | null;
  rooms: LabRoom[];
}

/** Why a compass cannot be read: the key of its message (`leveling.lab.<key>`). */
export class CompassError extends Error {
  constructor(readonly key: "notJson" | "noRooms" | "noDifficulty" | "badRoom" | "fetchFailed") {
    super(key);
  }
}

const DIFFICULTIES: LabDifficulty[] = ["Normal", "Cruel", "Merciless", "Uber"];

/** A name as the compass and the game's files are compared: its letters alone, in small letters ("Aspirant's
 * Trial" and "aspirant's trial", "Aspirants’ Plaza"). */
export const nameKey = (name: string) => name.toLowerCase().replace(/[^a-z]/g, "");

/** poelab's site, and its page of each difficulty's lab of the day, the layout drawn with its compass file linked
 * under it. */
export const POELAB = "https://www.poelab.com/";
export const POELAB_PAGES: Record<LabDifficulty, string> = {
  Normal: "https://www.poelab.com/gtgax",
  Cruel: "https://www.poelab.com/r8aws",
  Merciless: "https://www.poelab.com/riikv",
  Uber: "https://www.poelab.com/wfbra",
};

/** What runs in poelab's page once it loads, in POBT's web view: it finds the link to the day's compass file (a .json
 * of poelab's, its lab files' first) and asks for it from the page itself, as the page's own request (the site's
 * cookies, its Cloudflare check passed in the page), then posts what came (`window.nsh.postMessage`): `{ kind:
 * "compass", url, text }`, `{ kind: "error", url, message }`, or `{ kind: "none" }` when the page has no such link
 * (a page of the site that is no lab's, or its check still showing). A press on such a link is taken the same way.
 * The page shows as it is: nothing on it is hidden or changed. */
export const COMPASS_SCRIPT = `(function () {
  if (window.__pobtCompass) return;
  window.__pobtCompass = true;
  var post = function (o) { if (window.nsh) window.nsh.postMessage(JSON.stringify(o)); };
  var isCompass = function (href) {
    try {
      var u = new URL(href, location.href);
      return /(^|\.)poelab\.com$/i.test(u.hostname) && /\.json$/i.test(u.pathname) && u.pathname.indexOf("/wp-json/") < 0;
    } catch (e) { return false; }
  };
  var asked = {};
  var ask = function (href) {
    if (asked[href]) return;
    asked[href] = true;
    fetch(href, { credentials: "include" })
      .then(function (r) { return r.text(); })
      .then(function (text) { post({ kind: "compass", url: href, text: text }); })
      .catch(function (e) { post({ kind: "error", url: href, message: String(e) }); });
  };
  if (isCompass(location.href)) {
    post({ kind: "compass", url: location.href, text: document.body ? document.body.innerText : "" });
    return;
  }
  document.addEventListener("click", function (e) {
    var a = e.target && e.target.closest ? e.target.closest("a[href]") : null;
    if (a && isCompass(a.href)) { e.preventDefault(); asked[a.href] = false; ask(a.href); }
  }, true);
  var find = function () {
    var links = Array.prototype.slice.call(document.querySelectorAll("a[href]")).map(function (a) { return a.href; }).filter(isCompass);
    var files = links.filter(function (h) { return h.indexOf("/labfiles/") >= 0; });
    return files.length ? files[0]! : links.length ? links[0]! : null;
  };
  var tries = 0;
  var look = function () {
    var href = find();
    if (href) ask(href);
    else if (++tries < 20) setTimeout(look, 500);
    else post({ kind: "none" });
  };
  look();
})();`;

/** What poelab's page posted (`COMPASS_SCRIPT`), read: the compass it gave, why it gave none, or that it has no
 * compass link. What comes from the page is read as any compass is, never trusted as it is. */
export type PageMessage = { kind: "compass"; compass: Compass; text: string } | { kind: "error"; key: CompassError["key"] } | { kind: "none" };

export function readPageMessage(data: string): PageMessage {
  let message: { kind?: unknown; text?: unknown };
  try {
    message = JSON.parse(data) as { kind?: unknown; text?: unknown };
  } catch {
    return { kind: "error", key: "notJson" };
  }
  if (message?.kind === "none") return { kind: "none" };
  if (message?.kind !== "compass" || typeof message.text !== "string") return { kind: "error", key: "fetchFailed" };
  try {
    return { kind: "compass", compass: parseCompass(message.text), text: message.text };
  } catch (e) {
    return { kind: "error", key: e instanceof CompassError ? e.key : "notJson" };
  }
}

/** The compass `text` holds (poelab's JSON). Throws `CompassError`. */
export function parseCompass(text: string): Compass {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new CompassError("notJson");
  }
  if (!raw || typeof raw !== "object") throw new CompassError("notJson");
  const json = raw as { difficulty?: unknown; date?: unknown; rooms?: unknown };
  const difficulty = DIFFICULTIES.find((d) => typeof json.difficulty === "string" && d.toLowerCase() === json.difficulty.trim().toLowerCase());
  if (!difficulty) throw new CompassError("noDifficulty");
  if (!Array.isArray(json.rooms) || !json.rooms.length) throw new CompassError("noRooms");
  // its ids and numbers come as strings ("12") or as numbers
  const str = (v: unknown) => (typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : null);
  const index = new Map<string, number>();
  json.rooms.forEach((r, i) => {
    const id = str((r as { id?: unknown })?.id);
    if (id === null || index.has(id)) throw new CompassError("badRoom");
    index.set(id, i);
  });
  const rooms = json.rooms.map((r): LabRoom => {
    const room = r as { id: unknown; name?: unknown; x?: unknown; y?: unknown; exits?: unknown; contents?: unknown };
    const x = Number(str(room.x));
    const y = Number(str(room.y));
    if (typeof room.name !== "string" || !Number.isFinite(x) || !Number.isFinite(y)) throw new CompassError("badRoom");
    const exits: number[] = [];
    const secret: number[] = [];
    const doors: { dir: string; to: number }[] = [];
    if (room.exits && typeof room.exits === "object") {
      for (const [direction, to] of Object.entries(room.exits as Record<string, unknown>)) {
        const target = index.get(str(to) ?? "");
        if (target === undefined) continue;
        // "C": a secret passage, the others the compass's directions ("NW", "N", "NE" …)
        const list = direction === "C" ? secret : exits;
        if (!list.includes(target)) list.push(target);
        doors.push({ dir: direction.toUpperCase(), to: target });
      }
    }
    const contents = Array.isArray(room.contents) ? room.contents.filter((c): c is string => typeof c === "string" && c.trim() !== "") : [];
    const name = room.name.trim().toLowerCase();
    return { id: str(room.id)!, name, x, y, exits, secret, doors, contents, trial: nameKey(name) === nameKey("Aspirant's Trial") };
  });
  const date = typeof json.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(json.date) ? json.date : null;
  return { difficulty, date, rooms };
}

/** The plaza every run of the Labyrinth starts in. */
export const PLAZA = "Labyrinth_Airlock";

// The rooms of the four difficulties; not the trials in maps (EndGame_Labyrinth_trials_…) nor the plaza of the
// campaign's first visit.
const ROOM = /^(1|2|3|EndGame)_Labyrinth_(?!trials_|AirlockClean)/;

/** Whether the area `id` is a room of the Labyrinth. */
export const isLabRoom = (id: string) => ROOM.test(id);

/** Whether the area `id` is in the Labyrinth: its plaza or one of its rooms. */
export const inLab = (id: string | undefined) => !!id && (id === PLAZA || isLabRoom(id));

/** The difficulty a room of the Labyrinth is of, by its id's start. */
export function difficultyOf(id: string): LabDifficulty | null {
  const m = ROOM.exec(id);
  if (!m) return null;
  return ({ "1": "Normal", "2": "Cruel", "3": "Merciless", EndGame: "Uber" } as const)[m[1] as "1" | "2" | "3" | "EndGame"];
}

/** A run of the Labyrinth as the log tells it: from the plaza, the rooms the game made for the player, in order. */
export interface LabRun {
  /** When the player came into the plaza. */
  at: number;
  rooms: { id: string; seed: number; at: number }[];
}

/** Where the player is on a compass: the room of each room of the run (null: not told), the room they are in, and
 * the rooms they went to. */
export interface LabPlace {
  /** The compass's room of each of the run's rooms, by the run's order; null where it cannot be told. */
  path: (number | null)[];
  /** The room the player is in now; null in the plaza, or where it cannot be told. */
  current: number | null;
  visited: number[];
}

/** The rooms `room` leads to and those that lead to it, by door or secret passage. */
function neighbours(compass: Compass, room: number): number[] {
  const out = new Set<number>([...compass.rooms[room].exits, ...compass.rooms[room].secret]);
  compass.rooms.forEach((r, i) => {
    if (r.exits.includes(room) || r.secret.includes(room)) out.add(i);
  });
  return [...out];
}

/** Where `run` takes the player on `compass`: each room of it by its name in English (`english`, of an area's id), as
 * Exile UI does: a room gone back to by its seed, a new one among the rooms beside the one the player was in (the one
 * not been to first), the first one from the plaza the compass's first. `marks`: the rooms the player told, by the
 * run's order, which win. A room that cannot be told is null, and the next ones too until one is: told by the player,
 * or the only room of its name on the compass. */
export function placeOnCompass(compass: Compass, run: LabRun, english: (id: string) => string | undefined, marks: Record<number, number> = {}): LabPlace {
  const path: (number | null)[] = [];
  const visited = new Set<number>();
  let current: number | null = null;
  run.rooms.forEach((entry, i) => {
    let room: number | null = null;
    const mark = marks[i];
    if (mark !== undefined && compass.rooms[mark]) room = mark;
    else {
      const back = run.rooms.findIndex((e, j) => j < i && e.id === entry.id && e.seed === entry.seed && path[j] !== null);
      if (back >= 0) room = path[back];
      else {
        const name = english(entry.id);
        const named = name ? compass.rooms.flatMap((r, k) => (nameKey(r.name) === nameKey(name) ? [k] : [])) : [];
        let pool: number[];
        if (i === 0) pool = named.includes(0) ? [0] : named.length === 1 ? named : [];
        else if (current !== null) {
          const near = neighbours(compass, current);
          pool = named.filter((k) => near.includes(k));
        } else pool = named.length === 1 ? named : [];
        room = pool.find((k) => !visited.has(k)) ?? pool[0] ?? null;
      }
    }
    path.push(room);
    if (room !== null) visited.add(room);
    current = room;
  });
  return { path, current, visited: [...visited] };
}

/** Izaro's last room: the last Aspirant's Trial of the compass, where the run ends. */
export const finalTrial = (compass: Compass): number => compass.rooms.findLastIndex((r) => r.trial);

/** The shortest way from room `start` (the compass's first room) to Izaro's last room, by doors and secret passages,
 * as rooms (the fewest rooms; the compass says nothing of which door a golden key opens, so its doors count as any).
 * Empty when the compass has no way there. */
export function routeOf(compass: Compass, start = 0): number[] {
  const end = finalTrial(compass);
  if (end < 0 || !compass.rooms[start]) return [];
  const from = new Map<number, number>([[start, -1]]);
  const queue = [start];
  while (queue.length) {
    const at = queue.shift()!;
    if (at === end) break;
    for (const to of [...compass.rooms[at].exits, ...compass.rooms[at].secret]) {
      if (from.has(to)) continue;
      from.set(to, at);
      queue.push(to);
    }
  }
  if (!from.has(end)) return [];
  const route: number[] = [];
  for (let at = end; at !== -1; at = from.get(at)!) route.unshift(at);
  return route;
}

/** The room after `room` on `route`; the route's first from the plaza (`room` null). */
export function nextOnRoute(route: number[], room: number | null): number | null {
  if (room === null) return route[0] ?? null;
  const i = route.indexOf(room);
  return i >= 0 && i + 1 < route.length ? route[i + 1] : null;
}

/** The start of the ids of a difficulty's rooms ("3" of "3_Labyrinth_OH_branch_door"). */
export const ID_START: Record<LabDifficulty, string> = { Normal: "1", Cruel: "2", Merciless: "3", Uber: "EndGame" };

/** The names of a difficulty's rooms in each language, by their English name (`nameKey`), from the names of the
 * Labyrinth's areas by id: each name is one room kind's, of one difficulty (Tencent's Chinese names a kind
 * differently from one difficulty to another). */
export function roomNames<N extends { en: string }>(areas: Record<string, N>, difficulty: LabDifficulty): Map<string, N> {
  const start = `${ID_START[difficulty]}_Labyrinth_`;
  const out = new Map<string, N>();
  for (const [id, n] of Object.entries(areas)) if (id.startsWith(start)) out.set(nameKey(n.en), n);
  return out;
}
