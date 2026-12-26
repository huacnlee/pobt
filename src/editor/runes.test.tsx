import { expect, open, test } from "nsh/test";

// Needs an installed Path of Building for Path of Exile 2 (the launcher's settings).
test("finds runes for the equipped items and applies one", async () => {
  const app = await open("./runes.fixture.tsx", { width: 1500, height: 950 });
  await app.waitFor("text:Items", { timeout: 25000 });
  await app.waitFor("text:Total Life", { timeout: 25000 });
  await app.press("text:Items");
  await app.waitFor("text:Runes", { timeout: 15000 });
  await app.press("text:Runes");
  await app.waitFor("text:Runes and soul cores", { timeout: 10000 });
  await app.press("text:Find runes");
  await app.waitFor("text:Search again", { timeout: 50000 });
  const texts = app.texts();
  expect(texts).toContain("1 empty");
  expect(texts.some((t) => /^Damage \+\d/.test(t))).toBe(true);
  // the first is an empty socket's: nothing is destroyed; it is put in, then what is left is searched again
  await app.press("text:Apply >> nth=0");
  await app.waitFor("text:Runes changed", { timeout: 20000 });
  await app.waitFor("text:Stop", { timeout: 5000 });
});
