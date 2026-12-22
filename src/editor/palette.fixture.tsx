// The build editor opening testdata/build.xml, with the command palette and the build editor's entries in it: for
// palette.test.tsx.
import { mount, View } from "nsh";
import { PaletteHost } from "../palette/Palette";
import { BuildEditor } from "./BuildEditor";
import { registerEditorPalette } from "./palette";

registerEditorPalette();

mount(() => (
  <View class="flex-1">
    <BuildEditor game="poe1" file="src/editor/testdata/build.xml" onBack={() => {}} />
    <PaletteHost />
  </View>
));
