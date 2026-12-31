// Quitting POBT with builds that have unsaved changes: it asks first, naming them, and can save them. Every way the user
// quits goes through here (the tray's Quit, the title bar's menu); the system shutting down does not wait for an answer.
import { AlertDialog } from "nsh/base";
import { Application } from "nsh/desktop";
import { flushWrites } from "./saving";
import { build, openBuilds, saveBuild, switchTo } from "./session";
import { tr } from "./i18n";
import { wordsOf } from "./words";

const w = wordsOf({
  en: { title: "Quit with unsaved changes?", body: "These builds have changes that are not saved:", save: "Save and quit", quit: "Quit without saving", failed: "The build could not be saved, so POBT stays open" },
  "zh-rCN": { title: "有未保存的更改，要退出吗？", body: "这些构筑有未保存的更改：", save: "保存并退出", quit: "不保存，直接退出", failed: "构筑没有保存成功，POBT 不会退出" },
  "zh-rTW": { title: "有未儲存的變更，要結束嗎？", body: "這些配置有未儲存的變更：", save: "儲存並結束", quit: "不儲存，直接結束", failed: "配置未能儲存，POBT 不會結束" },
  "ko-KR": { title: "저장하지 않은 변경이 있습니다. 종료할까요?", body: "저장하지 않은 빌드:", save: "저장하고 종료", quit: "저장하지 않고 종료", failed: "빌드를 저장하지 못해 POBT를 종료하지 않습니다" },
});

let asking = false;

/** Quits POBT, asking first when a build open has unsaved changes. `show`: brings the window up for the question (it
 * may be hidden in the tray). */
export async function quitApp(show?: () => void): Promise<void> {
  if (asking) return show?.();
  asking = true;
  try {
    await flushWrites().catch(() => {});
    const unsaved = openBuilds().list.filter((b) => b.summary.unsaved);
    if (!unsaved.length) return Application.quit();
    show?.();
    // one never saved has no file to go to: it is saved by its name in the editor, not from here
    const savable = unsaved.every((b) => b.summary.path);
    const { action } = await AlertDialog.show({
      title: w("title"),
      description: `${w("body")}\n${unsaved.map((b) => `• ${b.summary.name}`).join("\n")}`,
      actions: [
        { id: "cancel", label: tr("Cancel"), role: "cancel" },
        { id: "quit", label: w("quit"), role: "destructive" },
        ...(savable ? [{ id: "save", label: w("save"), role: "default" as const }] : []),
      ],
    });
    if (action === "save") {
      for (const b of unsaved) {
        await switchTo(b.id);
        await saveBuild();
      }
      // a switch that did not happen, or a file that could not be written: nothing is lost by staying
      if (openBuilds().list.some((b) => b.summary.unsaved)) throw new Error(w("failed"));
      Application.quit();
    } else if (action === "quit") Application.quit();
  } catch (e) {
    build.error.set(String((e as Error).message ?? e));
  } finally {
    asking = false;
  }
}
