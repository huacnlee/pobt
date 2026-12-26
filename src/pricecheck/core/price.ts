// An item copied, priced by the live listings of the trade site of the realm chosen, Awakened PoE Trade's way (MIT):
// its search made of filters the player can change before it runs (its name, base or category, its rarity, corrupted,
// mirrored, fractured, split, synthesised, its influences, item level, links, sockets, quality, gem level, defences,
// damage per second, its mods and pseudo totals with the values they roll, the listings' status, the currency asked
// in); a currency or a card is priced by the site's bulk exchange instead, by its id there. What the site answers is `listing.ts`'s. No NSH in it.
import type { CopiedItem } from "./item";
import { headOf, type ModFilter } from "./stats";

/** A filter of a number: whether it is searched, and its least and most. */
export interface Range {
  on: boolean;
  min: number | null;
  max: number | null;
}

/** A filter of yes or no: either ("any"), only those that are, only those that are not. */
export type Either = "any" | "yes" | "no";

/** The listings searched: instant buyout ("securable"), of sellers online, any. */
export type Status = "securable" | "online" | "any";

/** The search of an item, as the player sets it. */
export interface PriceFilters {
  status: Status;
  /** The currencies its prices are asked in: the site's price option ("chaos", "divine", "chaos_divine"…); "" any. */
  currency: string;
  /** A unique by its name; a rare by none. */
  byName: boolean;
  /** By its base ("Ruby Ring"). */
  byBase: boolean;
  /** By its class's category ("armour.chest"), the base left out. */
  byCategory: boolean;
  /** The rarity searched: the site's option ("nonunique", "unique", "rare"…); "" any. */
  rarity: string;
  corrupted: Either;
  mirrored: Either;
  fractured: Either;
  split: Either;
  synthesised: Either;
  /** Its influences, each searched or not. */
  influences: Record<string, Either>;
  itemLevel: Range;
  links: Range;
  sockets: Range;
  quality: Range;
  gemLevel: Range;
  /** Defences: armour, evasion, energy shield, ward. */
  ar: Range;
  ev: Range;
  es: Range;
  ward: Range;
  /** A weapon's damage per second (all, physical, elemental), attacks per second, critical strike chance. */
  dps: Range;
  pdps: Range;
  edps: Range;
  aps: Range;
  crit: Range;
  mods: ModFilter[];
}

/** How the filters start: which mods are ticked ("auto" as below, "none"), and how far under a roll its least is
 * (percent: 0 the roll as it is, 10 nine tenths of it). */
export interface StartOptions {
  currency?: string;
  status?: Status;
  tick?: "auto" | "none";
  spread?: number;
  /** The game of the item, whose bases stop gaining mods at another item level. */
  game?: Game;
}

/** Whether an item is priced by the bulk exchange (a currency, a card, a fragment: what stacks). */
export const isBulk = (item: CopiedItem) => item.rarity === "currency" || item.rarity === "card" || (item.rarity === "normal" && item.stack > 1);

/** The least a roll `v` is searched at, `spread` percent under it (of a negative one, over it): Awakened PoE Trade's
 * default range is ten. */
export const rollFloor = (v: number, spread = 10) => Math.round(v * (1 - (Math.sign(v) * spread) / 100) * 10) / 10;

const round1 = (n: number) => Math.round(n * 10) / 10;

/** The least a mod is searched at: `spread` percent under its value, not under the least its tier rolls; a unique's,
 * whose mods have one tier, by that much of what it rolls between, a perfect roll as it is (Exiled Exchange 2's). */
function modFloor(m: ModFilter, spread: number, unique: boolean): number | null {
  if (m.min === null) return null;
  if (!m.roll) return rollFloor(m.min, spread);
  if (m.min >= m.roll.max) return m.min;
  const under = unique ? round1(m.min - ((m.roll.max - m.roll.min) * spread) / 100) : rollFloor(m.min, spread);
  return Math.min(m.min, Math.max(under, m.roll.min));
}

