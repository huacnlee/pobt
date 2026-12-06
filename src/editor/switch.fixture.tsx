// The build editor opening one build, then another beside it (as the builds list does): testdata/build.xml as
// "Build A", then as "Build B", each with its name in its notes, for switch.test.tsx.
import { effect, mount, untracked, View } from "nsh";
import { Pob } from "pobt/native";
import { Button } from "../ui";
import { BuildEditor } from "./BuildEditor";
import { openBuild, pob, service } from "./session";

const xml = Pob.readBuildFile("src/editor/testdata/build.xml");
const withNotes = (name: string) => xml.replace(/<Notes>[\s\S]*?<\/Notes>/, `<Notes>${name} notes</Notes>`);

let opened = false;
effect(() => {
  if (service.state() !== "ready" || opened) return;
  opened = true;
  // the tests share one Path of Building: the last test's build is closed, not kept open beside this one's
  untracked(() => void pob("close").then(() => pob("closed")).then(() => openBuild(withNotes("Build A"), "Build A")));
});

mount(() => (
  <View class="flex-1">
    <Button label="Open Build B" onPress={() => void openBuild(withNotes("Build B"), "Build B")} />
    <BuildEditor game="poe1" onBack={() => {}} />
  </View>
));
