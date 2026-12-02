import { exists } from "fs/promises";
import { homedir } from "os";
import { expect, open, test } from "nsh/test";

// builds.fixture.tsx's builds folder
const BUILDS = `${homedir().replace(/\\/g, "/")}/.pobt-test/builds/`;

// Needs an installed Path of Building. Dragging a build onto a folder moves it there, as in POB's build list.
test("moves a build into a folder by dragging it there", async () => {
  const app = await open("../src/editor/builds.fixture.tsx", { width: 1200, height: 800 });
  // the folders, not Recent (the mode is remembered)
  await app.waitFor("id:builds-folders", { timeout: 25000 });
  await app.press("id:builds-folders");
  await app.waitFor("text:One", { timeout: 25000 });
  // folders first: Act, Maps, then One, a row (40) each
  await app.drag("text:One", { y: -80 });
  for (let i = 0; i < 50 && !(await exists(`${BUILDS}Act/One.xml`)); i++) await new Promise((r) => setTimeout(r, 200));
  expect(await exists(`${BUILDS}Act/One.xml`)).toBe(true);
  expect(await exists(`${BUILDS}One.xml`)).toBe(false);
});

// A folder goes with all it holds.
test("moves a folder into another by dragging it there", async () => {
  const app = await open("../src/editor/builds.fixture.tsx", { width: 1200, height: 800 });
  // the folders, not Recent (the mode is remembered)
  await app.waitFor("id:builds-folders", { timeout: 25000 });
  await app.press("id:builds-folders");
  await app.waitFor("text:Maps", { timeout: 25000 });
  await app.drag("text:Maps", { y: -40 });
  for (let i = 0; i < 50 && !(await exists(`${BUILDS}Act/Maps`)); i++) await new Promise((r) => setTimeout(r, 200));
  expect(await exists(`${BUILDS}Act/Maps`)).toBe(true);
  expect(await exists(`${BUILDS}Maps`)).toBe(false);
});
