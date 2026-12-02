// POBT Pro, from the Tools menu and the launcher: what it adds, the Pro account (account.ts: an email and a password),
// and its install. Pro is a signed package of the app's code (`nsh/updater`'s runtime packages, `nsh.json`
// "updater.packages"), published beside POBT's releases (config.ts): the package for this POBT's version is checked
// against the roots the app trusts, downloaded, and run from the next start. Everyone runs it: what it opens is the
// account's (its own gate), and without Pro its pages show on a demo build. A release ships the Pro package of its
// version beside the program (`Pob.proPreset`, preset.rs), installed at its first start; each start then looks for a
// newer Pro package in the background, signed in or not.
import { type JSX, Shader, signal, Storage, Text, View } from "nsh";
import { checkForPackage, downloadPackage, restartToPackage, runningPackage, shellInfo } from "nsh/updater";
import { Pob } from "pobt/native";
import { PANEL, SmallButton } from "../AnalysisView";
import { language } from "../editor/i18n";
import { GATE } from "../gate";
import { toast } from "../ui";
import { BODY, BrassButton as Button, C, DISPLAY, Field, GoldRule as Rule } from "../ui/launcher";
import { account, isPro, login, me, ProError, register, signOut } from "./account";
import { proManifestUrl } from "./config";
import { IS_PRO } from "./index";

type ProStrings = {
  title: string;
  back: string;
  intro: string;
  features: [string, string][];
  free: string;
  active: (version: string, build: number) => string;
  /** Running Pro's code without a Pro account: its pages on the demo build. */
  preview: string;
  /** The Pro package shipped with POBT, being put in place at its first start. */
  presetting: string;
  email: string;
  password: string;
  login: string;
  register: string;
  toRegister: string;
  toLogin: string;
  show: [string, string];
  signedInAs: (email: string) => string;
  pro: (until: string | null) => string;
  notPro: string;
  signOut: string;
  install: string;
  update: string;
  checking: string;
  downloading: (percent: number) => string;
  restarting: string;
  none: string;
  upToDate: string;
  unavailable: string;
  ready: (version: string) => string;
  /** By the account's error codes (account.ts `ProError`); `server` for any other. */
  errors: Record<string, string>;
  failed: (why: string) => string;
};

