// The folder a window test keeps its files in: its own each time, in the user's temporary folder, so tests run at once
// (other worktrees' too) never meet, and gone when the test ends. The test makes it and names it to the app it opens in
// Storage (`open`'s `storage`): neither has the system's TEMP, which NSH gives no app.
import { mkdir, readdir, rmdir, stat, unlink } from "fs/promises";
import { homedir, platform } from "os";

/** Where the app finds its folder's name in Storage. */
export const FOLDER = "test.folder";

// POBT may write in the user's home alone (nsh.json): Windows's temporary folder is there, the others' is not
const TEMP = `${homedir().replace(/\\/g, "/")}/${platform() === "windows" ? "AppData/Local/Temp" : ".cache"}`;

/** Runs a test's `run` with a new folder of its own, then removes it with all it holds. */
export async function inFolder(name: string, run: (folder: string) => Promise<void>): Promise<void> {
  const folder = `${TEMP}/pobt-test-${name}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  await mkdir(folder, { recursive: true });
  try {
    await run(folder);
  } finally {
    await clear(folder);
  }
}

async function clear(folder: string): Promise<void> {
  for (const name of await readdir(folder)) {
    const path = `${folder}/${name}`;
    if ((await stat(path)).isDirectory()) await clear(path);
    else await unlink(path);
  }
  await rmdir(folder);
}