/** Whether a mod is rolled in the better half of what it rolls between. */
const wellRolled = (m: ModFilter) => {
  if (!m.roll || m.value === null) return true;
  const share = (m.value - m.roll.min) / (m.roll.max - m.roll.min);
  // a negated value is the better the lower it is
  return (m.min === null ? 1 - share : share) >= 0.5;
};

/** The free prefixes and suffixes of a magic or rare item that can still be crafted on, by the heads of its advanced
 * copy; null when they are not known (a plain copy, a mod that changes how many it may have). */
export function openAffixes(item: CopiedItem): { prefix: number; suffix: number } | null {
  if ((item.rarity !== "rare" && item.rarity !== "magic") || !item.category || item.corrupted || item.mirrored || item.unidentified) return null;
  const heads = item.body.map(headOf).filter((h) => h?.affix);
  if (!heads.length || item.body.some((l) => /(?:Prefix|Suffix) Modifiers? allowed|(?:前缀|后缀|前綴|後綴).*(?:上限|数量|數量)/.test(l))) return null;
  const most = item.rarity === "magic" ? 1 : item.category.startsWith("jewel") ? 2 : 3;
  const left = (affix: "prefix" | "suffix") => Math.max(0, most - heads.filter((h) => h!.affix === affix).length);
  return { prefix: left("prefix"), suffix: left("suffix") };
}

/** A pseudo total as a mod of the search: the site's stat of it (`id`), the mods it is made of. */
export interface PseudoMod {
  id: string;
  key: string;
  stat: string;
  value: number;
  from: ModFilter[];
}

const WEIGHTY = (m: ModFilter) => m.tier !== undefined && m.tier <= 2;

/** The mods of an item's search, its pseudo totals first, ticked as the player chose ("none": none), else
 * ("auto"): a unique's explicit mods and enchants, not its implicits or totals; another item's high tiers (1 and 2)
 * and the totals a high tier makes, a total ticked in place of its mods; with no tiers known (a plain copy), its
 * explicit mods and enchants, its life and elemental resistance totals in place of theirs (Awakened PoE Trade's). Each
 * roll's least `spread` percent under it (`modFloor`). A unique with more than three mods that vary is searched by those
 * rolled well: any other of it has the poor ones as good or better. */
export function startMods(item: CopiedItem, mods: ModFilter[], totals: PseudoMod[], o: StartOptions = {}): ModFilter[] {
  const spread = o.spread ?? 10;
  const auto = (o.tick ?? "auto") === "auto";
  const unique = item.rarity === "unique";
  const tiered = mods.some((m) => m.tier !== undefined);
  const pseudoOn = (t: PseudoMod) => auto && !unique && item.rarity !== "gem" && (tiered ? t.from.some(WEIGHTY) : t.key === "life" || t.key === "elementalResistance");
  const pseudo: ModFilter[] = totals.map((t) => ({ id: t.id, text: t.stat.replace("#", String(t.value)), type: "pseudo", stat: t.stat, key: t.key, value: t.value, min: rollFloor(t.value, spread), max: null, on: pseudoOn(t) }));
  const covered = new Set(totals.filter(pseudoOn).flatMap((t) => t.from));
  const varied = mods.filter((m) => m.type === "explicit" && m.roll).length;
  const modOn = (m: ModFilter) => {
    if (!auto || item.rarity === "gem") return false;
    if (m.type === "enchant") return true;
    if (m.type === "implicit") return false;
    if (unique) return varied <= 3 || wellRolled(m);
    if (covered.has(m)) return false;
    return tiered ? WEIGHTY(m) : m.type !== "scourge";
  };
  return [
    ...pseudo,
    ...mods.map((m) => ({ ...m, on: modOn(m), min: modFloor(m, spread, unique), max: m.min === null ? m.max : null })),
  ];
}

/** The search of an item as exactly as it is: its base and every mod of its own at its roll, not the totals they make. */
export const exactFilters = (f: PriceFilters): PriceFilters => ({
  ...f,
  byBase: f.rarity === "nonunique" || f.rarity === "magic" || f.byBase,
  byCategory: false,
  mods: f.mods.map((m) => (m.type === "pseudo" ? { ...m, on: false } : { ...m, on: true, min: m.value ?? m.min, max: null })),
});

