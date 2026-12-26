// A name's card: what it is and does, where it is had, its name to copy and the trade site's search for it, in the realm
// and league chosen. It shows as the pointer or the focus rests on a name, and stays when the name is pressed.
import type { Card } from "../lib/guides";
import type { Game } from "../lib/leagues";
import { type TencentWords, tradeHref } from "../lib/trade";
import { all, type Market } from "./bar";
import { copy } from "./guide";

const make = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = ""): HTMLElementTagNameMap[K] => {
  const x = document.createElement(tag);
  if (cls) x.className = cls;
  if (text) x.textContent = text;
  return x;
};

/** What others show in the card: the passive tree, of a passive drawn on its canvas. */
export interface Cards {
  /** Shows `card` beside `anchor`; `pin`: until it is closed. */
  show: (anchor: HTMLElement, card: Card, pin: boolean) => void;
  /** The pointer left what `anchor` stands for: its card goes, unless the pointer comes to it in time. */
  leave: (anchor: HTMLElement) => void;
  /** Closes it, if it is `anchor`'s. */
  hide: (anchor: HTMLElement) => void;
  /** Copies the name on it, if it is `anchor`'s, and says so. */
  copy: (anchor: HTMLElement) => void;
  /** Its picture made anew. */
  picture: (anchor: HTMLElement, src: string) => void;
  of: () => HTMLElement | null;
  pinned: () => boolean;
  /** Runs `then` whenever the card of `anchor` goes. */
  left: (anchor: HTMLElement, then: () => void) => void;
}

