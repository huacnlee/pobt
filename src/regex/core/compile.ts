// The stash and vendor search's regex for the mods wanted on a base: for each mod the shortest text that every tier of
// it shows and nothing else on the base does (the base's other mods, its implicits, the item's properties), in the
// client's words; with a least value, the value too. The game takes 250 characters, each term in quotes and all of
// them wanted (or one with its mods as alternatives, for any of them). The approach is pob-redux's
// (src/lib/regex/fragment.ts and compiler.ts, MIT): substrings of each line's words, anchored and `abc.*xyz` pairs,
// the shortest that is clean, collisions counted when none is; the code is POBT's own. No NSH in it.
import { type ClientFamily, type ClientPool, type Game, filled, holes, lineSamples, numberText, template, valueSpan } from "./pool";
import { atLeast, group } from "./range";

/** The most characters the game's search box takes (Path of Exile's and Path of Exile 2's). */
export const SEARCH_LIMIT = 250;

/** A mod wanted: its family, and the least value of its first number, if one is asked for. */
export interface Pick {
  family: string;
  min?: number | null;
}

/** All of the mods wanted on an item, or any of them. */
export type MatchMode = "all" | "any";

/** A wanted mod's part of the regex: what else on the base it matches (other families' ids; `noise` for the item's
 * other text), and whether the client's words of it are unknown (then it has no part). */
export interface Part {
  family: string;
  fragment: string;
  collisions: string[];
  noise: boolean;
  missing: boolean;
}

export interface Compiled {
  query: string;
  length: number;
  over: boolean;
  parts: Part[];
}

const META = /[\\^$.*+?()[\]{}|]/g;

/** `text` matched literally. */
export const escapeRegex = (text: string): string => text.replace(META, "\\$&");

/** Letters of a script written without spaces between words, or with few letters to a word (CJK, Hangul): two of them
 * can tell a mod apart; Latin takes three. */
const DENSE = /[\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff\uac00-\ud7af]/;
const LETTER = /\p{L}/u;
const shortest = (text: string): number => (DENSE.test(text) ? 2 : 3);
/** Whether `text` has letters enough to be told by: a few characters across two words ("d e") are anywhere on an
 * item (a rare's name), so its letters are counted, not its spaces and signs. */
const wordy = (text: string): boolean => (text.match(/\p{L}/gu)?.length ?? 0) >= shortest(text);

/** A candidate: its regex text and a test of a lower-case line by it (plain ones by `includes`, for speed). */
interface Candidate {
  expr: string;
  test: (line: string) => boolean;
}

function literal(sub: string, start: boolean, end: boolean): Candidate {
  const expr = `${start ? "^" : ""}${escapeRegex(sub)}${end ? "$" : ""}`;
  const test = start && end ? (l: string) => l === sub : start ? (l: string) => l.startsWith(sub) : end ? (l: string) => l.endsWith(sub) : (l: string) => l.includes(sub);
  return { expr, test };
}

function pair(a: string, b: string): Candidate {
  return {
    expr: `${escapeRegex(a)}.*${escapeRegex(b)}`,
    test: (l) => {
      const i = l.indexOf(a);
      return i >= 0 && l.indexOf(b, i + a.length) >= 0;
    },
  };
}

function pattern(expr: string): Candidate {
  const re = new RegExp(expr, "i");
  return { expr, test: (l) => re.test(l) };
}

/** The candidates for a line of words (`template`'s, lower case), shortest first: its words' substrings (at its start
 * or end anchored too), then pairs of words' ends `abc.*xyz` shorter than the best substring could be. */
