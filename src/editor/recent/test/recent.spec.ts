// Recent builds: run with `bun test src/editor/recent`.
import { describe, expect, test } from "bun:test";
import { ago, byRecent, date, matches, noteOpened } from "../core";

const at = (y: number, m: number, d: number, h = 12, min = 0) => new Date(y, m - 1, d, h, min).getTime();

test("noteOpened puts a build first, once, and keeps the newest", () => {
  let list = noteOpened([], "a", 1);
  list = noteOpened(list, "b", 2);
  list = noteOpened(list, "a", 3);
  expect(list).toEqual([
    { path: "a", at: 3 },
    { path: "b", at: 2 },
  ]);
  for (let i = 0; i < 60; i++) list = noteOpened(list, `p${i}`, 10 + i);
  expect(list.length).toBe(50);
  expect(list[0]!.path).toBe("p59");
});

test("byRecent: opened ones by when they were opened, then the others by when they were written", () => {
  const builds = [
    { path: "old", name: "Old", subPath: "", modified: 100 },
    { path: "written", name: "Written", subPath: "Act/", modified: 5000 },
    { path: "opened", name: "Opened", subPath: "", modified: 10 },
    { path: "never", name: "Never", subPath: "" },
  ];
  const list = byRecent(builds, [{ path: "opened", at: 9_000_000 }]);
  expect(list.map((e) => e.path)).toEqual(["opened", "written", "old", "never"]);
  expect(list[1]!.usedAt).toBe(5_000_000);
  expect(list.map((e) => e.opened)).toEqual([true, false, false, false]);
});

test("byRecent: a build opened long ago still comes before one only written since", () => {
  const builds = [
    { path: "edited", name: "Edited", subPath: "", modified: 9_000 },
    { path: "opened", name: "Opened", subPath: "", modified: 1 },
  ];
  const list = byRecent(builds, [{ path: "opened", at: 1_000 }]);
  expect(list.map((e) => e.path)).toEqual(["opened", "edited"]);
  expect(list[0]!.usedAt).toBe(1_000);
});

describe("matches", () => {
  const e = { path: "p", name: "RF Chieftain", subPath: "League/", className: "Marauder", ascendClassName: "Chieftain" };
  test("every word, any field, any case", () => {
    expect(matches(e, "")).toBe(true);
    expect(matches(e, "rf league")).toBe(true);
    expect(matches(e, "marauder")).toBe(true);
    expect(matches(e, "rf witch")).toBe(false);
  });
  test("the class in the language shown", () => {
    expect(matches(e, "酋长", (n) => (n === "Chieftain" ? "酋长" : n))).toBe(true);
  });
});

describe("ago", () => {
  const now = at(2026, 12, 2, 15, 0);
  test("minutes and hours today", () => {
    expect(ago(now - 20_000, now)).toEqual({ key: "agoJustNow", n: 0 });
    expect(ago(now - 3 * 60_000, now)).toEqual({ key: "agoMinutes", n: 3 });
    expect(ago(at(2026, 12, 2, 9, 30), now)).toEqual({ key: "agoHours", n: 5 });
  });
  test("calendar days", () => {
    expect(ago(at(2026, 12, 1, 22, 0), at(2026, 12, 2, 8, 0))).toEqual({ key: "agoYesterday", n: 1 });
    expect(ago(at(2026, 11, 28), now)).toEqual({ key: "agoDays", n: 4 });
    expect(ago(at(2026, 11, 1), now)).toEqual({ key: "date", n: 0 });
    expect(ago(0, now).key).toBe("date");
  });
  test("date", () => {
    expect(date(at(2026, 3, 7))).toBe("2026-03-07");
  });
});

test("a build compared with is first, said as compared, till it is opened", () => {
  let list = noteOpened([], "a", 1);
  list = noteOpened(list, "b", 2, true);
  const builds = [{ path: "a", subPath: "" }, { path: "b", subPath: "" }];
  const first = byRecent(builds, list)[0]!;
  expect([first.path, first.compared]).toEqual(["b", true]);
  list = noteOpened(list, "b", 3);
  expect(byRecent(builds, list)[0]!.compared).toBe(false);
});