export function startCards(market: Market): Cards {
  const { cards, tencent } = JSON.parse(document.getElementById("cards")!.textContent!) as { cards: Record<string, Card>; tencent: TencentWords };
  const game = document.body.dataset.game as Game;
  const box = document.getElementById("card")!;
  const words = box.dataset as { copy: string; copied: string; others: string; search: string; close: string; merchant: string; merchantHint: string };
  let of: HTMLElement | null = null;
  let pinned = false;
  let leaving = 0;
  const gone = new Map<HTMLElement, () => void>();

  const hide = () => {
    clearTimeout(leaving);
    if (!of) return;
    if (box.contains(document.activeElement)) of.focus({ preventScroll: true });
    const was = of;
    was.setAttribute("aria-expanded", "false");
    box.hidden = true;
    of = null;
    pinned = false;
    gone.get(was)?.();
  };

  const mods = (list: string[]) => {
    const ul = make("ul", "card-mods");
    ul.append(...list.map((m) => make("li", "", m)));
    return ul;
  };

  function fill(c: Card) {
    const head = make("div", "card-head");
    if (c.picture) {
      const img = make("img");
      img.src = c.picture;
      img.alt = "";
      head.append(img);
    }
    const names = make("div");
    const title = make("b", `name ${c.kind}`, c.title);
    names.append(title, make("small", "", c.what));
    if (c.names) title.append(copyOf(market.realm() === "tencent" ? c.names.cn : c.names.en));
    head.append(names);
    const close = make("button", "card-close", "×");
    close.type = "button";
    close.setAttribute("aria-label", words.close);
    close.addEventListener("click", hide);
    head.append(close);
    const parts: HTMLElement[] = [head, ...(c.mods?.length ? [mods(c.mods)] : []), ...c.text.map((t) => make("p", "", t)), ...c.how.map((t) => make("p", "how", t))];
    if (c.names) {
      const { en, cn, tw } = c.names;
      const own = market.realm() === "tencent" ? cn : en;
      const others = make("p", "card-names");
      others.append(make("small", "", words.others));
      for (const n of new Set([en, cn, ...(tw ? [tw] : [])])) {
        if (n === own) continue;
        const b = make("button", "", n);
        b.type = "button";
        b.title = words.copy;
        b.addEventListener("click", () => copy(b, n, words.copied));
        others.append(b);
      }
      if (others.children.length > 1) parts.push(others);
    }
    if (c.search) {
      const row = make("div", "card-does");
      row.append(trade(c.search));
      parts.push(row);
    }
    if (c.merchant) {
      const { en, cn } = c.merchant;
      const own = make("button", "card-merchant", words.merchant);
      own.type = "button";
      own.title = words.merchantHint;
      own.addEventListener("click", () => copy(own, market.realm() === "tencent" ? cn : en, words.copied));
      const row = make("p", "card-names");
      row.append(own);
      parts.push(row);
    }
    box.replaceChildren(...parts);
    box.setAttribute("aria-label", c.title);
  }
  /** Copies the name: beside it, and says so there. */
  function copyOf(name: string) {
    const b = make("button", "card-copy");
    b.type = "button";
    b.title = words.copy;
    b.setAttribute("aria-label", words.copy);
    b.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M7 7V3h10v10h-4M3 7h10v10H3z" /></svg><span role="status"></span>';
    b.addEventListener("click", () => copy(b, name, words.copied));
    return b;
  }
  const href = (search: string) => tradeHref(game, market.realm(), market.league(), search, tencent);
  function trade(search: string) {
    const a = make("a", "card-trade", words.search);
    a.href = href(search);
    a.target = "_blank";
    a.rel = "noopener nofollow";
    return a;
  }

  function show(name: HTMLElement, card?: Card) {
    clearTimeout(leaving);
    if (of === name && !card) return;
    if (of !== name) hide();
    of = name;
    of.setAttribute("aria-expanded", "true");
    fill(card ?? cards[name.dataset.ref!]!);
    box.hidden = false;
    // a phone has it at its foot (guide.css)
    if (getComputedStyle(box).getPropertyValue("--foot")) {
      box.style.left = box.style.top = "";
      return;
    }
    const at = name.getClientRects()[0]!;
    const { width, height } = box.getBoundingClientRect();
    box.style.left = `${Math.max(8, Math.min(at.left, document.documentElement.clientWidth - width - 8))}px`;
    const under = at.bottom + 6;
    box.style.top = `${under + height + 8 <= innerHeight ? under : Math.max(8, at.top - height - 6)}px`;
  }

  const nameAt = (e: Event) => (e.target as Element).closest<HTMLElement>("[data-ref]");
  for (const n of all<HTMLElement>("[data-ref]")) {
    n.tabIndex = 0;
    n.setAttribute("role", "button");
    n.setAttribute("aria-haspopup", "dialog");
    n.setAttribute("aria-expanded", "false");
    if (!n.textContent!.trim() || n.classList.contains("spot")) n.setAttribute("aria-label", cards[n.dataset.ref!]!.title);
  }
  /** Time to cross from the name to its card. */
  const leave = () => {
    clearTimeout(leaving);
    leaving = window.setTimeout(hide, 220);
  };
  let pressed = false;
  document.addEventListener("pointerdown", () => {
    pressed = true;
    setTimeout(() => (pressed = false), 400);
  });
  document.addEventListener("pointerover", (e) => {
    if (e.pointerType === "touch" || pinned) return;
    const n = nameAt(e);
    if (n) show(n);
    else if (of && box.contains(e.target as Element)) clearTimeout(leaving);
    else if (of && !(e.target as Element).closest(".live-tree canvas")) leave();
  });
  document.addEventListener("focusin", (e) => {
    const n = nameAt(e);
    if (n && !pressed && !pinned) show(n);
  });
  document.addEventListener("click", (e) => {
    const n = nameAt(e);
    if (n) {
      if (pinned && of === n) return hide();
      if (of !== n) pinned = false;
      show(n);
      pinned = true;
    } else if (!box.contains(e.target as Element) && !(e.target as Element).closest(".live-tree canvas")) hide();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") hide();
    else if ((e.key === "Enter" || e.key === " ") && nameAt(e)) {
      e.preventDefault();
      show(nameAt(e)!);
      pinned = true;
      box.querySelector<HTMLElement>(".card-does > *, button")!.focus({ preventScroll: true });
    }
  });
  addEventListener("scroll", () => pinned || hide(), { passive: true });
  for (const b of all<HTMLButtonElement>("button[data-merchant]"))
    b.addEventListener("click", () => {
      const text = JSON.parse(b.dataset.merchant!) as { en: string; cn: string };
      void copy(b, market.realm() === "tencent" ? text.cn : text.en, words.copied);
    });
  // the scales of the equipment board go straight there
  market.follow(() => {
    hide();
    for (const a of all<HTMLAnchorElement>("a[data-search]")) Object.assign(a, { href: href(cards[a.dataset.search!]!.search!), target: "_blank", rel: "noopener nofollow" });
  });
  return {
    show: (anchor, card, pin) => {
      pinned = pin;
      show(anchor, card);
    },
    leave: (anchor) => {
      if (of === anchor) leave();
    },
    hide: (anchor) => {
      if (of === anchor) hide();
    },
    copy: (anchor) => {
      if (of === anchor) box.querySelector<HTMLElement>(".card-copy")?.click();
    },
    picture: (anchor, src) => {
      const img = of === anchor && box.querySelector<HTMLImageElement>(".card-head img");
      if (img) img.src = src;
    },
    of: () => of,
    pinned: () => pinned,
    left: (anchor, then) => gone.set(anchor, then),
  };
}
