import { expect, open, test } from "nsh/test";

/** A shared tree from the official site (a forum post's), of an earlier league: 95 nodes, most still in the tree. */
const SHARED =
  "https://www.pathofexile.com/fullscreen-atlas-skill-tree/AAAABgAAXwtxDtMQ4RTaF8seWx_EKNAo6SqEL0YwAzBmMWsyJDSIO58-X0GMQ6lKDlp9W9ldT123X-tgIWO1ZrVn6WncbNRxC3ErcaB1J3sKfR2AeIXEhlmHVImRixiM_Y0pjoORTZF9kYyVrZckl8Ojiat8q56u56_BtX23K8Oqx7PJJ8yH0KLRY9SH1OPW29ie2k3cTeBr4Yvh6-Kn4vXjcON85Y_lt-co6dPqjezl7lzvrvdP9-T5Dvow-rL9yf7J_t4AAA==";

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
  await app.type("https://www.pathofexile.com/atlas-skill-tree/…", SHARED);
  await app.press("atlas-import-run");
  await app.waitUntil(() => app.texts().some((s) => /^Imported \d+ points$/.test(s)), { timeout: 5000 });
  const used = Number(app.texts().find((s) => /^\d+ \/ 150$/.test(s))!.split(" ")[0]);
  expect(used).toBeGreaterThan(50);
  await app.waitFor("Stats");
  await app.press("atlas-export");
  await app.waitFor("Export the Atlas tree");
  await app.waitUntil(() => app.texts().some((s) => s.startsWith("https://www.pathofexile.com/atlas-skill-tree/AAAABgAA")));
});

test("turns away what is no tree", async () => {
  const app = await start();
  await app.waitFor("Atlas tree", { timeout: 10000 });
  await app.press("atlas-import");
  await app.type("https://www.pathofexile.com/atlas-skill-tree/…", "hello");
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
