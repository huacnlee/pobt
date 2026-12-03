// The markets other than Path of Exile 1's on poe.ninja (ninja.ts), made the same `Price`s: Path of Exile 2's on
// poe.ninja, and Tencent's of either game on poecurrency.top. Their prices are in the market's base unit (Path of
// Exile 2's exalted orb), which `Price.chaos` holds. Neither has days of trades: their markets have no opportunities.

import { iconPath } from "./ninja";
import type { Price } from "./types";

// ---- Path of Exile 2 on poe.ninja

/** Its exchange's pages (`/poe2/api/economy/exchange/current/overview?type=`) and its uniques' on the trade site
 * (`/poe2/api/economy/stash/current/item/overview?type=`). */
export const POE2_EXCHANGE = [
  "Currency", "Fragments", "Abyss", "UncutGems", "LineageSupportGems", "Essences", "SoulCores", "Idols", "Runes", "Ritual",
  "Expedition", "Delirium", "Breach", "Verisium",
];
export const POE2_UNIQUES = ["UniqueWeapons", "UniqueArmours", "UniqueAccessories", "UniqueFlasks", "UniqueCharms", "UniqueJewels", "UniqueSanctumRelics", "UniqueTablets"];

type Rates = { exalted?: number; chaos?: number };
export interface Poe2Exchange {
  core?: { primary?: string; rates?: Rates };
  lines?: { id: string; primaryValue: number; volumePrimaryValue?: number; sparkline?: { totalChange?: number; data?: (number | null)[] } }[];
  items?: { id: string; name: string; image?: string; category?: string }[];
}
export interface Poe2Stash {
  core?: { primary?: string; rates?: Rates };
  lines?: {
    id?: number;
    name: string;
    baseType?: string;
    icon?: string;
    category?: string;
    primaryValue: number;
    listingCount?: number;
    corrupted?: boolean;
    sparkLine?: { totalChange?: number; data?: (number | null)[] };
  }[];
}

/** A sparkline's points, or none when it has gaps or too few to draw. */
function sparkOf(data?: (number | null)[]): number[] | undefined {
  if (!data || data.length < 2 || data.some((d) => typeof d !== "number")) return undefined;
  return data as number[];
}

/** The exalted orbs a divine is worth, from the first exchange page that says. */
export function poe2Divine(exchange: Poe2Exchange[]): number {
  return exchange.find((p) => (p.core?.rates?.exalted ?? 0) > 0)?.core?.rates?.exalted ?? 0;
}

/** Path of Exile 2's prices, in exalted orbs: each page's are in its primary currency (divines, or exalted orbs). A
 * unique's corrupted versions are left out. */
export function poe2Prices(exchange: { type: string; page: Poe2Exchange }[], stash: { type: string; page: Poe2Stash }[]): Price[] {
  const divine = poe2Divine(exchange.map((e) => e.page));
  const toExalted = (p: { core?: { primary?: string; rates?: Rates } }) => (p.core?.primary === "exalted" ? 1 : (p.core?.rates?.exalted ?? divine));
  const out: Price[] = [];
  for (const { type, page } of exchange) {
    const items = new Map((page.items ?? []).map((i) => [i.id, i]));
    for (const line of page.lines ?? []) {
      const item = items.get(line.id);
      if (!item || !(line.primaryValue > 0)) continue;
      const value = line.primaryValue * toExalted(page);
      // The volume is in the primary currency traded a day: in items, it is that over the price.
      const volume = ((line.volumePrimaryValue ?? 0) * toExalted(page)) / value;
      out.push({
        id: `${type}:${line.id}`,
        category: type,
        name: item.name,
        baseType: item.name,
        kind: "currency",
        chaos: value,
        listings: Math.round(volume),
        volume,
        change7d: line.sparkline?.totalChange,
        spark: sparkOf(line.sparkline?.data),
        icon: iconPath(item.image),
      });
    }
  }
  for (const { type, page } of stash) {
    for (const line of page.lines ?? []) {
      if (line.corrupted || !(line.primaryValue > 0)) continue;
      out.push({
        id: line.id !== undefined ? `${type}:${line.id}` : undefined,
        category: type,
        name: line.name,
        baseType: line.baseType ?? line.name,
        kind: "unique",
        chaos: line.primaryValue * toExalted(page),
        listings: line.listingCount ?? 0,
        change7d: line.sparkLine?.totalChange,
        spark: sparkOf(line.sparkLine?.data),
        icon: iconPath(line.icon),
        itemClass: line.category?.replace(/^\[|\]$/g, ""),
      });
    }
  }
  return out;
}

// ---- Tencent's, on poecurrency.top

