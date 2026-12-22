import { expect, test } from "bun:test";
import { atLeast, group, hasTopLevelPipe } from "../range";

test("whole numbers at least a value, open above", () => {
  expect(atLeast(45)).toBe("4[5-9]|[5-9]\\d|\\d{3,}");
  expect(atLeast(100)).toBe("[1-9]\\d\\d|\\d{4,}");
  expect(atLeast(80)).toBe("[89]\\d|\\d{3,}");
  expect(atLeast(120)).toBe("1[2-9]\\d|[2-9]\\d\\d|\\d{4,}");
  for (const min of [1, 7, 9, 10, 19, 45, 90, 99, 100, 101, 250, 999, 1234]) {
    const re = new RegExp(`^(${atLeast(min)})$`);
    for (let n = 0; n < 3000; n++) expect([min, n, re.test(String(n))]).toEqual([min, n, n >= min]);
    // at a number's start, whatever follows it ("45(40-49)", "45%")
    const start = new RegExp(`^(${atLeast(min)})`);
    for (let n = 0; n < 3000; n++) expect([min, n, start.test(`${n}(1-2)%`)]).toEqual([min, n, n >= min]);
  }
});

test("decimals at least a value, at a number's start whatever follows", () => {
  for (const min of [0.25, 0.5, 1.5, 9.9, 32.5, 48.1]) {
    const re = new RegExp(`^${group(atLeast(min, true))}`);
    for (let i = 0; i <= 1000; i++) {
      for (const v of [i / 10, i / 100]) {
        const text = `${Number(v.toFixed(2))}%`;
        expect([min, text, re.test(text)]).toEqual([min, text, Number(v.toFixed(2)) >= min]);
      }
    }
  }
});

test("alternations", () => {
  expect(hasTopLevelPipe("a|b")).toBe(true);
  expect(hasTopLevelPipe("(a|b)c")).toBe(false);
  expect(hasTopLevelPipe("[|]")).toBe(false);
  expect(group("a|b")).toBe("(a|b)");
});
