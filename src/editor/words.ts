// Words of one screen: a table by language, English the fallback, `{0}` and `{name}` filled in. For the words only one
// screen says, kept beside it; those several share are i18n.ts's.
import { language } from "./i18n";

export function wordsOf<T extends Record<string, string>>(table: { en: T; "zh-rCN": Record<keyof T, string>; "zh-rTW": Record<keyof T, string>; "ko-KR": Record<keyof T, string> }) {
  return (key: keyof T & string, vars?: Record<string, string | number>): string => {
    const lang = language();
    const text = (lang && (table as Record<string, Record<string, string> | undefined>)[lang]?.[key]) || table.en[key]!;
    return vars ? text.replace(/\{(\w+)\}/g, (all, k: string) => (k in vars ? String(vars[k]) : all)) : text;
  };
}