const STRINGS: Record<string, ProStrings> = {
  en: {
    title: "POBT Pro",
    back: "Back",
    intro: "POBT Pro adds tools for trading and for taking a build apart to POBT. It runs on the POBT you have, with the same builds and settings; everything in the free POBT stays as it is.",
    features: [
      ["Trade", "The trade link and its browser extension, gear-up lists, alternatives and uniques for each slot, one-click upgrades, weighted market searches and prices in your realm."],
      ["Analysis", "Damage multipliers, skill depth, what each affix is worth, a defence lab and an extended AI analysis."],
      ["Compare", "Ladder matches, a diagnosis of the gap to another build, and several builds compared side by side."],
    ],
    free: "The free POBT keeps the overview, the tree's node power, the support gem optimiser, timeless jewels, config scenes and the AI analysis.",
    active: (v, b) => `POBT Pro is running: ${v} (build ${b}).`,
    preview: "You are previewing POBT Pro: each Pro page can be tried on a demo build. Sign in with a Pro account to use them on your own builds, with prices, trade searches and the browser extension.",
    presetting: "Setting up POBT Pro: POBT starts again in a moment…",
    email: "Email",
    password: "Password",
    login: "Sign in",
    register: "Create account",
    toRegister: "No account yet? Create one",
    toLogin: "Have an account? Sign in",
    show: ["Show", "Hide"],
    signedInAs: (e) => `Signed in as ${e}`,
    pro: (until) => (until ? `POBT Pro until ${until}` : "POBT Pro"),
    notPro: "This account has no POBT Pro.",
    signOut: "Sign out",
    install: "Install POBT Pro",
    update: "Check for Pro updates",
    checking: "Checking…",
    downloading: (p) => `Downloading POBT Pro… ${p}%`,
    restarting: "Restarting into POBT Pro…",
    none: "There is no POBT Pro for this version of POBT yet: update POBT, or try again later.",
    upToDate: "POBT Pro is up to date.",
    unavailable: "POBT Pro installs into a packaged POBT, not a development run.",
    ready: (v) => `POBT Pro ${v} is downloaded: it runs from the next start.`,
    errors: {
      invalid_email: "That is not an email address.",
      invalid_password: "The password needs at least 8 characters.",
      invalid_credentials: "Wrong email or password.",
      email_taken: "An account with this email exists: sign in.",
      rate_limited: "Too many tries: wait a few minutes.",
      signed_out: "You were signed out: sign in again.",
      not_pro: "This account has no POBT Pro.",
      network: "The POBT Pro server cannot be reached.",
      server: "The POBT Pro server had a problem: try again later.",
    },
    failed: (why) => `POBT Pro could not be installed: ${why}`,
  },
  "zh-rCN": {
    title: "POBT Pro",
    back: "返回",
    intro: "POBT Pro 为 POBT 加上交易与拆解构筑的工具。它运行在你已安装的 POBT 上，构筑与设置不变；免费版 POBT 的功能保持原样。",
    features: [
      ["交易", "交易联动与浏览器扩展、成装清单、各部位的替代装备与传奇、一键升级、加权市集搜索，以及你所在服务器的价格。"],
      ["分析", "伤害乘区、技能深度、每条词缀的价值、防御实验室，以及增强的 AI 分析。"],
      ["对比", "天梯匹配、与另一构筑的差距诊断，以及多个构筑并排对比。"],
    ],
    free: "免费版 POBT 保留总览、天赋树节点强度、辅助宝石优化、永恒珠宝、配置场景与 AI 分析。",
    active: (v, b) => `POBT Pro 运行中：${v}（构建 ${b}）。`,
    preview: "你正在预览 POBT Pro：每个 Pro 页面都可以用演示构筑试用。登录 Pro 账号后，即可用于你自己的构筑，并使用价格、市集搜索与浏览器扩展。",
    presetting: "正在启用 POBT Pro，POBT 即将重新启动…",
    email: "邮箱",
    password: "密码",
    login: "登录",
    register: "注册账号",
    toRegister: "还没有账号？注册一个",
    toLogin: "已有账号？登录",
    show: ["显示", "隐藏"],
    signedInAs: (e) => `已登录：${e}`,
    pro: (until) => (until ? `POBT Pro 有效期至 ${until}` : "POBT Pro"),
    notPro: "这个账号没有 POBT Pro。",
    signOut: "退出登录",
    install: "安装 POBT Pro",
    update: "检查 Pro 更新",
    checking: "正在检查…",
    downloading: (p) => `正在下载 POBT Pro… ${p}%`,
    restarting: "正在重启进入 POBT Pro…",
    none: "这个版本的 POBT 还没有对应的 POBT Pro：请更新 POBT，或稍后再试。",
    upToDate: "POBT Pro 已是最新。",
    unavailable: "POBT Pro 只能安装到打包的 POBT，开发运行不行。",
    ready: (v) => `POBT Pro ${v} 已下载，下次启动时运行。`,
    errors: {
      invalid_email: "这不是有效的邮箱地址。",
      invalid_password: "密码至少需要 8 个字符。",
      invalid_credentials: "邮箱或密码不对。",
      email_taken: "这个邮箱已有账号，请直接登录。",
      rate_limited: "尝试次数太多，请过几分钟再试。",
      signed_out: "登录已失效，请重新登录。",
      not_pro: "这个账号没有 POBT Pro。",
      network: "连不上 POBT Pro 服务器。",
      server: "POBT Pro 服务器出了问题，请稍后再试。",
    },
    failed: (why) => `POBT Pro 安装失败：${why}`,
  },
  "zh-rTW": {
    title: "POBT Pro",
    back: "返回",
    intro: "POBT Pro 為 POBT 加上交易與拆解構築的工具。它執行在你已安裝的 POBT 上，構築與設定不變；免費版 POBT 的功能維持原樣。",
    features: [
      ["交易", "交易連動與瀏覽器擴充功能、成裝清單、各部位的替代裝備與傳奇、一鍵升級、加權市集搜尋，以及你所在伺服器的價格。"],
      ["分析", "傷害乘區、技能深度、每條詞綴的價值、防禦實驗室，以及加強的 AI 分析。"],
      ["比較", "天梯匹配、與另一構築的差距診斷，以及多個構築並排比較。"],
    ],
    free: "免費版 POBT 保留總覽、天賦樹節點強度、輔助寶石最佳化、永恆珠寶、設定場景與 AI 分析。",
    active: (v, b) => `POBT Pro 執行中：${v}（建置 ${b}）。`,
    preview: "你正在預覽 POBT Pro：每個 Pro 頁面都可以用示範構築試用。登入 Pro 帳號後，即可用於你自己的構築，並使用價格、市集搜尋與瀏覽器擴充功能。",
    presetting: "正在啟用 POBT Pro，POBT 即將重新啟動…",
    email: "電子郵件",
    password: "密碼",
    login: "登入",
    register: "註冊帳號",
    toRegister: "還沒有帳號？註冊一個",
    toLogin: "已有帳號？登入",
    show: ["顯示", "隱藏"],
    signedInAs: (e) => `已登入：${e}`,
    pro: (until) => (until ? `POBT Pro 有效至 ${until}` : "POBT Pro"),
    notPro: "這個帳號沒有 POBT Pro。",
    signOut: "登出",
    install: "安裝 POBT Pro",
    update: "檢查 Pro 更新",
    checking: "正在檢查…",
    downloading: (p) => `正在下載 POBT Pro… ${p}%`,
    restarting: "正在重新啟動進入 POBT Pro…",
    none: "這個版本的 POBT 還沒有對應的 POBT Pro：請更新 POBT，或稍後再試。",
    upToDate: "POBT Pro 已是最新。",
    unavailable: "POBT Pro 只能安裝到封裝的 POBT，開發執行不行。",
    ready: (v) => `POBT Pro ${v} 已下載，下次啟動時執行。`,
    errors: {
      invalid_email: "這不是有效的電子郵件地址。",
      invalid_password: "密碼至少需要 8 個字元。",
      invalid_credentials: "電子郵件或密碼不對。",
      email_taken: "這個信箱已有帳號，請直接登入。",
      rate_limited: "嘗試次數太多，請過幾分鐘再試。",
      signed_out: "登入已失效，請重新登入。",
      not_pro: "這個帳號沒有 POBT Pro。",
      network: "連不上 POBT Pro 伺服器。",
      server: "POBT Pro 伺服器出了問題，請稍後再試。",
    },
    failed: (why) => `POBT Pro 安裝失敗：${why}`,
  },
  "ko-KR": {
    title: "POBT Pro",
    back: "뒤로",
    intro: "POBT Pro는 POBT에 거래와 빌드 분석 도구를 더합니다. 설치된 POBT 위에서 같은 빌드와 설정으로 실행되며, 무료 POBT의 기능은 그대로입니다.",
    features: [
      ["거래", "거래 연동과 브라우저 확장, 장비 목록, 슬롯별 대체 장비와 고유 아이템, 원클릭 업그레이드, 가중치 시장 검색, 내 서버의 가격."],
      ["분석", "피해 배율, 스킬 심층 분석, 각 속성의 가치, 방어 실험실, 확장된 AI 분석."],
      ["비교", "래더 매칭, 다른 빌드와의 격차 진단, 여러 빌드 나란히 비교."],
    ],
    free: "무료 POBT에는 개요, 패시브 트리 노드 파워, 보조 젬 최적화, 시간의 보석, 설정 장면, AI 분석이 그대로 있습니다.",
    active: (v, b) => `POBT Pro 실행 중: ${v} (빌드 ${b}).`,
    preview: "POBT Pro를 미리 보고 있습니다. 각 Pro 페이지는 데모 빌드로 체험할 수 있습니다. Pro 계정으로 로그인하면 내 빌드에서 가격, 거래 검색, 브라우저 확장과 함께 사용할 수 있습니다.",
    presetting: "POBT Pro를 준비하는 중입니다. 곧 POBT가 다시 시작됩니다…",
    email: "이메일",
    password: "비밀번호",
    login: "로그인",
    register: "계정 만들기",
    toRegister: "계정이 없나요? 만들기",
    toLogin: "계정이 있나요? 로그인",
    show: ["보기", "숨기기"],
    signedInAs: (e) => `로그인: ${e}`,
    pro: (until) => (until ? `POBT Pro (${until}까지)` : "POBT Pro"),
    notPro: "이 계정에는 POBT Pro가 없습니다.",
    signOut: "로그아웃",
    install: "POBT Pro 설치",
    update: "Pro 업데이트 확인",
    checking: "확인 중…",
    downloading: (p) => `POBT Pro 다운로드 중… ${p}%`,
    restarting: "POBT Pro로 다시 시작하는 중…",
    none: "이 버전의 POBT용 POBT Pro가 아직 없습니다. POBT를 업데이트하거나 나중에 다시 시도하세요.",
    upToDate: "POBT Pro가 최신입니다.",
    unavailable: "POBT Pro는 패키지된 POBT에만 설치할 수 있습니다(개발 실행 불가).",
    ready: (v) => `POBT Pro ${v}를 내려받았습니다. 다음 시작부터 실행됩니다.`,
    errors: {
      invalid_email: "올바른 이메일 주소가 아닙니다.",
      invalid_password: "비밀번호는 8자 이상이어야 합니다.",
      invalid_credentials: "이메일 또는 비밀번호가 틀렸습니다.",
      email_taken: "이 이메일의 계정이 이미 있습니다. 로그인하세요.",
      rate_limited: "시도가 너무 많습니다. 몇 분 후에 다시 시도하세요.",
      signed_out: "로그인이 만료되었습니다. 다시 로그인하세요.",
      not_pro: "이 계정에는 POBT Pro가 없습니다.",
      network: "POBT Pro 서버에 연결할 수 없습니다.",
      server: "POBT Pro 서버에 문제가 있습니다. 나중에 다시 시도하세요.",
    },
    failed: (why) => `POBT Pro를 설치하지 못했습니다: ${why}`,
  },
};

