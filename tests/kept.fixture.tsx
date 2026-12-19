// Two main tabs kept made as the app keeps them (`KeptScreen`), for kept.test.tsx: the home with its Start, and the
// POB tab under it as the build editor draws it, its page shown saying `pointerEvents: "auto"` and the tree filling
// it, counting the presses it hears.
import { mount, signal, Text, View } from "nsh";
import { Button } from "../src/ui";
import { KeptScreen } from "../src/ui/launcher";

const tab = signal<"home" | "pob">("pob");
const starts = signal(0);
const tree = signal(0);

mount(() => (
  <View class="flex-1">
    <KeptScreen shown={tab() === "home"} top={0}>
      <View class="flex-1 items-center justify-center gap-2">
        <Button label="Start" testID="start" onPress={() => starts.update((n) => n + 1)} />
        <Text>{`starts ${starts()} tree ${tree()}`}</Text>
      </View>
    </KeptScreen>
    <KeptScreen shown={tab() === "pob"} top={0}>
      <View class="absolute inset-0" style={{ pointerEvents: "auto" }}>
        <View testID="tree" class="flex-1" onPress={() => tree.update((n) => n + 1)} />
      </View>
      <Button label="Home" testID="home" onPress={() => tab.set("home")} />
    </KeptScreen>
  </View>
));
