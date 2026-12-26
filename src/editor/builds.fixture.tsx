// The build list alone, on the launcher's Path of Building pointed at a builds folder of its own (two folders and a
// build), so moving builds never touches the user's: for builds.test.tsx.
import { mkdir, writeFile } from "fs/promises";
import { mount, Storage, View } from "nsh";
import { Pob } from "pobt/native";
import { FOLDER } from "../../tests/folder";
import { BuildEditor } from "./BuildEditor";
import { pob, startService } from "./session";

void (async () => {
  // the test's own folder
  const BUILDS = `${await Storage.getItem(FOLDER)}/builds/`;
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
