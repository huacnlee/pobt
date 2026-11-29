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

/** Calls `step(seconds since the start)` on every animation frame for `benchSeconds()`, between the log lines
 * `BENCH START <name>` and `BENCH END <name>` the script cuts the fps lines by; then `done()`. */
export function runTreeBench(name: string, step: (t: number) => void, done: () => void): void {
  const total = benchSeconds();
  console.log(`BENCH START ${name}`);
  let begin = -1;
  const frame = (now: number) => {
    if (begin < 0) begin = now;
    const t = (now - begin) / 1000;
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
