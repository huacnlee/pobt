// The Atlas tree tool alone, as POBT shows it from the Tools menu, for atlas.test.tsx: in the system's language, with
// no Path of Building behind it.
import { mount, View } from "nsh";
import { Toaster } from "../ui";
import { AtlasView } from "./AtlasView";

mount(() => (
  <View class="flex-1 bg-background">
    <AtlasView />
    <Toaster />
  </View>
));