export interface CurrencyItem {
  item_name: string;
  engname?: string;
  currency_unit?: string;
  latest_buy1?: number;
  latest_sell1?: number;
  buy_avg?: number;
  sell_avg?: number;
  buy_avg_ratio?: number | null;
  sell_avg_ratio?: number | null;
  latest_datetime?: string;
  error?: boolean;
  error_info?: string;
}
export type CurrencySummary = { category_label?: string; items?: CurrencyItem[] }[];

/** poecurrency.top gives no depth: an exchange item of Tencent's counts as this many traded a day, enough to be a
 * price, so its liquidity is the exchange's usual rather than none. */
export const TENCENT_DEPTH = 50;

/** A price of poecurrency.top's: the middle of the best offers to buy and to sell, or the one there is; the day's
 * averages when the latest has none. */
function priceOf(i: CurrencyItem): number {
  const pick = (buy = 0, sell = 0) => (buy > 0 && sell > 0 ? (buy + sell) / 2 : buy > 0 ? buy : sell);
  return pick(i.latest_buy1, i.latest_sell1) || pick(i.buy_avg, i.sell_avg);
}

/** A time of poecurrency.top's (China's, `2026-12-03 21:00:00`) as ISO. */
export const chinaTime = (s: string) => new Date(`${s.replace(" ", "T")}+08:00`).toISOString();

/** Tencent's prices of `game` from poecurrency.top's `/api/summary`, in the base unit (chaos orbs; Path of Exile 2's
 * exalted orbs), each converted from its own unit (`c`, `e`, `d`). Named in English where it gives the English name
 * (the names the rest of the market goes by), in Chinese as Tencent writes them (`local`). An item it says it misread
 * (a price leaping by OCR) is left out; one only stale is kept. `at`: its newest reading. */
export function tencentPrices(game: "poe1" | "poe2", body: CurrencySummary): { prices: Price[]; at: string } {
  const all = body.flatMap((c) => (c.items ?? []).map((i) => ({ ...i, category: c.category_label ?? "" }))).filter((i) => i.item_name && (!i.error || /过时/.test(i.error_info ?? "")));
  const base = game === "poe2" ? "e" : "c";
  const row = (en: string, zh: string) => all.find((i) => i.engname === en || i.item_name === zh);
  const divineRow = row("Divine Orb", "神圣石");
  const divine = divineRow?.currency_unit === base ? priceOf(divineRow) : 0;
  const chaosRow = row("Chaos Orb", "混沌石");
  const chaos = game === "poe2" && chaosRow?.currency_unit === base ? priceOf(chaosRow) : 0;
  const rates: Record<string, number> = { [base]: 1, d: divine, ...(chaos ? { c: chaos } : {}) };
  let latest = "";
  const prices: Price[] = [];
  for (const i of all) {
    if (i.latest_datetime && i.latest_datetime > latest) latest = i.latest_datetime;
    // The base unit has no price of its own (Path of Exile 1's chaos orb reads 0)
    const value = game === "poe1" && i === chaosRow ? 1 : priceOf(i) * (rates[i.currency_unit ?? base] ?? 0);
    if (!(value > 0)) continue;
    const name = i.engname || i.item_name;
    const ratio = i.buy_avg_ratio ?? i.sell_avg_ratio;
    prices.push({
      id: `${i.category}:${i.item_name}`,
      category: i.category,
      name,
      baseType: name,
      local: i.item_name,
      kind: /命运卡/.test(i.category) ? "card" : "currency",
      chaos: value,
      listings: TENCENT_DEPTH,
      volume: TENCENT_DEPTH,
      // poecurrency.top's change is the day's, in percent against yesterday's average: a sparkline of two days
      spark: typeof ratio === "number" ? [0, ratio] : undefined,
    });
  }
  return { prices, at: latest ? chinaTime(latest) : new Date().toISOString() };
}

// ---- borrowed prices

/** The key two markets' names are matched by: lowercase letters and digits (`Hinekora's Lock`, `Hinekoras Lock`). */
const nameKey = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, "");

/**
 * `own` with what it lacks taken from `other` (Tencent's, with the official realm's poe.ninja): each price of `other`
 * whose name `own` has not, converted by the divine (worth as many divines here as there), `borrowed`. Its depth is
 * the other market's.
 */
export function borrow(own: Price[], ownDivine: number, other: Price[], otherDivine: number): Price[] {
  if (!(ownDivine > 0) || !(otherDivine > 0)) return own;
  const have = new Set(own.map((p) => nameKey(p.name)));
  const taken = other
    .filter((p) => !have.has(nameKey(p.name)))
    .map((p) => ({ ...p, id: p.id ? `borrowed:${p.id}` : undefined, chaos: (p.chaos / otherDivine) * ownDivine, borrowed: true }));
  return [...own, ...taken];
}
