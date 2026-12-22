// The builds by how recently they were used: those POBT opened by when it last opened them, then the others by when
// the file was last written (POB's build list gives it); what a search matches, and how long ago that was, in words. Pure: run with
// `bun test src/editor/recent`.

/** A build POBT opened, and when (Unix ms); `compared` when it was last used as the build compared with (chosen in
 * the editor's Compare with) rather than opened. */
export type Opened = { path: string; at: number; compared?: boolean };

/** What a build needs to be ordered and found: POB's list entry. */
export type Listed = { path: string; name?: string; subPath: string; modified?: number; className?: string; ascendClassName?: string };

/** How many opened builds are kept. */
export const KEEP = 50;

/** The opened list with `path` opened (or `compared` with) at `at`: first, once. */
export function noteOpened(list: Opened[], path: string, at: number, compared = false): Opened[] {
  return [compared ? { path, at, compared } : { path, at }, ...list.filter((o) => o.path !== path)].slice(0, KEEP);
}

/** When a build was last used (Unix ms) and how: when POBT last opened it, else when its file was written (POB's
 * `modified`, in seconds). */
export function usedAt(e: Listed, opened: Map<string, Opened>): { usedAt: number; opened: boolean; compared: boolean } {
  const o = opened.get(e.path);
  return o ? { usedAt: o.at, opened: true, compared: !!o.compared } : { usedAt: (e.modified ?? 0) * 1000, opened: false, compared: false };
}

/** The builds: those POBT opened, the last opened first; then the others, the last written first (then by name). */
export function byRecent<T extends Listed>(builds: T[], opened: Opened[]): (T & { usedAt: number; opened: boolean; compared: boolean })[] {
  const at = new Map(opened.map((o) => [o.path, o]));
  return builds
    .map((e) => ({ ...e, ...usedAt(e, at) }))
    .sort((a, b) => Number(b.opened) - Number(a.opened) || b.usedAt - a.usedAt || (a.name ?? "").localeCompare(b.name ?? ""));
}

/** Whether a build matches a search: every word in its name, class, ascendancy or folder, ignoring case. `cls` turns
 * a class name into the language shown, so the words shown are the words found. */
export function matches(e: Listed, query: string, cls: (name: string) => string = (n) => n): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = [e.name ?? "", e.subPath, e.className ?? "", e.ascendClassName ?? "", cls(e.className ?? ""), cls(e.ascendClassName ?? "")].join(" ").toLowerCase();
  return words.every((w) => hay.includes(w));
}

export type Ago = { key: "agoJustNow" | "agoMinutes" | "agoHours" | "agoYesterday" | "agoDays" | "date"; n: number };

/** How long before `now` `at` was, as a phrase's key and its number: under a minute, minutes, hours (today), yesterday,
 * days (within a week), else the date. */
export function ago(at: number, now: number): Ago {
  if (!at) return { key: "date", n: 0 };
  const s = Math.max(0, (now - at) / 1000);
  if (s < 60) return { key: "agoJustNow", n: 0 };
  if (s < 3600) return { key: "agoMinutes", n: Math.floor(s / 60) };
  // calendar days, local: yesterday at 23:59 is yesterday at 00:01
  const days = Math.round((new Date(now).setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / 86_400_000);
  if (days <= 0) return { key: "agoHours", n: Math.max(1, Math.floor(s / 3600)) };
  if (days === 1) return { key: "agoYesterday", n: 1 };
  if (days < 7) return { key: "agoDays", n: days };
  return { key: "date", n: 0 };
}

/** A date as "2026-12-02". */
export function date(at: number): string {
  const d = new Date(at);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
