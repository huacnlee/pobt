// The choice of a guide: one game at a time, and a class of it where there are many.
import type { Game } from "../lib/leagues";
import { all, keep, type Market, recall } from "./bar";

export function startIndex(market: Market) {
  const buttons = all<HTMLButtonElement>(".games button");
  const show = (game: string) => {
    for (const b of buttons) b.setAttribute("aria-pressed", String(b.dataset.of === game));
    for (const s of all<HTMLElement>(".of-game")) s.classList.toggle("on", s.dataset.of === game);
    market.game(game as Game);
  };
  const kept = recall("guides.game");
  if (kept && buttons.some((b) => b.dataset.of === kept)) show(kept);
  for (const b of buttons)
    b.addEventListener("click", () => {
      keep("guides.game", b.dataset.of!);
      show(b.dataset.of!);
    });
  for (const s of all<HTMLElement>(".of-game")) {
    const classes = all<HTMLButtonElement>(".classes button", s);
    for (const b of classes)
      b.addEventListener("click", () => {
        for (const x of classes) x.setAttribute("aria-pressed", String(x === b));
        for (const li of all<HTMLElement>(".builds > li", s)) li.hidden = !!b.dataset.class && li.dataset.class !== b.dataset.class;
      });
  }
}
