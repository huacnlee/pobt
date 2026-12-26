// The guides' purchase links: a search of the official trade site, or the same one in Tencent's words. The page is built
// with them and its script makes them again when the reader chooses another realm or league.
import { HOSTS, type Game, type RealmId } from "./leagues";

/** What a search needs to be Tencent's: its names of types and uniques, the stats it does not list, its word for instant
 * buyout (src/leveling/data/builds-words.json). */
export interface TencentWords {
  types: Record<string, string>;
  uniques: Record<string, string>;
  unlisted: string[];
  status: string;
}

interface Search {
  query: { name?: string; type?: string; status: { option: string }; stats: { type: string; filters: { id: string }[] }[] };
}

/** `search` (the official site's JSON) as Tencent's site takes it: what ext/pobt-native/src/tencent_query.rs does. */
export function inTencent(search: string, words: TencentWords): string {
  const v = JSON.parse(search) as Search;
  const q = v.query;
  if (q.name) q.name = words.uniques[q.name] ?? q.name;
  if (q.type) q.type = words.types[q.type] ?? q.type;
  q.status.option = words.status;
  q.stats = q.stats.filter((g) => {
    const had = g.filters.length;
    g.filters = g.filters.filter((f) => !words.unlisted.includes(f.id));
    return had === 0 || g.filters.length > 0;
  });
  return JSON.stringify(v);
}

export const tradeHref = (game: Game, realm: RealmId, league: string, search: string, words: TencentWords): string =>
  `${HOSTS[realm]}${game === "poe2" ? "trade2" : "trade"}/search/${encodeURIComponent(league)}?q=${encodeURIComponent(realm === "tencent" ? inTencent(search, words) : search)}`;
