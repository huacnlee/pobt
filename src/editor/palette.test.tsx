import { expect, open, test } from "nsh/test";

const WIDE = { width: 1400, height: 900, platform: "macos" } as const;

// Needs an installed Path of Building. What the build open holds is in the palette: an item chosen shows the Items
// page with its slot chosen, a page by its name shows that page.
test("the palette finds the build's item and goes to its slot", async () => {
  const app = await open("./palette.fixture.tsx", WIDE);
  await app.waitFor("text:Total Life", { timeout: 25000 });
  await app.keyboard.press("mod+k");
  await app.waitFor("id:command-palette");
  await app.type("id:command-palette", "devoto");
  await app.waitFor("text:Devoto's Devotion", { timeout: 15000 });
  await app.keyboard.press("enter");
  await app.waitUntil(() => !app.shows("id:command-palette"), { timeout: 5000 });
  // the Items page, its helmet slot chosen: the item's card shows beside the slots
  await app.waitUntil(() => app.texts().filter((t) => t === "Devoto's Devotion").length >= 2, { timeout: 15000 });
});

test("the palette finds a keystone by its English name and centres the tree on it", async () => {
  const app = await open("./palette.fixture.tsx", WIDE);
  await app.waitFor("text:Total Life", { timeout: 25000 });
  await app.keyboard.press("mod+shift+p");
  await app.waitFor("id:command-palette");
  await app.type("id:command-palette", "iron reflexes");
  await app.waitFor("text:Iron Reflexes", { timeout: 20000 });
  await app.keyboard.press("enter");
  await app.waitUntil(() => !app.shows("id:command-palette"), { timeout: 5000 });
  // its tooltip shows over the tree, the node pointed at
  await app.waitUntil(() => app.texts().includes("Iron Reflexes"), { timeout: 15000 });
  expect(app.texts()).toContain("Iron Reflexes");
});
