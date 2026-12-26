import { expect, open, test } from "nsh/test";

const FOLDER = "C:/Docs/My Games/Path of Exile 2/BuildPlanner";
const start = (locale: string, answer: (files: { file: string; text: string }[]) => object) => {
  const asked: { file: string; text: string }[][] = [];
  const opened: string[] = [];
  const app = open("./planner.fixture.tsx", {
    locale,
    width: 900,
    height: 500,
    platform: "windows",
    modules: {
      "pobt/native": {
        "Pob.plannerPut": (json: string) => {
          asked.push(JSON.parse(json));
          return JSON.stringify(answer(asked.at(-1)!));
        },
        "Pob.openDir": (dir: string) => void opened.push(dir),
      },
    },
  });
  return { app, asked, opened };
};

test("a guide is put in the game on a press only, and its folder opened", async () => {
  const { app: opening, asked, opened } = start("en", (files) => ({ folder: FOLDER, files: files.map((f) => f.file) }));
  const app = await opening;
  await app.waitFor("id:planner-put", { timeout: 15000 });
  // the Path of Exile guide beside it has no button
  expect(app.texts().filter((s) => s === "Put it in the game")).toHaveLength(1);
  expect(asked).toHaveLength(0);
  expect(app.shows("id:planner-open")).toBe(false);
  await app.press("id:planner-put");
  await app.waitFor("id:planner-open", { timeout: 3000 });
  expect(asked[0]!.map((f) => f.file)).toEqual(["POBT Permafrost Mercenary.build"]);
  expect(JSON.parse(asked[0]![0]!.text).ascendancy).toBe("Mercenary3");
  expect(app.texts().some((s) => s.includes(FOLDER) && s.includes("POBT Permafrost Mercenary.build"))).toBe(true);
  await app.press("id:planner-open");
  expect(opened).toEqual([FOLDER]);
  // the other variant is not said to be there
  await app.press("id:rich");
  await app.waitUntil(() => !app.shows("id:planner-open"), { timeout: 3000 });
  await app.press("id:planner-put");
  await app.waitFor("id:planner-open", { timeout: 3000 });
  expect(asked[1]!.map((f) => f.file)).toEqual(["POBT Permafrost Mercenary (currency).build"]);
});

test("in Chinese; no folder of the game's is said, with nothing to open", async () => {
  const { app: opening, asked } = start("zh-CN", () => ({ folder: FOLDER, error: "noGame" }));
  const app = await opening;
  await app.waitFor("id:planner-put", { timeout: 15000 });
  await app.press("id:planner-put");
  await app.waitUntil(() => app.texts().some((s) => s.includes("没有找到流放之路 2 的文件夹")), { timeout: 3000 });
  expect(asked[0]![0]!.file).toBe("POBT 佣兵冰喷.build");
  // names are the game's own
  expect(asked[0]![0]!.text).toContain("紧弦战弩");
  expect(app.shows("id:planner-open")).toBe(false);
});
