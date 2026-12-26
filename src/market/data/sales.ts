// What the account sold in the market shown, as its trade site's history tells the account itself (`Pob.tradeHistory`),
// kept on this device by realm and league: the site lists only the latest sales, so each look adds what it does not
// have yet. It is asked for when the page is opened, on Refresh, and at most every half an hour while POBT runs after
// that; nothing of it is sent anywhere.
import { signal, untracked } from "nsh";
import { Pob } from "pobt/native";
import { loadMarket } from "../../editor/market-realm";
import { CURRENCIES } from "../core/currencies";
import { mergeSales, type Rates, type Sale } from "../core/sales";
import { itemKey } from "../core/stash";
import { inUnit } from "../ui/format";
import { iconPath } from "../core/ninja";
import { fetchRows } from "./market";
import type { Game } from "./source";
import { readJson, writeJson } from "./store";

const EVERY = 30 * 60_000;

interface Kept {
  sales: Sale[];
  /** When the site last answered (ISO). */
  at: string;
}

/** Where the sales shown are of. */
export interface SalesOf {
  game: Game;
  realm: string;
  league: string;
}

const of = signal<SalesOf | null>(null);
const kept = signal<Kept | null>(null);
/** The site is being asked. */
const busy = signal(false);
/** Why the site gave none, as prices.rs says it (`needs-login`, `unsupported`, `rate-limited:<seconds>`, `network: …`;
 * `no-league`: its site lists none to ask for). */
const error = signal<string | null>(null);

export const sales = { of: () => of(), kept: () => kept(), busy: () => busy(), error: () => error() };

const fileOf = (o: SalesOf) => `sales/${o.realm}/${encodeURIComponent(o.league)}.json`;
const asked = new Map<string, number>();
/** Each load's turn: one the game or the realm changed under writes nothing on screen. */
let turn = 0;

/** Shows the sales kept of `game`'s market, then asks its site for those since (`force`: though it was asked lately). */
export async function loadSales(game: Game, force = false): Promise<void> {
  const mine = ++turn;
  const now = () => mine === turn;
  busy.set(true);
  try {
    const { realm, league } = await loadMarket(game);
    if (!now()) return;
    if (!league) {
      of.set(null);
      kept.set(null);
      error.set("no-league");
      return;
    }
    const where: SalesOf = { game, realm: realm.id, league };
    const file = fileOf(where);
    const before = await readJson<Kept>(file);
    if (!now()) return;
    if (untracked(of)?.realm !== where.realm || untracked(of)?.league !== league) error.set(null);
    of.set(where);
    kept.set(before);
    if (!force && Date.now() - (asked.get(file) ?? 0) < EVERY) return;
    const answer = JSON.parse((await Pob.tradeHistory(JSON.stringify({ realm: realm.id, league }))) || '{"error":"network: no answer"}') as { sales?: Sale[]; error?: string };
    if (answer.sales) {
      asked.set(file, Date.now());
      const listed = answer.sales.map((s) => ({ ...s, icon: iconPath(s.icon) }));
      const next = { sales: mergeSales(before?.sales ?? [], listed), at: new Date().toISOString() };
      await writeJson(file, next);
      if (now()) kept.set(next);
    }
    if (now()) error.set(answer.error ?? null);
  } catch (e) {
    if (now()) error.set(`network: ${(e as Error)?.message ?? e}`);
  } finally {
    if (now()) busy.set(false);
  }
}

/** What one of each currency a listing is priced in is worth now, by its trade id, in the market's base unit. */
export async function currencyRates(): Promise<Rates> {
  const { rows } = await fetchRows("currency");
  const worth = new Map(rows.map((r) => [itemKey(r.name), r.chaos]));
  const rates = new Map<string, number>([[inUnit("base"), 1]]);
  for (const [id, c] of Object.entries(CURRENCIES)) {
    const chaos = worth.get(itemKey(c.name));
    if (chaos && !rates.has(id)) rates.set(id, chaos);
  }
  return rates;
}
