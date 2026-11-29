// The build list alone, on the launcher's Path of Building pointed at a builds folder of its own (two folders and a
// build), so moving builds never touches the user's: for builds.test.tsx.
import { mkdir, readdir, rmdir, stat, unlink, writeFile } from "fs/promises";
import { mount, View } from "nsh";
import { homedir } from "os";
import { Pob } from "pobt/native";
import { BuildEditor } from "./BuildEditor";
import { pob, startService } from "./session";

const BUILDS =`${homedir().replace(/\\/g, "/")}/.pobt-test/builds/`;

async function clear(dir: string) {
  for (const name of await readdir(dir).catch(() => [])) {
    const path = `${dir}/${name}`;
    if ((await stat(path)).isDirectory()) await clear(path);
    else await unlink(path);
  }
  await rmdir(dir).catch(() => {});
}

void (async () => {
  await clear(BUILDS.slice(0, -1));
  await mkdir(`${BUILDS}Act`, { recursive: true });
  await mkdir(`${BUILDS}Maps`);
  await writeFile(`${BUILDS}One.xml`, Pob.readBuildFile("src/editor/testdata/build.xml"));
  await startService("poe1");
  await pob("__buildPath", { path: BUILDS });
  mount(() => (
    <View class="flex-1">
      <BuildEditor game="poe1" onBack={() => {}} />
    </View>
  ));
})();