const strings = (): ProStrings => STRINGS[language() ?? "en"] ?? STRINGS.en!;

/** The Tools menu's and the launcher's name for it. */
export const proLabel = () => strings().title;

/** What went wrong, in words: a Pro account's error by its code, else its message. */
const errorText = (e: unknown) => (e instanceof ProError ? (strings().errors[e.code] ?? strings().errors.server!) : String((e as Error)?.message ?? e));

/** The newest Pro package for this POBT, or null. */
const findPackage = () => checkForPackage({ url: proManifestUrl(shellInfo().version ?? ""), locale: language() ?? "en" });

/** Runs `op` of the updater, again a little later while POBT's own update check or download holds it (the updater
 * runs one operation at a time, and POBT's own check starts with the app too). */
async function whenUpdaterFree<T>(op: () => Promise<T>): Promise<T> {
  for (let tries = 0; ; tries++) {
    try {
      return await op();
    } catch (e) {
      if (tries >= 360 || !String((e as Error)?.message ?? e).includes("already in progress")) throw e;
      await new Promise((r) => setTimeout(r, 5000));
    }
  }
}

/** The build of the Pro package shipped with POBT last put in place: each is put in place once, so one that does not
 * start (the launcher then goes back to POBT's own code) is not started again and again. */
const PRESET_KEY = "pro.preset";

