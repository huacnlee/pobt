// The entry: the launcher and Path of Building in it (src/Launcher.tsx; not src/App.tsx, which `nsh test` of a file under src/ would take for the app), over the native module in ext/pobt-native.
import { mount } from "nsh";
import { App } from "./src/Launcher";

mount(App);