function candidates(words: string): Candidate[] {
  const out = new Map<string, Candidate>();
  const add = (c: Candidate) => out.has(c.expr) || out.set(c.expr, c);
  const chunks = words.split("#");
  chunks.forEach((chunk, ci) => {
    for (let start = 0; start < chunk.length; start++) {
      for (let end = start + 1; end <= Math.min(chunk.length, start + 32); end++) {
        const sub = chunk.slice(start, end);
        if (!wordy(sub)) continue;
        add(literal(sub, false, false));
        if (ci === 0 && start === 0) add(literal(sub, true, false));
        if (ci === chunks.length - 1 && end === chunk.length) add(literal(sub, false, true));
      }
    }
  });
  // the starts and ends of its words, two in order
  const pieces: { text: string; at: number }[] = [];
  for (const m of words.matchAll(/[^\s#]+/g)) {
    const w = m[0];
    if (!LETTER.test(w)) continue;
    const n = shortest(w);
    for (const len of [n, n + 1]) if (w.length >= len) pieces.push({ text: w.slice(0, len), at: m.index! });
    if (w.length > n) pieces.push({ text: w.slice(-n), at: m.index! + w.length - n });
  }
  for (const a of pieces) for (const b of pieces) if (b.at >= a.at + a.text.length) add(pair(a.text, b.text));
  return [...out.values()].sort((x, y) => x.expr.length - y.expr.length || (x.expr < y.expr ? -1 : 1));
}

/** A line of text and the family it belongs to (null: the item's other text). */
interface Owned {
  text: string;
  family: string | null;
}

/** What a pool's regexes are worked out from, once: each family's samples by line, lower case, and every line any
 * item of the base may show. */
interface Corpus {
  pool: ClientPool;
  byId: Map<string, ClientFamily>;
  samples: Map<string, string[][]>;
  lines: Owned[];
  solved: Map<string, Solved>;
}

const corpora = new WeakMap<ClientPool, Corpus>();

function corpusOf(pool: ClientPool): Corpus {
  let c = corpora.get(pool);
  if (c) return c;
  const samples = new Map<string, string[][]>();
  const lines: Owned[] = pool.noise.map((text) => ({ text: text.toLowerCase(), family: null }));
  for (const f of pool.families) {
    const byLine: string[][] = [];
    for (const tier of f.tiers) {
      tier.forEach((line, li) => {
        for (const s of lineSamples(line)) {
          (byLine[li] ??= []).push(s.toLowerCase());
          lines.push({ text: s.toLowerCase(), family: f.id });
        }
      });
    }
    samples.set(f.id, byLine);
  }
  c = { pool, byId: new Map(pool.families.map((f) => [f.id, f])), samples, lines, solved: new Map() };
  corpora.set(pool, c);
  return c;
}

/** The other lines than family `id`'s. */
const foreign = (c: Corpus, id: string): Owned[] => c.lines.filter((l) => l.family !== id);

/** What `cand` matches of `lines`: the families, and whether the item's other text. */
function hits(cand: Candidate, lines: Owned[]): { families: string[]; noise: boolean } {
  const families = new Set<string>();
  let noise = false;
  for (const l of lines) {
    if (!cand.test(l.text)) continue;
    if (l.family === null) noise = true;
    else families.add(l.family);
  }
  return { families: [...families], noise };
}

/** A family's regex without a value: its fragment, the line of it found by, and what else it matches. */
interface Solved {
  fragment: string;
  line: number;
  collisions: string[];
  noise: boolean;
}

const cost = (s: { collisions: string[]; noise: boolean }) => s.collisions.length + (s.noise ? 1 : 0);

/** The shortest fragment that finds every tier of `f` and nothing else; with none, the one matching least else. */
function solve(c: Corpus, f: ClientFamily): Solved {
  const known = c.solved.get(f.id);
  if (known) return known;
  const others = foreign(c, f.id);
  const byLine = c.samples.get(f.id) ?? [];
  let best: Solved | null = null;
  for (let li = 0; li < byLine.length; li++) {
    const targets = byLine[li] ?? [];
    if (!targets.length) continue;
    const words = template(f.tiers[0]?.[li] ?? "").toLowerCase();
    // the line whole, its words in order from its start to its end ("^\+.*最大生命$" is not "召喚物增加 #% 最大生命"):
    // when no part of it will do
    const whole = `^${words.split("#").map(escapeRegex).join(".*")}$`.replace(/^\^\.\*/, "").replace(/\.\*\$$/, "");
    const list = [...candidates(words), pattern(whole)].filter((cand) => targets.every((t) => cand.test(t)));
    let found: Solved | null = null;
    for (const cand of list) {
      if (!others.some((l) => cand.test(l.text))) {
        found = { fragment: cand.expr, line: li, collisions: [], noise: false };
        break;
      }
    }
    if (!found) {
      for (const cand of list) {
        const h = hits(cand, others);
        const s = { fragment: cand.expr, line: li, collisions: h.families, noise: h.noise };
        if (!found || cost(s) < cost(found) || (cost(s) === cost(found) && s.fragment.length < found.fragment.length)) found = s;
      }
    }
    if (found && (!best || cost(found) < cost(best) || (cost(found) === cost(best) && found.fragment.length < best.fragment.length))) best = found;
  }
  const out = best ?? { fragment: escapeRegex(template(f.tiers[0]?.[0] ?? "").toLowerCase()), line: 0, collisions: [], noise: false };
  c.solved.set(f.id, out);
  return out;
}

/** The step between two values of a hole: a decimal's last place, else 1. */
const stepOf = (min: number, decimal: boolean) => (decimal ? 10 ** -Math.max(1, (String(min).split(".")[1] ?? "").length) : 1);

/** A family's regex with its first number at least `min`: the value after what bounds it on the left (the character
 * before it, or the line's start), and words of the line before or after it; the shortest that finds the tiers' values
 * from `min` up and not those below, nor anything else on the base. Nothing need bound it on the right: what `atLeast`
 * matches at a number's start is a number at least `min`, whatever follows (Path of Exile 2's items may show the
 * value's range right after it, "45(40-49)"). */
function withValue(c: Corpus, f: ClientFamily, base: Solved, min: number, game: Game): { fragment: string; collisions: string[]; noise: boolean } {
  // the line with a number, the one the fragment was found by first
  const order = [base.line, ...f.tiers[0]!.map((_, i) => i).filter((i) => i !== base.line)];
  const li = order.find((i) => holes(f.tiers[0]?.[i] ?? "").length > 0);
  if (li === undefined) return base;
  const span = valueSpan(f, li)!;
  if (min <= span.lo || span.lo < 0) return base;
  const line = f.tiers[0]![li]!.toLowerCase();
  const h = holes(line)[0]!;
  const before = line.slice(0, h.start);
  const nextHole = holes(line)[1];
  const after = line.slice(h.end, nextHole ? nextHole.start : line.length);
  const num = group(atLeast(min, span.decimal));
  const left = before ? escapeRegex(before[before.length - 1]!) : "^";
  const value = `${left}${num}`;

  const exprs = new Set<string>();
  const wordsOf = (text: string) => {
    const subs: string[] = [];
    for (let s = 0; s < text.length; s++)
      for (let e = s + 1; e <= Math.min(text.length, s + 24); e++) {
        const sub = text.slice(s, e);
        if (wordy(sub)) subs.push(sub);
      }
    return subs;
  };
  const tail = line.slice(h.end).replace(/[\d.()-]+/g, "#");
  for (const sub of wordsOf(tail)) if (!sub.includes("#")) exprs.add(`${value}.*${escapeRegex(sub)}`);
  for (const sub of wordsOf(before)) exprs.add(`${escapeRegex(sub)}.*${value}`);
  // the words right before the value bound it on the left themselves
  for (let s = 0; s < before.length; s++) {
    const sub = before.slice(s);
    if (wordy(sub)) exprs.add(`${escapeRegex(sub)}${num}`);
  }
  // in Path of Exile, the words right after a whole number (a decimal's fraction may come between)
  if (game === "poe1" && !span.decimal)
    for (let e = 1; e <= Math.min(after.length, 24); e++) {
      const sub = after.slice(0, e);
      if (wordy(sub)) exprs.add(`${left}${num}${escapeRegex(sub)}`);
    }
  const sorted = [...exprs].sort((a, b) => a.length - b.length || (a < b ? -1 : 1));

  // what must be found: each tier that reaches min, at min (or its least) and at its greatest; in Path of Exile 2 with
  // its range shown after it too. What must not: the tiers' values below min, and the base's other lines.
  const step = stepOf(min, span.decimal);
  const show = (tier: string, v: number, advanced: boolean) =>
    filled(tier, (i, hole) => {
      const n = i === 0 ? v : hole.lo;
      return advanced && hole.lo !== hole.hi ? `${numberText(n)}(${numberText(hole.lo)}-${numberText(hole.hi)})` : numberText(n);
    }).toLowerCase();
  const wanted: string[] = [];
  const below: string[] = [];
  for (const tier of f.tiers) {
    const t = tier[li];
    const th = t ? holes(t)[0] : undefined;
    if (!t || !th) continue;
    const forms = game === "poe2" ? [false, true] : [false];
    for (const adv of forms) {
      if (th.hi >= min) wanted.push(show(t, Math.max(th.lo, min), adv), show(t, th.hi, adv));
      if (th.lo < min) below.push(show(t, th.lo, adv), show(t, Math.min(th.hi, Number((min - step).toFixed(4))), adv));
    }
  }
  const others = foreign(c, f.id);
  for (const expr of sorted) {
    const cand = pattern(expr);
    if (wanted.every((s) => cand.test(s)) && !below.some((s) => cand.test(s)) && !others.some((l) => cand.test(l.text))) {
      return { fragment: expr, collisions: [], noise: false };
    }
  }
  const fallback = `${value}.*${base.fragment.replace(/^\^/, "")}`;
  const h2 = hits(pattern(fallback), others);
  return { fragment: fallback, collisions: h2.families, noise: h2.noise };
}

/** Literal fragments sharing a start, written once: `abc(d|e)` for `abcd|abce`, when shorter. */
export function compactAlternation(fragments: string[]): string {
  const uniq = [...new Set(fragments.filter(Boolean))];
  const plain = (f: string) => !/[\\^$.*+?()[\]{}|]/.test(f);
  const groups = new Map<string, string[]>();
  const rest: string[] = [];
  for (const f of uniq) {
    if (plain(f) && f.length > 2) {
      const key = f.slice(0, 2);
      groups.set(key, [...(groups.get(key) ?? []), f]);
    } else rest.push(f);
  }
  const out: string[] = [];
  for (const list of groups.values()) {
    if (list.length < 2) {
      out.push(...list);
      continue;
    }
    let n = 0;
    while (list.every((f) => f.length > n + 1 && f[n] === list[0]![n])) n++;
    const joined = `${list[0]!.slice(0, n)}(${list.map((f) => f.slice(n)).join("|")})`;
    const raw = list.join("|");
    out.push(joined.length < raw.length ? joined : raw);
  }
  return [...out, ...rest].join("|");
}

/** The regex for `picks` on `pool`'s base: each mod's term, in quotes (all wanted), or one term of them all (any). */
export function compile(pool: ClientPool, picks: Pick[], mode: MatchMode): Compiled {
  const c = corpusOf(pool);
  const parts: Part[] = [];
  for (const p of picks) {
    const f = c.byId.get(p.family);
    if (!f) continue;
    if (f.missing) {
      parts.push({ family: f.id, fragment: "", collisions: [], noise: false, missing: true });
      continue;
    }
    const base = solve(c, f);
    const s = p.min != null && Number.isFinite(p.min) ? withValue(c, f, base, p.min, pool.game) : base;
    parts.push({ family: f.id, fragment: s.fragment, collisions: s.collisions, noise: s.noise, missing: false });
  }
  const fragments = parts.filter((p) => !p.missing).map((p) => p.fragment);
  const query = !fragments.length ? "" : mode === "any" ? `"${compactAlternation(fragments)}"` : fragments.map((f) => `"${f}"`).join(" ");
  return { query, length: query.length, over: query.length > SEARCH_LIMIT, parts };
}

/** Whether the game's search `query` finds an item whose lines are `lines`: each quoted term (a regex, `!` before
 * it for one that must not match) matching one of its lines, case aside. For the tests, and to check a query. */
export function finds(query: string, lines: string[]): boolean {
  const terms = [...query.matchAll(/"([^"]*)"|(\S+)/g)].map((m) => m[1] ?? m[2] ?? "");
  return terms.every((term) => {
    const not = term.startsWith("!");
    const re = new RegExp(not ? term.slice(1) : term, "i");
    const any = lines.some((l) => re.test(l));
    return not ? !any : any;
  });
}

