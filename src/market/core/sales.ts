// What an account sold, as its trade site's history lists it: kept together over time (the site lists only the latest),
// by day, in one currency, and as a CSV. No NSH in it.

/** A sale (`Pob.tradeHistory`). */
export interface Sale {
  id: string;
  /** ISO. */
  time: string;
  /** The item's name in the site's words, how many, its picture and rarity. */
  name: string;
  count: number;
  icon?: string;
  rarity?: string;
  /** What it was sold for, `currency` a trade site's id ("divine"). */
  amount: number;
  currency: string;
}

const keyOf = (s: Sale) => `${s.time}|${s.id}`;

/** The sales kept with those the site lists now, each once (an item sold twice is two sales), the newest first. */
export function mergeSales(kept: Sale[], listed: Sale[]): Sale[] {
  const all = new Map(kept.map((s) => [keyOf(s), s]));
  for (const s of listed) all.set(keyOf(s), s);
  return [...all.values()].sort((a, b) => Date.parse(b.time) - Date.parse(a.time));
}

/** What one of each currency is worth in the market's base unit, by its trade id. */
export type Rates = ReadonlyMap<string, number>;

/** A sale in `currency`, at the market's rates; undefined when one of the two has none. */
export function worth(sale: Sale, currency: string, rates: Rates): number | undefined {
  if (sale.currency === currency) return sale.amount;
  const from = rates.get(sale.currency);
  const to = rates.get(currency);
  return from && to ? (sale.amount * from) / to : undefined;
}

/** What sales made in `currency`, and how many of them have no rate to say it with. */
export function total(sales: Sale[], currency: string, rates: Rates): { earned: number; unknown: number } {
  let earned = 0;
  let unknown = 0;
  for (const s of sales) {
    const value = worth(s, currency, rates);
    if (value === undefined) unknown++;
    else earned += value;
  }
  return { earned, unknown };
}

export interface SaleDay {
  /** The player's own day, `2026-12-26`. */
  day: string;
  /** How many days ago it was: 0 today. */
  ago: number;
  sales: Sale[];
}

const dayOf = (at: Date) => `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, "0")}-${String(at.getDate()).padStart(2, "0")}`;

/** Days from one day to another, by their names (no hour of summer time counts). */
const between = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

/** Sales (newest first) by the player's own days, of the last `span` days (today one of them; none: all). */
export function byDay(sales: Sale[], span: number | null, now = new Date()): SaleDay[] {
  const today = dayOf(now);
  const days = new Map<string, SaleDay>();
  for (const s of sales) {
    const day = dayOf(new Date(s.time));
    const ago = between(day, today);
    if (span !== null && ago >= span) continue;
    const d = days.get(day);
    if (d) d.sales.push(s);
    else days.set(day, { day, ago, sales: [s] });
  }
  return [...days.values()];
}

const cell = (v: string | number) => (/[",\r\n]/.test(String(v)) ? `"${String(v).replaceAll('"', '""')}"` : String(v));

/** Sales as a CSV file's text: `header` its columns' names (time, item, count, amount, currency), a byte order mark in
 * front so that Excel reads its Chinese. */
export function salesCsv(sales: Sale[], header: string[]): string {
  const rows = sales.map((s) => [s.time, s.name, s.count, s.amount, s.currency]);
  return `\uFEFF${[header, ...rows].map((r) => r.map(cell).join(",")).join("\r\n")}\r\n`;
}
