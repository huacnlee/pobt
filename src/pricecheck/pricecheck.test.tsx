import { expect, open, test } from "nsh/test";

const POE1 = JSON.stringify({ poe1_dir: null, poe2_dir: null, game: "Poe1", language: null });
const start = () =>
  open("./pricecheck.fixture.tsx", {
    locale: "en",
    width: 1100,
    height: 800,
    network: { "*": () => ({ status: 404, body: "" }) },
    modules: { "pobt/native": { "Pob.settings": POE1 } },
  });

test("an item copied shows with its name, rarity and why it has no price offline", async () => {
  const app = await start();
  await app.waitFor("Nothing checked yet", { timeout: 15000 });
  await app.type("label:Copied", "Item Class: Belts|Rarity: Unique|Headhunter|Leather Belt|--------|Item Level: 84|--------|Corrupted");
  await app.press("text:Run check");
  await app.waitFor("text:Headhunter", { timeout: 20000 });
  const texts = app.texts();
  expect(texts).toContain("Unique");
  expect(texts).toContain("Leather Belt");
  expect(texts).toContain("Item level 84");
  expect(texts).toContain("Corrupted");
  expect(texts.some((s) => s.startsWith("No price: "))).toBe(true);
});

test("the hotkey and the clipboard are off until turned on, and kept", async () => {
  const app = await start();
  await app.waitFor("Nothing checked yet", { timeout: 15000 });
  await app.press("label:Price every item copied");
  await app.waitUntil(() => JSON.parse(app.storage()["pricecheck.settings"] ?? "{}").watch === true, { timeout: 5000 });
  expect(JSON.parse(app.storage()["pricecheck.settings"]).hotkey).toBe(false);
});
