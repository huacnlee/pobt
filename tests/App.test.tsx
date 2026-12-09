// The app, headless: `nsh test` runs this file in a runner it builds
// with the crate, at the window's size (nsh.json).
import { expect, open, test } from "nsh/test";

type App = Awaited<ReturnType<typeof open>>;

/** The first screen: the home, its entries to the main features. */
async function home(app: App): Promise<void> {
  await app.waitFor("id:home-pob");
}

/** The build editor's build list, by the home's POB; false where no Path of Building is set up (the POB tab then
 * offers to set it up) or the classic one is chosen. */
async function editor(app: App): Promise<boolean> {
  await home(app);
  await app.press("id:home-pob");
  try {
    await app.waitFor("text:新建 Build", { timeout: 5000 });
    return true;
  } catch {
    return false;
  }
}

test("opens on the launcher", async () => {
  const app = await open("../App.tsx", { width: 1280, height: 820 });
  expect(app.texts()).toContain("POBT");
  await home(app);
  expect(app.texts()).toContain("经典版 PoB");
});

test("starts the build editor from the launcher, in the POB tab, and back to the home", async () => {
  const app = await open("../App.tsx", { width: 1280, height: 820 });
  if (!(await editor(app))) return;
  await app.press("id:main-home");
  await home(app);
});

test("the build list's Configure PoB shows each game's Path of Building, to install or choose, and back", async () => {
  const app = await open("../App.tsx", { width: 1280, height: 820 });
  if (!(await editor(app))) return;
  await app.press("id:builds-config");
  await app.waitFor("id:pob-setup-poe1");
  await app.waitFor("id:pob-setup-poe2");
  await app.press("id:config-back");
  await app.waitFor("text:新建 Build");
});

/** The game chosen on the bar (kept in the settings: the tests choose Path of Exile again after another). */
async function chooseGame(app: App, game: "POE1" | "POE2") {
  await app.press("id:bar-game");
  await app.press(`id:bar-game-${game.toLowerCase()}`);
}

test("the home's entries open the main features, whose tabs are then always on the bar and switch with no way back", async () => {
  const app = await open("../App.tsx", { width: 1280, height: 820, network: { "https://poe.ninja/*": () => ({ error: "offline" }) } });
  await home(app);
  for (const entry of ["home-pob", "home-characters", "home-market", "home-patch", "home-leveling", "home-atlas"]) await app.waitFor(`id:${entry}`);
  // On the home, its entries in place of the tabs
  expect(app.texts()).not.toContain("首页");
  await app.press("id:home-market");
  for (const tab of ["main-home", "main-pob", "main-characters", "main-market", "main-patch", "main-leveling", "main-atlas"]) await app.waitFor(`id:${tab}`);
  await app.waitFor("id:nav-opportunities");
  await app.press("id:main-characters");
  await app.waitFor("text:获取角色");
  // The market kept where it was
  await app.press("id:main-market");
  await app.waitFor("id:nav-opportunities");
  expect(app.texts()).not.toContain("返回主界面");
});

test("opens the characters page in its tab, for the game chosen on the bar", async () => {
  const app = await open("../App.tsx", { width: 1280, height: 820 });
  await chooseGame(app, "POE1");
  await app.press("id:home-characters");
  await app.waitFor("text:获取角色");
  expect(app.texts()).toContain("腾讯服");
  expect(app.texts()).toContain("POESESSID");
  await app.press("id:main-home");
  await home(app);
});

test("opens the market in its tab", async () => {
  // No poe.ninja here: the market says so, with its sections there all the same.
  const app = await open("../App.tsx", { width: 1280, height: 820, network: { "https://poe.ninja/*": () => ({ error: "offline" }) } });
  await app.press("id:home-market");
  await app.waitFor("id:nav-opportunities");
  // offline with nothing kept, in the title bar, in the launcher's language
  await app.waitFor("text:离线：连不上 poe.ninja（可能需要代理）", { timeout: 15000 });
});

test("opens the price patch in its tab", async () => {
  // No game kept: it offers to add one's folder.
  const app = await open("../App.tsx", { width: 1280, height: 820, storage: { "patch.games": "[]" }, network: { "https://poe.ninja/*": () => ({ error: "offline" }) } });
  await app.press("id:home-patch");
  await app.waitFor("id:page-patch");
  await app.waitFor("text:没有找到游戏");
});

