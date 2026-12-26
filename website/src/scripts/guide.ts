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
  const elsewhere = all<HTMLAnchorElement>("a[data-chapters]:not([aria-current])");
  const languages = all<HTMLAnchorElement>("a[data-language]");
  const show = (id: string) => {
    // another guide opens at the same chapter, or at its first; the other language's page at this one
    for (const a of elsewhere) {
      const its = a.dataset.chapters!.split(" ");
      a.hash = its.includes(id) ? id : its[0]!;
    }
    for (const a of languages) a.hash = id;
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
  const current = () => links.findIndex((a) => a.hasAttribute("aria-current"));
  const steps = all<HTMLButtonElement>("[data-step]");
  const go = (id: string, place: "kept" | "start") => {
    // the part being read: the same part of the other chapter comes in its place
    const from = [...chapters.values()].find((c) => c.classList.contains("on"));
    const parts = from ? all<HTMLElement>(":scope > section", from) : [];
    const read = parts.filter((p) => p.getBoundingClientRect().top <= stuck() + 80).at(-1);
    const top = read?.getBoundingClientRect().top;
    history.replaceState(null, "", `#${id}`);
    keep(key, id);
    show(id);
    for (const b of steps) b.disabled = !links[current() + Number(b.dataset.step)];
    const to = read && place === "kept" ? chapters.get(id)!.querySelector(`:scope > .${read.classList[0]}`) : null;
    if (to) scrollBy({ top: to.getBoundingClientRect().top - Math.min(stuck() + 12, Math.max(top!, stuck() + 12)), behavior: "instant" });
    else if (place === "start") toStart(id);
  };
  const asked = location.hash.slice(1);
  const kept = recall(key);
  if (chapters.has(asked)) go(asked, "start");
  else show(kept && chapters.has(kept) ? kept : links[0]!.hash.slice(1));
  for (const b of steps) {
    b.disabled = !links[current() + Number(b.dataset.step)];
    b.addEventListener("click", () => go(links[current() + Number(b.dataset.step)]!.hash.slice(1), "kept"));
  }
  document.addEventListener("click", (e) => {
    const a = (e.target as Element).closest<HTMLAnchorElement>('a[href^="#"]');
    const id = a?.hash.slice(1);
    if (!a || !id || !chapters.has(id)) return;
    e.preventDefault();
    go(id, nav.contains(a) ? "kept" : "start");
    if (!nav.contains(a)) links[current()]!.focus({ preventScroll: true });
  });

  for (const button of all<HTMLButtonElement>("[data-copy-text]")) button.addEventListener("click", () => copy(button, button.dataset.copyText!, button.dataset.copied!));
}
