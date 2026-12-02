// What POBT Pro's screen says (Pro.tsx), by language as the launcher offers them: what Pro is and has, its price and
// terms (the Pro server's: config.ts), the comparison with the free POBT, the account and the install.
// Every feature named is one Pro has (the private repository's pages, its browser extension, its service modules): nothing here promises more.
import type { IconName } from "../ui";
import { language } from "../editor/i18n";

/** One of Pro's features: its name (as its page is called), and what it does. */
export type Feature = [name: string, text: string];

/** Pro's features of one kind: its icon, its name, what it gets you in a line, and its features. */
export type FeatureGroup = { icon: IconName; title: string; gets: string; items: Feature[] };

/** A row of the comparison: what, then the free POBT's and Pro's (true: has it, false: has not, words: how much). */
export type Compared = [what: string, free: boolean | string, pro: boolean | string];

export type ProStrings = {
  title: string;
  back: string;
  headline: string;
  promise: string;
  realms: string;
  /** The price's terms (the Pro server's /buy: once, per account, for good). */
  terms: string;
  payNote: string;
  buy: string;
  tryDemo: string;
  demoNote: string;
  groups: FeatureGroup[];
  compareTitle: string;
  free: string;
  proColumn: string;
  compare: Compared[];
  thanks: string;
  thanksText: string;
  included: string;
  account: string;
  refresh: string;
  active: (version: string, build: number) => string;
  /** The Pro package shipped with POBT, being put in place at its first start. */
  presetting: string;
  email: string;
  password: string;
  login: string;
  register: string;
  toRegister: string;
  toLogin: string;
  cancel: string;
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
  learn: string;
};

