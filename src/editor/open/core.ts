// The builds open in the editor: Path of Building holds one, the others are kept as they were (their XML, with every
// unsaved change: service.lua `closed`) and opened again in its place when switched to. Pure: run with
// `bun test src/editor/open`.

/** Who a build is, as service.lua `summary` says (the part kept here). */
export type Who = {
  name: string;
  path: string | null;
  className: string;
  ascendClassName: string;
  level: number;
  unsaved: boolean;
};

/** A build closed by opening another (service.lua `closed`). */
export type Kept = { xml: string; summary: Who };

/** An open build: `xml` is null for the one POB holds, else the build as it was closed; `version` counts the times it
 * was kept, so what was read of it knows when it changed. */
export type OpenBuild = { id: number; summary: Who; xml: string | null; version: number };

export type OpenState = { list: OpenBuild[]; active: number | null; next: number };

export const EMPTY: OpenState = { list: [], active: null, next: 1 };

const who = (s: Who): Who => ({
  name: s.name,
  path: s.path,
  className: s.className,
  ascendClassName: s.ascendClassName,
  level: s.level,
  unsaved: s.unsaved,
});

/** The open build of file `path`. */
export function byPath(s: OpenState, path: string): OpenBuild | undefined {
  return s.list.find((b) => b.summary.path === path);
}

/** After POB opened `now` (null: none, as when it refused the build), having closed `closed` (oldest first): the first
 * closed is the build that was active, the others were opened and closed in between (by an AI agent) and stay open too.
 * `target`: the open build POB opened again (a switch); otherwise the one of the same file, or a new one. */
export function settle(s: OpenState, closed: Kept[], now: Who | null, target?: number): OpenState {
  let { list, next } = s;
  list = list.slice();
  const keep = (k: Kept, id: number | null) => {
    const i = id === null ? -1 : list.findIndex((b) => b.id === id);
    if (i >= 0) list[i] = { ...list[i]!, summary: who(k.summary), xml: k.xml, version: list[i]!.version + 1 };
    else list.push({ id: next++, summary: who(k.summary), xml: k.xml, version: 1 });
  };
  closed.forEach((k, i) => keep(k, i === 0 ? s.active : null));
  if (!now) return { list, active: null, next };
  let i = target !== undefined ? list.findIndex((b) => b.id === target) : -1;
  if (i < 0 && now.path) i = list.findIndex((b) => b.summary.path === now.path);
  // nothing closed: still the build that was active (changed, not replaced)
  if (i < 0 && !closed.length && s.active !== null) i = list.findIndex((b) => b.id === s.active);
  if (i < 0) {
    list.push({ id: next++, summary: who(now), xml: null, version: 1 });
    i = list.length - 1;
  } else list[i] = { ...list[i]!, summary: who(now), xml: null, version: list[i]!.version + 1 };
  // two open builds of one file: the one just opened is it
  const active = list[i]!;
  if (now.path) list = list.filter((b) => b === active || b.summary.path !== now.path);
  return { list, active: active.id, next };
}

/** The active build as POB has it now (its name, level, unsaved mark change as it is edited). */
export function refresh(s: OpenState, now: Who): OpenState {
  if (s.active === null) return s;
  const list = s.list.map((b) => (b.id === s.active && !same(b.summary, now) ? { ...b, summary: who(now) } : b));
  return list.some((b, i) => b !== s.list[i]) ? { ...s, list } : s;
}

const same = (a: Who, b: Who) =>
  a.name === b.name && a.path === b.path && a.className === b.className && a.ascendClassName === b.ascendClassName && a.level === b.level && a.unsaved === b.unsaved;

/** Without open build `id`. */
export function close(s: OpenState, id: number): OpenState {
  return { ...s, list: s.list.filter((b) => b.id !== id), active: s.active === id ? null : s.active };
}

/** The open build shown after closing the active `id`: the next one, else the one before. */
export function neighbour(s: OpenState, id: number): OpenBuild | undefined {
  const i = s.list.findIndex((b) => b.id === id);
  return i < 0 ? undefined : (s.list[i + 1] ?? s.list[i - 1]);
}

/** The open builds kept (not the active: POB's file is its own) after files moved: `from` (a build file, or a folder
 * ending in "/") is now `to`; `to` null: deleted, so a build of it has no file any more (and must be saved anew). */
export function moved(s: OpenState, from: string, to: string | null): OpenState {
  const folder = from.endsWith("/");
  const list = s.list.map((b) => {
    const path = b.summary.path;
    if (b.id === s.active || !path || !(folder ? path.startsWith(from) : path === from)) return b;
    if (to === null) return { ...b, summary: { ...b.summary, path: null, unsaved: true } };
    const now = folder ? to + path.slice(from.length) : to;
    const name = folder ? b.summary.name : (now.split(/[\\/]/).pop() ?? now).replace(/\.xml$/i, "");
    return { ...b, summary: { ...b.summary, path: now, name } };
  });
  return { ...s, list };
}
