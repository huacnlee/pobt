// The Leveling tab with a data folder, for layouts.test.tsx: a headless app has none, and keeps no picture without one.
// The test names that folder in Storage ("test.folder") and the file the pictures' requests get
// ("test.picture"): a test's `network` answers in text only.
import { readFile } from "fs/promises";
import { mount, Storage, View } from "nsh";
import { Toaster } from "../ui";
import { LevelingView } from "./LevelingView";

const folder = await Storage.getItem("test.folder");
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
