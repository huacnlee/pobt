// The market's words and how it names items. Words are `t()` keys in locales/ (en, zh), in POBT's language (the
// launcher's, set with `setLocale` by src/editor/i18n.ts); item names come from poe.ninja in English and show in
// Chinese as Tencent's servers name them (names.zh-CN.json, made by scripts/tencent-names.ts), loaded the first time
// Chinese shows.
import { effect, locale, signal } from "nsh";
import { t } from "nsh/i18n";
import { tencentLeagueIn } from "../../editor/leagues";
import ninjaNames from "../../editor/ninja/data/names.zh-CN.json";
import namesUrl from "./names.zh-CN.json?url";

export { t };

/** `t` of a key made at run time (a poe.ninja category's, a tier's, a phrase's), which the type check cannot know;
 * one locales/ lacks shows as `<locale>.<key>`. */
export const tx = t as (key: string, options?: Record<string, unknown>) => string;

/** `key`'s words, or `fallback` when it has none (a missing key comes back as itself, the locale in front). */
const wordsOr = (key: string, fallback: string) => {
  const label = tx(key);
  return label.endsWith(key) ? fallback : label;
};

/** A market page's name (poe.ninja's category, such as `DivinationCard`) in the app's language; a category already in
 * words (Tencent's `通货仓库`) as it is, never looked up (locales/ has no words for them). */
export const categoryLabel = (category: string): string => (/^[A-Za-z]+$/.test(category) ? wordsOr(`category.${category}`, category) : category);

/** An influence (`Shaper`…) in the app's language. */
export const influenceLabel = (influence: string): string => wordsOr(`influence.${influence}`, influence);

/** Whether the app shows simplified Chinese now: Tencent's names are the China realm's. */
export const isChinese = () => /^zh(-cn|-hans|$)/.test(locale().toLowerCase());

/** The leagues' names in English by Tencent's Chinese ones, both games' (a name both have is the same league). */
const englishLeagues = new Map(Object.values(ninjaNames).flatMap((game) => Object.entries(game.leagues).map(([en, zh]) => [zh, en] as const)));

/** A league's name to show: Tencent's leagues are named in Chinese, and show in the words of the app's language when
 * that is not Chinese. What a site is asked with stays the name it gave. Reactive. */
export function leagueText(name: string): string {
  if (/^zh/.test(locale().toLowerCase())) return name;
  return tencentLeagueIn(name, {
    season: (n) => t("market.tencentSeason", { n }),
    standard: t("market.tencentStandard"),
    ruthless: t("market.tencentRuthless"),
    hardcore: t("market.tencentHardcore"),
    named: (chinese) => englishLeagues.get(chinese),
  });
}

const zhNames = signal<Record<string, string> | null>(null);
let loading = false;

/** Loads the Chinese names whenever Chinese shows (call once). */
export function followLanguage() {
  effect(() => {
    if (!isChinese() || loading) return;
    loading = true;
    fetch(namesUrl)
      .then((r) => r.json())
      .then((names: Record<string, string>) => zhNames.set(names))
      .catch(() => (loading = false));
  });
}

/** An item's name in the app's language (English from poe.ninja; Tencent's name in Chinese). Reactive. */
export function itemName(english: string): string {
  if (!isChinese()) return english;
  const names = zhNames();
  if (!names) return english;
  const own = names[english];
  if (own) return own;
  if (english.startsWith("Foulborn ")) {
    const base = names[english.slice(9)];
    if (base) return t("names.foulborn", { name: base });
  }
  return english;
}

/** What a search matches an item by: its English name and, in Chinese, its Chinese one. */
export function searchText(english: string): string {
  const zh = isChinese() ? itemName(english) : "";
  return zh === english ? english : `${english} ${zh}`;
}
