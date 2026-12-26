import { Clipboard, computed, effect, Image, type JSX, perfStats, Scroll, setFpsEnabled, Shader, signal, Text, View, type ViewStyle } from "nsh";
import { later } from "./ui/later";
import { t as marketT } from "nsh/i18n";
import { Application, currentWindow } from "nsh/desktop";
import { checkForUpdate, downloadUpdate, installAndRestart, installOnQuit, shellInfo, type AppUpdate } from "nsh/updater";
import { Input, Menu, MenuItem, MenuSeparator } from "nsh/base";
import { Pob, PobCanvas } from "pobt/native";
import title from "../assets/ui/title.png";
import { GATE } from "./gate";
import { BODY, BrassButton as Button, C, DISPLAY, ENGRAVED, Field, Gate, GoldCheckbox, GoldRule as Rule, KeptScreen, Plaque, PressButton, PrimaryButton, say, Segmented, TextLink, TreeRow, textIn, treeRows } from "./ui/launcher";
import { BuildEditor, editorBack, editorBackLabel, editorScreen, lastPage, page, showEditorView } from "./editor/BuildEditor";
import { showCharacters } from "./editor/BuildList";
import { pobUpdate, resumeOpenBuild } from "./editor/session";
import { pobUpdateLabel, pobUpdating, updatePobs } from "./pob-update";
import { useNsMetry, useScreenTracking } from "nsmetry";
import { nsmetry } from "./analytics";
import { Icon } from "nsh-icon";
import { ChartCandlestick, Check, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Crown, Download, ExternalLink, Funnel, Gauge, Globe, Languages, LogOut, Menu as MenuIcon, Plug, RefreshCw, ScrollText, Share2, Map as MapIcon, Route, Users, WandSparkles } from "nsh-icon-lucide";
import { Filters, filterLabel, startFilters } from "./Filters";
import { appGame, appSettings, chooseAppGame, type MainTab, mainTab, openTab, pobConfiguring, saveSettings, translationCheck } from "./app-settings";
import { chooseMarketRealm, followAccounts, followMarketLeague, followOf, followState, isTencent, lockMarketLeague, marketLeagueLock, marketLeagues, marketRealm, realmsOf } from "./editor/market-realm";
import { currentLeague, tencentLeagueIn } from "./editor/leagues";
import { PatchPage } from "./patch/PatchView";
import { createNavStack, NavStack } from "nsh/base";
import { t as editorT, language as editorLanguage, useLanguage } from "./editor/i18n";
import { MarketStatus, MarketView } from "./market/Shell";
import { Disclaimer } from "./market/ui/Page";
import { AtlasView } from "./atlas/AtlasView";
import { LevelingView } from "./leveling/LevelingView";
import { PriceWindow } from "./pricecheck/PriceCheck";
import { startPriceCheck } from "./pricecheck/store";
import { tellMissing } from "./missing-items";
import { Button as UiButton, Card as UiCard, ProgressBar as UiProgressBar, Toaster, toast } from "./ui";
import { TooltipBubble } from "./ui/button";
import {
  accountLabel,
  accountStrings,
  errorText,
  PC_SITE,
  POE2_REALMS,
  REALMS,
  sameAccount,
  TENCENT_SITE,
  watchJob,
  type Account,
  type AccountProgress,
  type AccountStrings,
  type Character,
  type Realm,
} from "./accounts";
import { type BuildEntry } from "./analysis";
import { PANEL, SmallButton } from "./AnalysisView";
import { trCheckStrings } from "./trcheck";
import { keptSession, openSessionDialog, openSignIn, SessionDialogHost } from "./SessionDialog";
import { McpDialogHost, openMcp, startMcp } from "./McpDialog";
import { openReleaseNotes, ReleaseNotesHost } from "./ReleaseNotes";
import { TranslationCheck } from "./TranslationCheck";
import { registerPro } from "./pro";
import { useTray } from "./tray";
import { checkProInBackground, ProScreen, proLabel } from "./pro/Pro";
import { accountsWereChanged, launcherItems, onAccountsChanged, provideApp, tools } from "./pro/registry";
// The icon at the size the launcher shows it (icon.png is the app's, 1024 square).
import icon from "../assets/ui/icon-64.png";
import { PaletteHost } from "./palette/Palette";
import { registerAppPalette } from "./palette/app";
import { registerEditorPalette } from "./editor/palette";
type Game = "Poe1" | "Poe2";

interface Settings {
  poe1_dir: string | null;
  poe2_dir: string | null;
  game: Game;
  language: string | null;
  /** Start the classic Path of Building instead of POBT's build editor. */
  legacy?: boolean;
  /** Download from GitHub through the gh-proxy.org mirror. */
  github_proxy?: boolean;
  /** The proxy POBT's requests go through, applied as POBT starts: the system's (the default), none, or `proxy_address`. */
  proxy?: ProxyMode;
  proxy_address?: string;
  /** Serve AI agents over MCP (ext/pobt-native/src/mcp.rs): on unless false. */
  mcp?: boolean | null;
}

type ProxyMode = "Auto" | "Off" | "Manual";

/** `Pob.proxyStatus`: what the start applied for which choice, and what the automatic choice finds now. */
interface ProxyStatus {
  mode: ProxyMode | null;
  address: string | null;
  source: string;
  proxy: string | null;
  /** The user's own proxy variable (`NAME=value`), or "". */
  env: string;
  system: "proxy" | "pac" | "none";
  systemProxy: string;
}

const REPO = "https://github.com/huacnlee/pobt";
const SITE = "https://huacnlee.github.io/pobt/";

const GAMES: { id: Game; key: string }[] = [
  { id: "Poe1", key: "poe1" },
  { id: "Poe2", key: "poe2" },
];

const LINKS: { label: string; url: string }[] = [
  { label: "POE Ninja", url: "https://poe.ninja" },
  { label: "POB", url: "https://github.com/PathOfBuildingCommunity/PathOfBuilding" },
  { label: "POB2", url: "https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2" },
];

// The languages, in the order the launcher lists them; `null` is English, untranslated.
const LANGUAGES: { value: string | null; name: string }[] = [
  { value: null, name: "English" },
  { value: "zh-rCN", name: "简体中文" },
  { value: "zh-rTW", name: "繁體中文" },
  { value: "ko-KR", name: "한국어" },
];

interface Strings {
  games: Record<Game, string>;
  /** The main tabs': the home, Path of Building's. */
  home: string;
  pob: string;
  /** A line under each feature's entry on the home. */
  entryHints: { characters: string; market: string; patch: string; atlas: string; leveling: string };
  /** The title bar's realm menu: setting Tencent's POESESSID, which Tencent's trade site and its characters need. */
  tencentSession: string;
  tencentSignedIn: string;
  /** The classic Path of Building in the POB tab, not started: start it, and quit it. */
  classicStart: string;
  classicQuit: string;
  subtitle: string;
  pobFolder: string;
  notFound: string;
  pick: string;
  install: string;
  openFolder: string;
  configure: string;
  reset: string;
  installing: (done: number, total: number) => string;
  unpacking: (percent: number) => string;
  installFailed: string;
  start: string;
  back: string;
  loading: string;
  needDir: string;
  notPobDir: (dir: string, game: string) => string;
  downloading: (version: string, percent: number) => string;
  ready: (version: string) => string;
  released: (version: string) => string;
  failed: (error: string) => string;
  restart: string;
  check: string;
  checking: string;
  upToDate: string;
  manual: string;
  download: string;
  tools: string;
  /** The title bar's app menu: its name, the release notes, sharing POBT on Twitter (and the post's words), POBT's site. */
  appMenu: string;
  releaseNotes: string;
  shareTwitter: string;
  quit: string;
  shareText: string;
  website: string;
}

// The launcher in each language it translates POB to.
const UI: Record<string, Strings> = {
  en: {
    games: { Poe1: "Path of Exile", Poe2: "Path of Exile 2" },
    subtitle: "Path of Exile's builds, characters, market and prices, in your language",
    pobFolder: "PATH OF BUILDING",
    notFound: "Path of Building not found: choose its folder",
    pick: "Choose folder…",
    install: "Install",
    openFolder: "Open folder",
    configure: "Configure",
    reset: "Reset",
    installing: (d, t) => `Downloading ${d} / ${t} MB`,
    unpacking: (p) => `Unpacking ${p}%`,
    installFailed: "Install failed",
    start: "Start",
    home: "Home",
    entryHints: { characters: "Builds from an account's characters", market: "Prices, movers and trades", patch: "Prices in the game's item names", atlas: "Plan the Atlas passive tree", leveling: "Your way through the campaign, with maps" },
    pob: "POB",
    tencentSession: "Sign in to Tencent…",
    tencentSignedIn: "Tencent: signed in ✓",
    classicStart: "Start the classic Path of Building",
    classicQuit: "Quit the classic Path of Building",
    back: "Launcher",
    loading: "Loading Path of Building…",
    needDir: "Choose the folder of Path of Building first",
    notPobDir: (dir, game) => `${dir} is not a Path of Building folder for ${game}`,
    downloading: (v, p) => `Downloading v${v} · ${p}%`,
    ready: (v) => `New v${v}`,
    released: (v) => `New v${v}`,
    failed: () => "Update failed",
    restart: "Update",
    check: "Check for updates",
    checking: "Checking…",
    upToDate: "Up to date",
    manual: "Download it",
    download: "Download",
    tools: "Tools",
    appMenu: "Menu",
    shareTwitter: "Share on Twitter",
    shareText: "I recommend POBT, a build planner for PoE1 and PoE2 with a price patch, a price checker, a leveling guide and more. Really handy.",
    website: "POBT website",
    quit: "Quit",
    releaseNotes: "Release notes",
  },
  "zh-rCN": {
    games: { Poe1: "流放之路", Poe2: "流放之路 2" },
    subtitle: "流放之路的构筑、角色、市场与物价，用你的语言",
    pobFolder: "PATH OF BUILDING",
    notFound: "未找到 Path of Building，请选择它的安装目录",
    pick: "选择目录…",
    install: "安装",
    openFolder: "打开目录",
    configure: "配置",
    reset: "重置",
    installing: (d, t) => `下载中 ${d} / ${t} MB`,
    unpacking: (p) => `解压中 ${p}%`,
    installFailed: "安装失败",
    start: "启动",
    home: "首页",
    entryHints: { characters: "从账号角色导入构筑", market: "价格、涨跌与交易机会", patch: "把价格写进游戏物品名", atlas: "规划异界天赋树", leveling: "剧情进度、攻略与地图" },
    pob: "POB",
    tencentSession: "登录腾讯服…",
    tencentSignedIn: "腾讯服已登录 ✓",
    classicStart: "启动经典版 PoB",
    classicQuit: "退出经典版 PoB",
    back: "返回主界面",
    loading: "正在加载 Path of Building…",
    needDir: "请先选择 Path of Building 的安装目录",
    notPobDir: (dir, game) => `${dir} 不是${game}的 Path of Building 目录`,
    downloading: (v, p) => `下载中 v${v} · ${p}%`,
    ready: (v) => `新版本 v${v}`,
    released: (v) => `新版本 v${v}`,
    failed: () => "更新失败",
    restart: "更新",
    check: "检查更新",
    checking: "检查中…",
    upToDate: "已是最新版本",
    manual: "手动下载",
    download: "下载",
    tools: "工具",
    appMenu: "菜单",
    shareTwitter: "分享到 Twitter",
    shareText: "向大家推荐 POBT，这是一个 PoE1、PoE2 的 Build 模拟器，并包含物价补丁、查价器、剧情引导等功能，非常好用。",
    website: "POBT 官网",
    quit: "退出",
    releaseNotes: "更新说明",
  },
  "zh-rTW": {
    games: { Poe1: "流亡黯道", Poe2: "流亡黯道 2" },
    subtitle: "流亡黯道的構築、角色、市場與物價，用你的語言",
    pobFolder: "PATH OF BUILDING",
    notFound: "找不到 Path of Building，請選擇它的安裝目錄",
    pick: "選擇目錄…",
    install: "安裝",
    openFolder: "打開目錄",
    configure: "配置",
    reset: "重置",
    installing: (d, t) => `下載中 ${d} / ${t} MB`,
    unpacking: (p) => `解壓中 ${p}%`,
    installFailed: "安裝失敗",
    start: "啟動",
    home: "首頁",
    entryHints: { characters: "從帳號角色匯入構築", market: "價格、漲跌與交易機會", patch: "把價格寫進遊戲物品名", atlas: "規劃異界天賦樹", leveling: "劇情進度、攻略與地圖" },
    pob: "POB",
    tencentSession: "登入騰訊服…",
    tencentSignedIn: "騰訊服已登入 ✓",
    classicStart: "啟動經典版 PoB",
    classicQuit: "退出經典版 PoB",
    back: "返回主介面",
    loading: "正在載入 Path of Building…",
    needDir: "請先選擇 Path of Building 的安裝目錄",
    notPobDir: (dir, game) => `${dir} 不是${game}的 Path of Building 目錄`,
    downloading: (v, p) => `下載中 v${v} · ${p}%`,
    ready: (v) => `新版本 v${v}`,
    released: (v) => `新版本 v${v}`,
    failed: () => "更新失敗",
    restart: "更新",
    check: "檢查更新",
    checking: "檢查中…",
    upToDate: "已是最新版本",
    manual: "手動下載",
    download: "下載",
    tools: "工具",
    appMenu: "選單",
    shareTwitter: "分享到 Twitter",
    shareText: "向大家推薦 POBT，這是一個 PoE1、PoE2 的 Build 模擬器，並包含物價補丁、查價器、劇情引導等功能，非常好用。",
    website: "POBT 官網",
    quit: "結束",
    releaseNotes: "更新說明",
  },
  "ko-KR": {
    games: { Poe1: "패스 오브 엑자일", Poe2: "패스 오브 엑자일 2" },
    subtitle: "패스 오브 엑자일의 빌드, 캐릭터, 시장과 시세를 당신의 언어로",
    pobFolder: "PATH OF BUILDING",
    notFound: "Path of Building을 찾을 수 없습니다. 폴더를 선택하세요",
    pick: "폴더 선택…",
    install: "설치",
    openFolder: "폴더 열기",
    configure: "설정",
    reset: "초기화",
    installing: (d, t) => `다운로드 중 ${d} / ${t} MB`,
    unpacking: (p) => `압축 해제 중 ${p}%`,
    installFailed: "설치 실패",
    start: "시작",
    home: "홈",
    entryHints: { characters: "계정 캐릭터에서 빌드 가져오기", market: "시세, 등락과 거래 기회", patch: "게임 아이템 이름에 시세 표시", atlas: "아틀라스 패시브 트리 계획", leveling: "캠페인 진행, 공략과 지도" },
    pob: "POB",
    tencentSession: "텐센트 서버 로그인…",
    tencentSignedIn: "텐센트 서버 로그인됨 ✓",
    classicStart: "클래식 PoB 시작",
    classicQuit: "클래식 PoB 종료",
    back: "처음 화면",
    loading: "Path of Building 불러오는 중…",
    needDir: "먼저 Path of Building 폴더를 선택하세요",
    notPobDir: (dir, game) => `${dir}은(는) ${game}의 Path of Building 폴더가 아닙니다`,
    downloading: (v, p) => `다운로드 중 v${v} · ${p}%`,
    ready: (v) => `새 버전 v${v}`,
    released: (v) => `새 버전 v${v}`,
    failed: () => "업데이트 실패",
    restart: "업데이트",
    check: "업데이트 확인",
    checking: "확인 중…",
    upToDate: "최신 버전입니다",
    manual: "직접 다운로드",
    download: "다운로드",
    tools: "도구",
    appMenu: "메뉴",
    shareTwitter: "Twitter에 공유",
    shareText: "POBT를 추천합니다. PoE1, PoE2 빌드 시뮬레이터로 시세 패치, 시세 확인, 캠페인 가이드 등도 갖추고 있어 아주 편리합니다.",
    website: "POBT 웹사이트",
    quit: "종료",
    releaseNotes: "업데이트 내역",
  },
};

