import { locale } from "nsh";
import { t } from "../data/i18n";

// How the app writes numbers: prices in the market's base unit and divines, changes, hours. Every number in the UI
// goes through these.

/** The base unit of the market shown (source.ts): `c` for chaos orbs, `ex` for Path of Exile 2's exalted orbs. */
let unit = "c";
export const baseUnit = () => unit;
export function setUnit(u: string) {
  unit = u;
}

/** A price in the base unit, with `div` once it is worth a divine or more. */
export function price(chaos: number, divine?: number): string {
  if (divine && divine > 0 && chaos >= divine) return `${trim(chaos / divine)} div`;
  return `${trim(chaos)} ${unit}`;
}

/** What a price is said in: the base unit, or divines once it is worth one ("auto"); always one of them. */
export type PriceUnit = "auto" | "base" | "divine";

/** The currency of a unit, by its trade id. */
export const inUnit = (u: "base" | "divine"): string => (u === "divine" ? "divine" : unit === "ex" ? "exalted" : "chaos");

/** A price (in the base unit) as an amount of a currency; the base unit's while the divine's price is not known. */
export function priceIn(chaos: number, divine: number | undefined, as: PriceUnit = "auto"): { amount: number; currency: string } {
  const divines = !!divine && divine > 0 && (as === "divine" || (as === "auto" && chaos >= divine));
  return divines ? { amount: chaos / divine, currency: inUnit("divine") } : { amount: chaos, currency: inUnit("base") };
}

/** The base unit only, signed: a profit or a loss. */
export function signedChaos(chaos: number): string {
  return `${chaos > 0 ? "+" : chaos < 0 ? "−" : ""}${trim(Math.abs(chaos))} ${unit}`;
}

/** A change in percent, signed, with − as the minus sign. */
export function percent(change: number | undefined): string {
  if (change === undefined || !Number.isFinite(change)) return "—";
  const abs = Math.abs(change);
  const digits = abs >= 100 ? 0 : abs >= 10 ? 1 : 1;
  return `${change > 0 ? "+" : change < 0 ? "−" : ""}${abs.toFixed(digits)}%`;
}

export function trim(n: number): string {
  const abs = Math.abs(n);
  if (abs >= 100_000) return `${(n / 1000).toFixed(0)}k`;
  if (abs >= 10_000) return `${(n / 1000).toFixed(1)}k`;
  if (abs >= 100) return n.toFixed(0);
  if (abs >= 10) return n.toFixed(1).replace(/\.0$/, "");
  if (abs >= 1) return n.toFixed(2).replace(/\.?0+$/, "");
  return n.toPrecision(2).replace(/\.?0+$/, "");
}

/** About how long a sale takes. */
export function hours(h: number): string {
  if (h < 1) return t("time.withinHour");
  if (h < 24) return t("time.hours", { n: Math.round(h) });
  return t("time.days", { n: Math.round(h / 24) });
}

/** How long ago, from an ISO time. */
export function ago(iso: string, now = Date.now()): string {
  const minutes = Math.max(0, Math.round((now - Date.parse(iso)) / 60_000));
  if (minutes < 1) return t("time.justNow");
  if (minutes < 60) return t("time.minutesAgo", { n: minutes });
  if (minutes < 60 * 24) return t("time.hoursAgo", { n: Math.round(minutes / 60) });
  return t("time.daysAgo", { n: Math.round(minutes / 1440) });
}

/** A day, `2026-11-27`, as the language writes it (`11月27日`, `Nov 27`). */
export function day(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString(locale(), { month: "short", day: "numeric", timeZone: "UTC" });
}

/** A size in bytes, as a file manager writes it: `840 KB`, `3.9 MB`. */
export function bytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}
