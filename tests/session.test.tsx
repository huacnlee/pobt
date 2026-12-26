import { expect, open, test } from "nsh/test";

// The POESESSID dialog: says the one kept expired, keeps a new one only once the site takes it, then tells those
// waiting for it (Pro's prices) and closes.
test("checks a POESESSID before keeping it", async () => {
  const app = await open("./session.fixture.tsx", {
    width: 900,
    height: 700,
    platform: "macos",
    // where the site cannot be signed in to in a window: by hand at once
    modules: { "pobt/native": { "Pob.tencentSignInAvailable": false } },
  });
  await app.press("label:Set POESESSID");
  await app.waitFor("text:Tencent POESESSID");
  expect(app.texts()).toContain("Expired: Tencent's site no longer takes the one kept");
  // refused: the dialog stays, saying why, and nothing is told
  await app.type("poesessid", "stale-sessid");
  await app.press("text:Check and save");
  await app.waitFor("text:The POESESSID has expired or is wrong: sign in again");
  expect(app.texts()).toContain("told 0");
  // taken: kept, told, closed
  await app.clear("poesessid");
  await app.type("poesessid", "good-sessid");
  await app.press("text:Check and save");
  await app.waitFor("text:POESESSID saved");
  await app.waitFor("text:told 1");
  expect(app.texts()).not.toContain("Tencent POESESSID");
});