const legacyLabel = () => (void useLanguageOnce(), editorT("legacy"));
const githubProxyLabel = () => (void useLanguageOnce(), editorT("githubProxy"));
const legacyHint = () => (void useLanguageOnce(), editorT("legacyHint"));
const githubProxyHint = () => (void useLanguageOnce(), editorT("githubProxyHint"));
/** The build editor's words for the launcher's own controls, in the launcher's language. */
const launcherT = (key: Parameters<typeof editorT>[0]) => (void useLanguageOnce(), editorT(key));
const marketLabel = () => (void useLanguageOnce(), marketT("nav.tool"));
const atlasLabel = () => (void useLanguageOnce(), marketT("atlas.tool"));
const patchLabel = () => (void useLanguageOnce(), marketT("nav.patch"));
const levelingLabel = () => (void useLanguageOnce(), marketT("leveling.title"));
let languageSet: string | null | undefined;
/** Puts the build editor in the launcher's language (its dictionary loads off the UI thread). */
function useLanguageOnce() {
  const lang = currentLanguage();
  if (languageSet !== lang) {
    languageSet = lang;
    void useLanguage(lang);
  }
}

/** The language chosen on the bar. Reactive. */
function currentLanguage(): string | null {
  return appSettings().language;
}

function strings(language: string | null): Strings {
  return UI[language ?? "en"] ?? UI.en;
}

// Path of Exile 2's look: near-black stone, low saturation, white text, a dark red accent.
function dirOf(s: Settings, game: Game): string | null {
  return game === "Poe1" ? s.poe1_dir : s.poe2_dir;
}

/** A footer link, set in the display face as the game's menus are. */
function Link(props: { label: string; url: string }) {
  // Lights up under the pointer.
  const hover = signal(false);
  return (
    <View
      role="link"
      onPress={() => Pob.openUrl(props.url)}
      onMouseEnter={() => hover.set(true)}
      onMouseLeave={() => hover.set(false)}
      style={{ paddingVertical: 4 }}
    >
      <Text
        style={{
          fontFamily: DISPLAY,
          fontSize: 12,
          fontWeight: "600",
          letterSpacing: 2,
          color: hover() ? "#fff3d0" : C.gold,
          textShadow: hover() ? "0 0 10px rgba(240,220,170,0.8)" : "none",
        }}
      >
        {props.label.toUpperCase()}
      </Text>
    </View>
  );
}

function Dot() {
  return <View style={{ width: 5, height: 5, backgroundColor: C.trimHi, transform: [{ rotate: "45deg" }] }} />;
}

// POBT's own updates, one state for the whole app: checked at start, and again when the user asks. A newer version
// downloads on its own and replaces the app when it quits; the badge offers to restart into it now.
const update = signal<AppUpdate | null>(null);
const updateState = signal<"idle" | "checking" | "latest" | "downloading" | "ready" | "failed">("idle");
const updateProgress = signal(0);
let latestTimer: ReturnType<typeof setTimeout> | undefined;

function checkUpdates() {
  const s = updateState();
  if (s === "checking" || s === "downloading" || s === "ready") return;
  clearTimeout(latestTimer);
  updateState.set("checking");
  checkForUpdate()
    .then(async (u) => {
      update.set(u);
      if (!u) {
        // Up to date: said for a moment, then the button again.
        updateState.set("latest");
        latestTimer = setTimeout(() => updateState() === "latest" && updateState.set("idle"), 3000);
        return;
      }
      if (!u.canInstall) {
        updateState.set("idle");
        return;
      }
      updateState.set("downloading");
      await downloadUpdate(({ received, total }) => updateProgress.set(total ? received / total : 0));
      await installOnQuit();
      updateState.set("ready");
    })
    .catch((e) => {
      console.error("updating POBT:", e);
      updateState.set("failed");
    });
}

/** The update in the title bar: a newer version as it downloads and once ready (press to restart into it), and
 * otherwise Check for updates, which says so when POBT is up to date. Not in a development run, which has no
 * version to update. */
function UpdateBadge(props: { t: () => Strings }) {
  const hover = signal(false);
  const text = () => {
    const t = props.t();
    const u = update();
    switch (updateState()) {
      case "checking":
        return t.checking;
      case "latest":
        return t.upToDate;
      case "failed":
        return t.failed("");
      case "downloading":
        return u ? t.downloading(u.version, Math.round(updateProgress() * 100)) : t.checking;
      case "ready":
        return u ? t.ready(u.version) : "";
      default:
        return u ? t.released(u.version) : t.check;
    }
  };
  const press = () => {
    const u = update();
    if (updateState() === "ready") installAndRestart().catch(() => updateState.set("failed"));
    // It failed: the release page, to download it by hand.
    else if (updateState() === "failed") Pob.openUrl(`${REPO}/releases/latest`);
    else if (u && !u.canInstall) Pob.openUrl(u.url);
    else checkUpdates();
  };
  // A newer version stands out in a framed badge; the button is a plain link, as the footer's.
  const found = () => (update() !== null && updateState() !== "latest") || updateState() === "failed";
  return (
    <If when={shellInfo().version}>
      <View
        role="button"
        onPress={press}
        onMouseEnter={() => hover.set(true)}
        onMouseLeave={() => hover.set(false)}
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          paddingHorizontal: found() ? 10 : 4,
          paddingVertical: 3,
          borderWidth: found() ? 1 : 0,
          borderColor: hover() ? C.trimHi : C.trim,
          backgroundColor: found() ? "rgba(0,0,0,0.6)" : "transparent",
        }}
      >
        <If when={found()}>
          <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: C.unique }} />
        </If>
        <Text style={{ fontFamily: BODY, fontSize: 12, color: found() ? C.text : hover() ? "#fff3d0" : C.gold }}>{text()}</Text>
        <If when={updateState() === "ready"}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 2 }}>
            <Text style={{ fontFamily: BODY, fontSize: 12, color: C.unique }}>{props.t().restart}</Text>
            <Icon icon={ChevronRight} size={12} class={textIn(C.unique)} />
          </View>
        </If>
        <If when={updateState() === "failed"}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 2 }}>
            <Text style={{ fontFamily: BODY, fontSize: 12, color: C.unique }}>{props.t().manual}</Text>
            <Icon icon={ChevronRight} size={12} class={textIn(C.unique)} />
          </View>
        </If>
      </View>
    </If>
  );
}

// An install of Path of Building, as `Pob.installProgress` reports it.
interface InstallProgress {
  game: Game;
  phase: "downloading" | "unpacking" | "done" | "failed";
  done: number;
  total: number;
  message: string;
}

/** A group's name among a menu's items: small, dim, spaced capitals, not an item (it takes no focus). */
function MenuGroupLabel(props: { label: string; first?: boolean }) {
  return (
    <Text
      style={{
        paddingHorizontal: 12,
        paddingTop: props.first ? 4 : 10,
        paddingBottom: 3,
        fontFamily: DISPLAY,
        fontSize: 10,
        fontWeight: "600",
        letterSpacing: 2,
        color: C.dim,
      }}
    >
      {props.label.toUpperCase()}
    </Text>
  );
}

function CardMenuItem(props: { label: string; icon?: string; color?: string; checked?: boolean; onSelect: () => void; testID?: string }) {
  const active = { backgroundColor: "rgba(177,141,78,0.18)" };
  return (
    <MenuItem testID={props.testID} onSelect={props.onSelect} style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12, paddingVertical: 6 }} hoverStyle={active} focusStyle={active}>
      <If when={props.icon}>{(i) => <Icon icon={i()} size={14} class={textIn(C.gold)} />}</If>
      <Text style={{ flex: 1, fontFamily: BODY, fontSize: 13, color: props.color ?? C.text }}>{props.label}</Text>
      <If when={props.checked}>
        <Icon icon={Check} size={12} strokeWidth={3} class={textIn(C.gold)} />
      </If>
    </MenuItem>
  );
}

/** Whether the FPS overlay shows (the Tools menu's switch; POBT_FPS=1 at the start), for as long as POBT runs. */
const fpsOn = signal(!!Pob.devEnv("POBT_FPS"));
if (fpsOn()) setFpsEnabled(true);
const toggleFps = () => {
  fpsOn.set(!fpsOn());
  setFpsEnabled(fpsOn());
};

/** POB's running totals (`Pob.pobPerf`). */
type PobPerf = { frames: number; frame_us: number; published: number; items: number; clipped: number; paints: number; paint_us: number };

/**
 * The FPS overlay, at the window's top right under the title bar: the frames the window shows (NSH's monitor), and
 * while the classic Path of Building runs, what its frames cost each second: POB's own (`OnFrame` in Lua), the canvas
 * drawings made of them, and how many draw commands and clipped images (a layer each on Windows) a frame has.
 */
