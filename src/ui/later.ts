// Work an effect starts, run after the effect's run: an effect that notices a change (the game chosen, the page shown)
// and starts what follows from it (a load, a calculation) leaves the writes that work makes to after the run, so the
// signal graph is never written to from inside one (NSH reports that, and runs the graph again).

/** Runs `fn` after the current run (a microtask). */
export function later(fn: () => unknown): void {
  queueMicrotask(() => void fn());
}