/** Whether a search narrows what it finds enough to be asked as the item opens: by a name, a mod or a number, not a
 * rare's base alone. */
export const tellsApart = (f: PriceFilters): boolean => f.byName || f.mods.some((m) => m.on) || f.dps.on || f.gemLevel.on || (f.rarity !== "nonunique" && (f.byBase || f.byCategory));

const range = (on: boolean, min: number | null | undefined, max: number | null = null): Range => ({ on, min: min ?? null, max });

/** The item level past which a base gains no more mods. */
const LAST_LEVEL: Record<Game, number> = { poe1: 86, poe2: 82 };

/** The search an item starts with: a unique by its name and base; a gem by its level and quality; a rare or a magic
 * item by its type (any base of it: its mods make its price; a cluster jewel by its base) and any rarity but unique, a
 * magic jewel by its rarity; a normal piece of equipment as a base to craft on, by its base, rarity and item level;
 * corrupted as it is when that changes its price (a unique's, a gem's), and never for what is not; mirrored when it is;
 * five links and more as they are; its influences as they are; a weapon not unique by its damage per second; its
 * defences and other weapon numbers there to tick, `spread` percent under them. `mods`: `startMods`'. */
export function defaultFilters(item: CopiedItem, mods: ModFilter[], o: StartOptions = {}): PriceFilters {
  const spread = o.spread ?? 10;
  const floor = (v: number | undefined) => (v === undefined ? null : rollFloor(v, spread));
  const unique = item.rarity === "unique";
  const equipment = /^(?:weapon|armour|accessory)/.test(item.category ?? "");
  const base = item.rarity === "normal" && equipment && !!item.itemLevel;
  const affixed = item.rarity === "rare" || item.rarity === "magic";
  return {
    status: o.status ?? "online",
    currency: o.currency ?? "",
    // an unidentified unique shows its base only
    byName: unique && !item.unidentified,
    // a magic item's name is its base among its affixes': not one the site knows
    byBase: item.rarity !== "magic",
    byCategory: affixed && !!item.category && item.category !== "jewel.cluster",
    rarity: base ? "normal" : item.rarity === "magic" && item.category?.startsWith("jewel") ? "magic" : affixed ? "nonunique" : unique && item.unidentified ? "unique" : "",
    corrupted: unique || item.rarity === "gem" ? (item.corrupted ? "yes" : "no") : (affixed || base) && !item.corrupted ? "no" : "any",
    mirrored: item.mirrored ? "yes" : "any",
    fractured: "any",
    split: "any",
    synthesised: "any",
    influences: Object.fromEntries(item.influences.map((i) => [i, "yes" as Either])),
    itemLevel: range(base, base ? Math.min(item.itemLevel!, LAST_LEVEL[o.game ?? "poe1"]) : item.itemLevel),
    links: range((item.links ?? 0) >= 5, item.links),
    sockets: range(false, item.sockets),
    quality: range(item.rarity === "gem" ? (item.quality ?? 0) >= 16 : (item.quality ?? 0) > 20 && item.rarity !== "rare" && /^(?:weapon|armour)/.test(item.category ?? ""), item.quality),
    gemLevel: range(item.rarity === "gem" && !!item.gemLevel, item.gemLevel),
    ar: range(false, floor(item.defences.ar)),
    ev: range(false, floor(item.defences.ev)),
    es: range(false, floor(item.defences.es)),
    ward: range(false, floor(item.defences.ward)),
    // a weapon not unique is priced by its damage per second first (Awakened PoE Trade's)
    dps: range(!!item.weapon?.dps && !unique, floor(item.weapon?.dps)),
    pdps: range(false, floor(item.weapon?.pdps)),
    edps: range(false, floor(item.weapon?.edps)),
    aps: range(false, floor(item.weapon?.aps)),
    crit: range(false, floor(item.weapon?.crit)),
    mods,
  };
}

const value = (r: Range) => {
  const v: Record<string, number> = {};
  if (r.min !== null) v.min = r.min;
  if (r.max !== null) v.max = r.max;
  return v;
};

