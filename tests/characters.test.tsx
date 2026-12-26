import { readFile } from "fs/promises";
import { expect, open, test } from "nsh/test";
import { FOLDER, inFolder } from "./folder";

// The backdrop is still (`reducedMotion`): a step on a window waits up to 4 s for one that moves.
async function start(fixture: string, folder: string) {
  const app = await open(fixture, { locale: "en", storage: { [FOLDER]: folder }, width: 1300, height: 850, reducedMotion: true });
  await app.waitFor("id:builds-characters", { timeout: 25000 });
  // the folder read, and its build with it
  await app.press("id:builds-recent");
  await app.waitFor("text:One", { timeout: 25000 });
  await app.press("id:builds-characters");
  return app;
}

type App = Awaited<ReturnType<typeof start>>;
/** What the app asked of the accounts' sites (characters-site.ts). */
const read = async (folder: string): Promise<string[]> => JSON.parse(await readFile(`${folder}/asked.json`, "utf8"));
const has = (app: App, s: string) => app.texts().some((x) => x.includes(s));

// Needs an installed Path of Building.
test("a character is opened as a build, updated with one press", () => inFolder("characters", async (folder) => {
  const asked = () => read(folder);
  const app = await start("./characters.fixture.tsx", folder);
  await app.waitFor("id:character-Exile");
  expect(has(app, "Level 90")).toBe(true);
  expect(has(app, "No build yet")).toBe(true);
  await app.press("id:character-Exile");
  // opened, and known to be the character's though it has no file yet
  await app.waitFor("id:update-character", { timeout: 25000 });
  // it is unsaved: updating asks before its changes go, and no answer keeps them
  await app.press("id:update-character");
  await app.waitUntil(() => app.dialogs().length === 1);
  expect(app.dialogs()[0]).toMatchObject({ title: "This build has unsaved changes" });
  expect(await asked()).toEqual(["export Exile 90"]);
  app.onDialog(() => "Update character");
  await app.press("id:update-character");
  // the account's list again, then the character as it is now
  for (let i = 0; i < 60 && (await asked()).length < 3; i++) await app.wait(200);
  expect((await asked()).slice(1)).toEqual(["characters Me#1234", "export Exile 91"]);
}));

// Needs an installed Path of Building.
test("a character is brought into the build open; that build is the character's in the list", () => inFolder("characters", async (folder) => {
  const app = await start("./characters.fixture.tsx", folder);
  await app.press("id:builds-recent");
  await app.press("text:One");
  await app.waitFor("id:loadout-import", { timeout: 25000 });
  // a build of no character's
  expect(app.shows("id:update-character")).toBe(false);
  await app.press("id:loadout-import");
  await app.waitFor("id:import-from-character");
  expect(app.texts().some((s) => s.startsWith("Exile · "))).toBe(true);
  await app.press("id:import-from-code");
  await app.waitUntil(() => !app.texts().some((s) => s.startsWith("Exile · ")));
  await app.press("id:import-from-character");
  await app.press("id:import-go");
  await app.waitFor("id:update-character", { timeout: 25000 });
  // back at the builds, the character shows its build
  await app.press("id:open-builds");
  await app.press("text:Open another build…");
  await app.press("id:builds-characters");
  await app.waitUntil(() => has(app, "Build: One"), { timeout: 10000 });
}));

test("with no account, the list leads to adding one; each realm is asked for what it needs, no more", () => inFolder("characters", async (folder) => {
  const app = await start("./characters-none.fixture.tsx", folder);
  await app.press("id:characters-add-first");
  await app.press("id:characters-realm-tencent");
  // Tencent's account is its sign-in: no POESESSID to paste
  await app.waitFor("id:characters-sign-in");
  expect(app.shows("id:characters-account")).toBe(false);
  await app.press("id:characters-realm-pc");
  await app.type("id:characters-account", "Me#1234");
  await app.press("id:characters-get");
  await app.waitFor("id:character-Exile");
}));
