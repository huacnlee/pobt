// The entry: the launcher and Path of Building in it (src/Launcher.tsx; not src/App.tsx, which `nsh test` of a file under src/ would take for the app), over the native module in ext/pobt-native.
import { mount } from "nsh";
import { Scrollbar } from "nsh/base";
import { App } from "./src/Launcher";

// Every scroll bar: thin and dim, brighter only under the pointer, gone when nothing scrolls.
const thumb = "rounded-full bg-foreground/15 transition-colors duration-120 hover:bg-foreground/30 active:bg-foreground/35";
Scrollbar.setTheme({
  mode: "scrolling",
  motion: { idle: 900, enter: 80, exit: 240 },
  vertical: { class: "absolute inset-y-0 right-0 w-2 p-0.5", thumbClass: `w-full ${thumb}` },
  horizontal: { class: "absolute inset-x-0 bottom-0 h-2 p-0.5", thumbClass: `h-full ${thumb}` },
});

mount(App);
