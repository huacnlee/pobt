// The Leveling tab with a data folder, for layouts.test.tsx: a headless app has none, and keeps no picture without one.
// The test names that folder in Storage (tests/folder.ts) and the file the pictures' requests get
// ("test.picture"): a test's `network` answers in text only.
import { readFile } from "fs/promises";
import { mount, Storage, View } from "nsh";
import { FOLDER } from "../../tests/folder";
import { Toaster } from "../ui";
import { LevelingView } from "./LevelingView";

const folder = await Storage.getItem(FOLDER);
const picture = await Storage.getItem("test.picture");
Object.defineProperty(process, "dataDir", { value: folder, configurable: true });

const ask = globalThis.fetch;
globalThis.fetch = (async (url: string, init?: RequestInit) =>
  /\.jpg$/.test(String(url)) ? new Response(await readFile(picture!)) : ask(url, init)) as typeof fetch;

mount(() => (
  <View class="flex-1 bg-background">
    <LevelingView />
    <Toaster />
  </View>
));
