// The app, headless: `nsh test` runs this file in a runner it builds
// with the crate, at the window's size (nsh.json).
import { expect, open, test } from "nsh/test";
import { safe } from "./safe";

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
  const app = await open("../App.tsx", safe({ width: 1280, height: 820 }));
  expect(app.texts()).toContain("POBT");
  await home(app);
  expect(app.texts()).toContain("经典版 PoB");
});

test("starts the build editor from the launcher, in the POB tab, and back to the home", async () => {
  const app = await open("../App.tsx", safe({ width: 1280, height: 820 }));
  if (!(await editor(app))) return;
  await app.press("id:main-home");
  await home(app);
});

test("the home's Start, back from the POB tab, is the home's: the tab under it takes none of the press", async () => {
  const app = await open("../App.tsx", safe({ width: 1280, height: 820 }));
  if (!(await editor(app))) return;
  await app.press("id:main-home");
  await home(app);
  // the POB tab, hidden, takes no part of it
  expect(app.shows("text:新建 Build")).toBe(false);
  await app.press("id:home-pob");
  await app.waitFor("text:新建 Build");
});

test("the build list's Configure PoB shows each game's Path of Building, to install or choose, and back", async () => {
  const app = await open("../App.tsx", safe({ width: 1280, height: 820 }));
  if (!(await editor(app))) return;
  await app.press("id:builds-config");
  await app.waitFor("id:pob-setup-poe1");
  await app.waitFor("id:pob-setup-poe2");
  await app.press("id:config-back");
  await app.waitFor("text:新建 Build");
});

/** The game chosen on the bar (the settings the tests start with are the user's own, of either game; what they choose is not kept). */
async function chooseGame(app: App, game: "POE1" | "POE2") {
  await app.press("id:bar-game");
  await app.press(`id:bar-game-${game.toLowerCase()}`);
}

test("the home's entries open the main features, whose tabs are then always on the bar and switch with no way back", async () => {
  const app = await open("../App.tsx", safe({ width: 1280, height: 820, network: { "https://poe.ninja/*": () => ({ error: "offline" }) } }));
  await home(app);
  // the Atlas tree is Path of Exile's
  await chooseGame(app, "POE1");
  for (const entry of ["home-pob", "home-characters", "home-market", "home-patch", "home-leveling", "home-atlas"]) await app.waitFor(`id:${entry}`);
  // On the home, its entries in place of the tabs
  expect(app.texts()).not.toContain("首页");
  await app.press("id:home-market");
  for (const tab of ["main-home", "main-pob", "main-characters", "main-market", "main-tools"]) await app.waitFor(`id:${tab}`);
  await app.waitFor("id:nav-opportunities");
  // the other features in the bar's Tools menu
  await app.press("id:main-tools");
  for (const tab of ["main-patch", "main-filters", "main-leveling", "main-atlas"]) await app.waitFor(`id:${tab}`);
  await app.press("id:main-patch");
  // the menu's place shows the feature open
  await app.waitFor("text:物价补丁");
  await app.press("id:main-characters");
  await app.waitFor("text:获取角色");
  // The market kept where it was
  await app.press("id:main-market");
  await app.waitFor("id:nav-opportunities");
  expect(app.texts()).not.toContain("返回主界面");
});

test("opens the characters page in its tab, for the game chosen on the bar", async () => {
  const app = await open("../App.tsx", safe({ width: 1280, height: 820 }));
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
  const app = await open("../App.tsx", safe({ width: 1280, height: 820, network: { "https://poe.ninja/*": () => ({ error: "offline" }) } }));
  await app.press("id:home-market");
  await app.waitFor("id:nav-opportunities");
  // offline with nothing kept, in the title bar, in the launcher's language
  await app.waitFor("text:离线：连不上 poe.ninja（可能需要代理）", { timeout: 15000 });
});

test("on Windows, the bar's end keeps clear of the window controls at the least width, with the market's state on it", async () => {
  // Headless, a window has no controls (its title bar's area is 0 wide): it is opened as wide as the least window
  // leaves beside Windows' three caption buttons (46pt each), the bar's end then where they start.
  const leagues = JSON.stringify({ result: ["Standard", "Conquerors of Wraeclast"].map((id) => ({ id, text: id })) });
  const app = await open("../App.tsx", safe({
    width: 960 - 3 * 46,
    height: 640,
    platform: "windows",
    network: { "*": (r) => (r.url.includes("data/leagues") ? { status: 200, body: leagues } : { error: "offline" }) },
  }));
  await home(app);
  // the issue's: Path of Exile 2's international market, a long state
  await chooseGame(app, "POE2");
  await app.press("id:bar-realm");
  await app.press("id:bar-realm-poe2");
  await app.press("id:home-market");
  await app.waitFor("text:离线：连不上 poe.ninja（可能需要代理）", { timeout: 15000 });
  // a long league's name, alone and cut short
  await app.waitFor("text:Conquerors of Wraeclast");
  const bar = app.layout("id:title-bar")!;
  // the market's state on the status bar at the foot, with room for its words and Refresh whole
  const status = app.layout("id:status-bar")!;
  expect(app.layout("id:update-status")!.width).toBeGreaterThanOrEqual(90);
  expect(app.layout("id:update-refresh")!.clipped).toBe(false);
  expect(app.layout("id:update-refresh")!.y).toBeGreaterThanOrEqual(status.y);
  let end = 0;
  for (const id of ["bar-game", "bar-realm", "bar-league", "bar-language", "bar-pro", "bar-app-menu"]) {
    // on screen, whole
    const item = app.layout(`id:${id}`);
    expect(item?.clipped).toBe(false);
    if (!item) return;
    // in order, none over the one before it
    expect(item.x).toBeGreaterThanOrEqual(end);
    end = item.x + item.width;
  }
  expect(end).toBeLessThanOrEqual(bar.x + bar.width - 12);
  // the tab shown still on the bar
  expect(app.layout("id:main-market")!.clipped).toBe(false);
  await chooseGame(app, "POE1");
});

