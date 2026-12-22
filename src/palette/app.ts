// The app's part of the command palette: the main tabs, the game, the language and the English of the screens
// (Ctrl+Shift+T), and the actions of the title bar's menus the launcher lends (`registerAppPalette`).
import { effect, keymap } from "nsh";
import { t } from "nsh/i18n";
import { appGame, appSettings, chooseAppGame, type MainTab, openTab } from "../app-settings";
import { language, useLanguage } from "../editor/i18n";
import { type PaletteEntry, registerPaletteSource } from "./registry";

type Words = (key: string, options?: Record<string, unknown>) => string;
const words = t as unknown as Words;

/** The main tabs' English names, found whatever the language shown. */
const TAB_WORDS: Partial<Record<MainTab, string>> = {
  home: "Home settings launcher",
  pob: "Path of Building POB build editor",
  market: "Market prices",
  patch: "Price patch",
  filters: "Item filters",
  leveling: "Leveling campaign guide",
  characters: "Import characters",
  atlas: "Atlas tree",
};

const GAMES = [
  { id: "poe1" as const, name: "Path of Exile" },
  { id: "poe2" as const, name: "Path of Exile 2" },
];

/** The keys that show the screens in English and back. */
export const ENGLISH_KEYS = "ctrl+shift+t";

/** Shows the screens in English, or back in the language chosen; the choice kept is not changed. */
export function toggleEnglish() {
  void useLanguage(language() !== null ? null : appSettings().language);
}

export type AppPalette = {
  /** The main tabs, named as the bar names them. */
  tabs: () => { id: MainTab; label: string }[];
  /** The languages the bar offers (null: English). */
  languages: () => { value: string | null; name: string }[];
  chooseLanguage: (value: string | null) => void;
  /** The actions of the bar's menus: the release notes, MCP, POBT Pro… */
  actions: () => { id: string; label: string; keywords?: string[]; run: () => void }[];
  /** Whether the classic Path of Building is shown, whose canvas takes Ctrl+Shift+T itself. */
  classic: () => boolean;
};

/** Registers the app's commands, and Ctrl+Shift+T over the screens POBT draws: from the app's root, once. */
export function registerAppPalette(app: AppPalette) {
  effect(() => {
    if (app.classic()) return;
    return keymap.bind(ENGLISH_KEYS, toggleEnglish);
  });
  registerPaletteSource({
    id: "app",
    order: 10,
    idle: (g) => (g === words("palette.groups.commands") ? 3 : g === words("palette.groups.goTo") ? 9 : 0),
    entries: (): PaletteEntry[] => {
      const commands = words("palette.groups.commands");
      const goTo = words("palette.groups.goTo");
      const lang = appSettings().language;
      return [
        { id: "app:english", group: commands, label: words("palette.english"), keywords: ["english language translation toggle"], shortcut: ENGLISH_KEYS, run: toggleEnglish },
        { id: "app:settings", group: commands, label: words("palette.settings"), keywords: ["settings home proxy mirror"], run: () => openTab("home") },
        ...GAMES.filter((g) => g.id !== appGame()).map((g) => ({
          id: `app:game:${g.id}`,
          group: commands,
          label: words("palette.game", { name: g.name }),
          keywords: [`game ${g.id}`],
          run: () => chooseAppGame(g.id),
        })),
        ...app
          .languages()
          .filter((l) => l.value !== lang)
          .map((l) => ({
            id: `app:language:${l.value ?? "en"}`,
            group: commands,
            label: words("palette.language", { name: l.name }),
            keywords: ["language"],
            run: () => app.chooseLanguage(l.value),
          })),
        ...app.actions().map((a) => ({ id: `app:${a.id}`, group: commands, label: a.label, keywords: a.keywords, run: a.run })),
        ...app.tabs().map((tab) => ({ id: `tab:${tab.id}`, group: goTo, label: tab.label, keywords: [TAB_WORDS[tab.id] ?? tab.id.replace("tool:", "")], run: () => openTab(tab.id) })),
      ];
    },
  });
}
