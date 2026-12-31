// Saving the open build from anywhere (the header's button, Ctrl+S, the palette, before quitting): what is typed and
// still waiting on its timer goes to Path of Building first, so what is saved is what is on the screen.
import { signal } from "nsh";
import { nsmetry } from "../analytics";
import { beforeSwitch, build, saveBuild, service } from "./session";

const writes = new Set<() => Promise<void> | void>();

/** Registers a write waiting to reach POB (`flush` sends it now), sent before another build shows, before a save and
 * before quitting; until the returned function is called. */
export function beforeLeaving(flush: () => Promise<void> | void): () => void {
  const unregister = beforeSwitch(flush);
  writes.add(flush);
  return () => {
    unregister();
    writes.delete(flush);
  };
}

/** Sends every write waiting. */
export async function flushWrites() {
  for (const flush of [...writes]) await flush();
}

/** Save As's dialog, open (the header's button, the palette). */
export const savingAs = signal(false);
/** How the last save stands, for the Save button. */
export const saveState = signal<"" | "saving" | "saved">("");

/** Saves the open build to its file; one never saved asks for a name first. */
export async function saveNow(): Promise<void> {
  if (!build.open() || saveState() === "saving") return;
  if (!build.sidebar()?.summary.path) return savingAs.set(true);
  saveState.set("saving");
  try {
    await flushWrites();
    await saveBuild();
    nsmetry.track("build_save", { game: service.game() ?? "" });
    saveState.set("saved");
    setTimeout(() => saveState() === "saved" && saveState.set(""), 1500);
  } catch (e) {
    saveState.set("");
    build.error.set(String((e as Error).message ?? e));
  }
}
