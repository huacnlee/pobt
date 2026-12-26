// The command palette over the app, headless: its keys open it, a search finds a main tab by its English name
// whatever the language shown, Return goes there, Escape closes it.
import { expect, open, test } from "nsh/test";
import { safe } from "./safe";

test("Ctrl+Shift+P opens the palette; a tab found by its English name opens on Return", async () => {
  const app = await open("../App.tsx", safe({ width: 1280, height: 820 }));
  await app.waitFor("id:home-pob");
  await app.keyboard.press("mod+shift+p");
  await app.waitFor("id:command-palette");
  await app.type("id:command-palette", "market");
  await app.keyboard.press("enter");
  await app.waitUntil(() => !app.shows("id:command-palette"), { timeout: 5000 });
  await app.waitFor("id:main-market");
  expect(app.accessibility("id:main-market")?.selected).toBe(true);
});

test("Ctrl+K opens it too, and Escape closes it", async () => {
  const app = await open("../App.tsx", safe({ width: 1280, height: 820 }));
  await app.waitFor("id:home-pob");
  await app.keyboard.press("mod+k");
  await app.waitFor("id:command-palette");
  await app.keyboard.press("escape");
  await app.waitUntil(() => !app.shows("id:command-palette"), { timeout: 5000 });
  // and opens again, empty
  await app.keyboard.press("mod+k");
  await app.waitFor("id:command-palette");
});

test("a word found nowhere shows that nothing matches", async () => {
  const app = await open("../App.tsx", safe({ width: 1280, height: 820 }));
  await app.waitFor("id:home-pob");
  await app.keyboard.press("mod+shift+p");
  await app.waitFor("id:command-palette");
  await app.type("id:command-palette", "zzqqxx");
  await app.waitUntil(() => app.texts().some((t) => t === "Nothing matches" || t === "没有匹配的结果"), { timeout: 5000 });
});
