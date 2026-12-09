// An item copied, priced by the live listings of the trade site of the realm chosen, Awakened PoE Trade's way (MIT):
// its search made of filters the player can change before it runs again (its name or base, its mods with the values
// they roll, item level, links, quality, gem level, corrupted, online sellers only); a currency or a card is priced by
// the site's bulk exchange instead, by its id there. What the site answers is `listing.ts`'s. No NSH in it.
import type { CopiedItem } from "./item";
import type { ModFilter } from "./stats";

/** A filter of a number: whether it is searched, and its least and most. */
export interface Range {
  on: boolean;
  min: number | null;
  max: number | null;
}

/** The search of an item, as the player sets it. */
export interface PriceFilters {
  /** Only sellers online now (else any listing). */
  online: boolean;
  /** The currencies its prices are asked in: the site's price option ("chaos", "divine", "chaos_divine"…); "" any. */
  currency: string;
  /** A unique by its name; a rare by none. */
  byName: boolean;
  /** By its base ("Ruby Ring"). */
  byBase: boolean;
  itemLevel: Range;
  links: Range;
  sockets: Range;
  quality: Range;
  gemLevel: Range;
  /** Corrupted or not, when searched. */
  corrupted: { on: boolean; value: boolean };
  mods: ModFilter[];
}

const range = (on: boolean, min: number | null | undefined): Range => ({ on, min: min ?? null, max: null });

/** Whether an item is priced by the bulk exchange (a currency, a card, a fragment: what stacks). */
export const isBulk = (item: CopiedItem) => item.rarity === "currency" || item.rarity === "card" || (item.rarity === "normal" && item.stack > 1);

/** The least a roll `v` is searched at: nine tenths of it (of a negative one, eleven tenths), as Awakened PoE Trade's
 * default range. */
export const rollFloor = (v: number) => Math.round(v * (v > 0 ? 0.9 : 1.1) * 10) / 10;

/** The search an item starts with: a unique by its name and base, its mods not asked; a gem by its level and quality;
 * a rare by its base and its mods, each at least nine tenths of its roll; corrupted as it is, when that changes its
 * price (a unique's, a gem's); five links and more as they are. */
export function defaultFilters(item: CopiedItem, mods: ModFilter[], currency = ""): PriceFilters {
  const rare = item.rarity === "rare" || item.rarity === "magic";
  const asked = mods.map((m) => {
    if (!rare || m.value === null) return { ...m, on: false };
    return { ...m, on: true, min: m.min === null ? null : rollFloor(m.min), max: m.max };
  });
  return {
    online: true,
    currency,
    // an unidentified unique shows its base only
    byName: item.rarity === "unique" && !item.unidentified,
    // a magic item's name is its base among its affixes': not one the site knows
    byBase: item.rarity !== "magic",
    itemLevel: range(false, item.itemLevel),
    links: range((item.links ?? 0) >= 5, item.links),
    sockets: range(false, item.sockets),
    quality: range(item.rarity === "gem" && (item.quality ?? 0) > 0, item.quality),
    gemLevel: range(item.rarity === "gem" && !!item.gemLevel, item.gemLevel),
    corrupted: { on: item.rarity === "unique" || item.rarity === "gem", value: item.corrupted },
    mods: asked,
  };
}

const value = (r: Range) => {
  const v: Record<string, number> = {};
  if (r.min !== null) v.min = r.min;
  if (r.max !== null) v.max = r.max;
  return v;
};

/** The trade site's search (`{ query, sort }`) of `item` by `f`, in the item's own words (the site of the client's
 * realm names items so); cheapest first. */
export function searchOf(item: CopiedItem, f: PriceFilters): { query: Record<string, unknown>; sort: { price: "asc" } } {
  const query: Record<string, unknown> = { status: { option: f.online ? "online" : "any" } };
  if (f.byName && item.rarity === "unique") query.name = item.name;
  if (f.byBase) query.type = item.rarity === "gem" || item.rarity === "normal" ? item.name : item.base;
  const filters: Record<string, { filters: Record<string, unknown> }> = {};
  const put = (group: string, key: string, v: unknown) => {
    filters[group] ??= { filters: {} };
    filters[group].filters[key] = v;
  };
  if (item.rarity === "rare" || item.rarity === "magic") put("type_filters", "rarity", { option: "nonunique" });
  if (f.currency) put("trade_filters", "price", { option: f.currency });
  if (item.rarity === "unique" && !f.byName) put("type_filters", "rarity", { option: "unique" });
  if (f.itemLevel.on) put("misc_filters", "ilvl", value(f.itemLevel));
  if (f.quality.on) put("misc_filters", "quality", value(f.quality));
  if (f.gemLevel.on) put("misc_filters", "gem_level", value(f.gemLevel));
  if (f.corrupted.on) put("misc_filters", "corrupted", { option: String(f.corrupted.value) });
  if (f.links.on) put("socket_filters", "links", value(f.links));
  if (f.sockets.on) put("socket_filters", "sockets", value(f.sockets));
  if (Object.keys(filters).length) query.filters = filters;
  const stats = f.mods.filter((m) => m.on).map((m) => ({ id: m.id, value: value(m), disabled: false }));
  query.stats = [{ type: "and", filters: stats }];
  return { query, sort: { price: "asc" } };
}

/** The bulk exchange's id of an item by its name in the site's words (`/api/trade/data/static`). */
export function staticIdOf(name: string, statics: { id: string; text: string }[]): string | null {
  const want = name.trim();
  return statics.find((s) => s.text === want)?.id ?? null;
}

/** The price options of a game's trade site, as its search's price filter takes them ("" any currency). */
export const priceOptions = (game: "poe1" | "poe2"): string[] => (game === "poe2" ? ["", "exalted", "divine"] : ["", "chaos_divine", "chaos", "divine"]);

/** The currencies an item is bought with on a game's bulk exchange: chaos and divine orbs (exalted and divine in
 * Path of Exile 2). */
export const bulkCurrencies = (game: "poe1" | "poe2"): string[] => (game === "poe2" ? ["exalted", "divine"] : ["chaos", "divine"]);

/** Whether the trade site at `host` has a bulk exchange: Tencent's has none (its trade page has no exchange, its
 * `/api/trade/exchange` answers "Resource not found"), and a currency is searched there as an item. */
export const hasBulkExchange = (host: string) => !host.includes("qq.com");