function FpsOverlay() {
  const pob = signal<{ fps: number; lua: number; paints: number; paint: number; items: number; clipped: number } | null>(null);
  let last: PobPerf | null = null;
  // A run of ticks per switch on: one switched off and on again within the second stops.
  let run = 0;
  const tick = (mine: number) => {
    if (!fpsOn() || mine !== run) return;
    const now = JSON.parse(Pob.pobPerf()) as PobPerf | null;
    if (now && last) {
      const frames = now.frames - last.frames;
      const paints = now.paints - last.paints;
      pob.set({
        fps: frames,
        lua: frames ? (now.frame_us - last.frame_us) / frames / 1000 : 0,
        paints,
        paint: paints ? (now.paint_us - last.paint_us) / paints / 1000 : 0,
        items: now.items,
        clipped: now.clipped,
      });
    } else if (!now) {
      pob.set(null);
    }
    last = now;
    setTimeout(() => tick(mine), 1000);
  };
  effect(() => {
    if (fpsOn()) {
      last = null;
      tick(++run);
    }
  });
  const line = { fontFamily: "monospace", fontSize: 11, color: "#d8f0c0" } as const;
  return (
    <If when={fpsOn()}>
      <View style={{ position: "absolute", top: TITLE_BAR + 8, right: 12, paddingHorizontal: 8, paddingVertical: 5, gap: 2, borderRadius: 4, backgroundColor: "rgba(0,0,0,0.72)", pointerEvents: "none" }}>
        <Text style={line}>
          {(() => {
            const s = perfStats();
            return s ? `UI ${Math.round(s.fps)} fps  dropped ${Math.round(s.dropped * 100)}%` : "UI …";
          })()}
        </Text>
        <If when={pob()}>
          {(p) => (
            <>
              <Text style={line}>{`PoB ${p().fps} fps  Lua ${p().lua.toFixed(1)} ms`}</Text>
              <Text style={line}>{`canvas ${p().paints}/s  record ${p().paint.toFixed(1)} ms`}</Text>
              <Text style={line}>{`${p().items} draws  ${p().clipped} clipped`}</Text>
            </>
          )}
        </If>
      </View>
    </If>
  );
}


const TITLE_BAR = 44;

/** A main tab of the bar: its name in the body face, as the bar's choices, gold; the one shown lit, with a gold rule
 * under it. */
function MainTabItem(props: { label: string; selected: boolean; onPress: () => void; testID?: string }) {
  const hover = signal(false);
  const lit = () => props.selected || hover();
  return (
    <View
      role="tab"
      accessibilityLabel={props.label}
      accessibilityState={{ selected: props.selected }}
      testID={props.testID}
      onPress={props.onPress}
      onMouseEnter={() => hover.set(true)}
      onMouseLeave={() => hover.set(false)}
      style={{ height: TITLE_BAR, justifyContent: "center", paddingHorizontal: 10 }}
    >
      <Text style={{ fontFamily: BODY, fontSize: 13, color: lit() ? "#fff3d0" : C.gold }}>{props.label}</Text>
      <View style={{ position: "absolute", left: 10, right: 10, bottom: 6, height: 2, borderRadius: 1, backgroundColor: props.selected ? C.gold : "transparent" }} />
    </View>
  );
}

/** The main tabs the bar keeps in its Tools menu: shown by the one open among them (lit, ruled), else by the menu's
 * name; the menu checks the one open. */
function ToolsTab(props: { label: string; tabs: { id: MainTab; label: string }[] }) {
  const open = signal(false);
  const hover = signal(false);
  const shown = () => props.tabs.find((x) => x.id === mainTab());
  const lit = () => !!shown() || hover() || open();
  return (
    <Menu
      offset={0}
      align="start"
      open={open()}
      onOpenChange={(e) => open.set(e.open)}
      popupStyle={{ minWidth: 160, padding: 4, backgroundColor: C.panel, borderWidth: 1, borderColor: C.trim, boxShadow: "0 8px 24px rgba(0,0,0,0.7)" }}
      trigger={
        <View
          role="tab"
          accessibilityLabel={props.label}
          accessibilityState={{ selected: !!shown(), expanded: open() }}
          testID="main-tools"
          onPress={() => open.set(true)}
          onMouseEnter={() => hover.set(true)}
          onMouseLeave={() => hover.set(false)}
          style={{ height: TITLE_BAR, flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 10 }}
        >
          <Text style={{ fontFamily: BODY, fontSize: 13, color: lit() ? "#fff3d0" : C.gold }}>{shown()?.label ?? props.label}</Text>
          <Icon icon={open() ? ChevronUp : ChevronDown} size={10} class={textIn(lit() ? "#fff3d0" : C.trimHi)} />
          <View style={{ position: "absolute", left: 10, right: 10, bottom: 6, height: 2, borderRadius: 1, backgroundColor: shown() ? C.gold : "transparent" }} />
        </View>
      }
    >
      <Each of={props.tabs} key={(x: { id: MainTab; label: string }) => x.id}>
        {(tab) => <CardMenuItem label={tab().label} checked={mainTab() === tab().id} onSelect={() => openTab(tab().id)} testID={`main-${tab().id.replace(":", "-")}`} />}
      </Each>
    </Menu>
  );
}

/** A choice of the bar as a dropdown: what is chosen (or only `icon`) and a chevron, and the choices in a menu, the
 * chosen one checked. Lit on hover, and washed while its menu is open. `segment`: a part of the bar's group, a little
 * lower. */
function BarMenu(props: {
  label: string;
  value: string;
  /** What the bar shows in place of the chosen item's label. */
  shown?: string;
  /** Shown in place of the words. */
  icon?: string;
  /** The most its words take on the bar, cut past it. */
  maxWidth?: number;
  segment?: boolean;
  items: { value: string; label: string }[];
  onChoose: (value: string) => void;
  /** Actions under the choices, apart from them. */
  actions?: { label: string; onSelect: () => void; testID?: string }[];
  testID?: string;
}) {
  const open = signal(false);
  const hover = signal(false);
  const shown = () => props.shown ?? props.items.find((i) => i.value === props.value)?.label ?? props.value;
  const lit = () => hover() || open();
  return (
    <Menu
      offset={6}
      align="end"
      open={open()}
      onOpenChange={(e) => open.set(e.open)}
      popupStyle={{ minWidth: 140, padding: 4, backgroundColor: C.panel, borderWidth: 1, borderColor: C.trim, boxShadow: "0 8px 24px rgba(0,0,0,0.7)" }}
      trigger={
        <View
          role="button"
          accessibilityLabel={props.label}
          accessibilityState={{ expanded: open() }}
          testID={props.testID}
          tooltip={props.icon && !open() ? <TooltipBubble text={shown()} /> : undefined}
          onPress={() => open.set(true)}
          onMouseEnter={() => hover.set(true)}
          onMouseLeave={() => hover.set(false)}
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
            height: props.segment ? 26 : 28,
            paddingHorizontal: props.icon ? 7 : 9,
            borderRadius: 3,
            backgroundColor: open() ? "rgba(216,189,133,0.18)" : hover() ? "rgba(216,189,133,0.08)" : "transparent",
            boxShadow: open() ? "inset 0 0 0 1px rgba(216,189,133,0.45)" : "none",
          }}
        >
          <If
            when={props.icon}
            else={<Text style={{ fontFamily: BODY, fontSize: 12, color: lit() ? "#fff3d0" : C.gold, maxWidth: props.maxWidth, numberOfLines: 1 }}>{shown()}</Text>}
          >
            {(i) => <Icon icon={i()} size={14} class={textIn(lit() ? "#fff3d0" : C.gold)} />}
          </If>
          <Icon icon={open() ? ChevronUp : ChevronDown} size={10} class={textIn(lit() ? "#fff3d0" : C.trimHi)} />
        </View>
      }
    >
      <Each of={props.items}>{(i) => <CardMenuItem label={i().label} checked={i().value === props.value} onSelect={() => props.onChoose(i().value)} testID={props.testID && `${props.testID}-${i().value}`} />}</Each>
      <If when={props.actions?.length}>
        <View style={{ height: 1, marginVertical: 4, backgroundColor: C.trim }} />
        <Each of={props.actions!}>{(a) => <CardMenuItem label={a().label} onSelect={a().onSelect} testID={a().testID} />}</Each>
      </If>
    </Menu>
  );
}

/** POBT Pro's way in on the bar: a crown and its name in red, to stand apart from the bar's gold choices; the crown
 * alone (`iconOnly`) on a narrow bar. */
function ProButton(props: { iconOnly: boolean; onPress: () => void }) {
  const hover = signal(false);
  const color = () => (hover() ? "#f08a74" : C.red);
  return (
    <View
      role="button"
      accessibilityLabel={proLabel()}
      testID="bar-pro"
      tooltip={props.iconOnly ? <TooltipBubble text={proLabel()} /> : undefined}
      onPress={props.onPress}
      onMouseEnter={() => hover.set(true)}
      onMouseLeave={() => hover.set(false)}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        height: 28,
        paddingHorizontal: props.iconOnly ? 7 : 9,
        borderRadius: 3,
        backgroundColor: hover() ? "rgba(224,96,74,0.12)" : "transparent",
      }}
    >
      <Icon icon={Crown} size={15} class={textIn(color())} />
      <If when={!props.iconOnly}>
        <Text style={{ fontFamily: BODY, fontSize: 12, fontWeight: "600", color: color() }}>Pro</Text>
      </If>
    </View>
  );
}

/** The app's menu, at the bar's end: the release notes, sharing POBT on Twitter, connecting an AI agent over MCP, POBT's site. */
function AppMenu(props: { t: () => Strings }) {
  const open = signal(false);
  const hover = signal(false);
  const lit = () => hover() || open();
  const pobReady = () => !!pobUpdate.state()?.available;
  const share = () => Pob.openUrl(`https://twitter.com/intent/tweet?text=${encodeURIComponent(props.t().shareText)}&url=${encodeURIComponent(SITE)}`);
  return (
    <Menu
      offset={6}
      align="end"
      open={open()}
      onOpenChange={(e) => open.set(e.open)}
      popupStyle={{ minWidth: 180, padding: 4, backgroundColor: C.panel, borderWidth: 1, borderColor: C.trim, boxShadow: "0 8px 24px rgba(0,0,0,0.7)" }}
      trigger={
        <View
          role="button"
          accessibilityLabel={props.t().appMenu}
          accessibilityState={{ expanded: open() }}
          testID="bar-app-menu"
          tooltip={open() ? undefined : <TooltipBubble text={props.t().appMenu} />}
          onPress={() => open.set(true)}
          onMouseEnter={() => hover.set(true)}
          onMouseLeave={() => hover.set(false)}
          style={{
            width: 28,
            height: 28,
            alignItems: "center",
            justifyContent: "center",
            borderRadius: 3,
            backgroundColor: open() ? "rgba(216,189,133,0.18)" : hover() ? "rgba(216,189,133,0.08)" : "transparent",
            boxShadow: open() ? "inset 0 0 0 1px rgba(216,189,133,0.45)" : "none",
          }}
        >
          <Icon icon={MenuIcon} size={16} class={textIn(lit() ? "#fff3d0" : C.gold)} />
          {/* an update of Path of Building is ready, or on its way */}
          <If when={pobReady() || pobUpdating()}>
            <View style={{ position: "absolute", top: 4, right: 4, width: 6, height: 6, borderRadius: 3, backgroundColor: C.unique }} />
          </If>
        </View>
      }
    >
      {/* POBT itself: what is new, its updates, its site, a word of it */}
      <CardMenuItem icon={ScrollText} label={props.t().releaseNotes} onSelect={openReleaseNotes} testID="app-menu-release-notes" />
      {/* the title bar's update badge, kept here too: only a released version has one to check */}
      <If when={shellInfo().version}>
        <CardMenuItem icon={RefreshCw} label={props.t().check} onSelect={checkUpdates} testID="app-menu-check-update" />
      </If>
      {/* both games' Path of Building */}
      <CardMenuItem icon={Download} label={pobUpdateLabel()} color={pobReady() ? C.unique : undefined} onSelect={() => void updatePobs()} testID="app-menu-update-pob" />
      <CardMenuItem icon={ExternalLink} label={props.t().website} onSelect={() => Pob.openUrl(SITE)} testID="app-menu-website" />
      <CardMenuItem icon={Share2} label={props.t().shareTwitter} onSelect={share} testID="app-menu-share" />
      <MenuRule />
      {/* tools: the AIs' way in, the translation check, the frame rate */}
      <CardMenuItem icon={Plug} label="MCP" onSelect={openMcp} testID="bar-mcp" />
      {/* the open build's words the dictionary lacks, translated by an AI on this machine: in the build editor */}
      <If when={editorLanguage()}>
        {(lang) => (
          <CardMenuItem
            icon={Languages}
            label={trCheckStrings(lang()).open}
            onSelect={() => {
              openTab("pob");
              translationCheck.set(true);
            }}
            testID="app-menu-translation-check"
          />
        )}
      </If>
      <CardMenuItem icon={Gauge} label="FPS" checked={fpsOn()} onSelect={toggleFps} testID="app-menu-fps" />
      <MenuRule />
      <CardMenuItem icon={LogOut} label={props.t().quit} onSelect={() => Application.quit()} testID="app-menu-quit" />
    </Menu>
  );
}

/** A line between the app menu's groups. */
function MenuRule() {
  return <View style={{ height: 1, marginVertical: 4, backgroundColor: C.trim }} />;
}

/** Counts the changes of the accounts kept: what lists them lists them again. */
const accountsSeen = signal(0);
onAccountsChanged(() => accountsSeen.update((n) => n + 1));

/** Narrower than this (its window controls left out), the title bar cuts the league's name shorter and shows Pro by
 * its icon alone. */
const NARROW_BAR = 1280;

/** The league menu's value for an account whose character is followed: no league's id starts so. */
const FOLLOW = "follow:";

