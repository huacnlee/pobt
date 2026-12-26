import { exists } from "fs/promises";
import { expect, open, test } from "nsh/test";
import index from "../src/editor/ninja/test/poe1-index.json";
import { FOLDER, inFolder } from "./folder";

// The backdrop moves in the first test, as users see it, and is still in the others (`reducedMotion`): a step on a window
// waits up to 4 s for one that moves.

// Needs an installed Path of Building. Dragging a build onto a folder moves it there, as in POB's build list.
test("moves a build into a folder by dragging it there", () => inFolder("builds", async (folder) => {
  const app = await open("../src/editor/builds.fixture.tsx", { storage: { [FOLDER]: folder }, width: 1200, height: 800 });
  // the folders, not Recent (the mode is remembered)
  await app.waitFor("id:builds-folders", { timeout: 25000 });
  await app.press("id:builds-folders");
  await app.waitFor("text:One", { timeout: 25000 });
  // folders first: Act, Maps, then One, a row (40) each
  await app.drag("text:One", { y: -80 });
  for (let i = 0; i < 50 && !(await exists(`${folder}/builds/Act/One.xml`)); i++) await new Promise((r) => setTimeout(r, 200));
  expect(await exists(`${folder}/builds/Act/One.xml`)).toBe(true);
  expect(await exists(`${folder}/builds/One.xml`)).toBe(false);
}));

// A folder goes with all it holds.
test("moves a folder into another by dragging it there", () => inFolder("builds", async (folder) => {
  const app = await open("../src/editor/builds.fixture.tsx", { storage: { [FOLDER]: folder }, width: 1200, height: 800, reducedMotion: true });
  // the folders, not Recent (the mode is remembered)
  await app.waitFor("id:builds-folders", { timeout: 25000 });
  await app.press("id:builds-folders");
  await app.waitFor("text:Maps", { timeout: 25000 });
  await app.drag("text:Maps", { y: -40 });
  for (let i = 0; i < 50 && !(await exists(`${folder}/builds/Act/Maps`)); i++) await new Promise((r) => setTimeout(r, 200));
  expect(await exists(`${folder}/builds/Act/Maps`)).toBe(true);
  expect(await exists(`${folder}/builds/Maps`)).toBe(false);
}));

// Needs an installed Path of Building. Popular: what poe.ninja says the league plays most; a class and skill opens its
// characters on poe.ninja (in the system's browser here, where no web view shows pages).
test("shows the league's most played builds from poe.ninja and opens one's characters there", () => inFolder("builds", async (folder) => {
  const app = await open("../src/editor/builds.fixture.tsx", {
    storage: { [FOLDER]: folder },
    width: 1200,
    height: 800,
    reducedMotion: true,
    network: { "https://poe.ninja/poe1/api/data/build-index-state": { body: index }, "*": { error: "offline" } },
  });
  await app.waitFor("id:builds-popular", { timeout: 25000 });
  await app.press("id:builds-popular");
  await app.waitFor("text:Righteous Fire", { timeout: 10000 });
  expect(app.texts()).toContain("124,456 characters on poe.ninja");
  await app.press("text:Righteous Fire");
  await app.waitUntil(() => app.openedUrls().length > 0, { timeout: 5000 });
  expect(app.openedUrls()).toContain("https://poe.ninja/poe1/builds/covens?class=Chieftain&skills=Righteous%20Fire");
}));
