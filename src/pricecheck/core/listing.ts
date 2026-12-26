// What the trade site answered for an item checked, as Awakened PoE Trade shows it (MIT): a search's listings one row
// each, cheapest first as the site gave them, a seller's listings at one price on one row with how many there are;
// the bulk exchange's offers by the currency they ask, cheapest for one first, each with how many the seller has and
// how many times its bulk can be bought; how long ago each was listed; what the player's stack is worth at the
// cheapest offer. No NSH in it.

/** A listing of the site, as `Pob.tradeSearch` gives it. */
export interface Listing {
  amount: number;
  currency: string;
  /** When it was listed (ISO). */
  indexed: string;
  seller: string;
  itemLevel?: number;
  quality?: number;
  /** Its item's mods, as the site words them. */
  mods?: string[];
}

/** A row of a search's results: a listing, and how many times its seller lists it at its price. */
export interface ListingRow extends Listing {
  times: number;
}

/** The rows of `listings`: one for each, but a seller's at the same price as one of theirs before on that row. */
export function listingRows(listings: Listing[]): ListingRow[] {
  const out: ListingRow[] = [];
  for (const l of listings) {
    const same = l.seller ? out.find((r) => r.seller === l.seller && r.amount === l.amount && r.currency === l.currency) : undefined;
    if (same) same.times++;
    else out.push({ ...l, times: 1 });
  }
  return out;
}

/** How long ago something was listed: under a minute, or in whole minutes, hours or days. */
export interface Age {
  unit: "now" | "minutes" | "hours" | "days";
  n: number;
}

/** How long before `now` (ms) the time `indexed` (ISO) is; null for one the site did not give. */
export function ageOf(indexed: string, now: number): Age | null {
  const at = Date.parse(indexed);
  if (!indexed || Number.isNaN(at)) return null;
  const s = Math.max(0, (now - at) / 1000);
  if (s < 60) return { unit: "now", n: 0 };
  if (s < 3600) return { unit: "minutes", n: Math.floor(s / 60) };
  if (s < 86400) return { unit: "hours", n: Math.floor(s / 3600) };
  return { unit: "days", n: Math.floor(s / 86400) };
}

/** An offer of the bulk exchange, as `Pob.tradeBulk` gives it: `pay` of `have` for `get` of what is priced. */
export interface Offer {
  have: string;
  pay: number;
  get: number;
  stock: number;
  seller: string;
  indexed: string;
}

/** A row of the exchange's results: an offer, what one costs by it, and how many times its bulk can be bought. */
export interface OfferRow extends Offer {
  each: number;
  fulfill: number;
}

/** The currencies the offers ask, each with how many offers ask it, the most asked first. */
export function offerSides(offers: Offer[]): { have: string; count: number }[] {
  const out: { have: string; count: number }[] = [];
  for (const o of offers) {
    const side = out.find((s) => s.have === o.have);
    if (side) side.count++;
    else out.push({ have: o.have, count: 1 });
  }
  return out.sort((a, b) => b.count - a.count);
}

/** The offers asking `have`, cheapest for one first. */
export function offerRows(offers: Offer[], have: string): OfferRow[] {
  return offers
    .filter((o) => o.have === have && o.pay > 0 && o.get > 0)
    .map((o) => ({ ...o, each: o.pay / o.get, fulfill: Math.floor(o.stock / o.get) }))
    .sort((a, b) => a.each - b.each);
}

/** A count of an item and what it costs. */
export interface Worth {
  amount: number;
  total: number;
}

/** What `have` of an item are worth at `each` a piece, and a full stack of `stackMax` (none when the item does not
 * stack). */
export function stackValue(each: number, have: number, stackMax?: number): { have: Worth; stack: Worth | null } {
  return {
    have: { amount: have, total: have * each },
    stack: stackMax && stackMax > 1 ? { amount: stackMax, total: stackMax * each } : null,
  };
}

/** The cheapest price of an answer: its first listing's, or the cheapest offer of the currency most offers ask. */
export function cheapest(listings: Listing[], offers: Offer[]): { amount: number; currency: string } | null {
  if (listings.length) return { amount: listings[0].amount, currency: listings[0].currency };
  const side = offerSides(offers)[0];
  if (!side) return null;
  const row = offerRows(offers, side.have)[0];
  return row ? { amount: row.each, currency: row.have } : null;
}
