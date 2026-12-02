// Translation for POBT's build screens. Everything Path of Building itself says (stat names, tab names, gem and item
// text, configuration labels) goes through the same dictionary the Lua POB is translated with (trs/<language>), so a
// new league's text is a new row in those CSVs, not code. What only POBT says is in POBT_STRINGS below.
import { signal } from "nsh";
import { setLocale } from "nsh/i18n";
import { Pob } from "pobt/native";

/** The language in use (`trs/<language>`), or null for English. */
export const language = signal<string | null>(null);
/** Bumped when a dictionary loads: what reads `tr` follows it. */
const loaded = signal(0);
const cache = new Map<string, string>();

/** Loads the dictionary of `lang` (null for none), and shows the `t()` words of locales/ (the shared controls', the
 * market's) in it too: POB's `zh-rCN` is BCP 47's `zh-CN`; English when null. */
export async function useLanguage(lang: string | null) {
  setLocale(lang ? lang.replace("-r", "-") : "en");
  await Pob.trLoad(lang ?? "");
  cache.clear();
  language.set(lang);
  loaded.update((n) => n + 1);
  void followEdits();
}

let following = false;

/** Translates the screens again each time the dictionary's files are edited (Pob.trReloaded): no restart. */
async function followEdits() {
  if (following) return;
  following = true;
  let seen = "0";
  for (;;) {
    seen = await Pob.trReloaded(seen);
    cache.clear();
    loaded.update((n) => n + 1);
  }
}

function lookup(text: string): string {
  let t = cache.get(text);
  if (t === undefined) {
    t = (JSON.parse(Pob.tr(JSON.stringify([text]))) as string[])[0] ?? text;
    // POB writes many labels with a colon ("Life:"); the dictionary may know only that form
    if (t === text && !text.endsWith(":") && /^[A-Za-z]/.test(text)) {
      const withColon = (JSON.parse(Pob.tr(JSON.stringify([`${text}:`]))) as string[])[0];
      if (withColon && withColon !== `${text}:`) t = withColon.replace(/[:：]\s*$/, "");
    }
    cache.set(text, t);
  }
  return t;
}

/** `text` (English, as Path of Building says it) in the language in use; reactive. */
export function tr(text: string | undefined | null): string {
  loaded();
  if (!text || language() === null) return text ?? "";
  return lookup(text);
}

const atlasCache = new Map<string, string>();
let atlasLoaded = -1;

/** A text of the Atlas passive tree (src/atlas), English as the official site has it, in the language in use: by the
 * Atlas tree's own words (`trs/<language>/atlas`), then the rest of the dictionary; reactive. */
export function trAtlas(text: string | undefined | null): string {
  const n = loaded();
  if (!text || language() === null) return text ?? "";
  if (atlasLoaded !== n) {
    atlasCache.clear();
    atlasLoaded = n;
  }
  let t = atlasCache.get(text);
  if (t === undefined) {
    t = (JSON.parse(Pob.trAtlas(JSON.stringify([text]))) as string[])[0] ?? text;
    atlasCache.set(text, t);
  }
  return t;
}

type PobtKey = keyof (typeof POBT_STRINGS)["en"];

/** What POBT says itself, in the language in use; reactive. */
export function t(key: PobtKey): string {
  const lang = language();
  return (lang && POBT_STRINGS[lang as keyof typeof POBT_STRINGS]?.[key]) || POBT_STRINGS.en[key];
}