test("the price patch's mod patch: ticked with the prices, its page styles the game's mods", async () => {
  // A game kept, its folder and mods as the native side would read them (stand-ins: no game is read or written).
  const root = "D:/Games/POE";
  const install = { root, game: "poe1", tencent: true, ggpk: false, languages: ["en", "zh-CN"], language: "zh-CN", patch: null, undone: false };
  const units = [
    { group: "equip", key: "base_maximum_life", text: "+# 最大生命", en: "+# to maximum Life", affix: "P", tiers: 13 },
    { group: "altar", key: "map_boss_additional_divine_orb_to_drop", text: "最终首领掉落 # 个额外的神圣石", en: "Final Boss drops # additional Divine Orb", affix: null, tiers: 0 },
    { group: "altar", key: "map_boss_additional_regal_orb_to_drop", text: "最终首领掉落 # 个额外的富豪石", en: "Final Boss drops # additional Regal Orb", affix: null, tiers: 0 },
  ];
  const app = await open("../App.tsx", {
    width: 1280,
    height: 820,
    storage: { "patch.games": JSON.stringify([{ root }]) },
    network: { "https://poe.ninja/*": () => ({ error: "offline" }), "https://poecurrency.top/*": () => ({ error: "offline" }) },
    modules: {
      "pobt/native": {
        "Pob.pricePatchInspect": () => JSON.stringify(install),
        "Pob.pricePatchMods": () => JSON.stringify({ game: "poe1", units }),
      },
    },
  });
  await app.press("id:home-patch");
  await app.waitFor("id:patch-mods");
  await app.press("label:同时应用词缀补丁");
  await app.waitUntil(() => JSON.parse(app.storage()["patch.games"])[0].mods === true);

  await app.press("id:patch-mods-configure");
  await app.waitFor("id:page-mods");
  // Equipment's life as the game will show it: the default green, its prefix and best tier.
  await app.waitFor("text:[P T1] +# 最大生命");
  await app.press("label:等阶（T）");
  await app.waitFor("text:[P] +# 最大生命");
  // The altars': the Divine Orbs starred by default; another styled red and marked.
  await app.press("id:mods-group-altar");
  await app.waitFor("text:★ 最终首领掉落 # 个额外的神圣石");
  await app.type("id:mods-search", "富豪");
  expect(app.shows("text:★ 最终首领掉落 # 个额外的神圣石")).toBe(false);
  await app.press("id:mod-style-map_boss_additional_regal_orb_to_drop");
  await app.press("id:mod-color-ff2020");
  await app.press("id:mod-mark-▲");
  await app.waitFor("text:▲ 最终首领掉落 # 个额外的富豪石");
  const saved = JSON.parse(app.storage()["patch.mods.poe1"]);
  expect(saved.tier).toBe(false);
  expect(saved.mods["altar/map_boss_additional_regal_orb_to_drop"]).toEqual({ color: "#ff2020", mark: "▲" });

  await app.keyboard.press("escape");
  await app.press("text:返回");
  await app.waitFor("id:page-patch");
});

test("explains how to get the POESESSID", async () => {
  const app = await open("../App.tsx", { width: 1280, height: 820 });
  await chooseGame(app, "POE1");
  await app.press("id:home-characters");
  // The realm, before any saved account of it.
  await app.press("text:腾讯服 >> nth=0");
  await app.press("text:如何获取？");
  await app.waitFor("text:获取 POESESSID");
  expect(app.texts().some((t) => t.includes("poe.game.qq.com"))).toBe(true);
  await app.press("text:知道了");
  expect(app.texts()).not.toContain("获取 POESESSID");
});

test("signs in to Path of Exile 2's site for its characters, and hides the Atlas tree", async () => {
  const app = await open("../App.tsx", { width: 1280, height: 820 });
  await chooseGame(app, "POE2");
  expect(app.texts()).not.toContain("异界天赋树");
  await app.press("id:home-characters");
  // Tencent's, by a WeGame share link; the official site's, signed in to.
  await app.press("id:tab-wegame");
  await app.waitFor("text:WeGame 分享链接");
  await app.press("id:tab-poe2");
  await app.waitFor("text:登录并获取角色");
  expect(app.texts()).not.toContain("获取角色");
  expect(app.texts()).not.toContain("POESESSID");
  await chooseGame(app, "POE1");
  await app.waitFor("text:获取角色");
  await app.waitFor("id:main-atlas");
});

test("shows and hides the POESESSID", async () => {
  const app = await open("../App.tsx", { width: 1280, height: 820 });
  await chooseGame(app, "POE1");
  await app.press("id:home-characters");
  await app.press("text:显示");
  await app.waitFor("text:隐藏");
  await app.press("text:隐藏");
  await app.waitFor("text:显示");
});

// POBT Pro, from the title bar: what it adds and its sign-in; nothing is sent or installed.
test("opens POBT Pro from the launcher, and back", async () => {
  const app = await open("../App.tsx", { width: 1280, height: 820 });
  await home(app);
  await app.press("label:POBT Pro");
  await app.waitFor("text:还没有账号？注册一个");
  // the product page: its price, the way to buy it, and the free POBT beside it
  expect(app.texts()).toContain("US$19.90");
  expect(app.texts()).toContain("购买 Pro");
  expect(app.texts()).toContain("免费版与 Pro");
  await app.press("text:返回");
  await home(app);
});