/** The main tabs the bar shows as tabs: the home, Path of Building, the market and the characters; the others are in
 * its Tools menu (ToolsTab). */
const BAR_TABS = new Set<MainTab>(["home", "pob", "market", "characters"]);

/** The characters: in the build editor's list; the classic Path of Building, which has none, keeps a page of them. */
function openCharacters() {
  if (appSettings().legacy) return openTab("characters");
  showEditorView("list");
  showCharacters.set(true);
  openTab("pob");
}

/** The main tabs: the home, Path of Building, the market, the price patch, the leveling, the characters, the Atlas tree (Path of
 * Exile 1's only), then the tools POBT Pro registers. Reactive. */
function mainTabs(t: () => Strings): { id: MainTab; label: string }[] {
  return [
    { id: "home" as MainTab, label: t().home },
    { id: "pob" as MainTab, label: t().pob },
    { id: "market" as MainTab, label: marketLabel() },
    { id: "patch" as MainTab, label: patchLabel() },
    { id: "filters" as MainTab, label: filterLabel() },
    { id: "leveling" as MainTab, label: levelingLabel() },
    ...(appSettings().legacy ? [{ id: "characters" as MainTab, label: accountStrings(currentLanguage()).open }] : []),
    ...(appGame() === "poe1" ? [{ id: "atlas" as MainTab, label: atlasLabel() }] : []),
    ...tools().map((tool) => ({ id: `tool:${tool.id}` as MainTab, label: tool.label() })),
  ];
}

/**
 * The bar over every screen, the window dragged by it: POBT, then the main tabs (the one shown lit) and what the tab
 * shown adds (`extra`: the build editor's way back to its builds, its translation check), then the game, the market's
 * realm and league (one group), and the language chosen for the whole app, POBT Pro and the app's menu; the screens'
 * state, the update and the version are on the status bar at the foot (StatusBar). Over a screen of its own (POBT Pro's), the way back in place of the tabs and the choices.
 */
function TitleBar(props: {
  t: () => Strings;
  solid?: boolean;
  /** Over a screen of its own: the way back, and its label. */
  onBack?: () => void;
  backLabel?: string;
  /** The main tabs and the app's choices. */
  tabs?: boolean;
  extra?: JSX.Element;
  onPro?: () => void;
}) {
  const backHover = signal(false);
  const win = currentWindow();
  const barWidth = signal(Infinity);
  const narrow = () => barWidth() - win.titleBar().left - win.titleBar().right < NARROW_BAR;
  const realmItems = () =>
    realmsOf(appGame())
      .filter((r) => r.id === marketRealm(appGame()).id || r.host === realmsOf(appGame())[0].host || isTencent(r))
      .map((r) => ({ value: r.id, label: (marketT as unknown as (key: string) => string)(`market.realms.${r.id.replace(/-poe2$/, "")}`) }));
  // The market's league: its site's current one (followed as leagues change), or one locked to (Standard, hardcore…);
  // a league locked to that the site no longer lists stays shown, said ended, until another is chosen.
  // A Tencent league's name (its site's, in Chinese) in the words of the interface's language, when that is not Chinese
  const leagueText = (name: string) => {
    if (!isTencent(marketRealm(appGame())) || (appSettings().language ?? "").startsWith("zh")) return name;
    const words = marketT as unknown as (key: string, options?: Record<string, unknown>) => string;
    return tencentLeagueIn(name, {
      season: (n) => words("market.tencentSeason", { n }),
      standard: words("market.tencentStandard"),
      ruthless: words("market.tencentRuthless"),
      hardcore: words("market.tencentHardcore"),
    });
  };
  const leagueItems = () => {
    const words = marketT as unknown as (key: string, options?: Record<string, unknown>) => string;
    const list = marketLeagues(appGame()) ?? [];
    const now = currentLeague(list);
    const lock = marketLeagueLock(appGame());
    const realm = marketRealm(appGame()).id;
    const account = followOf(realm);
    const follow = followState(realm, list);
    accountsSeen();
    // an account followed stays to see once it is forgotten
    const accounts = [...new Set([...followAccounts(realm), ...(account !== null ? [account] : [])])];
    const followLabel = (name: string) => {
      const played = name === account && follow?.character ? `${follow.character} · ${leagueText(follow.league ?? follow.missing ?? "")}` : name;
      return played ? words("market.leagueFollow", { who: played }) : words("market.leagueFollowPlayed");
    };
    return [
      { value: "", label: now ? words("market.leagueAuto", { league: leagueText(now) }) : words("market.leagueCurrent") },
      ...(lock && list.length && !list.some((l) => l.id === lock) ? [{ value: lock, label: words("market.leagueEnded", { league: leagueText(lock) }) }] : []),
      ...(lock && !list.length ? [{ value: lock, label: leagueText(lock) }] : []),
      ...accounts.map((name) => ({ value: FOLLOW + name, label: followLabel(name) })),
      ...list.map((l) => ({ value: l.id, label: leagueText(l.text) })),
    ];
  };
  // The league alone, for a narrow bar: where it comes from is in the menu.
  const leagueName = () => {
    const list = marketLeagues(appGame()) ?? [];
    const follow = followState(marketRealm(appGame()).id, list);
    const id = follow ? (follow.league ?? follow.missing) : (marketLeagueLock(appGame()) ?? currentLeague(list));
    const name = list.find((l) => l.id === id)?.text ?? id;
    return name ? leagueText(name) : marketT("market.leagueCurrent");
  };
  const languageItems = () => {
    const available = new Set<string>(JSON.parse(Pob.languages()).map((l: { value: string }) => l.value));
    return LANGUAGES.filter((l) => l.value === null || available.has(l.value)).map((l) => ({ value: l.value ?? "en", label: l.name }));
  };
  return (
    <View
      onLayout={(e) => barWidth.set(e.bounds.size.width)}
      desktop={{ windowDrag: true }}
      testID="title-bar"
      style={{
        height: TITLE_BAR,
        flexDirection: "row",
        alignItems: "center",
        gap: 10,
        paddingLeft: win.titleBar().left + 20,
        paddingRight: win.titleBar().right + 12,
        backgroundColor: props.solid ? "#07080a" : "transparent",
        borderBottomWidth: props.solid ? 1 : 0,
        borderColor: "rgba(177,141,78,0.18)",
      }}
    >
      {/* POBT's mark, not a link: pressed by mistake as the window is dragged by it */}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginRight: 8, pointerEvents: "none" }}>
        <Image src={icon} style={{ width: 24, height: 24 }} />
        <Text style={{ fontFamily: DISPLAY, fontSize: 14, fontWeight: "600", letterSpacing: 4, color: C.gold, textShadow: "0 1px 2px #000" }}>
          POBT
        </Text>
      </View>
      <If when={props.onBack}>
        {(back) => (
          <View
            role="button"
            onPress={() => back()()}
            onMouseEnter={() => backHover.set(true)}
            onMouseLeave={() => backHover.set(false)}
            // a framed plate, so the way back reads as a button over any screen's background
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
              paddingVertical: 5,
              paddingLeft: 8,
              paddingRight: 12,
              borderWidth: 1,
              borderRadius: 3,
              borderColor: backHover() ? C.gold : C.trim,
              backgroundColor: backHover() ? "rgba(216,189,133,0.12)" : "rgba(0,0,0,0.45)",
            }}
          >
            <Icon icon={ChevronLeft} size={14} strokeWidth={3} class={textIn(backHover() ? "#fff3d0" : C.gold)} />
            <Text
              style={{
                fontFamily: DISPLAY,
                fontSize: 12,
                fontWeight: "600",
                letterSpacing: 2,
                color: backHover() ? "#fff3d0" : C.gold,
                textShadow: backHover() ? "0 0 10px rgba(240,220,170,0.8)" : "none",
              }}
            >
              {(props.backLabel ?? props.t().back).toUpperCase()}
            </Text>
          </View>
        )}
      </If>
      <If when={props.tabs && mainTab() !== "home"}>
        {/* Too narrow for them all (the least window on Windows, its controls at the right), the tabs scroll sideways
            rather than push the bar's end under the window controls. */}
        <Scroll horizontal scrollbar={false} style={{ flexShrink: 1, minWidth: 0 }}>
          <View role="tablist" style={{ flexDirection: "row", alignItems: "center" }}>
            <Each of={mainTabs(props.t).filter((x) => BAR_TABS.has(x.id))} key={(x: { id: MainTab; label: string }) => x.id}>
              {(tab) => <MainTabItem label={tab().label} selected={mainTab() === tab().id} onPress={() => openTab(tab().id)} testID={`main-${tab().id.replace(":", "-")}`} />}
            </Each>
            <ToolsTab label={props.t().tools} tabs={mainTabs(props.t).filter((x) => !BAR_TABS.has(x.id))} />
          </View>
        </Scroll>
        {props.extra}
      </If>
      <View style={{ flex: 1 }} />
      <If when={props.tabs}>
        {/* What the app works on, side by side: the game, the market's realm, its league */}
        <View style={{ flexDirection: "row", alignItems: "center", flexShrink: 0 }}>
          <BarMenu
            segment
            label={props.t().games.Poe1}
            value={appGame()}
            items={[
              { value: "poe1", label: "POE1" },
              { value: "poe2", label: "POE2" },
            ]}
            onChoose={(g) => chooseAppGame(g as "poe1" | "poe2")}
            testID="bar-game"
          />
          <BarMenu
            segment
            label="realm"
            value={marketRealm(appGame()).id}
            items={realmItems()}
            onChoose={(id) => chooseMarketRealm(appGame(), id)}
            // Tencent's sign-in, with Tencent's realm chosen only: the other realms need none
            actions={isTencent(marketRealm(appGame())) ? [{ label: accountsSeen() >= 0 && Pob.priceSession("tencent") ? props.t().tencentSignedIn : props.t().tencentSession, onSelect: () => openSessionDialog(), testID: "bar-tencent-session" }] : []}
            testID="bar-realm"
          />
          {/* the league by its name alone; where it comes from (the current one, locked, followed) is in the menu */}
          <BarMenu
            segment
            label="league"
            value={((account) => (account !== null ? FOLLOW + account : (marketLeagueLock(appGame()) ?? "")))(followOf(marketRealm(appGame()).id))}
            shown={leagueName()}
            maxWidth={narrow() ? 90 : 160}
            items={leagueItems()}
            onChoose={(id) => (id.startsWith(FOLLOW) ? followMarketLeague(appGame(), id.slice(FOLLOW.length)) : lockMarketLeague(appGame(), id || null))}
            testID="bar-league"
          />
        </View>
        <BarMenu
          label="language"
          icon={Globe}
          value={appSettings().language ?? "en"}
          items={languageItems()}
          onChoose={(v) => (saveSettings({ language: v === "en" ? null : v }), useLanguageOnce())}
          testID="bar-language"
        />
      </If>
      {/* POBT Pro, on the bar of every screen but its own: quiet, as its pages are where it is shown */}
      <If when={props.onPro}>
        {(pro) => <ProButton iconOnly={!!props.tabs && narrow()} onPress={() => pro()()} />}
      </If>
      {/* the app's menu last, nearest the window's controls */}
      <If when={props.tabs}>
        <AppMenu t={props.t} />
      </If>
    </View>
  );
}

/** The icon of a feature's entry on the home. */
const ENTRY_ICONS: Partial<Record<MainTab, string>> = { characters: Users, filters: Funnel, market: ChartCandlestick, patch: WandSparkles, leveling: Route, atlas: MapIcon };

/** An entry of the home: a feature on a panel framed by the double trim line (the game cards' of old), its icon, its
 * name in the display face and a line of what it is; the trim lit and a cold glow on hover. Smaller than POB's. */
function HomeEntry(props: { label: string; hint?: string; icon?: string; onPress: () => void; testID?: string }) {
  const hover = signal(false);
  return (
    <View
      role="button"
      accessibilityLabel={props.label}
      testID={props.testID}
      onPress={props.onPress}
      onMouseEnter={() => hover.set(true)}
      onMouseLeave={() => hover.set(false)}
      style={{
        width: 236,
        minHeight: 168,
        alignItems: "center",
        justifyContent: "flex-start",
        gap: 12,
        paddingHorizontal: 20,
        paddingVertical: 22,
        borderWidth: 1,
        borderColor: hover() ? C.trimHi : C.trim,
        backgroundColor: C.panel,
        boxShadow: hover()
          ? "inset 0 0 0 3px rgba(0,0,0,0.7), inset 0 0 0 4px rgba(177,141,78,0.45), 0 0 30px rgba(140,170,220,0.2)"
          : "inset 0 0 0 3px rgba(0,0,0,0.7), inset 0 0 0 4px rgba(107,82,44,0.35), 0 12px 30px rgba(0,0,0,0.7)",
        userSelect: "none",
      }}
    >
      <If when={props.icon}>{(i) => <Icon icon={i()} size={26} class={textIn(hover() ? "#fff3d0" : C.gold)} />}</If>
      {/* two lines' room, so the icons and the rules line up across the cards whatever the names' length */}
      <View style={{ minHeight: 44, justifyContent: "center" }}>
        <Text style={{ fontFamily: DISPLAY, fontSize: 16, fontWeight: "700", letterSpacing: 2, textAlign: "center", color: hover() ? "#fff3d0" : C.gold, textShadow: "0 1px 2px #000" }}>{props.label}</Text>
      </View>
      <Rule width={150} dim={!hover()} />
      <If when={props.hint}>
        <Text style={{ fontFamily: BODY, fontSize: 12, color: C.muted, textAlign: "center", numberOfLines: 2 }}>{props.hint}</Text>
      </If>
    </View>
  );
}

