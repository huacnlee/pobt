// A place in the build open that a page shows when asked (the command palette's passives, items, skills, options and
// calculations): the page is chosen, and the page brings the place into view once it is made and has read the build.
import { effect, signal, untracked } from "nsh";

export type EditorTarget =
  /** A passive, centred on the tree. */
  | { page: "tree"; node: number }
  /** An item: in the slot it is equipped in, else in the list of every item. */
  | { page: "items"; slot?: string; item?: number }
  /** A socket group, 1-based. */
  | { page: "skills"; group: number }
  /** An option of the configuration, by its `var`, found by its English label. */
  | { page: "config"; var: string; label: string; shown: boolean }
  /** A row of the calculations, found by its English label; its breakdown (`key`, a cell's) opened beside them. */
  | { page: "calcs"; label: string; key?: string };

type Pending = EditorTarget & { done?: boolean };

const target = signal<Pending | null>(null);

/** Asks the page of `t` to show it. */
export const showTarget = (t: EditorTarget) => target.set({ ...t });

/** Runs `show` on each target of `page` asked for, once each: in the page's component. `ready` (reactive) holds it
 * back until the page can show it (it has read the build). */
export function onTarget<P extends EditorTarget["page"]>(page: P, show: (t: Extract<EditorTarget, { page: P }>) => void, ready: () => boolean = () => true) {
  effect(() => {
    const t = target();
    if (!t || t.done || t.page !== page || !ready()) return;
    t.done = true;
    untracked(() => show(t as Extract<EditorTarget, { page: P }>));
  });
}