const STRINGS: Record<string, ProStrings> = {
  en: {
    title: "POBT Pro",
    back: "Back",
    headline: "Real trade-site items, weighed by Path of Building's own calculations",
    promise:
      "What to buy, for how much, and what it gains your build: every candidate recalculated by Path of Building on your build, priced in your realm's market.",
    realms: "Prices and trade searches follow the realm you choose: International, Kakao (Korea), Tencent (China) and Garena (Taiwan).",
    terms: "One-time purchase · per account · yours for good",
    payNote: "Paid in your browser with Stripe, signed in to your POBT account; then sign in to the same account here.",
    buy: "Buy Pro",
    tryDemo: "Try it on demo data",
    demoNote: "Every Pro page can be tried on a demo build, no account needed.",
    groups: [
      {
        icon: "puzzle",
        title: "Trade link · browser extension",
        gets: "See what each listing does to your build right on the trade site, and put it in POBT in one click.",
        items: [
          ["DPS / EHP badge", "Each search result shows the slot it does most for and its DPS and EHP change, calculated by Path of Building."],
          ["Mod tiers", "Every mod line tagged prefix or suffix with its tier (P1, S6…), coloured by tier."],
          ["Search marks", "The search's filters marked on the mod lines: require, remove or exclude one in a click, and the changed search opens."],
          ["Rank and page average", "Each listing's rank on the page, and whether its price is above or below the page's average."],
          ["Into POBT", "Equip it in its best slot in one click; POBT shows the change at once."],
          ["Bench crafts", "Which crafting bench mods the item has room for, and the three that help the build most, with their gain."],
        ],
      },
      {
        icon: "wand-sparkles",
        title: "Gear up and upgrade",
        gets: "Get stronger for the least currency: shopping lists, upgrade routes, uniques and cheaper alternatives.",
        items: [
          ["Gear up", "A shopping list from a reference build for every slot, gem and passive: each one's gain, its price and market searches."],
          ["One-click upgrade", "Up to three budget levels, each a route of changes recalculated step by step, with its cost and the survival given up."],
          ["Unique picks", "Every unique tried in every slot of your build, to find the ones that suit it."],
          ["Alternatives", "Cheaper uniques and gems that keep most of the gain; for rares, a market search weighted by your build."],
        ],
      },
      {
        icon: "users",
        title: "Compare and diagnose",
        gets: "See where you fall short of stronger builds, and what to fix first.",
        items: [
          ["Match the ladder", "Characters on poe.ninja's ladder with your ascendancy and main skill."],
          ["Gap diagnosis", "Skills, tree and gear set against a target build, with a route that closes the gap."],
          ["Compare builds", "Up to four builds beside yours: key numbers, strengths, gear and skills slot by slot, each part tried on your build first."],
        ],
      },
      {
        icon: "gauge",
        title: "Take the build apart",
        gets: "Where every bit of damage and defence comes from, all in POB's numbers.",
        items: [
          ["Multipliers", "Each damage multiplier's strength and sources, with dials to try changes live."],
          ["Affix value", "What each affix or item is worth: the DPS, effective HP and more lost without it."],
          ["Skill breakdown", "From the skill's DPS down to every multiplier and every modifier behind it."],
          ["Defence lab", "Your evasion, block, suppression and damage taken by type, against enemies of any level and accuracy."],
          ["Extended AI analysis", "Choose the skill, depth and focuses; the engine's analyses go to the AI, with a history and translations."],
        ],
      },
    ],
    compareTitle: "Free and Pro",
    free: "Free",
    proColumn: "Pro",
    compare: [
      ["The build editor: POB's calculations, tree, skills, items and config", true, true],
      ["Overview, node power, support gem optimiser, timeless jewels, config scenes", true, true],
      ["The market (poe.ninja) and the Atlas tree", true, true],
      ["AI analysis", "Plain", "Extended"],
      ["Pro's Analysis, Trade and Compare pages", "Demo build", "Your builds"],
      ["Market prices and trade searches, in four realms", false, true],
      ["Browser extension: the trade link", false, true],
    ],
    thanks: "Thank you for POBT Pro",
    thanksText: "Your account has Pro: all of this works on your own builds.",
    included: "Your Pro includes",
    account: "Account",
    refresh: "Refresh",
    active: (v, b) => `POBT Pro is running: ${v} (build ${b}).`,
    presetting: "Setting up POBT Pro: POBT starts again in a moment…",
    email: "Email",
    password: "Password",
    login: "Sign in",
    register: "Create account",
    toRegister: "No account yet? Create one",
    toLogin: "Have an account? Sign in",
    cancel: "Cancel",
    show: ["Show", "Hide"],
    signedInAs: (e) => `Signed in as ${e}`,
    pro: (until) => (until ? `POBT Pro until ${until}` : "POBT Pro, for good"),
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
    learn: "About Pro",
  },
  "zh-rCN": {
    title: "POBT Pro",
    back: "返回",
    headline: "交易网站的真实装备，接上 POB 自己的计算",
    promise: "买什么、花多少、能给构筑提升多少：每件候选都由 Path of Building 在你的构筑上重算，价格来自你所在服务器的市集。",
    realms: "价格与交易搜索跟随你选的服务器：国际服、韩服（Kakao）、腾讯服、台服（Garena）。",
    terms: "一次购买 · 按账号 · 永久有效",
    payNote: "在浏览器中登录 POBT 账号，通过 Stripe 付款；付款后在这里登录同一个账号即可。",
    buy: "购买 Pro",
    tryDemo: "用演示数据试用",
    demoNote: "不登录也能用演示构筑试用每个 Pro 页面。",
    groups: [
      {
        icon: "puzzle",
        title: "市集联动 · 浏览器扩展",
        gets: "在交易网站上直接看到每件装备对你构筑的影响，一键装进 POBT。",
        items: [
          ["DPS / EHP 标记", "每个搜索结果标出最适合的部位，以及 DPS、EHP 的变化，由 Path of Building 计算。"],
          ["词缀 T 级", "每条词缀标出前缀或后缀与 T 级（如 P1、S6），按 T 级着色。"],
          ["搜索标记", "当前搜索的条件标在词缀行上，一键加入、移除或排除，直接打开改好的搜索。"],
          ["排名与本页均价", "每件在本页的名次，以及价格高于还是低于本页均价。"],
          ["装进 POBT", "一键装到构筑的最佳部位，POBT 立刻显示变化。"],
          ["工艺台", "这件装备还能做哪些工艺台词缀，其中对构筑最有用的三条及其收益。"],
        ],
      },
      {
        icon: "wand-sparkles",
        title: "配装与提升",
        gets: "花最少的通货变强：购物清单、提升路线、暗金和更便宜的替代。",
        items: [
          ["一键配装", "照着参考构筑列出每个槽位、宝石和天赋的购物清单：每件的提升、价格和市集搜索。"],
          ["一键提升", "最多三档预算，每档一条逐步重算的提升路线，附花费与生存代价。"],
          ["暗金推荐", "把每件暗金逐个放进构筑的每个部位试算，找出适合这个构筑的暗金。"],
          ["替代推荐", "保留大部分收益、更便宜的暗金与宝石；稀有装备按本构筑权重做加权搜索。"],
        ],
      },
      {
        icon: "users",
        title: "对比与诊断",
        gets: "看清自己和高手差在哪里，以及先补哪一项。",
        items: [
          ["匹配大佬", "在 poe.ninja 天梯上找同升华、同主技能的角色。"],
          ["差距诊断", "与目标构筑逐项对照技能、天赋和装备，给出补齐差距的路线。"],
          ["多配置对比", "最多四个构筑与你的并排：核心数值、各自强项、逐槽装备与技能对照，每个部件都能先在你身上试算。"],
        ],
      },
      {
        icon: "gauge",
        title: "拆解构筑",
        gets: "伤害和生存的每一份从哪里来，全部是 POB 的数字。",
        items: [
          ["乘区分析", "各乘区的强度和来源明细，用调节盘实时试改。"],
          ["词缀收益", "每条词缀、每件装备值多少：去掉它，DPS、有效生命等会损失多少。"],
          ["技能深度拆解", "从技能的每秒伤害逐层追到每个乘区和每条修正。"],
          ["防御实验室", "面对不同等级和命中值的敌人，你的闪避、格挡、压制与各伤害类型的承伤。"],
          ["增强 AI 分析", "选择技能、分析深度与关注点，把引擎的分析交给 AI，附历史记录与翻译。"],
        ],
      },
    ],
    compareTitle: "免费版与 Pro",
    free: "免费版",
    proColumn: "Pro",
    compare: [
      ["构筑编辑器：POB 的计算、天赋树、技能、装备与配置", true, true],
      ["总览、天赋节点强度、辅助宝石优化、永恒珠宝、配置场景", true, true],
      ["市集行情（poe.ninja）与 Atlas 天赋树", true, true],
      ["AI 分析", "基础", "增强"],
      ["分析、交易、对比里的 Pro 页面", "演示构筑", "你自己的构筑"],
      ["市集价格与交易搜索（四个服务器）", false, true],
      ["浏览器扩展：市集联动", false, true],
    ],
    thanks: "感谢支持 POBT Pro",
    thanksText: "你的账号已开通 Pro：下面这些都可以用在你自己的构筑上。",
    included: "你的 Pro 包含",
    account: "账号",
    refresh: "刷新",
    active: (v, b) => `POBT Pro 运行中：${v}（构建 ${b}）。`,
    presetting: "正在启用 POBT Pro，POBT 即将重新启动…",
    email: "邮箱",
    password: "密码",
    login: "登录",
    register: "注册账号",
    toRegister: "还没有账号？注册一个",
    toLogin: "已有账号？登录",
    cancel: "取消",
    show: ["显示", "隐藏"],
    signedInAs: (e) => `已登录：${e}`,
    pro: (until) => (until ? `POBT Pro 有效期至 ${until}` : "POBT Pro，永久有效"),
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
    learn: "了解 Pro",
  },
  "zh-rTW": {
    title: "POBT Pro",
    back: "返回",
    headline: "交易網站的真實裝備，接上 POB 自己的計算",
    promise: "買什麼、花多少、能讓構築提升多少：每件候選都由 Path of Building 在你的構築上重算，價格來自你所在伺服器的市集。",
    realms: "價格與交易搜尋跟隨你選的伺服器：國際服、韓服（Kakao）、騰訊服、台服（Garena）。",
    terms: "一次購買 · 按帳號 · 永久有效",
    payNote: "在瀏覽器中登入 POBT 帳號，透過 Stripe 付款；付款後在這裡登入同一個帳號即可。",
    buy: "購買 Pro",
    tryDemo: "用示範資料試用",
    demoNote: "不登入也能用示範構築試用每個 Pro 頁面。",
    groups: [
      {
        icon: "puzzle",
        title: "市集聯動 · 瀏覽器擴充功能",
        gets: "在交易網站上直接看到每件裝備對你構築的影響，一鍵裝進 POBT。",
        items: [
          ["DPS / EHP 標記", "每個搜尋結果標出最適合的部位，以及 DPS、EHP 的變化，由 Path of Building 計算。"],
          ["詞綴 T 級", "每條詞綴標出前綴或後綴與 T 級（如 P1、S6），依 T 級著色。"],
          ["搜尋標記", "目前搜尋的條件標在詞綴行上，一鍵加入、移除或排除，直接開啟改好的搜尋。"],
          ["排名與本頁均價", "每件在本頁的名次，以及價格高於還是低於本頁均價。"],
          ["裝進 POBT", "一鍵裝到構築的最佳部位，POBT 立刻顯示變化。"],
          ["工藝台", "這件裝備還能做哪些工藝台詞綴，其中對構築最有用的三條及其收益。"],
        ],
      },
      {
        icon: "wand-sparkles",
        title: "配裝與提升",
        gets: "花最少的通貨變強：購物清單、提升路線、暗金和更便宜的替代。",
        items: [
          ["一鍵配裝", "照著參考構築列出每個槽位、寶石和天賦的購物清單：每件的提升、價格和市集搜尋。"],
          ["一鍵提升", "最多三檔預算，每檔一條逐步重算的提升路線，附花費與生存代價。"],
          ["暗金推薦", "把每件暗金逐一放進構築的每個部位試算，找出適合這個構築的暗金。"],
          ["替代推薦", "保留大部分收益、更便宜的暗金與寶石；稀有裝備依本構築權重做加權搜尋。"],
        ],
      },
      {
        icon: "users",
        title: "對比與診斷",
        gets: "看清自己和高手差在哪裡，以及先補哪一項。",
        items: [
          ["匹配高手", "在 poe.ninja 天梯上找同升華、同主技能的角色。"],
          ["差距診斷", "與目標構築逐項對照技能、天賦和裝備，給出補齊差距的路線。"],
          ["多配置對比", "最多四個構築與你的並排：核心數值、各自強項、逐槽裝備與技能對照，每個部件都能先在你身上試算。"],
        ],
      },
      {
        icon: "gauge",
        title: "拆解構築",
        gets: "傷害和生存的每一份從哪裡來，全部是 POB 的數字。",
        items: [
          ["乘區分析", "各乘區的強度和來源明細，用調節盤即時試改。"],
          ["詞綴收益", "每條詞綴、每件裝備值多少：拿掉它，DPS、有效生命等會損失多少。"],
          ["技能深度拆解", "從技能的每秒傷害逐層追到每個乘區和每條修正。"],
          ["防禦實驗室", "面對不同等級和命中值的敵人，你的閃避、格擋、壓制與各傷害類型的承傷。"],
          ["增強 AI 分析", "選擇技能、分析深度與關注點，把引擎的分析交給 AI，附歷史紀錄與翻譯。"],
        ],
      },
    ],
    compareTitle: "免費版與 Pro",
    free: "免費版",
    proColumn: "Pro",
    compare: [
      ["構築編輯器：POB 的計算、天賦樹、技能、裝備與設定", true, true],
      ["總覽、天賦節點強度、輔助寶石最佳化、永恆珠寶、設定場景", true, true],
      ["市集行情（poe.ninja）與 Atlas 天賦樹", true, true],
      ["AI 分析", "基礎", "增強"],
      ["分析、交易、比較裡的 Pro 頁面", "示範構築", "你自己的構築"],
      ["市集價格與交易搜尋（四個伺服器）", false, true],
      ["瀏覽器擴充功能：市集聯動", false, true],
    ],
    thanks: "感謝支持 POBT Pro",
    thanksText: "你的帳號已開通 Pro：下面這些都可以用在你自己的構築上。",
    included: "你的 Pro 包含",
    account: "帳號",
    refresh: "重新整理",
    active: (v, b) => `POBT Pro 執行中：${v}（建置 ${b}）。`,
    presetting: "正在啟用 POBT Pro，POBT 即將重新啟動…",
    email: "電子郵件",
    password: "密碼",
    login: "登入",
    register: "註冊帳號",
    toRegister: "還沒有帳號？註冊一個",
    toLogin: "已有帳號？登入",
    cancel: "取消",
    show: ["顯示", "隱藏"],
    signedInAs: (e) => `已登入：${e}`,
    pro: (until) => (until ? `POBT Pro 有效至 ${until}` : "POBT Pro，永久有效"),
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
    learn: "了解 Pro",
  },
  "ko-KR": {
    title: "POBT Pro",
    back: "뒤로",
    headline: "거래소의 실제 아이템을 POB 자체 계산에 연결",
    promise: "무엇을 살지, 얼마에 살지, 빌드가 얼마나 강해지는지: 모든 후보를 Path of Building이 내 빌드에서 다시 계산하고, 가격은 내 서버의 시장에서 가져옵니다.",
    realms: "가격과 거래 검색은 선택한 서버를 따릅니다: 국제 서버, 카카오(한국), 텐센트(중국), 가레나(대만).",
    terms: "1회 구매 · 계정당 · 영구 사용",
    payNote: "브라우저에서 POBT 계정으로 로그인해 Stripe로 결제한 뒤, 여기서 같은 계정으로 로그인하세요.",
    buy: "Pro 구매",
    tryDemo: "데모 데이터로 체험",
    demoNote: "계정 없이도 모든 Pro 페이지를 데모 빌드로 체험할 수 있습니다.",
    groups: [
      {
        icon: "puzzle",
        title: "거래소 연동 · 브라우저 확장",
        gets: "거래 사이트에서 각 매물이 내 빌드에 주는 영향을 바로 보고, 클릭 한 번으로 POBT에 장착합니다.",
        items: [
          ["DPS / EHP 배지", "검색 결과마다 가장 효과가 큰 슬롯과 DPS·EHP 변화를 Path of Building이 계산해 표시합니다."],
          ["속성 티어", "각 속성 줄에 접두/접미와 티어(P1, S6…)를 표시하고 티어별로 색을 입힙니다."],
          ["검색 표시", "현재 검색 조건을 속성 줄에 표시하고, 클릭 한 번으로 추가·제거·제외한 검색을 엽니다."],
          ["순위와 페이지 평균가", "페이지 안에서의 순위와, 가격이 페이지 평균보다 높은지 낮은지."],
          ["POBT에 장착", "가장 좋은 슬롯에 바로 장착하고, POBT가 즉시 변화를 보여 줍니다."],
          ["제작대", "이 아이템에 더할 수 있는 제작대 속성 중 빌드에 가장 도움이 되는 세 가지와 그 효과."],
        ],
      },
      {
        icon: "wand-sparkles",
        title: "장비 맞추기와 강화",
        gets: "가장 적은 화폐로 강해지기: 쇼핑 목록, 강화 경로, 고유 아이템, 더 싼 대안.",
        items: [
          ["원클릭 장비", "참고 빌드의 슬롯·젬·패시브마다 쇼핑 목록: 각각의 효과, 가격, 시장 검색."],
          ["원클릭 강화", "최대 세 단계 예산, 단계마다 한 걸음씩 다시 계산한 강화 경로와 비용, 잃는 생존력."],
          ["고유 아이템 추천", "모든 고유 아이템을 빌드의 모든 슬롯에 넣어 계산해, 이 빌드에 맞는 것을 찾습니다."],
          ["대체 추천", "효과는 대부분 유지하면서 더 싼 고유 아이템과 젬; 희귀 아이템은 빌드 가중치로 가중 검색."],
        ],
      },
      {
        icon: "users",
        title: "비교와 진단",
        gets: "더 강한 빌드와 어디서 차이 나는지, 무엇부터 채울지 봅니다.",
        items: [
          ["랭커 찾기", "poe.ninja 래더에서 같은 전직, 같은 주 스킬의 캐릭터를 찾습니다."],
          ["격차 진단", "목표 빌드와 스킬·패시브·장비를 항목별로 대조하고 격차를 메울 경로를 줍니다."],
          ["빌드 비교", "최대 네 빌드를 내 빌드와 나란히: 핵심 수치, 강점, 슬롯별 장비와 스킬, 각 부품을 내 빌드에서 먼저 계산."],
        ],
      },
      {
        icon: "gauge",
        title: "빌드 해부",
        gets: "피해와 방어의 모든 부분이 어디서 오는지, 모두 POB의 수치로.",
        items: [
          ["피해 배율", "피해 배율별 강도와 출처, 다이얼로 실시간 조정."],
          ["속성 가치", "각 속성이나 아이템의 가치: 빠지면 DPS, 유효 생명력 등이 얼마나 줄어드는지."],
          ["스킬 상세 분석", "스킬의 DPS에서 모든 배율과 그 뒤의 모든 수정치까지 추적합니다."],
          ["방어 실험실", "어떤 레벨·명중의 적을 상대로도 회피, 막기, 억제와 피해 유형별 받는 피해."],
          ["확장 AI 분석", "스킬, 깊이, 초점을 고르고 엔진의 분석을 AI에 넘깁니다. 기록과 번역 포함."],
        ],
      },
    ],
    compareTitle: "무료와 Pro",
    free: "무료",
    proColumn: "Pro",
    compare: [
      ["빌드 편집기: POB의 계산, 패시브 트리, 스킬, 아이템, 설정", true, true],
      ["개요, 노드 파워, 보조 젬 최적화, 시간의 보석, 설정 장면", true, true],
      ["시장(poe.ninja)과 아틀라스 트리", true, true],
      ["AI 분석", "기본", "확장"],
      ["분석·거래·비교의 Pro 페이지", "데모 빌드", "내 빌드"],
      ["시장 가격과 거래 검색(네 서버)", false, true],
      ["브라우저 확장: 거래소 연동", false, true],
    ],
    thanks: "POBT Pro를 이용해 주셔서 감사합니다",
    thanksText: "이 계정에는 Pro가 있습니다: 아래 기능을 모두 내 빌드에서 사용할 수 있습니다.",
    included: "Pro에 포함된 기능",
    account: "계정",
    refresh: "새로 고침",
    active: (v, b) => `POBT Pro 실행 중: ${v} (빌드 ${b}).`,
    presetting: "POBT Pro를 준비하는 중입니다. 곧 POBT가 다시 시작됩니다…",
    email: "이메일",
    password: "비밀번호",
    login: "로그인",
    register: "계정 만들기",
    toRegister: "계정이 없나요? 만들기",
    toLogin: "계정이 있나요? 로그인",
    cancel: "취소",
    show: ["보기", "숨기기"],
    signedInAs: (e) => `로그인: ${e}`,
    pro: (until) => (until ? `POBT Pro (${until}까지)` : "POBT Pro (영구)"),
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
    learn: "Pro 알아보기",
  },
};

/** The screen's words, in the app's language (English for one it has none in). */
export const strings = (): ProStrings => STRINGS[language() ?? "en"] ?? STRINGS.en!;
