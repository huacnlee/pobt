// The choice of a guide: one game at a time, and a class of it where there are many.
import { all, keep, recall } from "./bar";

export function startIndex() {
  const buttons = all<HTMLButtonElement>(".games button");
  const show = (game: string) => {
    for (const b of buttons) b.setAttribute("aria-pressed", String(b.dataset.of === game));
    for (const s of all<HTMLElement>(".of-game")) s.classList.toggle("on", s.dataset.of === game);
  };
  // asked for by the link here (the home page's), else the last one
  const kept = new URLSearchParams(location.search).get("game") ?? recall("guides.game");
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
