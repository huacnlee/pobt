// The price patch's prices made labels, with no NSH in it (`bun test src/patch`): what each item is worth, as the
// label the game will show after its name.
//
// A label is the price in the largest unit the item is worth one of, with two decimals at most, cut rather than
// rounded (`447C`, `1.23D`, `0.05C`): poe2_price's. The game's base unit (Path of Exile 1's chaos orb, Path of Exile
// 2's exalted orb) gets none, and the other units show in it (a divine is `172C`, `416E`).
//
// A unique asked more for than 500 divines (or half a Mirror of Kalandra, when that is less) gets none: early in a
// league, sellers list a few at thousands of divines to move what poe.ninja shows.
import type { Price } from "../market/core/types";

export type Game = "poe1" | "poe2";

/** A price for the patch: the item's English name or its name in the game's language (Tencent's Chinese), and the
 * label. */
export interface Priced {
  en?: string;
  local?: string;
  label: string;
  /** What it is worth in the base unit (chaos orbs, Path of Exile 2's exalted orbs): what the list sorts by. */
  value: number;
}

export interface PriceSet {
  source: "ninja" | "poecurrency";
  league: string;
  /** When the prices were taken (ISO). */
  at: string;
  items: Priced[];
  uniques: Priced[];
}

/** A unit a label may be in: its letter and its worth in the game's base unit. */
export interface Unit {
  unit: string;
  rate: number;
}

/** A unique listed fewer times than this has no price worth showing (one seller asking a fortune). */
export const MIN_LISTINGS = 3;

/** `value` with `places` decimals at most, cut, and no zeros at the end. */
function cut(value: number, places: number): string {
  const f = 10 ** places;
  return (Math.floor(value * f + 1e-9) / f).toFixed(places).replace(/\.?0+$/, "");
}

/** The label of `value` (in the base unit): in the largest of `units` it is worth one of, else the smallest; down to
 * its first digit that is not zero when it is worth so little. None when it is worth nothing. */
export function label(value: number, units: Unit[]): string | null {
  if (!(value > 0)) return null;
  const usable = units.filter((u) => u.rate > 0).sort((a, b) => a.rate - b.rate);
  if (!usable.length) return null;
  const unit = [...usable].reverse().find((u) => u.rate <= value) ?? usable[0];
  const n = value / unit.rate;
  let places = 2;
  while (cut(n, places) === "0" && places < 4) places++;
  const text = cut(n, places);
  return text === "0" ? null : `${text}${unit.unit}`;
}

/** The label of a currency that is a unit itself (or the base unit, none): in the base unit. */
const unitLabel = (value: number, units: Unit[], base: string) => label(value, units.filter((u) => u.unit === base));

/** The most a unique may be priced at: 500 divines, or half a mirror when that is less. */
const uniqueCap = (mirror: number, divine: number) => Math.min(500 * divine, mirror > 0 ? mirror / 2 : Infinity);

/** Uniques by name, the version listed most (a unique's usual one, not its relic or its six links), none priced at
 * more than `max`. */
export function uniquesOf(list: { name: string; value: number; listings: number }[], units: Unit[], max = Infinity): Priced[] {
  const best = new Map<string, { value: number; listings: number }>();
  for (const u of list) {
    if (u.listings < MIN_LISTINGS || u.value > max) continue;
    const kept = best.get(u.name);
    if (!kept || u.listings > kept.listings) best.set(u.name, u);
  }
  return [...best].flatMap(([en, u]) => {
    const l = label(u.value, units);
    return l ? [{ en, label: l, value: u.value }] : [];
  });
}

// ---- poe.ninja

/** Path of Exile 1's prices, from the market's pages of poe.ninja (`parsePage`), in chaos orbs. */
export function fromPoe1(league: string, prices: Price[], at: string): PriceSet {
  const divine = prices.find((p) => p.name === "Divine Orb")?.chaos ?? 0;
  const units: Unit[] = [
    { unit: "C", rate: 1 },
    { unit: "D", rate: divine },
  ];
  const items = prices
    .filter((p) => p.kind !== "unique" && p.kind !== "base" && p.name !== "Chaos Orb")
    .flatMap((p) => {
      const l = p.name === "Divine Orb" ? unitLabel(p.chaos, units, "C") : label(p.chaos, units);
      return l ? [{ en: p.name, label: l, value: p.chaos }] : [];
    });
  const mirror = prices.find((p) => p.name === "Mirror of Kalandra")?.chaos ?? 0;
  // A Foulborn unique is the unique with a mutated mod: the game names it as the unique, priced as the usual one.
  const uniques = uniquesOf(
    prices.filter((p) => p.kind === "unique" && !p.name.startsWith("Foulborn ")).map((p) => ({ name: p.name, value: p.chaos, listings: p.listings })),
    units,
    uniqueCap(mirror, divine),
  );
  return { source: "ninja", league, at, items, uniques };
}

/** Path of Exile 2's pages of poe.ninja: the exchange's and the uniques' listed on the trade site. */
export const POE2_EXCHANGE = [
  "Currency", "Fragments", "Abyss", "UncutGems", "LineageSupportGems", "Essences", "SoulCores", "Idols", "Runes", "Ritual",
  "Expedition", "Delirium", "Breach", "Verisium",
];
export const POE2_UNIQUES = ["UniqueWeapons", "UniqueArmours", "UniqueAccessories", "UniqueFlasks", "UniqueCharms", "UniqueJewels", "UniqueSanctumRelics", "UniqueTablets"];

