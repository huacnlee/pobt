import { expect, test } from "bun:test";
import { byDay, mergeSales, type Sale, salesCsv, total, worth } from "../sales";

const sale = (id: string, time: string, amount = 1, currency = "chaos", name = "Orb"): Sale => ({ id, time, name, count: 1, amount, currency });
const local = (d: number, h: number) => new Date(2026, 11, d, h).toISOString();
const RATES = new Map([["chaos", 1], ["divine", 200]]);

test("the sales kept and those the site lists make one list, each once, the newest first", () => {
  const a = sale("a", local(20, 1));
  const b = sale("b", local(21, 1));
  // the same item, bought back and sold again
  const again = sale("a", local(22, 1), 5);
  expect(mergeSales([b, a], [again, b]).map((s) => [s.id, s.amount])).toEqual([["a", 5], ["b", 1], ["a", 1]]);
  expect(mergeSales([a], [])).toEqual([a]);
});

test("sales are said in one currency at the market's rates; one without a rate is counted, not guessed", () => {
  expect(worth(sale("a", "", 2, "divine"), "chaos", RATES)).toBe(400);
  expect(worth(sale("a", "", 100), "divine", RATES)).toBe(0.5);
  // in its own currency no rate is needed
  expect(worth(sale("a", "", 3, "mirror"), "mirror", RATES)).toBe(3);
  expect(total([sale("a", "", 2, "divine"), sale("b", "", 50), sale("c", "", 1, "mirror")], "chaos", RATES)).toEqual({ earned: 450, unknown: 1 });
});

test("sales go by the player's own days, today the first of a span", () => {
  const now = new Date(2026, 11, 26, 9);
  const sales = [sale("a", local(26, 1)), sale("b", local(25, 23)), sale("c", local(25, 1)), sale("d", local(20, 5))];
  const days = byDay(sales, null, now);
  expect(days.map((d) => [d.day, d.ago, d.sales.length])).toEqual([["2026-12-26", 0, 1], ["2026-12-25", 1, 2], ["2026-12-20", 6, 1]]);
  expect(byDay(sales, 7, now).length).toBe(3);
  expect(byDay(sales, 6, now).length).toBe(2);
});

test("a CSV quotes what needs it", () => {
  const csv = salesCsv([sale("a", "2026-12-26T01:00:00Z", 2.5, "divine", 'The "Big", One')], ["Time", "Item", "Count", "Amount", "Currency"]);
  expect(csv).toBe('\uFEFFTime,Item,Count,Amount,Currency\r\n2026-12-26T01:00:00Z,"The ""Big"", One",1,2.5,divine\r\n');
});
