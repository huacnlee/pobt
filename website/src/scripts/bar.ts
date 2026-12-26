// The bar of a guide's page: the variant shown, and the realm everything on the page follows. Kept in the browser
// (localStorage) for all of the guides.
import type { RealmId } from "../lib/leagues";

export const all = <T extends Element>(selector: string, of: ParentNode = document) => [...of.querySelectorAll<T>(selector)];
export const recall = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
export const keep = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {}
};

/** What sticks to the page's top, in pixels. */
export const stuck = () => all<HTMLElement>(".bar, .chapters").reduce((n, x) => n + (getComputedStyle(x).position === "sticky" ? x.offsetHeight : 0), 0);

/** Runs `change` with what is being read staying where it is on the screen. */
export function still(change: () => void) {
  const top = stuck();
  const at = all<HTMLElement>("main h1, main h3, main li, main p, main .view").find((x) => x.offsetParent && x.getBoundingClientRect().top >= top);
  const before = at?.getBoundingClientRect().top;
  change();
  if (at?.offsetParent) scrollBy({ top: at.getBoundingClientRect().top - before!, behavior: "instant" });
}

export interface Market {
  realm: () => RealmId;
  /** The realm's league now. */
  league: () => string;
  /** Runs `then` now and whenever the realm is another. */
  follow: (then: () => void) => void;
}

export function startBar(): Market {
  const radios = all<HTMLInputElement>('input[name="variant"]');
  const asked = new URLSearchParams(location.search).get("v") ?? recall("guides.variant");
  let shown = asked === "rich" ? "rich" : "start";
  for (const r of radios) {
    r.checked = r.value === shown;
    r.addEventListener("change", () => {
      // back to how it was for a moment, to see where the reader was
      const next = r.value;
      for (const x of radios) x.checked = x.value === shown;
      still(() => {
        for (const x of radios) x.checked = x.value === next;
      });
      shown = next;
      keep("guides.variant", next);
    });
  }

  const leagues = JSON.parse(document.getElementById("leagues")!.textContent!) as Record<RealmId, string>;
  const realm = document.getElementById("realm") as HTMLSelectElement;
  const kept = recall("guides.realm");
  if (kept && kept in leagues) realm.value = kept;
  const market: Market = {
    realm: () => realm.value as RealmId,
    league: () => leagues[market.realm()],
    follow: (then) => {
      followers.push(then);
      then();
    },
  };
  const followers: (() => void)[] = [];
  realm.addEventListener("change", () => {
    keep("guides.realm", realm.value);
    for (const f of followers) f();
  });
  market.follow(() => {
    for (const x of all("[data-league]")) x.textContent = market.league();
  });
  // the page in the other language is for the same realm, whose own would be another
  for (const a of all("a[data-language]")) a.addEventListener("click", () => keep("guides.realm", realm.value));
  return market;
}
