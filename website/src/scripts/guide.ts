// What a guide's page does beyond reading: the variant kept, the reader's ticks and the one thing to do next, the trade
// site and league its links open, the copies, and what a name is beside the pointer. All of it stays in the browser
// (localStorage).
import type { Game, RealmId } from "../lib/leagues";
import { type TencentWords, tradeHref } from "../lib/trade";

const $ = <T extends Element>(selector: string) => [...document.querySelectorAll<T>(selector)];
const read = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const write = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {}
};

export function startGuide() {
  const { guide, game, realm: usual } = document.body.dataset as { guide: string; game: Game; realm: RealmId };
  const own = `guide.${guide}`;

  // ---- the variant: the address's (?v=rich), else the one last read
  const radios = $<HTMLInputElement>('input[name="variant"]');
  const asked = new URLSearchParams(location.search).get("v") ?? read(`${own}.variant`);
  for (const r of radios) {
    if (r.value === asked) r.checked = true;
    r.addEventListener("change", () => {
      write(`${own}.variant`, r.value);
      next();
    });
  }
  const variant = () => radios.find((r) => r.checked)?.value ?? "start";

  // ---- the ticks, and what is next
  const ticked = new Set<string>(JSON.parse(read(`${own}.done`) ?? "[]") as string[]);
  const boxes = $<HTMLInputElement>("input[data-step], input[data-ready]");
  const key = (box: HTMLInputElement) => box.dataset.step ?? `ready:${box.dataset.ready}`;
  const bar = document.getElementById("next")!;
  const text = document.getElementById("next-text")!;
  function next() {
    const box = boxes.find((x) => x.dataset.step && !x.checked && [undefined, variant()].includes(x.closest<HTMLElement>("[data-only]")?.dataset.only));
    if (!box) {
      text.textContent = bar.dataset.done!;
      return;
    }
    const stage = box.closest<HTMLElement>("section.stage")!;
    const link = document.createElement("a");
    link.href = `#${stage.id}`;
    link.textContent = stage.querySelector("h2")!.firstChild!.textContent!.trim();
    const label = document.createElement("span");
    label.innerHTML = box.nextElementSibling!.innerHTML;
    text.replaceChildren(link, " ", label);
  }
  for (const box of boxes) {
    box.checked = ticked.has(key(box));
    box.addEventListener("change", () => {
      if (box.checked) ticked.add(key(box));
      else ticked.delete(key(box));
      write(`${own}.done`, JSON.stringify([...ticked]));
      next();
    });
  }
  next();

  // ---- the trade site and the league
  const data = JSON.parse(document.getElementById("trade-data")!.textContent!) as { tencent: TencentWords; leagues: Record<RealmId, string> };
  const realm = document.getElementById("realm") as HTMLSelectElement;
  const league = document.getElementById("league") as HTMLInputElement;
  // a league written by the reader holds until the site's own changes (a new league)
  const leagueOf = (r: RealmId) => {
    const [mine, over] = JSON.parse(read(`guides.${game}.${r}`) ?? "[]") as string[];
    return mine && over === data.leagues[r] ? mine : data.leagues[r];
  };
  const links = () => {
    for (const a of $<HTMLAnchorElement>("a.trade")) a.href = tradeHref(game, realm.value as RealmId, league.value.trim() || data.leagues[realm.value as RealmId], a.dataset.q!, data.tencent);
  };
  const kept = read("guides.realm") as RealmId | null;
  realm.value = kept && kept in data.leagues ? kept : usual;
  league.value = leagueOf(realm.value as RealmId);
  links();
  realm.addEventListener("change", () => {
    write("guides.realm", realm.value);
    league.value = leagueOf(realm.value as RealmId);
    links();
  });
  league.addEventListener("change", () => {
    const r = realm.value as RealmId;
    write(`guides.${game}.${r}`, JSON.stringify([league.value.trim(), data.leagues[r]]));
    links();
  });

  // ---- the copies
  for (const button of $<HTMLButtonElement>("[data-copy-text]")) {
    button.addEventListener("click", async () => {
      const label = button.querySelector("span")!;
      const before = label.textContent;
      await navigator.clipboard.writeText(button.dataset.copyText!);
      label.textContent = button.dataset.copied!;
      setTimeout(() => (label.textContent = before), 1600);
    });
  }

  // ---- what a name is: its entry at the page's end, beside the pointer; a touch shows it first, a second one goes there
  const tip = document.getElementById("tip")!;
  let shown: Element | null = null;
  const hide = () => {
    tip.hidden = true;
    shown = null;
  };
  const show = (a: HTMLAnchorElement) => {
    const entry = document.getElementById(a.hash.slice(1));
    if (!entry || a.closest("#reference, #tip")) return;
    shown = a;
    tip.replaceChildren(...[...entry.children].map((x) => x.cloneNode(true)));
    tip.hidden = false;
    const at = a.getClientRects()[0]!;
    const box = tip.getBoundingClientRect();
    tip.style.left = `${Math.max(8, Math.min(at.left, innerWidth - box.width - 8))}px`;
    tip.style.top = `${at.bottom + box.height + 10 > innerHeight ? Math.max(8, at.top - box.height - 8) : at.bottom + 8}px`;
  };
  const nameAt = (e: Event) => (e.target as Element).closest<HTMLAnchorElement>("a.n, a.socket");
  let touch = false;
  document.addEventListener("pointerdown", (e) => {
    touch = e.pointerType === "touch";
  });
  document.addEventListener("pointerover", (e) => {
    if (e.pointerType === "touch") return;
    const a = nameAt(e);
    if (a) show(a);
    else if (shown && !(e.target as Element).closest("#tip")) hide();
  });
  document.addEventListener("focusin", (e) => {
    const a = nameAt(e);
    if (a && !touch) show(a);
  });
  document.addEventListener("focusout", hide);
  document.addEventListener("click", (e) => {
    const a = nameAt(e);
    if (!a || a.closest("#reference")) {
      if (!(e.target as Element).closest("#tip")) hide();
      return;
    }
    if (touch && shown !== a) {
      e.preventDefault();
      show(a);
    } else hide();
  });
  document.addEventListener("keydown", (e) => e.key === "Escape" && hide());
  addEventListener("scroll", hide, { passive: true });

  // ---- the contents: closed on a narrow page, and the part being read lit
  const toc = document.querySelector<HTMLDetailsElement>(".toc")!;
  if (matchMedia("(max-width: 960px)").matches) toc.open = false;
  const items = new Map($<HTMLAnchorElement>(".toc a").map((a) => [a.hash.slice(1), a]));
  const seen = new IntersectionObserver(
    (all) => {
      for (const e of all) if (e.isIntersecting) for (const [id, a] of items) a.toggleAttribute("aria-current", id === e.target.id);
    },
    { rootMargin: "-20% 0px -70% 0px" },
  );
  for (const id of items.keys()) seen.observe(document.getElementById(id)!);
}
