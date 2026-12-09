import { expect, open, test } from "nsh/test";

// Tencent's Path of Exile 2 client's log: a new character through Act 1 into Act 2.
const TENCENT = JSON.stringify([{ root: "src/leveling/testdata", log: "src/leveling/testdata/Client.txt", tencent: true }]);

// The game chosen in the title bar: Path of Exile 2, whatever the settings of the machine say.
const POE2 = JSON.stringify({ poe1_dir: null, poe2_dir: null, game: "Poe2", language: null });

const start = (logs: string, locale = "en") =>
  open("./leveling.fixture.tsx", { locale, width: 1280, height: 900, network: {}, modules: { "pobt/native": { "Pob.levelingFind": () => logs, "Pob.settings": POE2 } } });

test("follows a log: the area, the run and its acts, the route and the runs", async () => {
  const app = await start(TENCENT);
  await app.waitFor("Vastiri Outskirts", { timeout: 15000 });
  const texts = app.texts();
  expect(texts).toContain("POE2 · Tencent");
  expect(texts).toContain("Act 2");
  expect(texts).toContain("Area level 16");
  expect(texts).toContain("阿布锐眼 · 游侠 · Level 14");
  // 20:08:30 to 20:50:00, no pause
  expect(texts).toContain("41:30");
  expect(texts).toContain("Deaths 1");
  // Act 1 from the start, then Act 2 at 41:30
  expect(texts).toContain("0:00");
  // the route of the act it is in, and what each area gives at its level
  expect(texts).toContain("The Halani Gates");
  // its gems: Path of Exile 2 has no list
  expect(texts).toContain("Path of Exile 2's gems are uncut gems, found as you go: there is no list to make.");
});

test("no log found: says where it looked, and how to add one", async () => {
  const app = await start("[]");
  await app.waitFor("No game log found", { timeout: 15000 });
  expect(app.texts().some((s) => s.includes("logs/Client.txt"))).toBe(true);
});

test("in Simplified Chinese, the areas are named as Tencent's client names them", async () => {
  const app = await start(TENCENT, "zh-CN");
  await app.waitFor("瓦斯提里外沿", { timeout: 15000 });
  const texts = app.texts();
  expect(texts).toContain("POE2 · 腾讯服");
  expect(texts).toContain("第 2 章");
  expect(texts).toContain("哈拉尼之门");
  expect(texts).toContain("阿杜拉的商队");
});

// Needs an installed Path of Building. The gems of the build open in POB, where a Ranger gets each in the campaign.
test("lists where the open build's gems are got, for its class", async () => {
  const logs = JSON.stringify([{ root: "src/leveling/testdata", log: "src/leveling/testdata/poe1.txt", tencent: false }]);
  const settings = JSON.stringify({ poe1_dir: null, poe2_dir: null, game: "Poe1", language: null });
  const app = await open("./leveling-gems.fixture.tsx", {
    locale: "en",
    width: 1280,
    height: 1400,
    network: {},
    modules: { "pobt/native": { "Pob.levelingFind": () => logs, "Pob.settings": settings } },
  });
  await app.waitFor("The Mud Flats", { timeout: 15000 });
  await app.waitFor("Faster Attacks", { timeout: 30000 });
  const texts = app.texts();
  expect(texts).toContain("Act 1 · Reward of The Caged Brute · Nessa");
  expect(texts).toContain("Act 3 · Siosa sells it after A Fixture of Fate");
  expect(texts).toContain("Act 4 · Reward of Breaking the Seal · Oyun");
});