/** The home's entries: the main tabs but itself, Path of Building (its own button) and Pro's tools; and the characters,
 * tab or not. Reactive. */
function homeEntries(t: () => Strings): { id: MainTab; label: string }[] {
  const list = mainTabs(t).filter((x) => !["home", "pob", "characters", "atlas"].includes(x.id) && !x.id.startsWith("tool:"));
  return [...list, { id: "characters", label: accountStrings(currentLanguage()).open }, ...mainTabs(t).filter((x) => x.id === "atlas")];
}

/** The home: POBT's title, its main features as large entries (the bar's tabs once one is open), then the links. The
 * choices of the whole app that are not the bar's are in the status bar under it (`AppOptions`), the FPS in the app
 * menu. */
function Launcher() {
  const settings = appSettings as () => Settings;
  const t = () => strings(settings().language);
  const update = (change: Partial<Settings>) => saveSettings(change);
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Gate />

      <View style={{ flex: 1, paddingHorizontal: 72, paddingTop: TITLE_BAR + 40, paddingBottom: 16, gap: 32, justifyContent: "center" }}>
        {/* Title */}
        <View style={{ alignItems: "center", gap: 4 }}>
          <Image src={title} style={{ width: 760, height: 104.5 }} accessibilityLabel="Path of Building" />
          <Rule width={560} />
          <View style={{ paddingHorizontal: 64, paddingVertical: 10, backgroundImage: "radial-gradient(ellipse closest-side, rgba(0,0,0,0.55), rgba(0,0,0,0.35) 45%, rgba(0,0,0,0.12) 75%, rgba(0,0,0,0))" }}>
            <Text style={{ fontFamily: BODY, fontSize: 14, color: C.text, textShadow: "0 0 3px #000, 0 0 8px #000, 0 0 14px #000, 0 1px 2px #000" }}>{t().subtitle}</Text>
          </View>
        </View>

        {/* Path of Building first, on the red plaque; the other features under it, each opening its tab */}
        <View style={{ alignItems: "center", gap: 36 }}>
          <PrimaryButton label={t().start} onPress={() => openTab("pob")} testID="home-pob" />
          <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 28 }}>
            <Each of={homeEntries(t)} key={(x: { id: MainTab; label: string }) => x.id}>
              {(x) => (
                <HomeEntry
                  label={x().label}
                  hint={x().id === "filters" ? "NeverSink · PoE 1 / 2" : (t().entryHints as Record<string, string>)[x().id]}
                  icon={ENTRY_ICONS[x().id]}
                  onPress={() => (x().id === "characters" ? openCharacters() : openTab(x().id))}
                  testID={`home-${x().id.replace(":", "-")}`}
                />
              )}
            </Each>
          </View>
        </View>

      </View>

      {/* Footer */}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 16, paddingHorizontal: 32, paddingVertical: 14 }}>
        <Link label={LINKS[0].label} url={LINKS[0].url} />
        <Dot />
        <Link label={LINKS[1].label} url={LINKS[1].url} />
        <Dot />
        <Link label={LINKS[2].label} url={LINKS[2].url} />
        <View style={{ flex: 1 }} />
        <Each of={launcherItems()}>
          {(item) => (
            <>
              <TextLink label={item().label()} size={13} onPress={item().onPress} />
              <Dot />
            </>
          )}
        </Each>
        <Link label="POBT" url={SITE} />
        <Dot />
        <Link label="GitHub" url={REPO} />
      </View>
    </View>
  );
}

/** The Path of Building of each game, a settings page of the POB tab: its version and folder, or that there is
 * none; install it (from its release, downloaded), choose its folder, open it, or forget it. The POB tab shows it until
 * the game chosen has its Path of Building, and from the build list's Configure PoB. */
function PobSetup(props: { t: () => Strings; onDone?: () => void }) {
  const settings = appSettings as () => Settings;
  const t = props.t;
  const update = (change: Partial<Settings>) => saveSettings(change);
  const pick = async (game: (typeof GAMES)[number]) => {
    const dir = await Pob.pickDir();
    if (!dir) return;
    if (!Pob.isPobDir(dir, game.key)) {
      say(t().notPobDir(dir, t().games[game.id]), true);
      return;
    }
    update(game.id === "Poe1" ? { poe1_dir: dir } : { poe2_dir: dir });
  };
  // Forgets the game's folder: as on a first run, until one is chosen or found again.
  const reset = (game: (typeof GAMES)[number]) => update(game.id === "Poe1" ? { poe1_dir: null } : { poe2_dir: null });
  // Installing Path of Building: its progress, polled while it runs; done, its folder is the game's.
  const installing = signal<InstallProgress | null>(null);
  const watchInstall = () => {
    const json = Pob.installProgress();
    const p: InstallProgress | null = json ? JSON.parse(json) : null;
    installing.set(p);
    if (p?.phase === "done") update(p.game === "Poe1" ? { poe1_dir: p.message } : { poe2_dir: p.message });
    else if (p && p.phase !== "failed") setTimeout(watchInstall, 250);
  };
  const install = (game: (typeof GAMES)[number]) => {
    Pob.install(game.key);
    watchInstall();
  };
  watchInstall();
  const status = (p: InstallProgress) => {
    if (p.phase === "failed") return `${t().installFailed}: ${p.message}`;
    if (p.phase === "unpacking") return t().unpacking(p.total ? Math.floor((p.done / p.total) * 100) : 0);
    const mb = (n: number) => Math.round(n / 1048576);
    return t().installing(mb(p.done), mb(p.total));
  };
  return (
    <View class="flex-1 bg-background">
      <View class="h-12 flex-row items-center gap-3 border-b border-border bg-card px-4">
        {/* Back to the builds, once the game chosen has its Path of Building */}
        <If when={props.onDone && dirOf(settings(), settings().game)}>
          <UiButton label={launcherT("backToBuilds")} icon="chevron-left" variant="ghost" size="sm" onPress={() => props.onDone?.()} testID="config-back" />
          <View class="h-6 w-px bg-border" />
        </If>
        <Text role="header" style={{ fontFamily: DISPLAY, fontSize: 18, letterSpacing: 3, color: C.gold }}>
          {launcherT("pobConfigure")}
        </Text>
      </View>
      <Scroll class="flex-1" contentClass="gap-4 p-4">
        <Each of={GAMES}>
          {(g) => {
            const dir = () => dirOf(settings(), g().id);
            const version = () => (dir() ? Pob.pobVersion(dir()!) : "");
            const own = () => {
              const p = installing();
              return p && p.game === g().id && p.phase !== "done" ? p : null;
            };
            const busy = () => own()?.phase === "downloading" || own()?.phase === "unpacking";
            return (
              <UiCard title={t().games[g().id]} bodyClass="p-4 gap-3" testID={`pob-setup-${g().key}`}>
                <View class="flex-row items-center gap-3">
                  <Text style={{ fontFamily: BODY, fontSize: 13, color: dir() ? C.text : C.red, flex: 1 }}>{dir() ?? t().notFound}</Text>
                  <If when={version()}>
                    <Text style={{ fontFamily: BODY, fontSize: 12, color: C.muted }}>v{version()}</Text>
                  </If>
                </View>
                <If when={own()}>
                  {(p) => (
                    <View class="gap-1.5">
                      <If when={p().phase !== "failed"}>
                        <UiProgressBar value={p().total ? p().done / p().total : null} />
                      </If>
                      <Text style={{ fontFamily: BODY, fontSize: 12, color: p().phase === "failed" ? C.red : C.muted }}>{status(p())}</Text>
                    </View>
                  )}
                </If>
                <View class="flex-row items-center gap-2">
                  <If when={!dir()}>
                    <UiButton label={t().install} icon="download" variant="primary" size="sm" busy={busy()} onPress={() => install(g())} />
                  </If>
                  <UiButton label={t().pick} icon="folder-open" size="sm" disabled={busy()} onPress={() => void pick(g())} />
                  <If when={dir()}>
                    <UiButton label={t().openFolder} size="sm" variant="ghost" onPress={() => Pob.openDir(dir()!)} />
                    <UiButton label={t().reset} size="sm" variant="ghost" onPress={() => reset(g())} />
                  </If>
                </View>
              </UiCard>
            );
          }}
        </Each>
      </Scroll>
    </View>
  );
}

/** A proxy address `proxy::manual_url` takes: `http://host:port` or `socks5://host:port` (the scheme may be left out). */
const PROXY_ADDRESS = /^\s*((http|socks5?):\/\/)?([^/@\s]+@)?[^/:@\s]+:\d{1,5}\/?\s*$/i;

/** What the start applied, and what the automatic choice finds: read once, as the launcher shows. */
const proxyStatus: ProxyStatus = JSON.parse(Pob.proxyStatus());
// POBT's MCP server listens from the start, unless turned off in its guide.
startMcp();

/** The launcher's proxy choice, beside the GitHub mirror's: a menu of automatic (the system's), none and manual. */
function ProxyChoice(props: { settings: () => Settings; update: (change: Partial<Settings>) => void; compact?: boolean }) {
  const open = signal(false);
  const mode = () => props.settings().proxy ?? "Auto";
  const names: Record<ProxyMode, () => string> = {
    Auto: () => launcherT("proxyAuto"),
    Off: () => launcherT("proxyOff"),
    Manual: () => launcherT("proxyManual"),
  };
  const choose = (m: ProxyMode) => {
    props.update({ proxy: m });
    Pob.saveSettings(JSON.stringify(props.settings()));
  };
  return (
    <Menu
      offset={4}
      align="center"
      open={open()}
      onOpenChange={(e) => open.set(e.open)}
      popupStyle={{ minWidth: 180, padding: 4, backgroundColor: C.panel, borderWidth: 1, borderColor: C.trim, boxShadow: "0 8px 24px rgba(0,0,0,0.7)" }}
      trigger={
        <View
          role="button"
          tooltip={<TooltipBubble text={launcherT("proxyHint")} />}
          accessibilityLabel={launcherT("proxy")}
          onPress={() => open.set(true)}
          testID="proxy-choice"
          style={{ flexDirection: "row", alignItems: "center", gap: props.compact ? 4 : 6, paddingVertical: props.compact ? 2 : 4 }}
        >
          <Text
            style={{
              fontFamily: BODY,
              fontSize: props.compact ? 12 : 14,
              color: props.compact ? C.dim : C.text,
              textShadow: props.compact ? undefined : "0 0 3px #000, 0 1px 2px #000",
            }}
          >
            {`${launcherT("proxyShort")}${/^zh/.test(currentLanguage() ?? "") ? "：" : ": "}${mode() === "Auto" ? launcherT("proxyAutoShort") : names[mode()]()}`}
          </Text>
          <Icon icon={ChevronDown} size={props.compact ? 12 : 14} class={textIn(C.gold)} />
        </View>
      }
    >
      <Each of={["Auto", "Off", "Manual"] as ProxyMode[]}>
        {(m) => <CardMenuItem label={names[m()]()} checked={mode() === m()} onSelect={() => choose(m())} />}
      </Each>
    </Menu>
  );
}

/** Under the start options: what the proxy choice amounts to (the system's proxy automatic finds, or a PAC script it
 * cannot use), the manual address, and that a change takes effect when POBT starts again. */
/** The proxy chosen: `input`, the address of a manual one (beside the choice); `words`, what is applied and whether
 * POBT must start again for it (in the footer, on a translucent plate). */