/** The Pro package shipped beside the program (`Pob.proPreset`), when it is newer than the code running: checked and
 * installed as a download is (the manifest's signature, then the package's against the roots in nsh.json), then POBT
 * starts again into it, so a new install opens on Pro's pages. False when there is none to put in place. */
async function installPreset(): Promise<boolean> {
  const url = Pob.proPreset();
  if (!url) return false;
  const found = await whenUpdaterFree(() => checkForPackage({ url, locale: language() ?? "en" }));
  if (!found) return false;
  if ((await Storage.getItem(PRESET_KEY).catch(() => null)) === String(found.build)) return false;
  await whenUpdaterFree(() => downloadPackage());
  await Storage.setItem(PRESET_KEY, String(found.build)).catch(() => {});
  toast(strings().presetting, "info");
  await new Promise((r) => setTimeout(r, 1200));
  await restartToPackage();
  return true;
}

let checked = false;

/** Once a run, signed in or not: the Pro package shipped with POBT put in place at its first start, else a newer Pro
 * package for this POBT's version downloaded, to run from the next start (a free update of POBT leaves the Pro package
 * it had behind: this brings Pro back). Silent when there is none, and in a development run. */
export function checkProInBackground() {
  if (checked) return;
  checked = true;
  void (async () => {
    if (!shellInfo().packages) return;
    try {
      if (await installPreset()) return;
    } catch (e) {
      console.error("POBT Pro, shipped with POBT:", e);
    }
    try {
      const found = await whenUpdaterFree(findPackage);
      if (!found) return;
      await whenUpdaterFree(() => downloadPackage());
      toast(strings().ready(found.version), "info");
    } catch {
      // the next start asks again
    }
  })();
}

