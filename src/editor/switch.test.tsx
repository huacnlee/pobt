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

// Needs an installed Path of Building. The build opened before stays open: the header's switcher shows it again as it
// was (its notes), and closing the one shown shows the other.
test("switches back to the build open before, and closes one", async () => {
  const app = await open("./switch.fixture.tsx", { width: 1400, height: 900, platform: "macos" });
  await app.waitFor("text:Total Life", { timeout: 25000 });
  await app.press("label:Open Build B");
  await app.waitFor("text:Total Life", { timeout: 25000 });
  await app.press("text:Notes");
  await app.waitFor("text:Build B notes", { timeout: 10000 });
  await app.press("label:Open builds");
  await app.waitFor("label:Close Build A", { timeout: 5000 });
  await app.press("label:Build A");
  await app.waitFor("text:Build A notes", { timeout: 25000 });
  // Build B (opened from XML, never saved) asks first
  app.onDialog(() => "Close without saving");
  await app.press("label:Open builds");
  await app.press("label:Close Build B");
  await app.waitUntil(() => app.dialogs().length > 0, { timeout: 5000 });
  expect(app.dialogs()[0]).toMatchObject({ title: "Close without saving?" });
  await app.waitUntil(() => !app.texts().includes("Build B"), { timeout: 5000 });
  expect(app.texts()).toContain("Build A notes");
});
