import { expect, open, test } from "nsh/test";

// A main tab hidden takes no press, though a view in it says `pointerEvents: "auto"` (the build editor's page shown):
// the home's Start, over the POB tab's tree, is the home's alone (#62).
test("a hidden main tab takes no press meant for the one shown over it", async () => {
  const app = await open("./kept.fixture.tsx", { width: 900, height: 700 });
  await app.press("id:home");
  await app.press("id:start");
  await app.waitFor("text:starts 1 tree 0");
  expect(app.shows("id:tree")).toBe(false);
});
