// What the command palette searches, registered by each part of the app where it lives: the main tabs and the app's
// choices (Launcher.tsx), the build editor's commands, the builds and what the build open holds (src/editor/palette.ts),
// and POBT Pro's pages (registered through src/pro/registry.ts). No part knows the others'.
import { signal } from "nsh";
import type { Searchable } from "./core";

/** An entry of the palette: what the search reads (core.ts), what choosing it does, and the keys that do the same
 * (as `keymap` writes them: "mod+s"), shown on its row. */
export type PaletteEntry = Searchable & { run: () => void | Promise<unknown>; shortcut?: string };

/**
 * A source of entries: `entries` (reactive) gives them now; `load`, called as the palette opens, fetches what they
 * are made of (the build's passives, its items), for `entries` to give once it arrives. `idle`: how many of a group's
 * entries show before anything is typed (none unless given). `order`: its groups' place among the others' when as good
 * (lower first).
 */
export type PaletteSource = {
  id: string;
  order: number;
  entries: () => PaletteEntry[];
  load?: () => void;
  idle?: (group: string) => number;
};

const sources = signal<PaletteSource[]>([]);

/** Adds a source to the palette, or replaces the one of the same id; returns what takes it away. */
export function registerPaletteSource(source: PaletteSource): () => void {
  sources.update((all) => [...all.filter((s) => s.id !== source.id), source].sort((a, b) => a.order - b.order));
  return () => sources.update((all) => all.filter((s) => s !== source));
}

/** The sources registered, in their order; reactive. */
export const paletteSources = (): PaletteSource[] => sources();
