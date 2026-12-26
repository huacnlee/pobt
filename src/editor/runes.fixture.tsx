// The build editor alone, opening a Path of Exile 2 build of the golden corpus on the launcher's Path of Building for
// PoE2, with the app's toasts: for runes.test.tsx.
import { mount, View } from "nsh";
import { Toaster } from "../ui";
import { BuildEditor } from "./BuildEditor";

mount(() => (
  <View class="flex-1">
    <BuildEditor game="poe2" file="ext/pobt-native/tests/golden/corpus/poe2/pathfinder-viper-strike.xml" onBack={() => {}} />
    <Toaster />
  </View>
));