function ProxyStatusLine(props: { settings: () => Settings; update: (change: Partial<Settings>) => void; part: "input" | "words" }) {
  const mode = () => props.settings().proxy ?? "Auto";
  const address = () => props.settings().proxy_address ?? "";
  const words = () => {
    const s = proxyStatus;
    if (mode() === "Off") return { text: launcherT("proxyDirect"), warn: false };
    if (mode() === "Manual") return PROXY_ADDRESS.test(address()) ? null : { text: launcherT("proxyInvalid"), warn: !!address().trim() };
    if (s.env) return { text: launcherT("proxyEnv").replace("{env}", s.env), warn: false };
    if (s.system === "proxy") return { text: launcherT("proxySystem").replace("{proxy}", s.systemProxy.replace("http://", "")), warn: false };
    if (s.system === "pac") return { text: launcherT("proxyPac"), warn: true };
    return { text: launcherT("proxyNone"), warn: false };
  };
  // A choice other than the one this POBT started with: the HTTP stacks keep the proxy they were made with.
  const changed = () =>
    mode() !== (proxyStatus.mode ?? "Auto") || (mode() === "Manual" && address().trim() !== (proxyStatus.address ?? "").trim());
  return (
    <If when={props.part === "words" || mode() === "Manual"}>
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10, minWidth: 0, flexShrink: 1 }}>
      <If when={props.part === "input" && mode() === "Manual"}>
        <View style={{ width: 220, backgroundColor: "rgba(0,0,0,0.6)", borderWidth: 1, borderColor: C.trim }}>
          <Input
            value={address()}
            onChange={(e) => {
              props.update({ proxy_address: e.value });
              Pob.saveSettings(JSON.stringify(props.settings()));
            }}
            placeholder={launcherT("proxyAddress")}
            accessibilityLabel={launcherT("proxy")}
            autoCapitalize="none"
            autoCorrect={false}
            style={{ height: 20, paddingHorizontal: 6, fontFamily: BODY, fontSize: 11, color: C.text, placeholderColor: C.dim, caretColor: C.goldHi }}
          />
        </View>
      </If>
      <If when={props.part === "words" && (words() || changed())}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, minWidth: 0, flexShrink: 1 }}>
          <If when={words()}>{(w) => <Text style={{ fontFamily: BODY, fontSize: 11, color: w().warn ? C.unique : C.dim, flexShrink: 1 }}>{w().text}</Text>}</If>
          <If when={changed()}>
            <Text style={{ fontFamily: BODY, fontSize: 11, color: C.gold }}>{launcherT("proxyRestart")}</Text>
            <TextLink label={launcherT("proxyRestartNow")} size={11} onPress={() => Pob.relaunch()} />
          </If>
        </View>
      </If>
    </View>
    </If>
  );
}

// The sites a guide's step names, and their addresses: a link where it names one.
const SITES: [string, string][] = [
  ["poe.game.qq.com", TENCENT_SITE],
  ["pathofexile.com", PC_SITE],
];

/** A step of the POESESSID guide: its text, the site it names a link to it. */
function GuideStep(props: { text: string }) {
  const style = { fontFamily: BODY, fontSize: 14, color: C.text, lineHeight: 22 };
  const site = () => SITES.find(([domain]) => props.text.includes(domain));
  return (
    <If when={site()} else={<Text style={{ ...style, flex: 1 }}>{props.text}</Text>}>
      {(found) => {
        const [before, after] = props.text.split(found()[0]);
        return (
          <View style={{ flex: 1, flexDirection: "row", flexWrap: "wrap", alignItems: "center" }}>
            <Text style={style}>{before}</Text>
            <TextLink label={found()[0]} size={14} onPress={() => Pob.openUrl(found()[1])} />
            <Text style={style}>{after}</Text>
          </View>
        );
      }}
    </If>
  );
}

/** A choice among a few, as the language buttons: framed, the chosen one lit. */
function Chip(props: { label: string; selected: boolean; onPress: () => void }) {
  const hover = signal(false);
  return (
    <View
      role="button"
      onPress={props.onPress}
      onMouseEnter={() => hover.set(true)}
      onMouseLeave={() => hover.set(false)}
      style={{
        userSelect: "none",
        paddingHorizontal: 10,
        paddingVertical: 5,
        borderWidth: 1,
        borderColor: props.selected ? C.trimHi : hover() ? C.trim : "rgba(107,82,44,0.45)",
        backgroundColor: props.selected ? "rgba(177,141,78,0.22)" : "rgba(0,0,0,0.45)",
      }}
    >
      <Text style={{ fontFamily: BODY, fontSize: 12, color: props.selected ? "#fff3d0" : C.muted }}>{props.label}</Text>
    </View>
  );
}

/** Where to save the build just made, in POB's builds folder, shown as a tree: a folder for a new build (named
 * after the character, to begin with), or a build there to replace. `onClose` hears where it was saved, or null. */
function SaveTree(props: { s: AccountStrings; name: string; onClose: (saved: string | null) => void }) {
  const data: { root: string; tree: BuildEntry[] } = JSON.parse(Pob.builds() || '{"root":"","tree":[]}');
  const opened = signal<string[]>([]);
  // The folder chosen ("": the builds folder itself), or the build to replace.
  const folder = signal("");
  const file = signal<string | null>(null);
  const name = signal(props.name);

  const rows = () => treeRows(data.tree, opened(), 1);
  const press = (entry: BuildEntry) => {
    if (!entry.dir) {
      file.set(entry.path);
      return;
    }
    file.set(null);
    folder.set(entry.path);
    opened.set(opened().includes(entry.path) ? opened().filter((x) => x !== entry.path) : [...opened(), entry.path]);
  };
  const target = () => file() ?? (folder() ? `${folder()}/${name().trim()}` : name().trim());
  const save = () => {
    if (!file() && !name().trim()) return;
    const saved = Pob.saveBuild(target());
    if (saved.startsWith("error: ")) say(saved.slice("error: ".length), true);
    else props.onClose(saved);
  };

  return (
    <View
      onPress={() => props.onClose(null)}
      style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.6)", alignItems: "center", justifyContent: "center" }}
    >
      <View onPress={() => {}} style={{ ...PANEL, width: 560, gap: 12 }}>
        <Text style={{ fontFamily: DISPLAY, fontSize: 18, fontWeight: "700", color: C.goldHi }}>{props.s.save.title}</Text>
        <Text style={{ fontFamily: BODY, fontSize: 12, color: C.muted }}>{props.s.save.hint}</Text>
        <View style={{ height: 300, borderWidth: 1, borderColor: C.trim, backgroundColor: "rgba(0,0,0,0.5)" }}>
          <Scroll style={{ flex: 1 }}>
            <View style={{ paddingVertical: 4 }}>
              <TreeRow label={props.s.save.root} kind="open" depth={0} selected={!file() && folder() === ""} onPress={() => (file.set(null), folder.set(""))} />
              <Each of={rows()}>
                {(row) => (
                  <TreeRow
                    label={row().entry.dir ? row().entry.name : row().entry.name.replace(/.xml$/i, "")}
                    kind={row().entry.dir ? (opened().includes(row().entry.path) ? "open" : "closed") : "build"}
                    depth={row().depth}
                    selected={row().entry.dir ? !file() && folder() === row().entry.path : file() === row().entry.path}
                    onPress={() => press(row().entry)}
                  />
                )}
              </Each>
            </View>
          </Scroll>
        </View>
        <If
          when={file()}
          else={<Field label={props.s.save.name} value={name} onChange={name.set} onSubmit={save} />}
        >
          <Text style={{ fontFamily: BODY, fontSize: 13, color: C.unique }}>{props.s.save.replaces(file() ?? "")}</Text>
        </If>
        <Text style={{ fontFamily: BODY, fontSize: 11, color: C.dim, numberOfLines: 1, textOverflow: "ellipsis-middle" }}>{data.root}</Text>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <SmallButton label={props.s.save.cancel} onPress={() => props.onClose(null)} />
          <Button label={file() ? props.s.save.overwrite : props.s.save.save} onPress={save} />
        </View>
      </View>
    </View>
  );
}

/** Characters from an account, on Path of Exile's site or Tencent's, or Path of Exile 2's signed in to, made builds: the
 * account (kept for next time, with the others used), its characters by league, and for each a build code to copy or a
 * build saved among POB's. */
