import { expect, open, test } from "nsh/test";

/** A link of the official site to a tree of the current Atlas tree: poe.ninja's most popular one in
 * core/test/ninja-search.pb, 150 points joined up. (A forum post's link of an earlier league keeps only 7 of its 95
 * nodes: the tree was remade since, and its nodes no longer join up.) */
const SHARED =
  "https://www.pathofexile.com/atlas-skill-tree/AAAABgAAlwI1AwkDYgg_CRgKqgroCwoLcQyEDOAO0w9jFxQXyxjEGYIddB5vH8QoUSi_KNAqwCslK84r1zADMiQz5DSINgk3zzghOG8-MT5ZPl8_1UBqQYxBtkL_R89M200RUmhTo1ihW_Ndx13oXipiq2K5ZUNl4WfpaEBpG2ksaZRqfW3nbjxvPXCicMlxK3F1caBzpXO1dSd1XHY6dkV2wnnDegh9E32dgPCDtYRMhlmGxodmiCKJaJIslBmUxJZBlySY65nCnCmdsZ4qn4Cfjp-UoF2hh6J3ot6krKbEqCyqR6rCr3WvwbBFtf2397h2uyq767yovLy9jMVPxf7HL8dGx73JdMtvzpHRJN0_3hzfI-De4f7ip-M343DqVeqN7Evs5fVM9-T5Lfqy-tr8Yf__AAA=";

const start = (locale = "en") => open("./atlas.fixture.tsx", { locale, width: 1280, height: 800, network: {} });

test("opens on an empty tree", async () => {
  const app = await start();
  await app.waitFor("Atlas tree", { timeout: 10000 });
  await app.waitFor("Nothing allocated");
  expect(app.texts()).toContain("0 / 150");
});

test("imports an official link, and exports it again", async () => {
  const app = await start();
  await app.waitFor("Atlas tree", { timeout: 10000 });
  await app.press("atlas-import");
  await app.waitFor("Import an Atlas tree");
  await app.press("atlas-import-run").catch(() => {});
  await app.type("text:https://www.pathofexile.com/atlas-skill-tree/…", SHARED);
  await app.press("atlas-import-run");
  await app.waitUntil(() => app.texts().some((s) => /^Imported \d+ points$/.test(s)), { timeout: 5000 });
  const used = Number(app.texts().find((s) => /^\d+ \/ 150$/.test(s))!.split(" ")[0]);
  expect(used).toBeGreaterThan(50);
  await app.waitFor("Stats");
  await app.press("atlas-export");
  await app.waitFor("Export the Atlas tree");
  // the link is the read-only text field's value, not a text on screen
  await app.waitUntil(() => (app.value("label:Link") ?? "").startsWith("https://www.pathofexile.com/atlas-skill-tree/AAAABgAA"));
});

test("turns away what is no tree", async () => {
  const app = await start();
  await app.waitFor("Atlas tree", { timeout: 10000 });
  await app.press("atlas-import");
  await app.type("text:https://www.pathofexile.com/atlas-skill-tree/…", "hello");
  await app.press("atlas-import-run");
  await app.waitFor("That is not an Atlas tree link or code");
});

test("searches the nodes", async () => {
  const app = await start();
  await app.waitFor("Atlas tree", { timeout: 10000 });
  await app.type("atlas-search", "Thorough Exploration");
  await app.waitFor("1 found");
});

test("speaks Chinese", async () => {
  const app = await start("zh-CN");
  await app.waitFor("异界天赋树", { timeout: 10000 });
  await app.waitFor("尚未分配点数");
});
