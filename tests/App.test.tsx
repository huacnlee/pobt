// The app, headless: `nsh test` runs this file in a runner it builds
// with the crate, at the window's size (nsh.json).
import { expect, open, test } from "nsh/test";

type App = Awaited<ReturnType<typeof open>>;

/** The first screen: the launcher, the way in to the build editor and the classic Path of Building. */
async function home(app: App): Promise<void> {
  await app.waitFor("text:启动");
}

/** The build editor's build list, by the launcher's Start; false where no Path of Building is set up (or the classic one
 * is chosen), which Start does not open the editor for. */
async function editor(app: App): Promise<boolean> {
  await home(app);
  await app.press("text:启动");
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

test("starts the build editor from the launcher, and back", async () => {
  const app = await open("../App.tsx", { width: 1280, height: 820 });
  if (!(await editor(app))) return;
  await app.press("text:工具");
  await app.press("text:返回启动页");
  await home(app);
});

test("opens the characters page from the Tools menu, and back", async () => {
  const app = await open("../App.tsx", { width: 1280, height: 820 });
  await app.press("text:工具");
  await app.press("text:角色导入");
  await app.press("id:tab-Poe1");
  await app.waitFor("text:获取角色");
  expect(app.texts()).toContain("腾讯服");
  expect(app.texts()).toContain("POESESSID");
  await app.press("text:返回");
  await home(app);
});

test("opens the market from the Tools menu, and back", async () => {
  // No poe.ninja here: the market says so, with its sections there all the same.
  const app = await open("../App.tsx", { width: 1280, height: 820, network: { "https://poe.ninja/*": () => ({ error: "offline" }) } });
  await app.press("text:工具");
  await app.press("text:市场");
  await app.waitFor("id:nav-opportunities");
  // offline with nothing kept, in the title bar, in the launcher's language
  await app.waitFor("text:离线：连不上 poe.ninja（可能需要代理）", { timeout: 15000 });
  await app.press("text:返回主界面");
  await home(app);
});

test("opens the price patch in the market, and back", async () => {
  // No game kept: it offers to add one's folder.
  const app = await open("../App.tsx", { width: 1280, height: 820, storage: { "patch.games": "[]" }, network: { "https://poe.ninja/*": () => ({ error: "offline" }) } });
  await app.press("text:工具");
  await app.press("text:市场");
  await app.press("id:nav-patch");
  await app.waitFor("id:page-patch");
  await app.waitFor("text:没有找到游戏");
  await app.press("text:返回主界面");
  await home(app);
});

test("explains how to get the POESESSID", async () => {
  const app = await open("../App.tsx", { width: 1280, height: 820 });
  await app.press("text:工具");
  await app.press("text:角色导入");
  await app.press("id:tab-Poe1");
  // The realm, before any saved account of it.
  await app.press("text:腾讯服 >> nth=0");
  await app.press("text:如何获取？");
  await app.waitFor("text:获取 POESESSID");
  expect(app.texts().some((t) => t.includes("poe.game.qq.com"))).toBe(true);
  await app.press("text:知道了");
  expect(app.texts()).not.toContain("获取 POESESSID");
});

test("signs in to Path of Exile 2's site for its characters", async () => {
  const app = await open("../App.tsx", { width: 1280, height: 820 });
  await app.press("text:工具");
  await app.press("text:角色导入");
  await app.press("id:tab-Poe2");
  // Tencent's, by a WeGame share link; the official site's, signed in to.
  await app.press("id:tab-wegame");
  await app.waitFor("text:WeGame 分享链接");
  await app.press("id:tab-poe2");
  await app.waitFor("text:登录并获取角色");
  expect(app.texts()).not.toContain("获取角色");
  expect(app.texts()).not.toContain("POESESSID");
  await app.press("id:tab-Poe1");
  await app.waitFor("text:获取角色");
});

test("shows and hides the POESESSID", async () => {
  const app = await open("../App.tsx", { width: 1280, height: 820 });
  await app.press("text:工具");
  await app.press("text:角色导入");
  await app.press("id:tab-Poe1");
  await app.press("text:显示");
  await app.waitFor("text:隐藏");
  await app.press("text:隐藏");
  await app.waitFor("text:显示");
});

test("opens the AI analysis page from the Tools menu, and back", async () => {
  const app = await open("../App.tsx", { width: 1280, height: 820 });
  await app.press("text:工具");
  await app.press("text:AI 构筑分析");
  // built as POBT Pro and signed out, the page asks to sign in instead
  await app.waitUntil(() => app.texts().some((t) => t === "开始分析" || t === "请登录 POBT Pro"), { timeout: 5000 });
  if (app.texts().includes("开始分析")) {
    expect(app.texts()).toContain("AI 分析");
    await app.press("text:构筑代码 >> nth=0");
    await app.waitFor("text:粘贴构筑代码（Path of Building 的导出）");
  }
  await app.press("text:返回");
  await home(app);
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

