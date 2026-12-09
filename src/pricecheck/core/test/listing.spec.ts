import { expect, test } from "bun:test";
import { ageOf, cheapest, listingRows, offerRows, offerSides, stackValue } from "../listing";

const listing = (amount: number, currency: string, seller: string) => ({ amount, currency, seller, indexed: "" });
const offer = (have: string, pay: number, get: number, stock: number) => ({ have, pay, get, stock, seller: "s", indexed: "" });

test("a listing a row, cheapest first as the site gave them; a seller's same price on one row", () => {
  expect(listingRows([listing(5, "chaos", "a"), listing(5, "chaos", "a"), listing(5, "chaos", "b"), listing(1, "divine", "a")])).toEqual([
    { ...listing(5, "chaos", "a"), times: 2 },
    { ...listing(5, "chaos", "b"), times: 1 },
    { ...listing(1, "divine", "a"), times: 1 },
  ]);
  // a seller the site does not name is not taken for another
  expect(listingRows([listing(5, "chaos", ""), listing(5, "chaos", "")])).toHaveLength(2);
});

test("how long ago, in minutes, hours or days", () => {
  const now = Date.parse("2026-12-09T12:00:00Z");
  expect(ageOf("2026-12-09T11:59:30Z", now)).toEqual({ unit: "now", n: 0 });
  expect(ageOf("2026-12-09T11:57:00Z", now)).toEqual({ unit: "minutes", n: 3 });
  expect(ageOf("2026-12-09T06:30:00Z", now)).toEqual({ unit: "hours", n: 5 });
  expect(ageOf("2026-12-07T10:00:00Z", now)).toEqual({ unit: "days", n: 2 });
  expect(ageOf("", now)).toBeNull();
});

test("the exchange's offers by the currency asked, cheapest for one first, with what each fulfils", () => {
  const offers = [offer("chaos", 360, 2, 10), offer("divine", 1, 1, 1), offer("chaos", 170, 1, 3), offer("chaos", 1120, 8, 5)];
  expect(offerSides(offers)).toEqual([
    { have: "chaos", count: 3 },
    { have: "divine", count: 1 },
  ]);
  const rows = offerRows(offers, "chaos");
  expect(rows.map((r) => [r.each, r.fulfill])).toEqual([
    [140, 0],
    [170, 3],
    [180, 5],
  ]);
  expect(cheapest([], offers)).toEqual({ amount: 140, currency: "chaos" });
  expect(cheapest([listing(3, "divine", "a")], offers)).toEqual({ amount: 3, currency: "divine" });
  expect(cheapest([], [])).toBeNull();
});

test("the stack copied and a full stack at the cheapest price", () => {
  expect(stackValue(145, 1, 20)).toEqual({ have: { amount: 1, total: 145 }, stack: { amount: 20, total: 2900 } });
  expect(stackValue(2, 3, undefined).stack).toBeNull();
});
