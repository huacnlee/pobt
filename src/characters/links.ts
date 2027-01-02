// Which character a build was made from, so it can be updated from it: by the build's file, kept on this device, and for
// an open build with no file yet, until it is saved (session.ts `saveBuild`).
import { signal, Storage } from "nsh";

/** A character: its account's realm and name (accounts.ts), and its own. */
export interface Link {
  realm: string;
  account: string;
  character: string;
}

const KEY = "characters.links";
const byPath = signal<Record<string, Link>>({});
/** Of the builds open with no file, by their id (session.ts `openBuilds`). */
const byOpen = signal<Record<number, Link>>({});

let loading: Promise<void> | undefined;

export function loadLinks(): Promise<void> {
  loading ??= Storage.getItem(KEY)
    .then((raw) => byPath.set({ ...JSON.parse(raw ?? "{}"), ...byPath() }))
    .catch(() => {});
  return loading;
}

const write = () => void loadLinks().then(() => Storage.setItem(KEY, JSON.stringify(byPath())).catch(() => {}));

/** The character of a build, by its file, else by its id among the builds open. Reactive. */
export const linkOf = (path: string | null | undefined, id?: number | null): Link | undefined => (path ? byPath()[path] : id != null ? byOpen()[id] : undefined);

/** The files made from a character. Reactive. */
export const buildsOf = (link: Link): string[] =>
  Object.entries(byPath())
    .filter(([, l]) => sameCharacter(l, link))
    .map(([path]) => path);

export const sameCharacter = (a: Link, b: Link) => a.realm === b.realm && a.character === b.character && (a.account === b.account || !a.account || !b.account);

/** Notes the character of the build at `path`, or, with no file, of open build `id`. */
export function setLink(path: string | null | undefined, id: number | null, link: Link): void {
  if (path) {
    byPath.update((all) => ({ ...all, [path]: link }));
    write();
  } else if (id !== null) byOpen.update((all) => ({ ...all, [id]: link }));
}

/** Open build `id` was saved at `path` (from `before`, when it had a file): what it was made from goes with it. */
export function linkSaved(id: number | null, before: string | null, path: string): void {
  const link = linkOf(before, id);
  if (link && before !== path) setLink(path, id, link);
}

/** The build at `from`, or every one of the folder `from` (it ends with `/`), is at `to` now, or (null) deleted. */
export function linkMoved(from: string, to: string | null): void {
  const all = Object.entries(byPath()).map(([path, link]) => [path.replaceAll("\\", "/"), path, link] as const);
  const hit = (at: string) => (from.endsWith("/") ? at.startsWith(from) : at === from);
  if (!all.some(([at]) => hit(at))) return;
  const next: Record<string, Link> = {};
  for (const [at, path, link] of all) {
    if (!hit(at)) next[path] = link;
    else if (to !== null) next[to + at.slice(from.length)] = link;
  }
  byPath.set(next);
  write();
}