type Rates = { exalted?: number; chaos?: number };
export interface Poe2Exchange {
  core?: { primary?: string; rates?: Rates };
  lines?: { id: string; primaryValue: number }[];
  items?: { id: string; name: string }[];
}
export interface Poe2Stash {
  core?: { primary?: string; rates?: Rates };
  lines?: { name: string; primaryValue: number; listingCount?: number; corrupted?: boolean }[];
}

/** Path of Exile 2's prices from poe.ninja's pages: priced in divines (or a page's primary currency), `core.rates`
 * giving the exalted and chaos orbs a divine is worth; labels in exalted, chaos and divine orbs. */
export function fromPoe2(league: string, exchange: Poe2Exchange[], stash: Poe2Stash[], at: string): PriceSet {
  const rates = exchange.find((p) => (p.core?.rates?.exalted ?? 0) > 0)?.core?.rates ?? {};
  const exalted = rates.exalted ?? 0;
  const chaos = rates.chaos ?? 0;
  if (!(exalted > 0)) throw new Error("poe.ninja: no exalted orb rate");
  // A page's prices in exalted orbs, from its primary currency
  const toExalted = (p: { core?: { primary?: string; rates?: Rates } }) => (p.core?.primary === "exalted" ? 1 : (p.core?.rates?.exalted ?? exalted));
  const units: Unit[] = [
    { unit: "E", rate: 1 },
    // Chaos orbs while they are worth more than an exalted orb and less than a divine
    ...(chaos > 0 && exalted / chaos > 1 && chaos > 1 ? [{ unit: "C", rate: exalted / chaos }] : []),
    { unit: "D", rate: exalted },
  ];
  const values = new Map<string, number>();
  for (const page of exchange) {
    const names = new Map((page.items ?? []).map((i) => [i.id, i.name]));
    for (const line of page.lines ?? []) {
      const name = names.get(line.id);
      if (name && line.primaryValue > 0) values.set(name, line.primaryValue * toExalted(page));
    }
  }
  const items = [...values].flatMap(([en, value]) => {
    if (en === "Exalted Orb") return [];
    const l = en === "Divine Orb" || en === "Chaos Orb" ? unitLabel(value, units, "E") : label(value, units);
    return l ? [{ en, label: l, value }] : [];
  });
  const list = stash.flatMap((page) =>
    (page.lines ?? []).filter((l) => !l.corrupted && l.primaryValue > 0).map((l) => ({ name: l.name, value: l.primaryValue * toExalted(page), listings: l.listingCount ?? 0 })),
  );
  return { source: "ninja", league, at, items, uniques: uniquesOf(list, units, uniqueCap(values.get("Mirror of Kalandra") ?? 0, exalted)) };
}

// ---- poecurrency.top (Tencent's)

export interface CurrencyItem {
  item_name: string;
  engname?: string;
  currency_unit?: string;
  latest_buy1?: number;
  latest_sell1?: number;
  buy_avg?: number;
  sell_avg?: number;
  latest_datetime?: string;
  error?: boolean;
  error_info?: string;
}

/** A price of poecurrency.top's: the middle of the best offers to buy and to sell, or the one there is; the day's
 * averages when the latest has none. */
function priceOf(i: CurrencyItem): number {
  const pick = (buy = 0, sell = 0) => (buy > 0 && sell > 0 ? (buy + sell) / 2 : buy > 0 ? buy : sell);
  return pick(i.latest_buy1, i.latest_sell1) || pick(i.buy_avg, i.sell_avg);
}

/** A time of poecurrency.top's (China's, `2026-12-03 21:00:00`) as ISO. */
const chinaTime = (s: string) => new Date(`${s.replace(" ", "T")}+08:00`).toISOString();

/** Tencent's prices of `game` from poecurrency.top's `/api/summary`: read from Tencent's own exchange every hour,
 * named in Chinese, each in its unit (`c`, `e`, `d`). An item it says it misread (a price leaping by OCR) is left
 * out; one only stale is kept. */
export function fromPoecurrency(game: Game, body: { category_label?: string; items?: CurrencyItem[] }[]): PriceSet {
  const all = body.flatMap((c) => c.items ?? []).filter((i) => i.item_name && (!i.error || /过时/.test(i.error_info ?? "")));
  const base = game === "poe2" ? "e" : "c";
  const row = (en: string, zh: string) => all.find((i) => i.engname === en || i.item_name === zh);
  const divineRow = row("Divine Orb", "神圣石");
  const divine = divineRow?.currency_unit === base ? priceOf(divineRow) : 0;
  const chaosRow = game === "poe2" ? row("Chaos Orb", "混沌石") : undefined;
  const chaos = chaosRow?.currency_unit === base ? priceOf(chaosRow) : 0;
  const rates: Record<string, number> = { [base]: 1, d: divine, ...(chaos ? { c: chaos } : {}) };
  const units: Unit[] =
    game === "poe2"
      ? [{ unit: "E", rate: 1 }, ...(chaos > 1 && chaos < divine ? [{ unit: "C", rate: chaos }] : []), { unit: "D", rate: divine }]
      : [
          { unit: "C", rate: 1 },
          { unit: "D", rate: divine },
        ];
  let latest = "";
  const items = all.flatMap((i) => {
    if (i.latest_datetime && i.latest_datetime > latest) latest = i.latest_datetime;
    const value = priceOf(i) * (rates[i.currency_unit ?? base] ?? 0);
    const l = i === divineRow || i === chaosRow ? unitLabel(value, units, base.toUpperCase()) : label(value, units);
    return l ? [{ local: i.item_name, en: i.engname || undefined, label: l, value }] : [];
  });
  return { source: "poecurrency", league: "", at: latest ? chinaTime(latest) : new Date().toISOString(), items, uniques: [] };
}