const NEVERSINK = { id: "neversink", name: "NeverSink", author: "NeverSink", licence: "MIT", home: "https://github.com/NeverSinkDev", styles: ["zen", "tabula rasa"] };

test("a filter of one's own: the site opened, a file imported, its missing sounds told, removed; why one is refused", async () => {
  let filters: { name: string; state: string }[] = [];
  const urls: string[] = [];
  const asked: string[] = [];
  let answer = JSON.stringify({ error: "exists" });
  const app = await open("../App.tsx", safe({
    width: 960, height: 640,
    modules: {
      "pobt/native": {
        "Pob.openUrl": (url: string) => { urls.push(url); },
        "Pob.lootFilter": (_game: string, source: string, action: string) => {
          if (action === "sources") return JSON.stringify({ sources: [NEVERSINK] });
          if (source !== "own") return JSON.stringify({ names: [], options: null, count: 0, total: 7, path: "test", shared: "" });
          asked.push(action);
          if (action.startsWith("remove:")) filters = [];
          return JSON.stringify({ filters, path: "test" });
        },
        "Pob.lootFilterPick": () => answer,
      },
    },
  }));
  await home(app);
  await app.press("id:home-filters");
  await app.press("id:tab-site");
  await app.waitFor("text:还没有导入");
  await app.press("id:filter-site");
  expect(urls).toHaveLength(1);
  expect(urls[0]).toMatch(/^https:\/\/poe[12]filter\.com\/presets$/);
  expect(app.texts()).toContain("导入的过滤器不会自动更新：游戏或价格更新后，请重新保存并再次导入。");
  // refused, and why
  await app.press("id:filter-import");
  await app.waitFor("id:filter-error");
  expect(app.texts()).toContain("过滤器目录里已有同名的其他文件。请先重命名其中一个，再重新导入。");
  // cancelled: nothing changes
  answer = "";
  await app.press("id:filter-import");
  await app.waitUntil(() => !app.shows("id:filter-error"), { timeout: 5000 });
  filters = [{ name: "leveling", state: "installed" }];
  answer = JSON.stringify({ filters, path: "test", added: "leveling", sounds: ["ding.mp3"] });
  await app.press("id:filter-import");
  await app.waitFor("text:已放入游戏目录");
  expect(app.texts().some((x) => x.endsWith("ding.mp3"))).toBe(true);
  // the same list under the player's own files
  await app.press("id:tab-own");
  await app.waitFor("text:leveling");
  await app.press("text:移除");
  await app.waitFor("text:还没有导入");
  expect(asked).toContain("remove:leveling");
});

test("opens NeverSink filters from the launcher", async () => {
  const names = ["0-起步", "1-剧情", "2-开荒通用", "3-异界", "4-异界成型", "5-异界速刷", "6-打宝"].map((name) => "POBT-" + name);
  const actions: string[] = [];
  let opened = "";
  const app = await open("../App.tsx", safe({
    width: 960, height: 640,
    modules: {
      "pobt/native": {
        "Pob.openDir": (path: string) => { opened = path; },
        "Pob.lootFilter": (_game: string, _source: string, action: string) => {
          if (action === "sources") return JSON.stringify({ sources: [NEVERSINK] });
          if (action === "check") return JSON.stringify({ updates: ["POBT-4-异界成型"] });
          if (action.startsWith("{")) actions.push(action);
          const options = actions.length ? JSON.parse(actions[0]) : null;
          return JSON.stringify({ names, options, count: options ? 7 : 0, total: 7, path: "test", shared: "test/sounds" });
        },
      },
    },
  }));
  await home(app);
  await app.press("id:home-filters");
  await app.waitFor("id:main-tools");
  await app.waitFor("id:filter-install");
  await app.waitFor("text:全部安装");
  await app.press("打开过滤器目录");
  expect(opened).toBe("test");
  expect(app.texts()).toContain("一次安装 7 档，在游戏内切换");
  for (const name of names) expect(app.texts()).toContain(name);
  expect(app.texts()).toContain("新手和赛季开荒推荐直接用 2 档。剧情期间不用按角色等级换档。");
  expect(app.texts()).toContain("新手首选 · 剧情练级和赛季开荒");
  const poe2 = app.texts().some((text) => text.includes("Path of Exile 2"));
  expect(app.texts().some((text) => text.includes(poe2 ? "区域等级 65" : "物品等级 68"))).toBe(true);
  expect(app.texts()).toContain(poe2 ? "T14+ 引路石，优先捡通货" : "T11+ 地图，重视清图速度");
  expect(app.texts()).not.toContain("2 · Semi-Strict");
  await app.press("使用中文掉落音效（51 个 MP3）");
  expect(app.texts().some((text) => text.endsWith("sounds"))).toBe(true);
  await app.press("id:filter-install");
  await app.waitFor("text:已安装 7 / 7");
  await app.press("检查更新");
  await app.waitFor("text:可更新 · POBT-4-异界成型");
  expect(actions.length).toBe(1);
  expect(actions[0]).toBe(JSON.stringify({ custom: true, auto: true }));
  // a style, installed with the next press
  await app.press("label:样式");
  await app.press("text:Tabula rasa");
  await app.press("id:filter-install");
  await app.waitUntil(() => actions.length === 2, { timeout: 5000 });
  expect(actions[1]).toBe(JSON.stringify({ custom: true, auto: true, style: "tabula rasa" }));
});

