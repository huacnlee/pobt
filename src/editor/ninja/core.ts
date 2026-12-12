// poe.ninja's builds, for the build list's Popular: what a league's players play (its build index, the one page of
// poe.ninja's builds that is open to a program), and its builds pages shown in a window of POBT's, as poelab's lab
// layout is (Lab.tsx). poe.ninja's builds search and characters are behind its Cloudflare protection, for its own
// site only: POBT never asks for them. The page asks, as it does in any browser, the player choosing what to look at;
// a script of POBT's run before the page's own (`CHARACTER_SCRIPT`) sees the Path of Building code of the character
// the page shows (in what the page fetched, or what the page copies) and hands it to POBT, which opens it when the
// player says so. No NSH here: `bun test src/editor/ninja`.

export type NinjaGame = "poe1" | "poe2";

/** A class (and, for Path of Exile 1, its main skill) and the share of a league's characters playing it. `trend`:
 * rising 1, falling -1, steady 0. */
export type NinjaStat = { cls: string; skill?: string; percentage: number; trend: number };

/** A league of `data/build-index-state`: its name, its part of poe.ninja's addresses, how many characters poe.ninja
 * has of it, and what they play most. */
export type NinjaBuildLeague = { name: string; url: string; total: number; hardcore: boolean; stats: NinjaStat[] };

export const ninjaApi = (game: NinjaGame) => `https://poe.ninja/${game}/api/data/build-index-state`;

const str = (v: unknown) => (typeof v === "string" ? v : undefined);
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);

/** The leagues of `data/build-index-state` poe.ninja has statistics of, as it lists them (current ones first). */
export function parseBuildIndex(json: unknown): NinjaBuildLeague[] {
  const list = (json as { leagueBuilds?: unknown } | null)?.leagueBuilds;
  if (!Array.isArray(list)) throw new Error("poe.ninja: no leagues");
  const out: NinjaBuildLeague[] = [];
  for (const l of list as Record<string, unknown>[]) {
    const name = str(l?.leagueName);
    const url = str(l?.leagueUrl);
    const total = num(l?.total) ?? 0;
    if (!name || !url || total <= 0) continue;
    const stats: NinjaStat[] = [];
    for (const s of Array.isArray(l.statistics) ? (l.statistics as Record<string, unknown>[]) : []) {
      const cls = str(s?.class);
      const percentage = num(s?.percentage);
      if (!cls || percentage === undefined) continue;
      stats.push({ cls, skill: str(s.skill) || undefined, percentage, trend: Math.sign(num(s.trend) ?? 0) });
    }
    // a league poe.ninja keeps no statistics of (Standard, private leagues) has nothing to show here
    if (stats.length) out.push({ name, url, total, hardcore: l.hardcore === true, stats });
  }
  return out;
}

/** poe.ninja's builds page of a league, narrowed to a class and a skill when given. */
export function buildsPage(game: NinjaGame, league: string, filter?: { cls?: string; skill?: string }): string {
  const q: string[] = [];
  if (filter?.cls) q.push(`class=${encodeURIComponent(filter.cls)}`);
  if (filter?.skill) q.push(`skills=${encodeURIComponent(filter.skill)}`);
  return `https://poe.ninja/${game}/builds/${encodeURIComponent(league)}${q.length ? `?${q.join("&")}` : ""}`;
}

/** The hosts poe.ninja's window may show. */
export const NINJA_HOSTS = ["poe.ninja", "www.poe.ninja"];

