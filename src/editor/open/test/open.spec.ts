// Open builds: run with `bun test src/editor/open`.
import { expect, test } from "bun:test";
import { close, EMPTY, moved, neighbour, type OpenState, refresh, settle, type Who } from "../core";

const who = (name: string, path: string | null = null, unsaved = false): Who => ({ name, path, className: "Witch", ascendClassName: "None", level: 90, unsaved });
const kept = (s: Who) => ({ xml: `<${s.name}/>`, summary: s });

test("opening builds keeps the one before, as it was", () => {
  let s: OpenState = settle(EMPTY, [], who("A", "/b/A.xml"));
  expect(s.active).toBe(1);
  s = settle(s, [kept(who("A", "/b/A.xml", true))], who("B"));
  expect(s.list.map((b) => [b.id, b.summary.name, b.xml])).toEqual([
    [1, "A", "<A/>"],
    [2, "B", null],
  ]);
  expect(s.list[0]!.summary.unsaved).toBe(true);
  expect(s.active).toBe(2);
});

test("switching opens the one kept and keeps the one left", () => {
  let s = settle(settle(EMPTY, [], who("A")), [kept(who("A"))], who("B"));
  s = settle(s, [kept(who("B", null, true))], who("A"), 1);
  expect(s.active).toBe(1);
  expect(s.list.map((b) => [b.summary.name, b.xml, b.version])).toEqual([
    ["A", null, 3],
    ["B", "<B/>", 2],
  ]);
});

test("two unsaved builds of one name stay two; one file is open once", () => {
  let s = settle(EMPTY, [], who("Unnamed build"));
  s = settle(s, [kept(who("Unnamed build"))], who("Unnamed build"));
  expect(s.list.length).toBe(2);
  s = settle(s, [kept(who("Unnamed build"))], who("A", "/b/A.xml"));
  s = settle(s, [kept(who("A", "/b/A.xml"))], who("A", "/b/A.xml"));
  expect(s.list.filter((b) => b.summary.path === "/b/A.xml").length).toBe(1);
  expect(s.list.length).toBe(3);
});

test("builds an agent opened in between stay open; a refused build leaves none active", () => {
  let s = settle(EMPTY, [], who("A"));
  // an agent's change to the build open: still that build
  s = settle(s, [], who("A", null, true));
  expect(s.list.length).toBe(1);
  expect(s.list[0]!.summary.unsaved).toBe(true);
  s = settle(s, [kept(who("A")), kept(who("X"))], who("Y"));
  expect(s.list.map((b) => b.summary.name)).toEqual(["A", "X", "Y"]);
  s = settle(s, [kept(who("Y"))], null);
  expect(s.active).toBe(null);
  expect(s.list.every((b) => b.xml)).toBe(true);
});

test("refresh follows the active build, and changes nothing when it is the same", () => {
  const s = settle(EMPTY, [], who("A"));
  expect(refresh(s, who("A"))).toBe(s);
  expect(refresh(s, who("A", null, true)).list[0]!.summary.unsaved).toBe(true);
});

test("close and its neighbour", () => {
  let s = settle(EMPTY, [], who("A"));
  s = settle(s, [kept(who("A"))], who("B"));
  s = settle(s, [kept(who("B"))], who("C"));
  expect(neighbour(s, 2)!.summary.name).toBe("C");
  expect(neighbour(s, 3)!.summary.name).toBe("B");
  s = close(s, 3);
  expect(s.active).toBe(null);
  expect(s.list.map((b) => b.summary.name)).toEqual(["A", "B"]);
});

test("moved files and folders follow, deleted ones lose their file", () => {
  let s = settle(EMPTY, [], who("A", "/b/Act/A.xml"));
  s = settle(s, [kept(who("A", "/b/Act/A.xml"))], who("C", "/b/C.xml"));
  expect(moved(s, "/b/Act/", "/b/Done/").list[0]!.summary.path).toBe("/b/Done/A.xml");
  const renamed = moved(s, "/b/Act/A.xml", "/b/Act/A2.xml").list[0]!.summary;
  expect([renamed.path, renamed.name]).toEqual(["/b/Act/A2.xml", "A2"]);
  const gone = moved(s, "/b/Act/A.xml", null).list[0]!.summary;
  expect([gone.path, gone.unsaved]).toEqual([null, true]);
  // the active one is POB's: untouched
  expect(moved(s, "/b/C.xml", null).list[1]!.summary.path).toBe("/b/C.xml");
});
