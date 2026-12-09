// An item copied, priced by the market of the realm chosen (its prices, poe.ninja's or Tencent's poecurrency.top's):
// by its name as the market lists it, in English, in the market's own words (Tencent's Chinese), or in the client's
// language (the names the dictionary gives the market's English). No NSH in it.
import type { Price } from "../../market/core/types";
import type { CopiedItem } from "./item";

export interface Priced {
  /** The market's row. */
  price: Price;
  /** What the stack copied is worth (the base unit: chaos, or Path of Exile 2's exalted). */
  total: number;
}

/** The kinds of the market a copied item's rarity may be. */
const KINDS: Record<string, string[] | null> = {
  unique: ["unique"],
  gem: ["gem"],
  currency: null,
  card: null,
  other: null,
  normal: null,
};

/** The row of `prices` `item` is, its name looked up as the market's English, its own language (`local`) or the
 * names `named` gives (English → the client's words); the one listed most of several (a unique's variants). Null for
 * what the market does not price by name: a rare, a magic item. */
export function priceOf(item: CopiedItem, prices: Price[], named?: Map<string, string>): Priced | null {
  if (item.rarity === "rare" || item.rarity === "magic") return null;
  const kinds = KINDS[item.rarity];
  const want = item.name.trim();
  const matches = prices.filter((p) => {
    if (kinds && !kinds.includes(p.kind)) return false;
    return p.name === want || p.local === want || named?.get(p.name) === want;
  });
  if (!matches.length) return null;
  const price = matches.reduce((best, p) => (p.listings > best.listings ? p : best));
  return { price, total: price.chaos * Math.max(1, item.stack) };
}

/** A trade site's search for `item` (its base, or a unique's name too), the JSON its `?q=` takes: by the item's own
 * words, which the site of the client's realm names it by. */
export function tradeQuery(item: CopiedItem): string {
  const query: Record<string, unknown> = { status: { option: "online" } };
  if (item.rarity === "unique") Object.assign(query, { name: item.name, type: item.base });
  else query.type = item.base;
  const misc: Record<string, unknown> = {};
  if (item.rarity === "gem" && item.gemLevel) misc.gem_level = { min: item.gemLevel };
  if (item.rarity !== "currency" && item.rarity !== "card" && item.itemLevel && item.rarity === "rare") misc.ilvl = { min: item.itemLevel };
  if (item.corrupted) misc.corrupted = { option: "true" };
  if (Object.keys(misc).length) query.filters = { misc_filters: { filters: misc } };
  return JSON.stringify({ query, sort: { price: "asc" } });
}
