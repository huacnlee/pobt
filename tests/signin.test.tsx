import { expect, open, test } from "nsh/test";

/** The dialog, the sign-in window answered by `answer`; what it was asked is in `calls`. */
async function start(answer: string | Promise<string>, available = true, profile?: unknown) {
  const calls: string[] = [];
  const app = await open("./signin.fixture.tsx", {
    locale: "en",
    width: 900,
    height: 800,
    modules: {
      "pobt/native": {
        "Pob.settings": JSON.stringify({ poe1_dir: null, poe2_dir: null, game: "Poe1", language: null }),
        "Pob.accounts": "[]",
        "Pob.priceSession": profile !== undefined,
        "Pob.tradeProfile": JSON.stringify(profile ?? {}),
        "Pob.tencentSignInAvailable": available,
        "Pob.tencentSignIn": (title: string) => {
          calls.push(`sign in: ${title}`);
          return answer;
        },
        "Pob.tencentSignInCancel": () => {
          calls.push("cancel");
        },
        "Pob.keepTencentSession": (sessid: string) => {
          calls.push(`keep: ${sessid}`);
          return sessid === "good" ? "" : "login";
        },
      },
    },
  });
  return Object.assign(app, { calls });
}

test("the realm is chosen first: Tencent's is signed in to in its window", async () => {
  const app = await start("");
  await app.press("text:Choose");
  await app.waitFor("Choose your Path of Exile realm");
  for (const text of ["Official (international)", "www.pathofexile.com", "Tencent (China)", "poe.game.qq.com"]) expect(app.texts()).toContain(text);
  expect(app.shows("id:session-sign-in")).toBe(false);
  await app.press("id:realm-tencent");
  await app.waitFor("id:session-sign-in");
  // nothing opens before the player asks
  expect(app.calls).toEqual([]);
  await app.press("id:session-sign-in");
  await app.waitFor("led tencent");
  expect(app.calls).toEqual(["sign in: Sign in to Tencent"]);
  expect(app.shows("id:session-sign-in")).toBe(false);
});

test("one signed in already is told so, by the account's name, and goes on without signing in again", async () => {
  const app = await start("", true, { name: "流亡者#8888" });
  await app.press("text:Choose");
  await app.waitFor("id:realm-tencent");
  expect(app.texts()).toContain("Signed in");
  await app.press("id:realm-tencent");
  await app.waitFor("Signed in · 流亡者#8888");
  expect(app.texts()).toContain("Sign in again");
  await app.press("id:session-done");
  await app.waitFor("led tencent");
  expect(app.calls).toEqual([]);
});

test("a session the site no longer takes is said to be expired, not signed in", async () => {
  const app = await start("", true, { error: "needs-login" });
  await app.press("text:Choose");
  await app.waitFor("id:realm-tencent");
  await app.press("id:realm-tencent");
  await app.waitFor("Expired: Tencent's site no longer takes the one kept");
  expect(app.shows("id:session-done")).toBe(false);
});

test("the official realm is left to its own sign-in", async () => {
  const app = await start("");
  await app.press("text:Choose");
  await app.waitFor("id:realm-official");
  await app.press("id:realm-official");
  await app.waitFor("led official");
  expect(app.calls).toEqual([]);
});

test("an expired session opens at Tencent's; a window closed leaves the dialog, a failure says why", async () => {
  const app = await start("cancelled");
  await app.press("text:Expired");
  await app.waitFor("Expired: Tencent's site no longer takes the one kept");
  await app.press("id:session-sign-in");
  await app.waitUntil(() => app.calls.length === 1);
  await app.waitUntil(() => !app.texts().includes("Finish signing in, in the window that opened…"));
  expect(app.shows("id:session-sign-in")).toBe(true);
  const busy = await start("rateLimited:30");
  await busy.press("text:Expired");
  await busy.waitFor("id:session-sign-in");
  await busy.press("id:session-sign-in");
  await busy.waitUntil(() => busy.texts().some((s) => s.startsWith("Too many requests")));
});

test("closing the dialog closes the window it waits for", async () => {
  const app = await start(new Promise<string>(() => {}));
  await app.press("text:Expired");
  await app.waitFor("id:session-sign-in");
  await app.press("id:session-sign-in");
  await app.waitFor("Finish signing in, in the window that opened…");
  await app.press("text:Cancel");
  await app.waitUntil(() => app.calls.includes("cancel"));
  expect(app.shows("id:session-sign-in")).toBe(false);
});

test("by hand: chosen, or the only way without the window", async () => {
  const app = await start("unavailable");
  await app.press("text:Expired");
  await app.waitFor("id:session-sign-in");
  await app.press("id:session-sign-in");
  // no WebView2: led to the field
  await app.waitFor("id:poesessid");
  await app.press("id:session-way");
  await app.waitFor("id:session-sign-in");
  await app.press("id:session-way");
  await app.waitFor("id:poesessid");
  await app.type("id:poesessid", "bad");
  await app.press("text:Check and save");
  await app.waitUntil(() => app.texts().some((s) => s.startsWith("The POESESSID has expired or is wrong")));

  const other = await start("", false);
  await other.press("text:Expired");
  await other.waitFor("id:poesessid");
  expect(other.shows("id:session-way")).toBe(false);
  await other.type("id:poesessid", "good");
  await other.press("text:Check and save");
  await other.waitUntil(() => !other.shows("id:poesessid"));
  expect(other.calls).toEqual(["keep: good"]);
});
