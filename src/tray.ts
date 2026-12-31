// POBT in the system tray: closing the main window hides it and the app keeps running (the leveling overlay, the
// price check's hotkey); the tray's icon shows the window again, and its menu shows it or quits, asking first when a build
// has unsaved changes (editor/quit.ts). Command-Q on macOS, logging out and shutting down are the platform's and end the
// app at once.
import { effect, platform } from "nsh";
import { t } from "nsh/i18n";
import { Application, Tray, type WindowRef } from "nsh/desktop";
// The icon at a size the tray draws it from (icon.png is the app's, 1024 square).
import icon from "../assets/ui/icon-64.png";
import { quitApp } from "./editor/quit";

/** Keeps `win` (the main window) in the tray while the app runs. */
export function useTray(win: WindowRef) {
  // A close press hides the window; a close the system asks for (another program closing it) quits.
  win.set({ closeOnPress: false });
  win.on("closePress", ({ reason }) => (reason === "system" ? Application.quit() : win.hide()));
  const show = () => win.focus();
  // The Dock's icon on macOS, or launching POBT again (nsh.json `singleInstance`).
  Application.on("reopen", show);
  effect(() => {
    Tray.set({
      icon,
      tooltip: "POBT",
      menu: [{ label: t("tray.show"), onSelect: show }, { type: "separator" }, { label: t("tray.quit"), onSelect: () => void quitApp(show) }],
      // A click on the icon shows the window on Windows and Linux; on macOS it opens the menu, as the menu bar's do.
      onClick: platform.os === "macos" ? undefined : show,
    });
  });
}
