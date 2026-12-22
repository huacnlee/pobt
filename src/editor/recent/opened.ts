// The builds POBT opened, and when (kept in Storage, the last 50): what "Recent" orders by besides a file's own time.
// session.ts notes each build it opens or saves; the picker and the build list read it.
import { signal, Storage } from "nsh";
import { noteOpened, type Opened } from "./core";

const KEY = "builds.opened";

export const opened = signal<Opened[]>([]);

let loading: Promise<void> | undefined;

/** Reads the list kept, once. */
export function loadOpened(): Promise<void> {
  loading ??= Storage.getItem(KEY)
    .then((raw) => {
      // what was noted before the list was read stays first
      const kept = raw ? (JSON.parse(raw) as Opened[]) : [];
      let list = kept;
      for (const o of [...opened()].reverse()) list = noteOpened(list, o.path, o.at, o.compared);
      opened.set(list);
    })
    .catch(() => {});
  return loading;
}

/** Notes that the build at `path` was opened (or saved) now; `compared`: chosen to compare with, not opened. */
export function noteOpen(path: string, compared = false): void {
  opened.set(noteOpened(opened(), path, Date.now(), compared));
  void loadOpened().then(() => Storage.setItem(KEY, JSON.stringify(opened())).catch(() => {}));
}
