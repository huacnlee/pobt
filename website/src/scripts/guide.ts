// A guide's page: one chapter at a time, in the same place, and the copies of the whole build.
import { all, keep, recall, stuck } from "./bar";

/** Copies `text` and says so on the button for a moment. */
export async function copy(button: HTMLElement, text: string, said: string) {
  const label = button.querySelector("span") ?? button;
  await navigator.clipboard.writeText(text);
  const before = (label.dataset.was ??= label.textContent!);
  label.textContent = said;
  setTimeout(() => (label.textContent = before), 1600);
}

export function startGuide() {
  const links = all<HTMLAnchorElement>(".chapters a");
  const chapters = new Map(all<HTMLElement>(".chapter").map((c) => [c.id, c]));
  const key = `guide.${document.body.dataset.guide}.chapter`;
  const nav = document.getElementById("chapters")!;
  const show = (id: string) => {
    for (const [k, c] of chapters) c.classList.toggle("on", k === id);
    for (const a of links) {
      const on = a.hash === `#${id}`;
      if (on) a.setAttribute("aria-current", "true");
      else a.removeAttribute("aria-current");
      // the row of chapters is wider than a phone
      if (on) a.parentElement!.scrollTo({ left: a.offsetLeft - a.parentElement!.clientWidth / 2 + a.offsetWidth / 2, behavior: "instant" });
    }
  };
  /** To the chapter's start, unless that is on the screen as it is. */
  const toStart = (id: string) => {
    const top = chapters.get(id)!.getBoundingClientRect().top - stuck();
    if (top < 0) scrollBy({ top, behavior: "instant" });
  };
  const asked = location.hash.slice(1);
  const kept = recall(key);
  if (chapters.has(asked)) {
    show(asked);
    toStart(asked);
  } else if (kept && chapters.has(kept)) show(kept);
  document.addEventListener("click", (e) => {
    const a = (e.target as Element).closest<HTMLAnchorElement>('a[href^="#"]');
    const id = a?.hash.slice(1);
    if (!a || !id || !chapters.has(id)) return;
    e.preventDefault();
    history.replaceState(null, "", `#${id}`);
    keep(key, id);
    show(id);
    toStart(id);
    if (!nav.contains(a)) links.find((x) => x.hash === a.hash)!.focus({ preventScroll: true });
  });

  for (const button of all<HTMLButtonElement>("[data-copy-text]")) button.addEventListener("click", () => copy(button, button.dataset.copyText!, button.dataset.copied!));
}
