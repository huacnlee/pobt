// The choices every screen follows, as the title bar makes them: the game (Path of Exile or Path of Exile 2), the
// language, and which screen shows (the main tabs). The game and the language are the launcher's settings
// (`%APPDATA%\pobt\settings.json`, `Pob.settings`), kept here as a signal so a change shows everywhere at once.
import { signal } from "nsh";
import { Pob } from "pobt/native";

export type GameId = "Poe1" | "Poe2";

/** What POBT keeps of the launcher's choices (ext/pobt-native/src/settings.rs). */
export interface AppSettings {
  poe1_dir: string | null;
  poe2_dir: string | null;
  game: GameId;
  language: string | null;
  /** Start the classic Path of Building instead of POBT's build editor. */
  legacy?: boolean;
  /** Download from GitHub through the gh-proxy.org mirror. */
  github_proxy?: boolean;
  proxy?: "Auto" | "Off" | "Manual";
  proxy_address?: string;
  /** Serve AI agents over MCP (ext/pobt-native/src/mcp.rs): on unless false. */
  mcp?: boolean | null;
}

const settings = signal<AppSettings>(JSON.parse(Pob.settings()));

/** The settings now. Reactive. */
export const appSettings = (): AppSettings => settings();

/** Changes some settings and keeps them. */
export function saveSettings(change: Partial<AppSettings>) {
  const next = { ...settings(), ...change };
  settings.set(next);
  Pob.saveSettings(JSON.stringify(next));
}

/** The game chosen, as the market and the editor name it. Reactive. */
export const appGame = (): "poe1" | "poe2" => (settings().game === "Poe2" ? "poe2" : "poe1");

export const chooseAppGame = (game: "poe1" | "poe2") => saveSettings({ game: game === "poe2" ? "Poe2" : "Poe1" });

/** The main tabs: the home (the launcher's settings), Path of Building (POBT's build editor, or the classic one), the
 * characters, the market, the price patch, the leveling (the campaign from the game's log), the Atlas tree (Path of
 * Exile 1's), and the tools POBT Pro registers (`tool:<id>`). */
export type MainTab = "home" | "pob" | "characters" | "market" | "filters" | "patch" | "leveling" | "atlas" | `tool:${string}`;

const tab = signal<MainTab>("home");

/** The main tab shown. Reactive. The Atlas tree is Path of Exile 1's: on Path of Exile 2 the home shows in its place. */
export const mainTab = (): MainTab => (tab() === "atlas" && appGame() === "poe2" ? "home" : tab());

export const openTab = (t: MainTab) => tab.set(t);

/** The POB tab's screens over the build editor: the Path of Building of each game (its install, its folder), from
 * the build list's Configure PoB; the translation check of the build open, from its header. Reactive. */
export const pobConfiguring = signal(false);
export const translationCheck = signal(false);
