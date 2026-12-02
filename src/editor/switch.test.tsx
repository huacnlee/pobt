import { expect, open, test } from "nsh/test";

// Needs an installed Path of Building. The editor's pages are kept once shown: another build opened in place of the
// one shown, a kept page shows the new build's (its notes here), not what it had of the last one.
test("a kept page shows the build opened in place of the last", async () => {
  const app = await open("./switch.fixture.tsx", { width: 1400, height: 900, platform: "macos" });
  await app.waitFor("text:Total Life", { timeout: 25000 });
  await app.press("text:Notes");
  await app.waitFor("text:Build A notes", { timeout: 10000 });
  await app.press("label:Open Build B");
  await app.waitFor("text:Total Life", { timeout: 25000 });
  await app.press("text:Notes");
  await app.waitFor("text:Build B notes", { timeout: 10000 });
  expect(app.texts()).not.toContain("Build A notes");
});
