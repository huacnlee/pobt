// POBT in the system tray: closing the main window hides it and the app keeps running (the leveling overlay, the
// price check's hotkey); the tray's icon shows the window again, and its menu shows it or quits. Quitting itself is
// the platform's: the tray's Quit, Command-Q on macOS, logging out or shutting down end the app.
import { effect, platform } from "nsh";
import { t } from "nsh/i18n";
import { Application, Tray, type WindowRef } from "nsh/desktop";
// The icon at a size the tray draws it from (icon.png is the app's, 1024 square).
import icon from "../assets/ui/icon-64.png";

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
      menu: [{ label: t("tray.show"), onSelect: show }, { type: "separator" }, { label: t("tray.quit"), onSelect: () => Application.quit() }],
      // A click on the icon shows the window on Windows and Linux; on macOS it opens the menu, as the menu bar's do.
      onClick: platform.os === "macos" ? undefined : show,
    });
  });
}
