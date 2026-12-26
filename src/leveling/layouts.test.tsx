// An area's map from its request to the page: got, kept in the app's data folder (the test's own), cut to what is drawn by
// the native code, shown.
import { readdir } from "fs/promises";
import { expect, open, test } from "nsh/test";
import { FOLDER, inFolder } from "../../tests/folder";

const SOURCE = "https://raw.githubusercontent.com/Lailloken/Exile-UI/layouts_2";
const LOG = JSON.stringify([{ root: "src/leveling/testdata", log: "src/leveling/testdata/Client.txt", tencent: true }]);

/** The whole path of a file of testdata. */
const at = (name: string) => new URL(`./testdata/${name}`, import.meta.url).href.replace(/^file:\/+(?=[A-Za-z]:)/, "").replace(/^file:\/\//, "");

/** The page with one map for the area the log ends in, `picture` what its request gets; the names then kept. */
async function shown(folder: string, picture: string, native: Record<string, () => unknown> = {}) {
  const app = await open("./layouts.fixture.tsx", {
    locale: "en",
    storage: { "market.realm": JSON.stringify({ poe1: "tencent", poe2: "tencent-poe2" }), [FOLDER]: folder, "test.picture": picture },
    width: 1280,
    height: 1400,
    platform: "windows",
    network: {
      [`${SOURCE}/version%202.json`]: { body: { version: 1 } },
      [`${SOURCE}/file-list%202.json`]: { body: { "g2_1 1.jpg": 1 } },
    },
    modules: {
      "pobt/native": {
        "Pob.levelingFind": () => LOG,
        "Pob.settings": JSON.stringify({ poe1_dir: null, poe2_dir: null, game: "Poe2", language: null }),
        "Pob.levelingArt": () => "{}",
        "Pob.artLoad": () => undefined,
        "Pob.artUrls": '["",""]',
        ...native,
      },
    },
  });
  await app.waitFor("label:Map", { timeout: 15000 });
  const kept = async () => (await readdir(`${folder}/cache/layouts/poe2`)).map(String).sort();
  return { app, kept };
}

test("a map is got, kept, cut to what is drawn and shown; whole from where it came when its file will not show", () => inFolder("layouts", async (folder) => {
  const { app, kept } = await shown(folder, at("layout.jpg"));
  // 600 by 600 as it came: its two squares, the way between them and ten points round are left
  await app.waitUntil(() => app.layout("label:Map")?.width === 361, { timeout: 5000 });
  expect(app.layout("label:Map")!.height).toBe(121);
  expect(app.texts()).toContain("Only a rough layout.");
  expect(await kept()).toEqual(["g2_1-1.fit.png", "g2_1-1.jpg", "list.json"]);
  await app.failImages("*.fit.png");
  await app.waitUntil(() => app.layout("label:Map")?.width === 320, { timeout: 5000 });
  expect(app.layout("label:Map")!.height).toBe(320);
}));

// The disk full; and what came no picture at all (the native code's own answer).
const uncut: [string, string, Record<string, () => unknown>][] = [
  ["that cannot be cut", "layout.jpg", { "Pob.levelingFitMap": () => JSON.stringify({ error: "no room on the disk" }) }],
  ["that is no picture", "lab-compass.json", {}],
];
for (const [what, picture, native] of uncut)
  test(`a map ${what} is shown whole`, () => inFolder("layouts", async (folder) => {
    const { app, kept } = await shown(folder, at(picture), native);
    expect(app.layout("label:Map")).toMatchObject({ width: 320, height: 320 });
    expect(await kept()).toEqual(["g2_1-1.jpg", "list.json"]);
  }));
