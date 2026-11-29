// The tree's benchmark (scripts/bench-tree.sh): POBT_BENCH=tree-new drags the tree round a circle for the first half
// of POBT_BENCH_SECONDS (default 10) and zooms it a step at a time for the second, while nsh::fps times the frames.
import { Pob } from "pobt/native";

/** How long the run takes, in seconds. */
export const benchSeconds = (): number => Number(Pob.devEnv("POBT_BENCH_SECONDS")) || 10;

/** The circle the drag goes round: its radius in points, and the seconds a lap takes. */
export const DRAG_RADIUS = 300;
export const DRAG_LAP = 2;
/** The zoom's step: one wheel notch every 80 ms, between zoom levels 0 and 12. */
export const WHEEL_MS = 80;
export const MAX_LEVEL = 12;

/** The seconds the run animates before `BENCH START`: nsh::fps logs the second before each line, so the first line after
 * the start covers a second that began before it; with this lead-in that second is animated too, not the idle view's
 * frames before the run. */
export const LEAD_SECONDS = 1;

/** Calls `step(seconds since the start)` on every animation frame, from `-LEAD_SECONDS` to `benchSeconds()`, with
 * the log lines `BENCH START <name>` (at 0) and `BENCH END <name>` the script cuts the fps lines by; then `done()`. */
export function runTreeBench(name: string, step: (t: number) => void, done: () => void): void {
  const total = benchSeconds();
  let begin = -1;
  let started = false;
  const frame = (now: number) => {
    if (begin < 0) begin = now;
    const t = (now - begin) / 1000 - LEAD_SECONDS;
    if (t >= 0 && !started) {
      started = true;
      console.log(`BENCH START ${name}`);
    }
    if (t >= total) {
      console.log(`BENCH END ${name}`);
      done();
      return;
    }
    step(t);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
