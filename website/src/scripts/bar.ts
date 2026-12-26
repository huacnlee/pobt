// The bar of the guides' pages: the variant shown, and the realm and league everything on the page follows. Kept in the
// browser (localStorage) for all of the guides, a league for each game and realm.
import type { Game, LEAGUES, RealmId } from "../lib/leagues";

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
  league: () => string;
  /** Runs `then` now and whenever the realm or the league is another. */
  follow: (then: () => void) => void;
  /** The page shows another game now. */
  game: (game: Game) => void;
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

  const leagues = JSON.parse(document.getElementById("leagues")!.textContent!) as typeof LEAGUES;
  const realm = document.getElementById("realm") as HTMLSelectElement;
  const league = document.getElementById("league") as HTMLSelectElement;
  let game = document.body.dataset.game as Game;
  const kept = recall("guides.realm");
  if (kept && kept in leagues) realm.value = kept;
  const key = () => `guides.league.${game}.${realm.value}`;
  const fill = () => {
    const list = leagues[realm.value as RealmId][game];
    league.replaceChildren(...list.map((l) => new Option(l)));
    // one that is over is not in the list any more: the current one
    const mine = recall(key());
    if (mine && list.includes(mine)) league.value = mine;
  };
  fill();
  const followers: (() => void)[] = [];
  const changed = () => followers.forEach((f) => f());
  realm.addEventListener("change", () => {
    keep("guides.realm", realm.value);
    fill();
    changed();
  });
  league.addEventListener("change", () => {
    keep(key(), league.value);
    changed();
  });
  return {
    realm: () => realm.value as RealmId,
    league: () => league.value,
    follow: (then) => {
      followers.push(then);
      then();
    },
    game: (g) => {
      game = g;
      fill();
    },
  };
}