const either = (e: Either) => ({ option: String(e === "yes") });

type Game = "poe1" | "poe2";

/** The misc filters of the yes-or-no kinds, by the site's keys, of each game's site: Path of Exile 2's has no split
 * or synthesised items. */
const EITHERS: Record<Game, ["corrupted" | "mirrored" | "fractured" | "split" | "synthesised", string][]> = {
  poe1: [
    ["corrupted", "corrupted"],
    ["mirrored", "mirrored"],
    ["fractured", "fractured_item"],
    ["split", "split"],
    ["synthesised", "synthesised_item"],
  ],
  poe2: [
    ["corrupted", "corrupted"],
    ["mirrored", "mirrored"],
    ["fractured", "fractured_item"],
  ],
};

/** The number filters, by their group and key on each game's site: Path of Exile 2's (`/api/trade2/data/filters`)
 * has a weapon's and an armour's numbers in one group, `equipment_filters`, its item level and quality among the
 * type's, rune sockets in place of sockets and no links. */
const RANGES: Record<Game, [keyof PriceFilters, string, string][]> = {
  poe1: [
    ["itemLevel", "misc_filters", "ilvl"],
    ["quality", "misc_filters", "quality"],
    ["gemLevel", "misc_filters", "gem_level"],
    ["links", "socket_filters", "links"],
    ["sockets", "socket_filters", "sockets"],
    ["ar", "armour_filters", "ar"],
    ["ev", "armour_filters", "ev"],
    ["es", "armour_filters", "es"],
    ["ward", "armour_filters", "ward"],
    ["dps", "weapon_filters", "dps"],
    ["pdps", "weapon_filters", "pdps"],
    ["edps", "weapon_filters", "edps"],
    ["aps", "weapon_filters", "aps"],
    ["crit", "weapon_filters", "crit"],
  ],
  poe2: [
    ["itemLevel", "type_filters", "ilvl"],
    ["quality", "type_filters", "quality"],
    ["gemLevel", "misc_filters", "gem_level"],
    ["sockets", "equipment_filters", "rune_sockets"],
    ["ar", "equipment_filters", "ar"],
    ["ev", "equipment_filters", "ev"],
    ["es", "equipment_filters", "es"],
    ["ward", "equipment_filters", "ward"],
    ["dps", "equipment_filters", "dps"],
    ["pdps", "equipment_filters", "pdps"],
    ["edps", "equipment_filters", "edps"],
    ["aps", "equipment_filters", "aps"],
    ["crit", "equipment_filters", "crit"],
  ],
};

/** The trade site's search (`{ query, sort }`) of `item` by `f` on `game`'s site, in the item's own words (the site
 * of the client's realm names items so), or in its site's (`item.site`); cheapest first. A rare is never searched by
 * its name. */
export function searchOf(item: CopiedItem, f: PriceFilters, game: Game = "poe1"): { query: Record<string, unknown>; sort: { price: "asc" } } {
  const query: Record<string, unknown> = { status: { option: f.status } };
  const named = item.site ?? item;
  if (f.byName && item.rarity === "unique") query.name = named.name;
  if (f.byBase && !f.byCategory) query.type = item.rarity === "gem" || item.rarity === "normal" ? named.name : named.base;
  const filters: Record<string, { filters: Record<string, unknown> }> = {};
  const put = (group: string, key: string, v: unknown) => {
    filters[group] ??= { filters: {} };
    filters[group].filters[key] = v;
  };
  if (f.byCategory && item.category) put("type_filters", "category", { option: item.category });
  if (f.rarity) put("type_filters", "rarity", { option: f.rarity });
  if (f.currency) put("trade_filters", "price", { option: f.currency });
  for (const [key, group, site] of RANGES[game]) {
    const r = f[key] as Range;
    if (r.on) put(group, site, value(r));
  }
  for (const [key, site] of EITHERS[game]) if (f[key] !== "any") put("misc_filters", site, either(f[key]));
  if (game === "poe1") for (const [influence, e] of Object.entries(f.influences)) if (e !== "any") put("misc_filters", `${influence}_item`, either(e));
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
