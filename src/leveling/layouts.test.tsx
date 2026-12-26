// An area's map from its request to the page: got, kept in the app's data folder (a folder of its own here, removed after), cut to what is
// drawn by the native code, shown.
import { mkdir, readdir, rmdir, unlink } from "fs/promises";
import { homedir } from "os";
import { expect, open, test } from "nsh/test";

const SOURCE = "https://raw.githubusercontent.com/Lailloken/Exile-UI/layouts_2";
const LOG = JSON.stringify([{ root: "src/leveling/testdata", log: "src/leveling/testdata/Client.txt", tencent: true }]);

/** The whole path of a file of testdata. */
const at = (name: string) => new URL(`./testdata/${name}`, import.meta.url).href.replace(/^file:\/+(?=[A-Za-z]:)/, "").replace(/^file:\/\//, "");

/** Removes a folder this test made, with all it holds. */
async function clear(path: string): Promise<void> {
  for (const name of await readdir(path)) await unlink(`${path}/${name}`).catch(() => clear(`${path}/${name}`));
  await rmdir(path);
}

/** The page with one map for the area the log ends in, `picture` what its request gets; the names then kept. */
async function shown(name: string, picture: string, native: Record<string, () => unknown> = {}) {
  const folder = `${homedir().replace(/\\/g, "/")}/.pobt-test/layouts-${name}-${Date.now()}`;
  await mkdir(folder, { recursive: true });
  const app = await open("./layouts.fixture.tsx", {
    locale: "en",
    storage: { "market.realm": JSON.stringify({ poe1: "tencent", poe2: "tencent-poe2" }), "test.folder": folder, "test.picture": picture },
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
  return { app, kept, done: () => clear(folder) };
}

test("a map is got, kept, cut to what is drawn and shown; whole from where it came when its file will not show", async () => {
  const { app, kept, done } = await shown("cut", at("layout.jpg"));
  try {
    // 600 by 600 as it came: its two squares, the way between them and ten points round are left
    await app.waitUntil(() => app.layout("label:Map")?.width === 361, { timeout: 5000 });
    expect(app.layout("label:Map")!.height).toBe(121);
    expect(app.texts()).toContain("Only a rough layout.");
    expect(await kept()).toEqual(["g2_1-1.fit.png", "g2_1-1.jpg", "list.json"]);
    await app.failImages("*.fit.png");
    await app.waitUntil(() => app.layout("label:Map")?.width === 320, { timeout: 5000 });
    expect(app.layout("label:Map")!.height).toBe(320);
  } finally {
    await done();
  }
});

test("a map that cannot be cut is shown whole", async () => {
  // the disk full, and what came no picture at all (the native code's own answer)
  const cases: { name: string; picture: string; native: Record<string, () => unknown> }[] = [
    { name: "full", picture: "layout.jpg", native: { "Pob.levelingFitMap": () => JSON.stringify({ error: "no room on the disk" }) } },
    { name: "other", picture: "lab-compass.json", native: {} },
  ];
  for (const c of cases) {
    const { app, kept, done } = await shown(c.name, at(c.picture), c.native);
    try {
      expect(app.layout("label:Map")).toMatchObject({ width: 320, height: 320 });
      expect(await kept()).toEqual(["g2_1-1.jpg", "list.json"]);
    } finally {
      await done();
    }
  }
});
