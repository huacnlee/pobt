// The stash tabs' layouts of the game shown, and what the Stash page knows its items by: their names in the app's
// language, and the market's prices (core/stash.ts).
import { language } from "../../editor/i18n";
import { type Book, bookOf, type StashFile } from "../core/stash";
import { CURRENCIES } from "../core/currencies";
import { inUnit } from "../ui/format";
import { itemName } from "./i18n";
import { fetchRows } from "./market";
import type { Game } from "./source";
import poe1 from "./stash-poe1.json?url";
import poe2 from "./stash-poe2.json?url";

const files = new Map<Game, Promise<StashFile>>();

/** The special tabs of `game` (scripts/stash-layouts.mjs), read once. */
export function stashFile(game: Game): Promise<StashFile> {
  let file = files.get(game);
  if (!file) {
    file = fetch(game === "poe2" ? poe2 : poe1).then((r) => r.json()) as Promise<StashFile>;
    files.set(game, file);
    file.catch(() => files.delete(game));
  }
  return file;
}

/** The market's prices of what is stacked (the kind every special tab's items are of), by name. */
export const priceBook = async (): Promise<Book> => bookOf((await fetchRows("currency")).rows, CURRENCIES[inUnit("base")]!.name);

/** What `file` calls an item in the app's language (English, where it has no other). */
export const shownName = (file: StashFile, english: string): string => file.names[english]?.[language() ?? ""] ?? itemName(english);

/** Every name an item is known by, to find it in a market, a stash or a search: English, Tencent's, the app's. */
export const allNames = (file: StashFile, english: string): (string | undefined)[] => [english, file.names[english]?.["zh-rCN"], shownName(file, english)];
