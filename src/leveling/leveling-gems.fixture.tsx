// The Leveling tab beside a Path of Exile 1 build open in Path of Building (src/editor/testdata/build.xml, a Ranger's),
// for leveling.test.tsx's gems: the Path of Building of the settings, with no window.
import { effect, mount, untracked, View } from "nsh";
import { Pob } from "pobt/native";
import { openBuild, pob, service, startService } from "../editor/session";
import { LevelingView } from "./LevelingView";

const xml = Pob.readBuildFile("src/editor/testdata/build.xml");
void startService("poe1");
let opened = false;
effect(() => {
  if (service.state() !== "ready" || opened) return;
  opened = true;
  untracked(() => void pob("close").then(() => pob("closed")).then(() => openBuild(xml, "Ranger")));
});

mount(() => (
  <View class="flex-1 bg-background">
    <LevelingView />
  </View>
));