/** What POBT Pro is, the account, and its install: `titleBar` is the app's, given its back label. */
export function ProScreen(props: { titleBar: (backLabel: string) => JSX.Element }) {
  const s = strings;
  const email = signal("");
  const password = signal("");
  // signing in, or making an account
  const making = signal(false);
  const status = signal<{ text: string; error?: boolean } | null>(null);
  const busy = signal(false);
  const running = IS_PRO ? runningPackage() : null;
  // who is signed in, as the server says now
  void me(true).catch((e) => status.set({ text: errorText(e), error: true }));

  /** Runs `act` while the screen is busy; its failure shown in words. */
  const act = async (what: () => Promise<unknown>) => {
    if (busy()) return;
    busy.set(true);
    status.set(null);
    try {
      await what();
    } catch (e) {
      status.set({ text: errorText(e), error: true });
    } finally {
      busy.set(false);
    }
  };
  const enter = () => act(() => (making() ? register(email(), password()) : login(email(), password())).then(() => password.set("")));
  const install = () =>
    act(async () => {
      if (!shellInfo().packages) return status.set({ text: s().unavailable, error: true });
      status.set({ text: s().checking });
      try {
        const found = await findPackage();
        if (!found) return status.set({ text: IS_PRO ? s().upToDate : s().none });
        await downloadPackage((p) => status.set({ text: s().downloading(p.total ? Math.round((p.received / p.total) * 100) : 0) }));
        status.set({ text: s().restarting });
        await restartToPackage();
      } catch (e) {
        throw new Error(s().failed(errorText(e)));
      }
    });
  const until = () => {
    const end = account()?.proExpires;
    return end ? new Date(end * 1000).toLocaleDateString(language()?.replace("-r", "-") ?? "en") : null;
  };

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Shader source={GATE} style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }} />
      <View style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.45)" }} />
      {props.titleBar(s().back)}
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 32, paddingBottom: 24 }}>
        <View style={{ ...PANEL, width: 620 }}>
          <Text style={{ fontFamily: DISPLAY, fontSize: 18, fontWeight: "700", letterSpacing: 3, color: C.goldHi }}>{s().title}</Text>
          <Rule width={580} />
          <Text style={{ fontFamily: BODY, fontSize: 13, color: C.text, lineHeight: 21 }}>{s().intro}</Text>
          <View style={{ gap: 8 }}>
            <Each of={s().features}>
              {(f) => (
                <View style={{ flexDirection: "row", gap: 12 }}>
                  <Text style={{ width: 64, fontFamily: BODY, fontSize: 13, fontWeight: "700", color: C.gold }}>{f()[0]}</Text>
                  <Text style={{ flex: 1, fontFamily: BODY, fontSize: 13, color: C.text, lineHeight: 20 }}>{f()[1]}</Text>
                </View>
              )}
            </Each>
          </View>
          <Text style={{ fontFamily: BODY, fontSize: 12, color: C.muted, lineHeight: 18 }}>{s().free}</Text>
          <If when={running}>{(p) => <Text style={{ fontFamily: BODY, fontSize: 13, fontWeight: "700", color: C.unique }}>{s().active(p().version, p().build)}</Text>}</If>
          <If when={IS_PRO && !isPro()}>
            <Text style={{ fontFamily: BODY, fontSize: 13, color: C.text, lineHeight: 20 }}>{s().preview}</Text>
          </If>
          <Rule width={580} dim />
          {/* the account: signed in (and whether it has Pro), or its email and password to sign in or register */}
          <If
            when={account()}
            else={
              <View style={{ gap: 10 }}>
                <Field label={s().email} placeholder="name@example.com" value={email} onChange={email.set} onSubmit={() => void enter()} />
                <Field label={s().password} value={password} onChange={password.set} onSubmit={() => void enter()} secret={s().show} />
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 10 }}>
                  <SmallButton label={making() ? s().toLogin : s().toRegister} disabled={busy()} onPress={() => making.set(!making())} />
                  <Button label={making() ? s().register : s().login} onPress={() => void enter()} />
                </View>
              </View>
            }
          >
            {(who) => (
              <View style={{ gap: 10 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                  <View style={{ flex: 1, gap: 3 }}>
                    <Text style={{ fontFamily: BODY, fontSize: 13, color: C.text }}>{s().signedInAs(who().email)}</Text>
                    <Text style={{ fontFamily: BODY, fontSize: 13, fontWeight: "700", color: isPro() ? C.unique : C.muted }}>{isPro() ? s().pro(until()) : s().notPro}</Text>
                  </View>
                  <SmallButton label={s().signOut} disabled={busy()} onPress={() => void act(signOut)} />
                </View>
              </View>
            )}
          </If>
          {/* the package, for anyone: without a Pro account its pages show on the demo build */}
          <View style={{ flexDirection: "row", justifyContent: "flex-end" }}>
            <If when={IS_PRO} else={<Button label={s().install} onPress={() => void install()} />}>
              <SmallButton label={s().update} disabled={busy()} accent onPress={() => void install()} />
            </If>
          </View>
          <If when={status()}>
            {(st) => <Text style={{ fontFamily: BODY, fontSize: 12, color: st().error ? C.unique : C.muted, lineHeight: 18 }}>{st().text}</Text>}
          </If>
        </View>
      </View>
    </View>
  );
}
