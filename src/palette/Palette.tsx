// The command palette: Ctrl+Shift+P or Ctrl+K (Command on macOS) over any screen, one search over what the sources
// registered give (registry.ts): the app's commands, the builds, and what the build open holds. Choosing an entry
// closes it and does what the entry does.
import { computed, keymap, signal, untracked } from "nsh";
import { t } from "nsh/i18n";
import { CommandPalette } from "../ui";
import { search } from "./core";
import { type PaletteEntry, paletteSources } from "./registry";

/** The keys that open the palette. */
export const PALETTE_KEYS = ["mod+shift+p", "mod+k"];

const open = signal(false);
const query = signal("");

/** Whether the palette is open; reactive. */
export const paletteOpen = () => open();

/** Opens the palette (each source fetching what it needs), empty; or closes it. */
export function openPalette(on = true) {
  if (on && !untracked(open)) {
    query.set("");
    for (const s of untracked(paletteSources)) s.load?.();
  }
  open.set(on);
}

/** The palette, over the window while open, and its keys: in the app's root, once. */
export function PaletteHost() {
  keymap.bind(Object.fromEntries(PALETTE_KEYS.map((k) => [k, () => openPalette(!untracked(open))])));
  const entries = computed<PaletteEntry[]>(() => (open() ? paletteSources().flatMap((s) => s.entries()) : []));
  const idle = computed(() => {
    const by = new Map<string, number>();
    for (const s of paletteSources()) {
      if (!s.idle) continue;
      for (const e of open() ? s.entries() : []) if (!by.has(e.group)) by.set(e.group, s.idle(e.group));
    }
    return by;
  });
  const groups = computed(() => search(entries(), query(), { idle: (g) => idle().get(g) ?? 0 }));
  const choose = (id: string) => {
    const entry = untracked(entries).find((e) => e.id === id);
    openPalette(false);
    if (entry) void Promise.resolve(entry.run()).catch((e) => console.warn(`palette: ${entry.id}: ${String((e as Error)?.message ?? e)}`));
  };
  return (
    <CommandPalette
      open={open()}
      onOpenChange={(on) => openPalette(on)}
      query={query()}
      onQuery={(q) => query.set(q)}
      groups={groups()}
      onSelect={choose}
      label={t("palette.title")}
      placeholder={t("palette.placeholder")}
      empty={query().trim() ? t("palette.noMatch") : t("palette.typeToSearch")}
      footer={t("palette.footer")}
    />
  );
}
