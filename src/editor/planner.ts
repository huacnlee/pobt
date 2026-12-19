// PoE2's in-game build planner kept up to date: with the sync on, the build open is written where the game reads its
// planner's builds (Documents/My Games/Path of Exile 2/BuildPlanner, by Path of Building's own BuildExportPoE2) a
// moment after each recalculation, with no dialog, so a change tuned here shows in the game: its passives, jewels,
// skills and items. The choice is kept on this device.
import { effect, signal } from "nsh";
import { persisted } from "../market/data/persisted";
import { language, tr } from "./i18n";
import { build, pob, service } from "./session";

/** What POB says of the planner's file for the build open (overview.planner). */
export type PlannerInfo = { available: boolean; path?: string; folder?: string; name?: string; written?: boolean; unknown?: string[] };

/** Whether the build open is written to the planner as it changes. */
export const plannerSync = persisted<boolean>("planner.sync", false);

/** The last write: where and when, or why it failed. */
export const plannerLast = signal<{ path: string; at: number } | { error: string } | null>(null);

/** Writes the build open to the planner now. */
export async function writePlanner(): Promise<void> {
  try {
    const r = await pob<PlannerInfo>("overview.planner", { write: true });
    if (r.unknown?.length) plannerLast.set({ error: ps("unknownGems", r.unknown.map((n) => tr(n)).join(", ")) });
    else if (r.written && r.path) plannerLast.set({ path: r.path, at: Date.now() });
  } catch (e) {
    plannerLast.set({ error: String((e as Error).message ?? e) });
  }
}

/** A moment after a recalculation, so a run of changes writes once. */
const DELAY = 800;

/** Keeps the planner's file up to date while the calling component (the build editor) is shown. */
export function usePlannerSync(): void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  effect(() => {
    const revision = build.revision();
    const on = plannerSync() && build.open() && service.game() === "poe2";
    clearTimeout(timer);
    if (!on || revision < 0) return;
    timer = setTimeout(() => void writePlanner(), DELAY);
  });
}

const EN = {
  title: "In-game build planner",
  sync: "Keep the game's build planner up to date",
  syncHint: "Writes this build to Path of Exile 2's build planner folder after every change, so the game shows its passives, jewels, skills and items.",
  writeNow: "Write now",
  written: "Written {0}",
  failed: "Could not write the build planner's file: {0}",
  unknownGems: "Not written: Path of Building no longer knows these gems of the build ({0}). Replace them on the Skills page.",
  button: "Build planner",
  syncOn: "The game's build planner follows this build",
  file: "Written to",
  close: "Close",
  openFolder: "Open folder",
  tools: "Build tools",
};
type Key = keyof typeof EN;

const STRINGS: Record<string, Partial<Record<Key, string>>> = {
  "zh-rCN": {
    title: "游戏内 BuildPlanner",
    sync: "自动同步到游戏的 BuildPlanner",
    syncHint: "每次改动后把这个构筑写入流放之路2的 BuildPlanner 文件夹，游戏内即可看到新的天赋、珠宝、技能和物品推荐。",
    writeNow: "立即写入",
    written: "已写入 {0}",
    failed: "无法写入 BuildPlanner 文件：{0}",
    unknownGems: "未写入：Path of Building 已不认识这个构筑的这些宝石（{0}），请在技能页替换。",
    button: "BuildPlanner",
    syncOn: "游戏的 BuildPlanner 正在跟随这个构筑",
    file: "写入位置",
    close: "关闭",
    openFolder: "打开文件夹",
    tools: "构筑工具",
  },
  "zh-rTW": {
    title: "遊戲內 BuildPlanner",
    sync: "自動同步到遊戲的 BuildPlanner",
    syncHint: "每次改動後把這個構築寫入流亡黯道2的 BuildPlanner 資料夾，遊戲內即可看到新的天賦、珠寶、技能和物品推薦。",
    writeNow: "立即寫入",
    written: "已寫入 {0}",
    failed: "無法寫入 BuildPlanner 檔案：{0}",
    unknownGems: "未寫入：Path of Building 已不認識這個構築的這些寶石（{0}），請在技能頁替換。",
    button: "BuildPlanner",
    syncOn: "遊戲的 BuildPlanner 正在跟隨這個構築",
    file: "寫入位置",
    close: "關閉",
    openFolder: "打開資料夾",
    tools: "構築工具",
  },
  "ko-KR": {
    title: "게임 내 빌드 플래너",
    sync: "게임의 빌드 플래너를 자동으로 최신 상태로 유지",
    syncHint: "변경할 때마다 이 빌드를 패스 오브 엑자일 2의 빌드 플래너 폴더에 기록해, 게임에서 패시브, 주얼, 스킬, 아이템을 볼 수 있습니다.",
    writeNow: "지금 기록",
    written: "{0}에 기록함",
    failed: "빌드 플래너 파일을 기록할 수 없습니다: {0}",
    unknownGems: "기록하지 않음: Path of Building이 이 빌드의 다음 젬을 더 이상 알지 못합니다({0}). 스킬 페이지에서 교체하세요.",
    button: "빌드 플래너",
    syncOn: "게임의 빌드 플래너가 이 빌드를 따라갑니다",
    file: "기록 위치",
    close: "닫기",
    openFolder: "폴더 열기",
    tools: "빌드 도구",
  },
};

/** A string of the planner's sync in the language in use, `{0}` replaced by `arg`; reactive. */
export function ps(key: Key, arg?: string): string {
  const lang = language();
  const text = (lang && STRINGS[lang]?.[key]) || EN[key];
  return arg === undefined ? text : text.replace("{0}", arg);
}
