// The command palette's search, with no NSH in it (`bun test src/palette`): every word of the query must be found in
// an entry, its label first. Scored as pob-redux's palette scores (src/lib/components/CommandPalette.svelte, MIT): a
// word at the label's start counts most, then at a word's start in it, then anywhere in it, then only in what the row
// does not show (an English name behind a translated label, a folder); the label equal to the query counts again, and
// of two as good the shorter label wins. Chinese, Korean and Japanese labels have no spaces: a word is found as a
// substring, and their English names are keywords.

/** What the search reads of an entry: its group's heading, the label shown, a line beside it, and hidden words. */
export type Searchable = { id: string; group: string; label: string; detail?: string; keywords?: string[] };

/** A group of the results: its heading and its entries, the best first. */
export type ResultGroup<T> = { group: string; entries: T[] };

/** How many entries a group shows for a query. */
export const PER_GROUP = 6;

/** The query's words, lower case. */
export const queryWords = (query: string): string[] => query.toLowerCase().split(/\s+/).filter(Boolean);

/** Whether the character before a match ends a word: a space, punctuation, or the label's start. */
const startsWord = (text: string, at: number) => at === 0 || !/[\p{L}\p{N}]/u.test(text[at - 1]!);

/** How well `e` matches `words` (from `queryWords`); 0 when a word is found nowhere. */
export function score(e: Searchable, words: string[]): number {
  if (!words.length) return 0;
  const label = e.label.toLowerCase();
  const rest = [e.detail ?? "", ...(e.keywords ?? [])].join("\n").toLowerCase();
  let total = 0;
  for (const w of words) {
    let at = label.indexOf(w);
    // a later match at a word's start is the better one ("life" in "Maximum Life", after "lifelike")
    let wordAt = at;
    while (wordAt > 0 && !startsWord(label, wordAt)) wordAt = label.indexOf(w, wordAt + 1);
    if (wordAt > 0) at = wordAt;
    if (at === 0) total += 4;
    else if (at > 0 && startsWord(label, at)) total += 3;
    else if (at > 0) total += 2;
    else if (rest.includes(w)) total += 0.5;
    else return 0;
  }
  if (label === words.join(" ")) total += 4;
  return total - label.length / 200;
}

/**
 * The entries that match `query`, by group: each group's best `perGroup`, the groups by their best entry (in the
 * order first met when as good). With no query, the groups `idle` gives a number to, in the order first met, each
 * with that many of its entries as given.
 */
export function search<T extends Searchable>(entries: T[], query: string, options: { perGroup?: number; idle?: (group: string) => number } = {}): ResultGroup<T>[] {
  const words = queryWords(query);
  const perGroup = options.perGroup ?? PER_GROUP;
  const groups = new Map<string, { e: T; s: number; i: number }[]>();
  entries.forEach((e, i) => {
    const s = words.length ? score(e, words) : 1;
    if (s <= 0) return;
    let list = groups.get(e.group);
    if (!list) groups.set(e.group, (list = []));
    list.push({ e, s, i });
  });
  if (!words.length) {
    return [...groups.entries()]
      .map(([group, list]) => ({ group, entries: list.slice(0, options.idle?.(group) ?? 0).map((x) => x.e) }))
      .filter((g) => g.entries.length);
  }
  const ranked = [...groups.entries()].map(([group, list], order) => {
    list.sort((a, b) => b.s - a.s || a.i - b.i);
    return { group, order, best: list[0]!.s, entries: list.slice(0, perGroup).map((x) => x.e) };
  });
  ranked.sort((a, b) => b.best - a.best || a.order - b.order);
  return ranked.map(({ group, entries }) => ({ group, entries }));
}
