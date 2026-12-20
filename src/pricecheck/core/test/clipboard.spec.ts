import { expect, test } from "bun:test";
import { copiedSince } from "../clipboard";

test("identical item copies count once per write, never on a failed copy", () => {
  const first = { sequence: 17, text: "Divine Orb" };
  const next = { ...first, sequence: 18 };
  expect(copiedSince(first, first)).toBe(false);
  expect(copiedSince(first, next)).toBe(true);
  expect(copiedSince(next, next)).toBe(false);
  expect(copiedSince(first, { ...next, text: "" })).toBe(false);
  expect(copiedSince({ sequence: 0, text: "A" }, { sequence: 0, text: "B" })).toBe(true);
});
