// Where the app is: a section of the market's tabs, and the pages opened from it (an opportunity, an item). Each
// section has a stack of its own: a tab shows its section at once, as it was left (no motion between sections; a
// page opened in a section changes as the platform's pages do: at once on desktop).
import { signal } from "nsh";
import { createNavStack, type NavStackState } from "nsh/base";
import { type IconName } from "../ui";

export type Section = "opportunities" | "market" | "pricecheck" | "watchlist" | "stash" | "ledger" | "sales" | "settings";

export type Route =
  | { page: Section }
  | { page: "opportunity"; id: string }
  | { page: "item"; id: string; name: string };

export const SECTIONS: { value: Section; label: string; icon: IconName }[] = [
  { value: "market", label: "nav.market", icon: "chart-candlestick" },
  { value: "opportunities", label: "nav.opportunities", icon: "sparkles" },
  { value: "pricecheck", label: "nav.pricecheck", icon: "search" },
  { value: "watchlist", label: "nav.watchlist", icon: "star" },
  { value: "stash", label: "nav.stash", icon: "clipboard" },
  { value: "ledger", label: "nav.ledger", icon: "wallet" },
  { value: "sales", label: "nav.sales", icon: "shopping-cart" },
  { value: "settings", label: "nav.settings", icon: "settings" },
];

/** Each section's stack, its own page at the bottom. */
export const stacks = Object.fromEntries(SECTIONS.map((s) => [s.value, createNavStack<Route>([{ page: s.value }])])) as Record<Section, NavStackState<Route>>;

const current = signal<Section>("market");
/** The sections shown once, whose pages stay (with their state) while another shows. */
export const visited = signal<ReadonlySet<Section>>(new Set<Section>(["market"]));

export function section(): Section {
  return current();
}

/** The stack of the section shown: where a page opens and goes back from. */
export const stack = {
  routes: () => stacks[current()].routes(),
  push: (route: Route) => stacks[current()].push(route),
  pop: (count?: number) => stacks[current()].pop(count),
};

/** Shows section `to` at its own page (a page opened in it closes). */
export function go(to: Section) {
  if (stacks[to].routes().length > 1) stacks[to].popToRoot();
  if (!visited().has(to)) visited.set(new Set([...visited(), to]));
  current.set(to);
}

export function openItem(id: string, name: string) {
  stack.push({ page: "item", id, name });
}

export function openOpportunity(id: string) {
  stack.push({ page: "opportunity", id });
}