function Characters(props: { t: () => Strings }) {
  const settings = appSettings as () => Settings;
  const a = () => accountStrings(settings().language);
  const accounts = signal<Account[]>(JSON.parse(Pob.accounts() || "[]"));
  // The game whose characters show: the one chosen for the app.
  const game = () => settings().game;
  // An account is Path of Exile 2's, or Path of Exile's; the last used of a game.
  const ofGame = (acc: Account, g: Game) => POE2_REALMS.includes(acc.realm) === (g === "Poe2");
  const lastOf = (g: Game) => accounts().find((acc) => ofGame(acc, g));
  // Path of Exile 2's realm: the official site's (signed in to), or Tencent's (a WeGame share link); the last used.
  const poe2Realm = signal<Realm>(lastOf("Poe2")?.realm ?? (settings().language === "zh-rCN" ? "wegame" : "poe2"));
  const share = signal(lastOf("Poe2")?.realm === "wegame" ? lastOf("Poe2")!.sessid : "");
  const last = lastOf("Poe1");
  const realm = signal<Realm>(last?.realm ?? (settings().language === "zh-rCN" ? "tencent" : "pc"));
  const name = signal(last?.name ?? "");
  const sessid = signal(last?.sessid ?? "");
  // The account whose characters show, and them: the game's last one's, as they were last got.
  const lastShown = lastOf(game());
  const shown = signal<Account | null>(lastShown?.characters ? lastShown : null);
  const characters = signal<Character[]>(lastShown?.characters ?? []);
  const league = signal<string | null>(null);
  const job = signal<AccountProgress | null>(null);
  // Which character's action runs: its name and the action.
  const working = signal<string | null>(null);
  const running = () => job()?.state === "running";
  // The guide to the POESESSID, open.
  const guide = signal(false);
  // A build made, to save where the user says: its character's name, what was left untranslated, and the items left out.
  const saving = signal<{ name: string; untranslated: string; missing: string[] } | null>(null);
  const fail = (acc: Account, error: string) => say(errorText(a(), acc.realm, error), true);

  const leagues = () => [...new Set(characters().map((c) => c.league))];
  // The last played first (Tencent says when); else in the site's order.
  const listed = () =>
    characters()
      .filter((c) => league() === null || c.league === league())
      .sort((x, y) => (y.lastLoginTime ?? 0) - (x.lastLoginTime ?? 0));

  // An account used before: its characters as they were last got, or got now.
  const choose = (acc: Account) => {
    const poe2 = POE2_REALMS.includes(acc.realm);
    if (poe2) {
      poe2Realm.set(acc.realm);
      if (acc.realm === "wegame") share.set(acc.sessid);
    } else {
      realm.set(acc.realm);
      name.set(acc.name);
      sessid.set(acc.sessid);
    }
    if (!acc.characters) return fetchCharacters(poe2 ? acc : undefined);
    shown.set(acc);
    characters.set(acc.characters);
    league.set(null);
  };

  // The game shown, and its last account's characters.
  const showGame = (g: Game) => {
    const acc = lastOf(g);
    shown.set(acc?.characters ? acc : null);
    characters.set(acc?.characters ?? []);
    league.set(null);
  };
  // Another game chosen on the bar: its last account's characters.
  effect(() => {
    const g = game();
    later(() => showGame(g));
  });

  // The characters of the account typed in; Path of Exile 2's, of the account given, or the WeGame share link pasted, or
  // the last signed in to (signing in first, in the browser, when it never was).
  const fetchCharacters = (poe2?: Account) => {
    if (running()) return;
    const acc: Account =
      game() === "Poe2"
        ? { ...(poe2 ??
            (poe2Realm() === "wegame"
              ? { realm: "wegame", name: "", sessid: share().trim() }
              : accounts().find((x) => x.realm === "poe2") ?? { realm: "poe2", name: "", sessid: "" })), characters: undefined }
        : { realm: realm(), name: realm() === "tencent" ? "" : name().trim(), sessid: sessid().trim() };
    if (!Pob.accountStart("characters", JSON.stringify({ account: acc }))) return;
    watchJob(Pob.accountProgress, job.set, (p) => {
      if (p.state === "failed") {
        fail(acc, p.error);
        return;
      }
      // The account as kept: named as the site spells it, with its characters.
      const got: Account = p.result;
      if (!["tencent", ...POE2_REALMS].includes(got.realm)) name.set(got.name);
      shown.set(got);
      characters.set(got.characters ?? []);
      league.set(null);
      accounts.set(JSON.parse(Pob.accounts() || "[]"));
      // A new POESESSID may let what asks Tencent's trade site ask it again.
      accountsWereChanged();
    });
  };

  // Signing in, the realm chosen first: the official site's gives Path of Exile 2's characters, Tencent's Path of Exile's.
  const signIn = () =>
    openSignIn({
      official: () => {
        chooseAppGame("poe2");
        poe2Realm.set("poe2");
        // once the page shows the game's last account, as another game chosen does
        later(() => fetchCharacters());
      },
      tencent: () => {
        realm.set("tencent");
        sessid.set(keptSession());
        fetchCharacters();
      },
    });

  // The accounts as kept, when another part of the app keeps one.
  onAccountsChanged(() => accounts.set(JSON.parse(Pob.accounts() || "[]")));

  const forget = (acc: Account) => {
    accounts.set(accounts().filter((x) => !sameAccount(x, acc)));
    Pob.saveAccounts(JSON.stringify(accounts()));
    accountsWereChanged();
  };

  const exportCharacter = (c: Character, action: "code" | "save") => {
    const acc = shown();
    if (running() || !acc) return;
    const sent = Pob.accountStart("export", JSON.stringify({ account: acc, character: c, pob_dir: dirOf(settings(), POE2_REALMS.includes(acc.realm) ? "Poe2" : "Poe1") ?? "" }));
    if (!sent) return;
    working.set(`${c.name}\n${action}`);
    watchJob(Pob.accountProgress, job.set, async (p) => {
      working.set(null);
      if (p.state === "failed") {
        fail(acc, p.error);
        return;
      }
      const untranslated = p.result.untranslated > 0 ? ` · ${a().untranslated(p.result.untranslated)}` : "";
      if (action === "code") {
        await Clipboard.writeText(p.result.code);
        say(a().copied + untranslated);
        tellMissing(a(), p.result.missing);
      } else {
        // Where in POB's builds folder: the user says, in the tree.
        saving.set({ name: c.name, untranslated, missing: p.result.missing ?? [] });
      }
    });
  };

  const stepText = () => (running() ? a().steps[job()!.step] ?? "…" : "");

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Shader source={GATE} style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }} />
      <View style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.45)" }} />
      {/* Path of Exile's characters, or Path of Exile 2's (which come from its API once signed in to): the game the bar chose */}
      <View style={{ flex: 1, flexDirection: "row", gap: 20, paddingHorizontal: 32, paddingTop: TITLE_BAR + 16, paddingBottom: 24 }}>
        {/* The account */}
        <View style={{ width: 340, gap: 20 }}>
          <If
            when={game() === "Poe1"}
            else={
              <View style={PANEL}>
                <Text style={{ fontFamily: DISPLAY, fontSize: 16, fontWeight: "700", letterSpacing: 3, color: C.goldHi }}>{a().poe2.title}</Text>
                <Rule width={300} />
                <Segmented items={POE2_REALMS.map((r) => ({ value: r, label: a().realms[r] }))} value={poe2Realm()} onChange={(r) => poe2Realm.set(r as Realm)} />
                {/* The official site's, signed in to in the browser; Tencent's, by a WeGame share link */}
                <If
                  when={poe2Realm() === "wegame"}
                  else={
                    <View style={{ gap: 14 }}>
                      <Text style={{ fontFamily: BODY, fontSize: 13, color: C.text, lineHeight: 20 }}>{a().poe2.body}</Text>
                      <View style={{ flexDirection: "row" }}>
                        <Button label={a().poe2.signIn} onPress={() => fetchCharacters()} />
                      </View>
                    </View>
                  }
                >
                  <Field label={a().poe2.share.label} hint={a().poe2.share.hint} placeholder="https://www.wegame.com.cn/helper/poe2/#/share/…" value={share} onChange={share.set} onSubmit={() => fetchCharacters()} />
                  <View style={{ flexDirection: "row" }}>
                    <Button label={a().poe2.share.fetch} onPress={() => fetchCharacters()} />
                  </View>
                </If>
              </View>
            }
          >
          <View style={PANEL}>
            <Text style={{ fontFamily: DISPLAY, fontSize: 16, fontWeight: "700", letterSpacing: 3, color: C.goldHi }}>{a().title}</Text>
            <Rule width={300} />
            <Segmented items={REALMS.map((r) => ({ value: r, label: a().realms[r] }))} value={realm()} onChange={(r) => realm.set(r as Realm)} />
            {/* Tencent knows the account by its POESESSID alone */}
            <If when={realm() !== "tencent"}>
              <Field label={a().accountName} placeholder={a().accountHint} value={name} onChange={name.set} onSubmit={fetchCharacters} />
            </If>
            <Field label={a().sessid} hint={a().sessidHint(realm())} link={{ label: a().guide.link, onPress: () => guide.set(true) }} secret={[a().show, a().hide]} value={sessid} onChange={sessid.set} onSubmit={fetchCharacters} />
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
              <Button label={a().fetch} onPress={fetchCharacters} />
              <SmallButton label={a().signInAccount} onPress={signIn} />
            </View>
          </View>
          </If>

          {/* The accounts used before, the game's */}
          <View style={{ ...PANEL, flex: 1, gap: 8 }}>
            <Text style={{ fontFamily: DISPLAY, fontSize: 12, fontWeight: "600", letterSpacing: 2, color: C.gold }}>{a().saved}</Text>
            <If when={accounts().some((acc) => ofGame(acc, game()))} else={<Text style={{ fontFamily: BODY, fontSize: 12, color: C.dim }}>{a().none}</Text>}>
              <Scroll style={{ flex: 1 }}>
                <View style={{ gap: 4 }}>
                  <Each of={accounts().filter((acc) => ofGame(acc, game()))}>
                    {(acc) => (
                      <View
                        role="button"
                        onPress={() => {
                          choose(acc());
                        }}
                        hoverStyle={{ backgroundColor: "rgba(177,141,78,0.14)" }}
                        style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 8, paddingVertical: 6 }}
                      >
                        <Text style={{ fontFamily: BODY, fontSize: 11, color: C.unique, width: 70 }}>{a().realms[acc().realm]}</Text>
                        <Text style={{ fontFamily: BODY, fontSize: 13, color: C.text, flex: 1, numberOfLines: 1 }}>{accountLabel(acc())}</Text>
                        <SmallButton label={a().remove} onPress={() => forget(acc())} />
                      </View>
                    )}
                  </Each>
                </View>
              </Scroll>
            </If>
          </View>
        </View>

        {/* Its characters */}
        <View style={{ ...PANEL, flex: 1 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <Text style={{ fontFamily: DISPLAY, fontSize: 16, fontWeight: "700", color: C.goldHi, flex: 1, numberOfLines: 1 }}>
              {/* The realm, and the account by its name: Tencent's, known by its POESESSID, has none to show */}
              {shown() ? [a().realms[shown()!.realm], shown()!.name].filter(Boolean).join(" · ") : a().title}
            </Text>
            <Text style={{ fontFamily: BODY, fontSize: 12, color: C.muted }}>{stepText() || (shown()?.updated ? a().updated(shown()!.updated!) : "")}</Text>
            <If when={shown()}>
              {(acc) => <SmallButton label={a().refresh} disabled={running()} onPress={() => choose({ ...acc(), characters: undefined })} />}
            </If>
          </View>
          <If when={leagues().length > 1}>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              <Chip label={a().all} selected={league() === null} onPress={() => league.set(null)} />
              <Each of={leagues()}>{(l) => <Chip label={l()} selected={league() === l()} onPress={() => league.set(l())} />}</Each>
            </View>
          </If>
          <If
            when={characters().length > 0}
            else={
              <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
                <Text style={{ fontFamily: BODY, fontSize: 13, color: C.dim }}>{a().empty}</Text>
              </View>
            }
          >
            <Scroll style={{ flex: 1 }}>
              <View style={{ gap: 2 }}>
                <Each of={listed()}>
                  {(c) => {
                    const busy = (action: string) => working() === `${c().name}\n${action}`;
                    return (
                      <View
                        hoverStyle={{ backgroundColor: "rgba(177,141,78,0.1)" }}
                        style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 10, paddingVertical: 8, borderBottomWidth: 1, borderColor: "rgba(107,82,44,0.25)" }}
                      >
                        <View style={{ flex: 1, gap: 2 }}>
                          <Text style={{ fontFamily: BODY, fontSize: 14, fontWeight: "700", color: C.text, numberOfLines: 1 }}>{c().name}</Text>
                          <Text style={{ fontFamily: BODY, fontSize: 12, color: C.muted, numberOfLines: 1 }}>
                            {c().class} · {a().level(c().level)} · {c().league}
                          </Text>
                        </View>
                        <SmallButton label={busy("code") ? stepText() || "…" : a().copyCode} disabled={running()} accent onPress={() => exportCharacter(c(), "code")} />
                        <SmallButton label={busy("save") ? stepText() || "…" : a().saveToPob} disabled={running()} onPress={() => exportCharacter(c(), "save")} />
                      </View>
                    );
                  }}
                </Each>
              </View>
            </Scroll>
          </If>
        </View>
      </View>

      {/* How to get the POESESSID, over the page */}
      <If when={guide()}>
        <View
          onPress={() => guide.set(false)}
          style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.6)", alignItems: "center", justifyContent: "center" }}
        >
          {/* Its presses are its own: only one outside it closes it */}
          <View onPress={() => {}} style={{ ...PANEL, width: 620, gap: 16 }}>
            <Text style={{ fontFamily: DISPLAY, fontSize: 18, fontWeight: "700", color: C.goldHi }}>{a().guide.title}</Text>
            <Rule width={580} />
            <View style={{ gap: 12 }}>
              <Each of={a().guide.steps(realm())}>
                {(step, i) => (
                  <View style={{ flexDirection: "row", gap: 12 }}>
                    <View style={{ width: 24, height: 24, borderRadius: 12, borderWidth: 1, borderColor: C.trimHi, alignItems: "center", justifyContent: "center" }}>
                      <Text style={{ fontFamily: BODY, fontSize: 12, fontWeight: "700", color: C.goldHi }}>{i() + 1}</Text>
                    </View>
                    <GuideStep text={step()} />
                  </View>
                )}
              </Each>
            </View>
            <Text style={{ fontFamily: BODY, fontSize: 12, color: C.unique, lineHeight: 18 }}>{a().guide.warn}</Text>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
              <SmallButton label={a().signIn} onPress={() => Pob.openUrl(realm() === "tencent" ? TENCENT_SITE : PC_SITE)} />
              <Button label={a().guide.close} onPress={() => guide.set(false)} />
            </View>
          </View>
        </View>
      </If>
      <If when={saving()}>
        {(build) => (
          <SaveTree
            s={a()}
            name={build().name}
            onClose={(path) => {
              // Read before the build goes: closing the tree drops it.
              const { untranslated, missing } = build();
              saving.set(null);
              // The build's name: its file's, without ".xml".
              if (path) say(a().savedTo(path.split(/[\\/]/).pop()!.replace(/\.xml$/i, "")) + untranslated);
              if (path) tellMissing(a(), missing);
            }}
          />
        )}
      </If>

    </View>
  );
}

// How far POB has loaded (`Pob.loadProgress`).
interface LoadProgress {
  loaded: boolean;
  steps: number;
  expected: number | null;
  message: string;
}

/** Over Path of Building until it has loaded: the doorway, the title, a bar filling as POB loads its modules (as far
 * as it took last time; the first time, an estimate) and what it says it is doing. */
function Loading(props: { t: () => Strings; progress: () => LoadProgress }) {
  const fraction = () => {
    const p = props.progress();
    return p.expected ? Math.min(p.steps / p.expected, 0.99) : 1 - Math.exp(-p.steps / 160);
  };
  const BAR = 480;
  return (
    <View style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: C.bg, alignItems: "center", justifyContent: "center", gap: 18 }}>
      <Shader source={GATE} style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }} />
      <View style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.35)" }} />
      <Image src={title} style={{ width: 560, height: 77 }} />
      <Rule width={420} />
      <Text style={{ fontFamily: BODY, fontSize: 15, color: C.text, textShadow: "0 0 3px #000, 0 0 8px #000, 0 1px 2px #000" }}>{props.t().loading}</Text>
      {/* The bar: a gold-trimmed groove, filled red as the start button is */}
      <View
        style={{
          width: BAR,
          height: 14,
          borderWidth: 1,
          borderColor: C.trimHi,
          backgroundColor: "rgba(0,0,0,0.75)",
          boxShadow: "inset 0 0 0 2px rgba(0,0,0,0.8), 0 0 0 1px #000, 0 6px 16px rgba(0,0,0,0.7)",
          padding: 2,
        }}
      >
        <View
          style={{
            width: (BAR - 6) * fraction(),
            height: 8,
            backgroundImage: "linear-gradient(180deg, #c0473a, #8e2218 45%, #5e1209)",
            boxShadow: "0 0 8px rgba(224,96,74,0.55)",
          }}
        />
      </View>
      <Text style={{ fontFamily: BODY, fontSize: 12, color: C.muted, height: 18, textShadow: "0 1px 2px #000", numberOfLines: 1 }}>
        {props.progress().expected ? `${Math.round(fraction() * 100)}%  ·  ` : ""}
        {props.progress().message}
      </Text>
    </View>
  );
}

// POBT Pro's pages, tools and service modules, before anything reads them (none in the free app).
registerPro();

/** The POB tab: POBT's build editor of the game chosen, or, with the classic Path of Building chosen, that one (its
 * canvas while it runs, else the way to start it). */