const POBT_STRINGS = {
  en: {
    engineMissing: "go-pob's engine is missing",
    loadingData: "Loading game data",
    dataFailed: "Game data did not load",
    retry: "Retry",
    importTitle: "Open a build",
    importHint: "Paste a Path of Building code, a pobb.in / poe.ninja link, or the build's XML.",
    importPlaceholder: "Build code, link or XML",
    open: "Open",
    paste: "Paste",
    importFailed: "That build could not be opened",
    calculating: "Calculating",
    noBuild: "No build open",
    newBuild: "Open another build",
    copyCode: "Copy build code",
    copied: "Copied",
    copyName: "Copy the name, to find it on the game's market",
    copiedName: "Copied: ",
    level: "Level",
    mainSkill: "Main skill",
    warnings: "Warnings",
    noItems: "No items in this set",
    noSkills: "No skills",
    noNotes: "This build has no notes.",
    unsupported: "Not shown here yet: open the build in Path of Building for it.",
    nodes: "Passive points",
    ascendancy: "Ascendancy points",
    preview: "Preview",
    goPob: "New build editor",
    goPobHint: "POBT's own editor on go-pob's engine: calculations and game data are go-pob's.",
    search: "Search",
    disabled: "Disabled",
    socketGroup: "Socket group",
    fullDps: "Full DPS",
    gemLevel: "Level",
    gemQuality: "Quality",
    allocated: "Allocated",
    keystones: "Keystones",
    notables: "Notables",
    jewels: "Jewels",
    masteries: "Masteries",
    treeVersion: "Tree version",
    launcher: "Back to the launcher",
    openHint: "Double-click or press Return to open",
    loadingBuild: "Loading the build…",
    legacy: "Classic PoB",
    fps: "Show FPS",
    toolsBuild: "Build",
    toolsTrade: "Trade",
    toolsPlan: "Planning",
    legacyHint: "Use the classic Path of Building (legacy)",
    githubProxy: "GitHub mirror",
    githubProxyHint: "Download from GitHub through gh-proxy.org, for where GitHub is blocked",
    create: "New",
    newFolder: "New folder",
    openBuild: "Open",
    rename: "Rename",
    moveTo: "Move to",
    topFolder: "The top of Builds",
    copy: "Copy",
    delete: "Delete",
    name: "Name",
    ok: "OK",
    deleteBuild: "Delete build {name}? This cannot be undone.",
    deleteFolder: "Delete folder {name} and every build and folder in it? This cannot be undone.",
    builds: "Builds",
    buildsHint: "The builds Path of Building keeps: open one, and saving writes it back for Path of Building too.",
    searchBuilds: "Search builds",
    sortBy: "Sort",
    sortName: "Name",
    sortClass: "Class",
    sortEdited: "Last edited",
    sortLevel: "Level",
    importCode: "Import",
    aiTab: "AI analysis",
    refresh: "Refresh",
    pobUpdateCheck: "Check for update",
    pobUpdateChecking: "Checking for an update",
    pobUpdateFailed: "The update check failed",
    pobUpToDate: "Up to date",
    pobUpdateApply: "Update Path of Building",
    pobUpdateHint: "Path of Building has downloaded its update (its game data and calculations). It goes in now and Path of Building starts again; an open build closes.",
    emptyFolder: "No builds here yet",
    emptyFolderHint: "Create one, or import a build code.",
    save: "Save",
    saving: "Saving…",
    saved: "Saved",
    unsavedMark: "Unsaved changes",
    saveAs: "Save as",
    buildName: "Build name",
    overwrite: "Replace it",
    exists: "A build with this name exists",
    backToBuilds: "Builds",
    openFailed: "This build could not be opened",
  },
  "zh-rCN": {
    engineMissing: "未找到 go-pob 计算引擎",
    loadingData: "正在加载游戏数据",
    dataFailed: "游戏数据加载失败",
    retry: "重试",
    importTitle: "打开 Build",
    importHint: "粘贴 Path of Building 分享码、pobb.in / poe.ninja 链接或 Build XML。",
    importPlaceholder: "分享码、链接或 XML",
    open: "打开",
    paste: "粘贴",
    importFailed: "无法打开这个 Build",
    calculating: "计算中",
    noBuild: "尚未打开 Build",
    newBuild: "打开其他 Build",
    copyCode: "复制分享码",
    copied: "已复制",
    copyName: "复制名称，到游戏市场里搜索购买",
    copiedName: "已复制：",
    level: "等级",
    mainSkill: "主技能",
    warnings: "警告",
    noItems: "这套装备没有物品",
    noSkills: "没有技能",
    noNotes: "这个 Build 没有备注。",
    unsupported: "这里暂未显示：请在 Path of Building 中查看。",
    nodes: "天赋点",
    ascendancy: "升华点",
    preview: "预览",
    goPob: "新版 Build 编辑器",
    goPobHint: "POBT 自己的编辑器，基于 go-pob 引擎：计算与游戏数据均来自 go-pob。",
    search: "搜索",
    disabled: "已停用",
    socketGroup: "技能组",
    fullDps: "全部 DPS",
    gemLevel: "等级",
    gemQuality: "品质",
    allocated: "已点",
    keystones: "基石",
    notables: "重要天赋",
    jewels: "珠宝",
    masteries: "专精",
    treeVersion: "天赋树版本",
    launcher: "返回启动页",
    openHint: "双击或按回车打开",
    loadingBuild: "正在载入 Build…",
    legacy: "经典版 PoB",
    fps: "显示 FPS",
    toolsBuild: "构筑",
    toolsTrade: "市集",
    toolsPlan: "规划",
    legacyHint: "使用经典版 Path of Building（旧版）",
    githubProxy: "GitHub 加速",
    githubProxyHint: "通过 gh-proxy.org 从 GitHub 下载，用于无法访问 GitHub 时",
    create: "新建",
    newFolder: "新建文件夹",
    openBuild: "打开",
    rename: "重命名",
    moveTo: "移动到",
    topFolder: "Builds 顶层",
    copy: "复制",
    delete: "删除",
    name: "名称",
    ok: "确定",
    deleteBuild: "删除 Build {name}？此操作无法撤销。",
    deleteFolder: "删除文件夹 {name} 及其中所有 Build 和文件夹？此操作无法撤销。",
    builds: "Builds",
    buildsHint: "Path of Building 保存的 Build：打开后修改并保存，Path of Building 里也会同步。",
    searchBuilds: "搜索 Build",
    sortBy: "排序",
    sortName: "名称",
    sortClass: "职业",
    sortEdited: "最近编辑",
    sortLevel: "等级",
    importCode: "导入",
    aiTab: "AI 分析",
    refresh: "刷新",
    pobUpdateCheck: "检查更新",
    pobUpdateChecking: "正在检查更新",
    pobUpdateFailed: "检查更新失败",
    pobUpToDate: "已是最新版本",
    pobUpdateApply: "更新 Path of Building",
    pobUpdateHint: "Path of Building 已下载好更新（游戏数据与计算规则）。现在应用后它会重新启动，打开的 Build 会关闭。",
    emptyFolder: "这里还没有 Build",
    emptyFolderHint: "新建一个，或导入分享码。",
    save: "保存",
    saving: "正在保存…",
    saved: "已保存",
    unsavedMark: "有未保存的修改",
    saveAs: "另存为",
    buildName: "Build 名称",
    overwrite: "替换",
    exists: "已有同名 Build",
    backToBuilds: "Builds",
    openFailed: "无法打开此 Build",
  },
  "zh-rTW": {
    engineMissing: "找不到 go-pob 計算引擎",
    loadingData: "正在載入遊戲資料",
    dataFailed: "遊戲資料載入失敗",
    retry: "重試",
    importTitle: "開啟 Build",
    importHint: "貼上 Path of Building 分享碼、pobb.in / poe.ninja 連結或 Build XML。",
    importPlaceholder: "分享碼、連結或 XML",
    open: "開啟",
    paste: "貼上",
    importFailed: "無法開啟這個 Build",
    calculating: "計算中",
    noBuild: "尚未開啟 Build",
    newBuild: "開啟其他 Build",
    copyCode: "複製分享碼",
    copied: "已複製",
    copyName: "複製名稱，到遊戲市集裡搜尋購買",
    copiedName: "已複製：",
    level: "等級",
    mainSkill: "主技能",
    warnings: "警告",
    noItems: "這套裝備沒有物品",
    noSkills: "沒有技能",
    noNotes: "這個 Build 沒有備註。",
    unsupported: "這裡暫未顯示：請在 Path of Building 中查看。",
    nodes: "天賦點",
    ascendancy: "昇華點",
    preview: "預覽",
    goPob: "新版 Build 編輯器",
    goPobHint: "POBT 自己的編輯器，基於 go-pob 引擎：計算與遊戲資料均來自 go-pob。",
    search: "搜尋",
    disabled: "已停用",
    socketGroup: "技能組",
    fullDps: "全部 DPS",
    gemLevel: "等級",
    gemQuality: "品質",
    allocated: "已點",
    keystones: "核心天賦",
    notables: "重要天賦",
    jewels: "珠寶",
    masteries: "專精",
    treeVersion: "天賦樹版本",
    launcher: "返回啟動頁",
    openHint: "按兩下或按 Return 開啟",
    loadingBuild: "正在載入 Build…",
    legacy: "經典版 PoB",
    fps: "顯示 FPS",
    toolsBuild: "構築",
    toolsTrade: "市集",
    toolsPlan: "規劃",
    legacyHint: "使用經典版 Path of Building（舊版）",
    githubProxy: "GitHub 加速",
    githubProxyHint: "透過 gh-proxy.org 從 GitHub 下載，用於無法連上 GitHub 時",
    create: "新建",
    newFolder: "新增資料夾",
    openBuild: "開啟",
    rename: "重新命名",
    moveTo: "移動到",
    topFolder: "Builds 頂層",
    copy: "複製",
    delete: "刪除",
    name: "名稱",
    ok: "確定",
    deleteBuild: "刪除 Build {name}？此操作無法復原。",
    deleteFolder: "刪除資料夾 {name} 及其中所有 Build 和資料夾？此操作無法復原。",
    builds: "Builds",
    buildsHint: "Path of Building 保存的 Build：開啟後修改並儲存，Path of Building 裡也會同步。",
    searchBuilds: "搜尋 Build",
    sortBy: "排序",
    sortName: "名稱",
    sortClass: "職業",
    sortEdited: "最近編輯",
    sortLevel: "等級",
    importCode: "匯入",
    aiTab: "AI 分析",
    refresh: "重新整理",
    pobUpdateCheck: "檢查更新",
    pobUpdateChecking: "正在檢查更新",
    pobUpdateFailed: "檢查更新失敗",
    pobUpToDate: "已是最新版本",
    pobUpdateApply: "更新 Path of Building",
    pobUpdateHint: "Path of Building 已下載好更新（遊戲資料與計算規則）。現在套用後它會重新啟動，開啟的 Build 會關閉。",
    emptyFolder: "這裡還沒有 Build",
    emptyFolderHint: "新建一個，或匯入分享碼。",
    save: "儲存",
    saving: "正在儲存…",
    saved: "已儲存",
    unsavedMark: "有未儲存的修改",
    saveAs: "另存新檔",
    buildName: "Build 名稱",
    overwrite: "取代",
    exists: "已有同名 Build",
    backToBuilds: "Builds",
    openFailed: "無法開啟此 Build",
  },
  "ko-KR": {
    engineMissing: "go-pob 엔진을 찾을 수 없습니다",
    loadingData: "게임 데이터 불러오는 중",
    dataFailed: "게임 데이터를 불러오지 못했습니다",
    retry: "다시 시도",
    importTitle: "빌드 열기",
    importHint: "Path of Building 코드, pobb.in / poe.ninja 링크 또는 빌드 XML을 붙여 넣으세요.",
    importPlaceholder: "빌드 코드, 링크 또는 XML",
    open: "열기",
    paste: "붙여넣기",
    importFailed: "이 빌드를 열 수 없습니다",
    calculating: "계산 중",
    noBuild: "열린 빌드 없음",
    newBuild: "다른 빌드 열기",
    copyCode: "빌드 코드 복사",
    copied: "복사됨",
    copyName: "이름 복사 (게임 거래소에서 검색)",
    copiedName: "복사됨: ",
    level: "레벨",
    mainSkill: "주 스킬",
    warnings: "경고",
    noItems: "이 세트에 아이템이 없습니다",
    noSkills: "스킬 없음",
    noNotes: "이 빌드에는 메모가 없습니다.",
    unsupported: "아직 여기서 표시하지 않습니다: Path of Building에서 확인하세요.",
    nodes: "패시브 포인트",
    ascendancy: "전직 포인트",
    preview: "미리 보기",
    goPob: "새 빌드 편집기",
    goPobHint: "go-pob 엔진 기반 POBT 편집기: 계산과 게임 데이터는 go-pob의 것입니다.",
    search: "검색",
    disabled: "비활성",
    socketGroup: "소켓 그룹",
    fullDps: "전체 DPS",
    gemLevel: "레벨",
    gemQuality: "품질",
    allocated: "할당됨",
    keystones: "키스톤",
    notables: "주요 노드",
    jewels: "주얼",
    masteries: "특화",
    treeVersion: "트리 버전",
    launcher: "런처로 돌아가기",
    openHint: "두 번 클릭하거나 Return으로 열기",
    loadingBuild: "빌드를 불러오는 중…",
    legacy: "클래식 PoB",
    fps: "FPS 표시",
    toolsBuild: "빌드",
    toolsTrade: "거래소",
    toolsPlan: "계획",
    legacyHint: "클래식 Path of Building 사용 (레거시)",
    githubProxy: "GitHub 미러",
    githubProxyHint: "gh-proxy.org를 통해 GitHub에서 다운로드 (GitHub 접속 불가 시)",
    create: "새로 만들기",
    newFolder: "새 폴더",
    openBuild: "열기",
    rename: "이름 바꾸기",
    moveTo: "이동",
    topFolder: "Builds 최상위",
    copy: "복사",
    delete: "삭제",
    name: "이름",
    ok: "확인",
    deleteBuild: "빌드 {name}을(를) 삭제할까요? 되돌릴 수 없습니다.",
    deleteFolder: "폴더 {name}와(과) 그 안의 모든 빌드와 폴더를 삭제할까요? 되돌릴 수 없습니다.",
    builds: "빌드",
    buildsHint: "Path of Building에 저장된 빌드입니다. 열어서 저장하면 Path of Building에도 반영됩니다.",
    searchBuilds: "빌드 검색",
    sortBy: "정렬",
    sortName: "이름",
    sortClass: "직업",
    sortEdited: "최근 편집",
    sortLevel: "레벨",
    importCode: "가져오기",
    aiTab: "AI 분석",
    refresh: "새로 고침",
    pobUpdateCheck: "업데이트 확인",
    pobUpdateChecking: "업데이트 확인 중",
    pobUpdateFailed: "업데이트 확인 실패",
    pobUpToDate: "최신 버전입니다",
    pobUpdateApply: "Path of Building 업데이트",
    pobUpdateHint: "Path of Building이 업데이트(게임 데이터와 계산 규칙)를 내려받았습니다. 지금 적용하면 다시 시작되며, 열려 있는 빌드는 닫힙니다.",
    emptyFolder: "아직 빌드가 없습니다",
    emptyFolderHint: "새로 만들거나 빌드 코드를 가져오세요.",
    save: "저장",
    saving: "저장 중…",
    saved: "저장됨",
    unsavedMark: "저장되지 않은 변경 사항",
    saveAs: "다른 이름으로 저장",
    buildName: "빌드 이름",
    overwrite: "바꾸기",
    exists: "같은 이름의 빌드가 있습니다",
    backToBuilds: "빌드 목록",
    openFailed: "이 빌드를 열 수 없습니다",
  },
} as const;