/** The character a poe.ninja address shows (`/<game>/builds/<league>/character/<account>/<name>`), or null. */
export function characterOf(url: string): { account: string; name: string; league: string } | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  const m = /^\/poe[12]\/builds\/([^/]+)\/character\/([^/]+)\/([^/?#]+)/.exec(u.pathname);
  if (!m) return null;
  const dec = (s: string) => {
    try {
      return decodeURIComponent(s);
    } catch {
      return s;
    }
  };
  return { league: dec(m[1]!), account: dec(m[2]!), name: dec(m[3]!) };
}

/** Run before each page's own scripts: what the page fetches as JSON (fetch and XMLHttpRequest) is looked through for
 * a Path of Building code (a string under a key naming it, or one that is a code's zlib in base64), and what the page
 * copies is checked for one; each found is posted with the character's name, account, class and level beside it. The
 * page's own requests and copies go on as they were. */
export const CHARACTER_SCRIPT = `(function () {
  if (window.__pobtNinja) return;
  window.__pobtNinja = true;
  var post = function (o) { try { if (window.nsh) window.nsh.postMessage(JSON.stringify(o)); } catch (e) {} };
  var CODE = /^[A-Za-z0-9_\\-+\\/=]{200,}$/;
  var ZLIB = /^eN|^eJ|^eF|^eA/;
  var isCode = function (s, named) { s = String(s).trim(); return CODE.test(s) && (named || (ZLIB.test(s) && s.length >= 500)); };
  var find = function (v, depth) {
    if (!v || typeof v !== "object" || depth > 6) return null;
    var k;
    for (k in v) if (typeof v[k] === "string" && isCode(v[k], /pathofbuilding|(^|[^a-z])pob/i.test(k))) return { code: v[k].trim(), holder: v };
    for (k in v) { var r = find(v[k], depth + 1); if (r) return r; }
    return null;
  };
  var text = function (o, keys) { for (var i = 0; i < keys.length; i++) { var x = o && o[keys[i]]; if (typeof x === "string" || typeof x === "number") return String(x); } return undefined; };
  var seen = function (data) {
    var r = find(data, 0);
    if (!r) return;
    var from = function (keys) { return text(r.holder, keys) || text(data, keys) || text(data && data.character, keys); };
    post({ kind: "build", code: r.code, name: from(["name", "characterName", "charName"]), account: from(["account", "accountName"]),
      cls: from(["class", "ascendancy", "className"]), level: from(["level"]), league: from(["league", "leagueName"]), page: location.href });
  };
  var json = function (s) { if (typeof s !== "string" || s.length > 8000000) return; var t = s.trim(); if (t[0] !== "{" && t[0] !== "[") return; try { seen(JSON.parse(t)); } catch (e) {} };
  var f = window.fetch;
  if (f) window.fetch = function () {
    var p = f.apply(this, arguments);
    p.then(function (r) {
      try { if ((r.headers.get("content-type") || "").indexOf("json") >= 0) r.clone().text().then(json, function () {}); } catch (e) {}
    }, function () {});
    return p;
  };
  var send = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.send = function () {
    this.addEventListener("load", function () {
      try {
        if (this.responseType === "json") seen(this.response);
        else if (this.responseType === "" || this.responseType === "text") json(this.responseText);
      } catch (e) {}
    });
    return send.apply(this, arguments);
  };
  var copied = function (s) { if (typeof s === "string" && isCode(s, true)) post({ kind: "build", code: s.trim(), page: location.href, copied: true }); };
  try {
    var cb = navigator.clipboard;
    if (cb && cb.writeText) { var w = cb.writeText.bind(cb); cb.writeText = function (s) { copied(s); return w(s); }; }
  } catch (e) {}
  document.addEventListener("copy", function () {
    var a = document.activeElement;
    var s = a && typeof a.value === "string" && typeof a.selectionStart === "number" ? a.value.slice(a.selectionStart, a.selectionEnd) : String(window.getSelection() || "");
    copied(s);
  }, true);
})();`;

/** A character's build the page handed over: its code, and what is known of whose it is. */
export type NinjaCharacter = { code: string; name?: string; account?: string; cls?: string; level?: number; league?: string; page: string };

const short = (v: unknown) => {
  const s = typeof v === "string" || typeof v === "number" ? String(v).trim() : "";
  return s && s.length <= 100 ? s : undefined;
};

/** What poe.ninja's page posted (`CHARACTER_SCRIPT`), read: a character's build, or null. What comes from the page is
 * checked as any pasted code is (its letters, its size), never trusted as it is; the character's name and account,
 * where the reply did not say them, are its address's. */
export function readNinjaMessage(data: string): NinjaCharacter | null {
  let m: Record<string, unknown>;
  try {
    m = JSON.parse(data) as Record<string, unknown>;
  } catch {
    return null;
  }
  if (m?.kind !== "build" || typeof m.code !== "string") return null;
  const code = m.code.replace(/\s+/g, "");
  if (code.length < 100 || code.length > 4_000_000 || !/^[A-Za-z0-9_\-+/=]+$/.test(code)) return null;
  const page = typeof m.page === "string" ? m.page : "";
  const at = characterOf(page);
  const level = Number(short(m.level));
  return {
    code,
    name: short(m.name) ?? at?.name,
    account: short(m.account) ?? at?.account,
    cls: short(m.cls),
    level: Number.isInteger(level) && level >= 1 && level <= 100 ? level : undefined,
    league: short(m.league) ?? at?.league,
    page,
  };
}

/** A game's classes, ascendancies and leagues in a language (`data/names.zh-CN.json`, `scripts/ninja-names.mjs`). */
export type NinjaWords = { classes: Record<string, string>; leagues: Record<string, string> };

/** The words of the ways a league is played, which poe.ninja puts before its name ("HC SSF Covens"). */
const MODES = /^(?:(?:HC|Hardcore|SSF|Solo Self-Found|R|Ruthless)\s+)*$/i;

/** A league's name in `words`: the league's own name (the longest the words have, as a whole word) put in their words,
 * the ways it is played before it kept ("HC SSF 瓦尔克拉斯征服者"). A name with anything else in it (a private league's,
 * named by its players) is kept as it is. */
export function leagueName(name: string, words: NinjaWords | undefined): string {
  if (!words) return name;
  let best: [string, string] | undefined;
  for (const [en, zh] of Object.entries(words.leagues)) {
    if (name.toLowerCase().endsWith(en.toLowerCase()) && (!best || en.length > best[0].length)) best = [en, zh];
  }
  if (!best) return name;
  const before = name.slice(0, name.length - best[0].length);
  return before === "" || (/\s$/.test(before) && MODES.test(before)) ? `${before}${best[1]}` : name;
}