function PobTab(props: { t: () => Strings; running: () => boolean; progress: () => LoadProgress; onStartClassic: () => void; configuring: () => boolean; onConfigured: () => void }) {
  const dir = () => dirOf(appSettings() as Settings, (appSettings() as Settings).game);
  return (
    <If when={dir() && !props.configuring()} else={<PobSetup t={props.t} onDone={props.configuring() ? props.onConfigured : undefined} />}>
    <If
      when={appSettings().legacy}
      else={
        <Each of={[appGame()]}>
          {(game) => <BuildEditor file={Pob.devEnv("POBT_BUILD") || undefined} game={game()} onBack={() => openTab("home")} />}
        </Each>
      }
    >
      <If
        when={props.running()}
        else={
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: C.bg }}>
            <PrimaryButton label={props.t().classicStart} onPress={props.onStartClassic} />
          </View>
        }
      >
        <View style={{ flex: 1 }}>
          <PobCanvas style={{ flex: 1 }} />
          <If when={!props.progress().loaded}>
            <Loading t={props.t} progress={props.progress} />
          </If>
        </View>
      </If>
    </If>
    </If>
  );
}

/** The price patch's page under a navigation of its own (it is a market page: market/ui/Page.tsx). */
const patchStack = createNavStack<{ page: "patch" }>([{ page: "patch" }]);

export function App() {
  checkUpdates();
  // POBT Pro's package: the one shipped with POBT put in place at its first start, else a newer one downloaded to run
  // from the next start (src/pro/Pro.tsx).
  checkProInBackground();
  // No system title bar: the app draws its own (TitleBar).
  currentWindow().set({ titleBar: { style: "hidden", height: TITLE_BAR } });
  // Closing the window hides it in the tray (src/tray.ts).
  useTray(currentWindow());
  // Everything in the language chosen on the bar.
  useLanguageOnce();
  const running = signal(false);
  // POB loading, polled from its start until it has loaded.
  const progress = signal<LoadProgress>({ loaded: false, steps: 0, expected: null, message: "" });
  const watchLoading = () => {
    const p: LoadProgress = JSON.parse(Pob.loadProgress());
    progress.set(p);
    if (!p.loaded && running()) setTimeout(watchLoading, 80);
  };
  const t = () => strings(appSettings().language);
  // The classic Path of Building: started (by the home's Start, or the POB tab's), shown in the POB tab.
  const start = () => {
    if (!running()) nsmetry.track("classic_start", { game: appGame() });
    progress.set({ loaded: false, steps: 0, expected: null, message: "" });
    running.set(true);
    watchLoading();
    openTab("pob");
  };
  const startClassic = () => {
    const s = appSettings();
    const dir = s.game === "Poe1" ? s.poe1_dir : s.poe2_dir;
    const err = dir ? Pob.start(dir, s.language ?? "") : t().needDir;
    if (err) say(err, true);
    else start();
  };
  // POBT_BENCH=tree-classic (scripts/bench-tree.sh): the classic Path of Building starts at once and its tree is dragged.
  if (Pob.devEnv("POBT_BENCH") === "tree-classic") {
    const err = Pob.benchTree();
    if (err) console.log(`BENCH FAILED ${err}`);
    else start();
  }
  // Quitting the classic Path of Building: it quits as it would on closing (asking about unsaved changes first: it
  // may stay, or quit once the user answers).
  const quitClassic = () => {
    Pob.leave();
    const poll = () => {
      const state = Pob.left();
      if (state === "left") running.set(false);
      else if (running()) setTimeout(poll, state === "waiting" ? 50 : 250);
    };
    poll();
  };
  // The tab a development switch opens at once: POBT_EDITOR=1 the build editor (POBT_BUILD a build file to open),
  // POBT_ATLAS=1 the Atlas tree, a tool's own switch that tool.
  const devTool = tools().find((x) => x.devEnv && Pob.devEnv(x.devEnv));
  openTab(Pob.devEnv("POBT_EDITOR") ? "pob" : Pob.devEnv("POBT_ATLAS") ? "atlas" : devTool ? `tool:${devTool.id}` : "home");
  // The screens loaded again in a running POBT (a development reload): Path of Building still holds the build that
  // was open, so it shows again where it was, rather than the home.
  if (!Pob.devEnv("POBT_EDITOR") && (JSON.parse(Pob.serviceStatus()) as { state: string }).state === "ready") {
    void resumeOpenBuild(appGame()).then(async (resumed) => {
      if (!resumed) return;
      const p = await lastPage();
      if (p) page.set(p);
      openTab("pob");
    });
  }
  // The tabs shown once stay made, hidden while another shows: each keeps where it was.
  const made = computed<MainTab[]>((before) => {
    const now = mainTab();
    return before?.includes(now) ? before : [...(before ?? []), now];
  });
  // POBT Pro, over everything.
  const proOpen = signal(false);
  const openPro = () => proOpen.set(true);
  // The translation check over the build editor, and each game's Path of Building in its place (app-settings.ts).
  const translating = translationCheck;
  const configuring = pobConfiguring;
  // Analytics: one screen view per screen (overlays first, as they show over the rest); sent when the app goes to the
  // background or quits.
  useNsMetry(nsmetry);
  useScreenTracking(nsmetry, () => {
    if (proOpen()) return "/pro";
    const tab = mainTab();
    if (tab === "home") return "/launcher";
    if (tab === "pob") return running() ? "/classic" : translating() ? "/translation_check" : `/editor/${editorScreen()}`;
    return `/${tab.replace("tool:", "")}`;
  });
  // What Pro's parts lead to.
  provideApp({ openCharacters, openEditor: () => openTab("pob"), openPro });
  // The command palette (Ctrl+Shift+P, Ctrl+K): the tabs, the bar's choices and menus, the build editor's
  registerAppPalette({
    tabs: () => mainTabs(t),
    languages: () => {
      const available = new Set<string>(JSON.parse(Pob.languages()).map((l: { value: string }) => l.value));
      return LANGUAGES.filter((l) => l.value === null || available.has(l.value));
    },
    chooseLanguage: (value) => (saveSettings({ language: value }), useLanguageOnce()),
    actions: () => [
      ...(appSettings().legacy ? [] : [{ id: "characters", label: accountStrings(currentLanguage()).open, keywords: ["import characters account"], run: openCharacters }]),
      { id: "releaseNotes", label: t().releaseNotes, keywords: ["release notes"], run: openReleaseNotes },
      { id: "mcp", label: "MCP", keywords: ["ai agent"], run: openMcp },
      { id: "pro", label: proLabel(), keywords: ["pobt pro"], run: openPro },
      { id: "website", label: t().website, keywords: ["website"], run: () => Pob.openUrl(SITE) },
    ],
    classic: () => mainTab() === "pob" && running(),
  });
  registerEditorPalette();
  // the price check's hotkey and clipboard, as chosen: from the start, whichever tab shows
  void startPriceCheck();
  startFilters();
  // The official site's pictures (the build editor's items and gems) from Tencent's CDN in simplified Chinese
  effect(() => Pob.artCdn(appSettings().language === "zh-rCN"));
  /** A tab's screen. */
  const screen = (tab: MainTab): JSX.Element => {
    if (tab === "home") return <Launcher />;
    if (tab === "pob") return <PobTab t={t} running={running} progress={progress} onStartClassic={startClassic} configuring={configuring} onConfigured={() => configuring.set(false)} />;
    if (tab === "characters") return <Characters t={t} />;
    if (tab === "market") return <MarketView />;
    if (tab === "filters") return <Filters />;
    if (tab === "patch")
      return (
        <NavStack state={patchStack} class="flex-1">
          {() => <PatchPage />}
        </NavStack>
      );
    if (tab === "atlas") return <AtlasView />;
    if (tab === "leveling") return <LevelingView />;
    const tool = tools().find((x) => `tool:${x.id}` === tab);
    return tool ? tool.render({ openEditor: () => openTab("pob") }) : <View />;
  };
  // The home and the characters draw the gate under the bar; the others start below it.
  const underBar = (tab: MainTab) => tab === "home" || tab === "characters";
  /** What the POB tab adds to the bar: the build editor's way back to its builds and its translation check, or the
   * classic Path of Building's quit. */
  const pobExtra = () => (
    <If when={mainTab() === "pob"}>
      <If
        when={appSettings().legacy}
        else={
          <>
            <If when={configuring() ? undefined : editorBackLabel()}>{(label) => <BarButton label={label()} icon={ChevronLeft} onPress={() => editorBack()} />}</If>
          </>
        }
      >
        <If when={running()}>
          <BarButton label={t().classicQuit} onPress={quitClassic} />
        </If>
      </If>
    </If>
  );
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Each of={made()}>
        {(tab) => (
          // its text is selected and copied as a web page's, but the classic Path of Building's canvas
          <KeptScreen shown={mainTab() === tab()} top={underBar(tab()) ? 0 : TITLE_BAR} bottom={STATUS_BAR} selectable={tab() === "characters"}>
            {screen(tab())}
          </KeptScreen>
        )}
      </Each>
      <If when={translating() && mainTab() === "pob"}>
        <View style={{ position: "absolute", top: TITLE_BAR, left: 0, right: 0, bottom: STATUS_BAR }}>
          <TranslationCheck onBack={() => translating.set(false)} />
        </View>
      </If>
      <View style={{ position: "absolute", top: 0, left: 0, right: 0 }}>
        <TitleBar t={t} tabs solid={!underBar(mainTab())} extra={pobExtra()} onPro={openPro} />
      </View>
      <StatusBar
        t={t}
        start={
          mainTab() === "market" ? (
            <>
              <MarketStatus />
              <View style={{ flex: 1 }} />
              <Disclaimer />
            </>
          ) : mainTab() === "patch" ? (
            <>
              <View style={{ flex: 1 }} />
              <Disclaimer />
            </>
          ) : mainTab() === "home" ? (
            <AppOptions />
          ) : undefined
        }
      />
      <If when={proOpen()}>
        <View selectable style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}>
          <ProScreen titleBar={(label) => <TitleBar t={t} onBack={() => proOpen.set(false)} backLabel={label} />} onClose={() => proOpen.set(false)} />
        </View>
      </If>
      <FpsOverlay />
      <SessionDialogHost />
      <McpDialogHost />
      <ReleaseNotesHost />
      <PriceWindow />
      <PaletteHost />
      <Toaster />
    </View>
  );
}

const STATUS_BAR = 28;

/** The choices of the whole app the title bar does not hold, in the status bar under the home: the classic Path of
 * Building, the GitHub mirror, the network proxy (a manual one's address beside it) and what it amounts to. */
function AppOptions() {
  const settings = appSettings as () => Settings;
  const update = (change: Partial<Settings>) => saveSettings(change);
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 16, minWidth: 0, flexShrink: 1 }}>
      <GoldCheckbox compact checked={!!settings().legacy} onChange={(on) => update({ legacy: on })} label={legacyLabel()} hint={legacyHint()} />
      <GoldCheckbox compact checked={!!settings().github_proxy} onChange={(on) => update({ github_proxy: on })} label={githubProxyLabel()} hint={githubProxyHint()} />
      <ProxyChoice compact settings={settings} update={update} />
      <ProxyStatusLine settings={settings} update={update} part="input" />
      <ProxyStatusLine settings={settings} update={update} part="words" />
    </View>
  );
}

/** The bar at the window's foot, under every screen: what the screen shown says of its state (`start`: the market's
 * league, how old its prices are and Refresh), then the update and the packaged version (a development run has none). */
function StatusBar(props: { t: () => Strings; start?: JSX.Element }) {
  return (
    <View
      testID="status-bar"
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        bottom: 0,
        height: STATUS_BAR,
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        paddingHorizontal: 12,
        backgroundColor: "#07080a",
        borderTopWidth: 1,
        borderColor: "rgba(177,141,78,0.18)",
      }}
    >
      <View style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 12 }}>{props.start}</View>
      <UpdateBadge t={props.t} />
      <If when={shellInfo().version}>{(v) => <Text style={{ fontFamily: BODY, fontSize: 11, color: C.dim }}>v{v()}</Text>}</If>
    </View>
  );
}

/** A button of the bar for what the tab shown adds: its label in the body face, gold, an icon before it. */
function BarButton(props: { label: string; icon?: string; onPress: () => void; testID?: string }) {
  const hover = signal(false);
  return (
    <View
      role="button"
      testID={props.testID}
      onPress={props.onPress}
      onMouseEnter={() => hover.set(true)}
      onMouseLeave={() => hover.set(false)}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 4,
        marginLeft: 6,
        paddingVertical: 4,
        paddingHorizontal: 8,
        borderWidth: 1,
        borderRadius: 3,
        borderColor: hover() ? C.gold : "rgba(177,141,78,0.35)",
        backgroundColor: hover() ? "rgba(216,189,133,0.12)" : "rgba(0,0,0,0.45)",
      }}
    >
      <If when={props.icon}>{(i) => <Icon icon={i()} size={12} strokeWidth={3} class={textIn(hover() ? "#fff3d0" : C.gold)} />}</If>
      <Text style={{ fontFamily: BODY, fontSize: 12, color: hover() ? "#fff3d0" : C.gold }}>{props.label}</Text>
    </View>
  );
}
