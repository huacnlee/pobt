// An item copied, priced by the live listings of the trade site of the realm chosen, Awakened PoE Trade's way (MIT):
// its search made of filters the player can change before it runs again (its name or base, its mods with the values
// they roll, item level, links, quality, gem level, corrupted, online sellers only), and its cheapest listings, as
// they are asked (each in its own currency) and how many ask the same; a currency or a card is priced by the site's
// bulk exchange instead (what one costs in chaos, divines or exalted orbs). No NSH in it.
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

/** The search an item starts with: a unique by its name and base, its mods not asked; a gem by its level and quality;
 * a rare by its base and its mods, each at least nine tenths of its roll; corrupted as it is, when that changes its
 * price (a unique's, a gem's); five links and more as they are. */
export function defaultFilters(item: CopiedItem, mods: ModFilter[]): PriceFilters {
  const rare = item.rarity === "rare" || item.rarity === "magic";
  const asked = mods.map((m) => {
    if (!rare || m.value === null) return { ...m, on: false };
    const at = (v: number | null) => (v === null ? null : Math.round(v * (v > 0 ? 0.9 : 1.1) * 10) / 10);
    return { ...m, on: true, min: m.min === null ? null : at(m.min), max: m.max === null ? null : m.max };
  });
  return {
    online: true,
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

/** A listing of the site, as `Pob.tradeSearch` gives it. */
export interface Listing {
  amount: number;
  currency: string;
  indexed: string;
  seller: string;
}

/** The same price asked by `count` listings. */
export interface PriceGroup {
  amount: number;
  currency: string;
  count: number;
}

/** Listings by their price, cheapest first as the site gave them: one seller's many listings at one price count once. */
export function groupListings(listings: Listing[]): PriceGroup[] {
  const out: PriceGroup[] = [];
  const seen = new Set<string>();
  for (const l of listings) {
    const key = `${l.amount} ${l.currency}`;
    const sellerKey = `${key} ${l.seller}`;
    if (l.seller && seen.has(sellerKey)) continue;
    seen.add(sellerKey);
    const g = out.find((x) => x.amount === l.amount && x.currency === l.currency);
    if (g) g.count++;
    else out.push({ amount: l.amount, currency: l.currency, count: 1 });
  }
  return out;
}

/** An offer of the bulk exchange, as `Pob.tradeBulk` gives it: `pay` of `have` for `get` of what is priced. */
export interface Offer {
  have: string;
  pay: number;
  get: number;
  stock: number;
  seller: string;
}

/** What one costs in a currency `have`, by the offers' rates: the cheapest few, with how many each seller has. */
export interface Rate {
  have: string;
  /** Of `have`, for one. */
  each: number;
  stock: number;
}

/** The cheapest rates of `offers`, `limit` of each currency paid with. */
export function ratesOf(offers: Offer[], limit = 5): Rate[] {
  const out: Rate[] = [];
  const byHave = new Map<string, Rate[]>();
  for (const o of offers) {
    if (o.pay <= 0 || o.get <= 0) continue;
    const list = byHave.get(o.have) ?? [];
    list.push({ have: o.have, each: o.pay / o.get, stock: o.stock });
    byHave.set(o.have, list);
  }
  for (const list of byHave.values()) out.push(...list.sort((a, b) => a.each - b.each).slice(0, limit));
  return out;
}

/** The bulk exchange's id of an item by its name in the site's words (`/api/trade/data/static`). */
export function staticIdOf(name: string, statics: { id: string; text: string }[]): string | null {
  const want = name.trim();
  return statics.find((s) => s.text === want)?.id ?? null;
}