test("opens the price patch in its tab", async () => {
  // No game kept: it offers to add one's folder.
  const app = await open("../App.tsx", safe({ width: 1280, height: 820, storage: { "patch.games": "[]" }, network: { "https://poe.ninja/*": () => ({ error: "offline" }) } }));
  await app.press("id:home-patch");
  await app.waitFor("id:page-patch");
  await app.waitFor("text:没有找到游戏");
});

test("the price patch's mod patch: ticked with the prices, its page styles the game's mods", async () => {
  // A game kept, its folder and mods as the native side would read them (stand-ins: no game is read or written).
  const root = "D:/Games/POE";
  const install = { root, game: "poe1", tencent: true, ggpk: false, languages: ["en", "zh-CN"], language: "zh-CN", patch: null, undone: false };
  const units = [
    { group: "equip", key: "base_maximum_life", text: "+# 最大生命", en: "+# to maximum Life", affix: "P" },
    { group: "altar", key: "map_boss_additional_divine_orb_to_drop", text: "最终首领掉落 # 个额外的神圣石", en: "Final Boss drops # additional Divine Orb", affix: null },
    { group: "altar", key: "map_boss_additional_regal_orb_to_drop", text: "最终首领掉落 # 个额外的富豪石", en: "Final Boss drops # additional Regal Orb", affix: null },
  ];
  const app = await open("../App.tsx", safe({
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
  }));
  await home(app);
  await chooseGame(app, "POE1");
  await app.press("id:home-patch");
  await app.waitFor("id:patch-mods");
  await app.press("label:同时应用词缀补丁");
  await app.waitUntil(() => JSON.parse(app.storage()["patch.games"])[0].mods === true);

  await app.press("id:patch-mods-configure");
  await app.waitFor("id:page-mods");
  // Equipment's life as the game will show it: no colour of its own, its prefix; with the prefixes off, its text alone.
  await app.waitFor("text:[P] +# 最大生命");
  await app.press("label:前缀/后缀（P、S）");
  await app.waitFor("text:+# 最大生命");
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
  expect(saved.affix).toBe(false);
  expect(saved.mods["altar/map_boss_additional_regal_orb_to_drop"]).toEqual({ color: "#ff2020", mark: "▲" });

  await app.keyboard.press("escape");
  await app.press("text:返回");
  await app.waitFor("id:page-patch");
});

test("explains how to get the POESESSID", async () => {
  const app = await open("../App.tsx", safe({ width: 1280, height: 820 }));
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
  const app = await open("../App.tsx", safe({ width: 1280, height: 820 }));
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
  await app.press("id:main-tools");
  await app.waitFor("id:main-atlas");
});

test("shows and hides the POESESSID", async () => {
  const app = await open("../App.tsx", safe({ width: 1280, height: 820 }));
  await chooseGame(app, "POE1");
  await app.press("id:home-characters");
  await app.press("text:显示");
  await app.waitFor("text:隐藏");
  await app.press("text:隐藏");
  await app.waitFor("text:显示");
});

// POBT Pro, from the title bar: what it adds and its sign-in; nothing is sent or installed.
test("opens POBT Pro from the launcher, and back", async () => {
  const app = await open("../App.tsx", safe({ width: 1280, height: 820 }));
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


test("shows the release notes from the app menu", async () => {
  const app = await open("../App.tsx", safe({ width: 1280, height: 820 }));
  await home(app);
  await app.press("id:bar-app-menu");
  // both games' Path of Building are updated from it
  await app.waitFor("id:app-menu-update-pob");
  await app.press("id:app-menu-release-notes");
  // the Chinese notes (the app's language here), their sections newest first, each with its items
  await app.waitFor("id:release");
  expect(app.texts()).toContain("更新说明");
  expect(app.texts().some((t) => /^0\.15\.7/.test(t))).toBe(true);
  await app.press("text:关闭");
});
