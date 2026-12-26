// The app in the system tray (src/tray.ts): closing the main window hides it, the app runs on until it quits.
import { expect, open, test } from "nsh/test";
import { safe } from "./safe";

test("closing the main window hides it and the app keeps running; the OS shows it again", async () => {
  const app = await open("../App.tsx", safe({ width: 1280, height: 820, platform: "windows" }));
  await app.waitFor("id:home-pob");
  const main = app.window("main");
  await main.pressClose();
  expect(app.quit()).toBe(false);
  expect(app.windowIds()).toContain("main");
  expect(main.state()?.visible).toBe(false);
  // The Dock's icon, or POBT launched again
  await app.reopen();
  expect(main.state()?.visible).toBe(true);
  expect(app.quit()).toBe(false);
});
