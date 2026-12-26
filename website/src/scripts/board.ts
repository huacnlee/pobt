// The equipment board's weapon sets: one shown at a time.
import { all } from "./bar";

export function startBoards() {
  for (const board of all<HTMLElement>(".board-of")) {
    const sets = all<HTMLButtonElement>(".sets button", board);
    for (const b of sets)
      b.addEventListener("click", () => {
        for (const x of sets) x.setAttribute("aria-pressed", String(x === b));
        for (const x of all<HTMLElement>(".board", board)) x.hidden = x.dataset.set !== b.dataset.set;
      });
  }
}
