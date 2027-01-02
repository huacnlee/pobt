import { expect, test } from "bun:test";
import { commitOf, mismatch } from "../pro-engine.mjs";

const NSH = "nsh 0.12.0 (c47aa1b nightly 2026-12-31)";
const pro = { engine: "nshs", nsh: NSH, commit: "c47aa1b" };

test("the commit of a nightly and of a release", () => {
  expect(commitOf(NSH)).toBe("c47aa1b");
  expect(commitOf("nsh 0.12.0 (1a2b3c4 2026-12-30)")).toBe("1a2b3c4");
  expect(commitOf("nsh 0.12.0")).toBeNull();
});

test("the same engine and NSH", () => {
  expect(mismatch("nshs", NSH, pro)).toBeNull();
  expect(mismatch("nshs", NSH, { ...pro, commit: "c47aa1b98d03908d5fd262b9d4cd91a7440dbd10" })).toBeNull();
});

test("another engine, another NSH, no record", () => {
  expect(mismatch("nshs", NSH, { ...pro, engine: "quickjs" })).toContain("made for quickjs");
  expect(mismatch("nshs", NSH, { ...pro, commit: "1a2b3c4" })).toContain("NSH 1a2b3c4");
  expect(mismatch("nshs", NSH, { engine: "nshs" })).toContain("made by NSH");
  expect(mismatch("nshs", NSH, null)).toContain("no engine.json");
  expect(mismatch("nshs", "nsh 0.12.0", pro)).toContain("does not say its commit");
});
