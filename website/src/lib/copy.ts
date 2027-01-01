// The site copy, English and Simplified Chinese. Every feature named here is in README.md or release-notes.md.

export type Language = "en" | "zh-CN";

import type { ShotName } from "./shots";

export const REPO = "https://github.com/huacnlee/pobt";
export const SETUP = `${REPO}/releases/latest/download/pobt-windows-x86_64-setup.exe`;
export const RELEASES = `${REPO}/releases`;
export const POB = "https://pathofbuilding.community/";
export const SPONSOR = "https://github.com/sponsors/huacnlee";
/** How Claude Code is given POBT's MCP server, as the app's MCP guide says it. */
export const MCP = "claude mcp add --transport http pobt http://127.0.0.1:49271/mcp";

/** A short title and what it is, in a sentence or two. */
export type Point = [title: string, text: string];

/** A feature with a section of its own. */
export interface Feature {
  title: string;
  text: string;
  points: Point[];
}

export interface Copy {
  title: string;
  description: string;
  skip: string;
  nav: { site: string; home: string; download: string; github: string; sponsor: string; language: string };
  headline: string;
  intro: string;
  online: string;
  downloadWindows: string;
  otherSystems: string;
  /** What each screenshot shows. */
  shots: Record<ShotName, string>;
  /** Another painting behind the first screen. */
  painting: string;
  skills: { title: string; text: string };
  gear: { title: string; text: string };
  market: { title: string; text: string };
  /** The four languages of the example. */
  languages: { title: string; choose: string; text: string };
  /** What works on the whole build at once: the link in full, with a guide's as its picture, then the others. */
  optimisers: { link: Point; from: (guide: string) => string; others: Point[] };
  bench: Feature;
  details: { points: Point[] };
  ai: Feature & { connect: string };
  start: Feature;
  beside: { title: string; text: string };
  leveling: Feature & { route: string; level: (n: number) => string; here: string; next: string; caption: string };
  price: { title: string; text: string; keys: string; result: string };
  patch: { title: string; text: string; before: string; after: string; item: string; label: string; risk: string };
  filters: { title: string; text: string };
  tools: Point[];
  guidesTitle: string;
  guidesText: string;
  allGuides: (n: number) => string;
  treeAlt: (guide: string) => string;
  downloadTitle: string;
  downloadIntro: string;
  windowsSteps: string[];
  orScript: string;
  unixText: string;
  macNote: string;
  linuxNote: string;
  unixNote: string;
  copy: string;
  copied: string;
  readScript: string;
  allReleases: string;
  requireTitle: string;
  requirements: string[];
  faqTitle: string;
  faq: [string, string][];
  sponsorTitle: string;
  sponsorIntro: string;
  sponsorButton: string;
  creditsTitle: string;
  credits: [string, string, string][];
  footer: string;
  trademark: string;
}

export const copy: Record<Language, Copy> = {
  en: {
    title: "POBT — Path of Building in your language",
    description:
      "POBT runs Path of Building Community with its interface translated to Simplified Chinese, Traditional Chinese or Korean, and helps beside the game with leveling, prices and filters. Free, open source, for Windows, macOS and Linux.",
    skip: "Skip to content",
    nav: { site: "Site", home: "Home", download: "Download", github: "GitHub", sponsor: "Sponsor", language: "Language" },
    headline: "Path of Building, in your language",
    intro:
      "Plan builds for Path of Exile 1 and 2 with Path of Building's own calculations, in Simplified Chinese, Traditional Chinese, Korean or English. Then keep it open while you play, for leveling, prices and filters.",
    online: "Open in the browser",
    downloadWindows: "Download for Windows",
    otherSystems: "macOS and Linux",
    shots: {
      overview: "A Deadeye build's overview: its illustration and stats, equipped gear, skills and the largest hits it survives",
      tree: "The passive tree zoomed in on the Deadeye, with the build's passives lit",
      gear: "The build's equipped items laid out as in the game, with their runes",
      item: "A bow's item card with its modifiers and the runes in its sockets",
      skills: "A skill with its stats and support gems, beside the build's other skills",
      filters: "Item filters: the drops worth picking up stand out with beams and labels",
      market: "The market: items by price with their trends",
    },
    painting: "Another painting",
    skills: { title: "Skills and their supports", text: "Each skill with its damage and its supports in one place. The optimiser tries every support on the whole build and shows what each slot gains." },
    gear: { title: "Gear as you wear it", text: "Your items where they are in the game, sockets and runes included. Point at one to see what it does for the build." },
    market: { title: "Know what it costs", text: "Prices, trends and trades worth making in your realm and league, with a watchlist that alerts you." },
    languages: {
      title: "In your language, or in English",
      choose: "Language of the example",
      text: "Ctrl+Shift+T switches to English and back. A corrected translation reaches you within a few hours, with no new version to install.",
    },
    optimisers: {
      link: ["The whole link", "POBT searches every support of a group together, over two passes, and shows each socket before and after. A support that waits for a condition you have off is kept, and says so."],
      from: (guide) => `The link shown is from the ${guide} guide.`,
      others: [
        ["The next points", "Name a stat and a number of points. The plan comes in steps, each with what it adds and its effective HP."],
        ["The respec", "Choose up to 20 points and a goal: damage, survival, or points freed with nothing lost. The order is one the game accepts."],
        ["The runes", "For Path of Exile 2, other runes and soul cores for the sockets you wear, one by one and together."],
      ],
    },
    bench: {
      title: "Room to try things",
      text: "The editor is built for changing your mind.",
      points: [
        ["Undo the whole build", "Passives, items, gems and configuration step back together, up to the last 100 changes."],
        ["Several builds open", "Switch between them from the build's name. Each stays as you left it, unsaved changes and all."],
        ["Scenes, side by side", "Mapping, a boss, the training dummy: one table gives the build's DPS, EHP and max hit in every one."],
        ["A review of the build", "Its problems in order of weight, each with a button to the page where you can fix it."],
        ["Loadouts", "The campaign, early maps and endgame in one build, each with its own tree, skills and gear."],
        ["Where a number comes from", "Press a stat on the Calcs page for its steps and every item, passive and gem in it."],
      ],
    },
    details: {
      points: [
        ["Stash search", "Pick a base and the mods you want, and POBT writes the shortest regex for the game's own search box."],
        ["Names to paste", "Copy an item or gem by the name your game client uses, ready for its trade search."],
        ["Node power", "Path of Building's heat map on the tree, with a report of the passives worth most."],
        ["Timeless jewels", "In Path of Exile, search the seeds by the stats you weigh. Each result has its trade search."],
      ],
    },
    ai: {
      title: "A second opinion on your build",
      text: "Claude Code or Codex, if you have one on your computer, rates the open build and says what to change first. It runs as you signed it in, and POBT keeps no key.",
      points: [
        ["Six parts, one score", "Damage, defence, recovery, ailments, utility and gear, each rated with its reasons."],
        ["Open to your agent", "Over MCP, an agent on your computer can read, change and save builds. Each change shows in the editor at once."],
      ],
      connect: "Connect Claude Code",
    },
    start: {
      title: "Start from a build you already have",
      text: "Your Path of Building files stay where they are. POBT reads the same builds folder and saves to the same files.",
      points: [
        ["Your characters", "Open a character of your account as a build, and update it later with one press. Tencent's realm works too."],
        ["A code or a link", "Paste a Path of Building code or a link to a shared build."],
        ["Popular builds", "See what a league plays most on poe.ninja, and open a character's build from there."],
        ["The game's Build Planner", "In Path of Exile 2, keep the build you edit in step with the game's own planner."],
      ],
    },
    beside: {
      title: "And while you play",
      text: "The desktop app has the game's other chores in tabs of their own, for both games, on the official realm and on Tencent's.",
    },
    leveling: {
      title: "The campaign, one area at a time",
      text: "POBT follows the game's log, so it knows where you are, what to do there and where to go next. There is nothing to tick.",
      points: [
        ["An overlay", "The area's short guide, its direction and its map in a small window over the game. It can be read aloud."],
        ["Is my character keeping up?", "One line on what to improve first: resistances, damage, old gems or a reward you missed."],
        ["The labyrinth", "In Path of Exile, the day's layout from poelab, with the room you are in and the way to Izaro."],
      ],
      route: "Path of Exile 2, Act 1",
      level: (n) => `Level ${n}`,
      here: "You are here",
      next: "Next",
      caption: "Part of the act's route, from the data the app uses.",
    },
    price: {
      title: "Price check",
      text: "Point at an item and press the hotkey. The cheapest live listings of your realm's trade site show over the game, with filters to change and search again.",
      keys: "The default hotkey: Ctrl and D",
      result: "The cheapest live listings",
    },
    patch: {
      title: "Price patch",
      text: "Write today's prices into the game's item names, so you read them on the ground, in tooltips and in the stash.",
      before: "Before",
      after: "After",
      item: "Divine Orb",
      label: "Divine Orb ‹172C›",
      risk: "It changes the game's files, which Grinding Gear Games and Tencent do not endorse. Restore puts them back. The price shown is an example.",
    },
    filters: {
      title: "Item filters",
      text: "Install all seven strictness levels of NeverSink's filter at once and keep them up to date, or import a filter of your own.",
    },
    tools: [
      ["Market", "Prices by category, a heat map, each item's history, a watchlist with alerts and a ledger of your trades."],
      ["Atlas tree", "Plan the Atlas passives of Path of Exile, see the stats added up, and import or export a link."],
      ["Command palette", "Ctrl+K searches your builds, passives, items, skills and calculations, in your language or in English."],
    ],
    guidesTitle: "Build guides, from the first area to maps",
    allGuides: (n) => `All ${n} build guides`,
    guidesText: "Each follows one author's own build and links to it: the gems, passives and gear of every stage, and what to have before going on.",
    treeAlt: (guide) => `The passive tree of the ${guide} guide, its whole path lit`,
    downloadTitle: "Get POBT",
    downloadIntro: "It needs Path of Building Community, for either game or both. If you have none, POBT installs it for you.",
    windowsSteps: ["Run the installer. If Windows asks, choose More info, then Run anyway.", "Open POBT from the Start menu.", "Pick your game and language, then Start."],
    orScript: "Or install and update it from PowerShell, with shortcuts:",
    unixText: "Run this in a terminal. Run it again to update.",
    macNote: "Apple silicon. Puts POBT.app in Applications.",
    linuxNote: "x86_64 and arm64. Adds a pobt command and an app launcher entry.",
    unixNote: "The script checks the download's checksum first.",
    copy: "Copy",
    copied: "Copied",
    readScript: "Read the script",
    allReleases: "All versions",
    requireTitle: "What you need",
    requirements: [
      "64-bit Windows 10 or 11, macOS on Apple silicon, or Linux (x86_64, arm64)",
      "Path of Building Community",
      "On Windows, Microsoft YaHei for the text, which Windows includes",
    ],
    faqTitle: "Questions",
    faq: [
      [
        "Does POBT change my Path of Building?",
        "No. It runs Path of Building's own code and files as they are; your builds stay where Path of Building keeps them, and Path of Building still runs on its own.",
      ],
      [
        "Path of Building has an update: does POBT keep up?",
        "Yes. POBT runs the Path of Building you have installed. Once an update has been downloaded, the build list shows a button to apply it.",
      ],
      ["Can I switch back to English?", "Press Ctrl+Shift+T at any time, or choose English as the language in the title bar."],
      [
        "Does POBT touch the game?",
        "Leveling only reads the game's log and pictures. The price check copies an item as you would with Ctrl+C. Item filters go in the game's filter folder. Only the price patch changes the game's own files, and only when you run it.",
      ],
      [
        "Why does POBT ask to start as administrator on Windows?",
        "Tencent's client runs as administrator, and Windows keeps other programs' hotkeys from it. If you say no, everything but the price check's hotkey works.",
      ],
      [
        "How is this different from PoeCharm?",
        "POBT is a new program with the same idea, built on Native Shell. It uses the translations PoeCharm2's contributors wrote.",
      ],
      [
        "A translation is wrong or missing.",
        "The translations are plain CSV files in the repository: open an issue or a pull request on GitHub.",
      ],
    ],
    sponsorTitle: "Support POBT",
    sponsorIntro: "Most of POBT is free. If it helps you, you can support its development as a sponsor on GitHub, or by buying POBT Pro in the app, which adds tools for trading and for taking a build further apart.",
    sponsorButton: "Sponsor",
    creditsTitle: "Thanks",
    credits: [
      ["Path of Building Community", "the planner POBT runs", "https://github.com/PathOfBuildingCommunity/PathOfBuilding"],
      ["PoeCharm2", "the translations", "https://github.com/Chuanhsing/PoeCharm2"],
      ["Native Shell", "the framework POBT is built with", "https://nsh.dev"],
    ],
    footer: "POBT is open source under the Apache License 2.0.",
    trademark: "Path of Exile is a trademark of Grinding Gear Games. POBT is not affiliated with Grinding Gear Games or the Path of Building Community.",
  },
  "zh-CN": {
    title: "POBT — 中文版 Path of Building",
    description:
      "POBT 让 Path of Building Community 显示简体中文、繁體中文或한국어界面，还能在游戏旁边帮你练级、查价和管理过滤器。免费、开源，适用于 Windows、macOS 和 Linux。",
    skip: "跳到正文",
    nav: { site: "网站", home: "首页", download: "下载", github: "GitHub", sponsor: "赞助", language: "语言" },
    headline: "中文版 Path of Building",
    intro: "用 Path of Building 自己的计算规划流放之路 1 和 2 的构筑，界面支持简体中文、繁體中文、한국어和英文。进了游戏也用得上：练级、查价、过滤器都在里面。",
    online: "在线使用",
    downloadWindows: "下载 Windows 版",
    otherSystems: "macOS 与 Linux",
    shots: {
      overview: "锐眼构筑的总览：插画与主要数值、已装备的物品、技能，以及可承受的最大击中",
      tree: "放大到锐眼升华的天赋树，构筑已点的天赋亮起",
      gear: "按游戏内的位置摆放的已装备物品，以及镶嵌的符文",
      item: "一把弓的物品卡：词缀，以及插槽里的符文",
      skills: "技能的数值和辅助宝石，旁边是构筑的其他技能",
      filters: "物品过滤器：值得捡的掉落带着光柱和醒目的标签",
      market: "市场：按价格排列的物品和走势",
    },
    painting: "换一张插画",
    skills: { title: "技能和辅助，一眼看全", text: "每个技能的伤害和辅助宝石放在一起。优化时用整个构筑逐个试算辅助，并列出每个插槽的提升。" },
    gear: { title: "装备就是身上的样子", text: "物品放在游戏里的位置，插槽和符文也在。鼠标停在物品上，就能看到它给构筑带来什么。" },
    market: { title: "先看清价格", text: "所选服务器和赛季的价格、走势和值得做的交易，还有带提醒的自选。" },
    languages: { title: "四种语言，随时切换", choose: "示例的语言", text: "按 Ctrl+Shift+T 切换英文，再按一次回到中文。翻译修正后几小时内就会送到，不用等新版本。" },
    optimisers: {
      link: ["整组辅助", "POBT 把一组技能的所有辅助放在一起搜索两轮，并列出每个插槽的前后变化。等待某个条件的辅助会保留并注明。"],
      from: (guide) => `图中的连接来自攻略“${guide}”。`,
      others: [
        ["接下来的天赋点", "给出一项属性和点数，规划会分步列出，每一步都写明提升和有效生命。"],
        ["洗点", "选择最多 20 点和目标：伤害、生存，或不损失地省出点数。顺序都是游戏允许的。"],
        ["符文", "流放之路 2 里，为身上的插槽试换其他符文和灵核，逐个算，也一起算。"],
      ],
    },
    bench: {
      title: "放手去试",
      text: "想法随时会变，编辑器跟得上。",
      points: [
        ["撤销整个构筑", "天赋、物品、宝石和配置一起回退，最多 100 步。"],
        ["同时打开多个构筑", "点构筑的名称就能切换。每个都保持离开时的样子，没保存的改动也在。"],
        ["场景对比", "刷图、打首领、打木桩，一张表列出构筑在每个场景下的 DPS、EHP 和最大承受伤害。"],
        ["构筑检查", "按轻重列出构筑的问题，每一条都能直接跳到修改它的页面。"],
        ["多套配装", "剧情、开荒、终局放在同一个构筑里，各有自己的天赋树、技能和装备。"],
        ["数字的来历", "在计算页点一项数值，就能看到计算步骤和其中的每件物品、天赋和宝石。"],
      ],
    },
    details: {
      points: [
        ["仓库搜索", "选好底材和想要的词缀，POBT 写出游戏搜索框能用的最短正则。"],
        ["复制名称", "按你的客户端里的名字复制物品或宝石，直接粘贴到交易搜索。"],
        ["节点强度", "天赋树上的 Path of Building 热力图，以及最有价值天赋的报告。"],
        ["永恒珠宝", "流放之路里按你看重的属性搜索种子，每个结果都带交易搜索。"],
      ],
    },
    ai: {
      title: "让 AI 也看看你的构筑",
      text: "如果电脑上装了 Claude Code 或 Codex，它可以给打开的构筑打分，并告诉你先改什么。AI 以你已登录的身份运行，POBT 不保存任何密钥。",
      points: [
        ["六个方面，一个总分", "伤害、防御、恢复、异常状态、功能和装备分别评分，并说明原因。"],
        ["开放给你的 AI", "通过 MCP，本机的 AI 可以读取、修改和保存构筑，每次改动都立刻显示在编辑器里。"],
      ],
      connect: "连接 Claude Code",
    },
    start: {
      title: "从你已有的构筑开始",
      text: "Path of Building 的文件不会移动。POBT 读取同一个构筑文件夹，保存时也写回同一个文件。",
      points: [
        ["我的角色", "把账号里的角色打开为构筑，之后一键更新。腾讯服也支持。"],
        ["分享码或链接", "粘贴 Path of Building 分享码，或别人分享的构筑链接。"],
        ["热门构筑", "在 poe.ninja 上看赛季里玩得最多的构筑，并直接打开其中角色的构筑。"],
        ["游戏内 BuildPlanner", "流放之路 2 里，编辑中的构筑可以自动同步到游戏自己的 BuildPlanner。"],
      ],
    },
    beside: { title: "进了游戏也用得上", text: "桌面版把游戏里的其他琐事也放进了各自的页面，两代游戏都支持，国际服和腾讯服都能用。" },
    leveling: {
      title: "剧情走到哪，攻略跟到哪",
      text: "POBT 读取游戏日志，知道你在哪、这里要做什么、下一站去哪。全程不用你勾选。",
      points: [
        ["悬浮窗", "在游戏上方的小窗里显示区域简要攻略、方向和地图，还可以语音播报。"],
        ["角色跟得上吗？", "用一句话说出最该先改善的：抗性、伤害、过时的宝石，或漏掉的奖励。"],
        ["帝王试炼", "流放之路里显示 poelab 当天的布局、你所在的房间和去伊泽洛的路。"],
      ],
      route: "流放之路 2 第 1 章",
      level: (n) => `等级 ${n}`,
      here: "你在这里",
      next: "下一站",
      caption: "本章路线的一部分，数据与应用内相同。",
    },
    price: {
      title: "查价",
      text: "指着物品按快捷键，所选服务器交易网站上最便宜的实时挂单就显示在游戏上方，还可以调整条件重新搜索。",
      keys: "默认快捷键：Ctrl 加 D",
      result: "最便宜的实时挂单",
    },
    patch: {
      title: "物价补丁",
      text: "把当天价格写进游戏的物品名，地上、物品说明和仓库里都能直接看到。",
      before: "之前",
      after: "之后",
      item: "神圣石",
      label: "神圣石 ‹172C›",
      risk: "它会修改游戏文件，这不受 Grinding Gear Games 或腾讯认可；点“还原”可以改回去。图中价格仅为示例。",
    },
    filters: {
      title: "物品过滤器",
      text: "NeverSink 过滤器的 7 档一次装好并保持更新，也可以导入你自己的过滤器。",
    },
    tools: [
      ["市场", "分类价格、热力图、物品走势、带提醒的自选，以及记录交易的账本。"],
      ["异界天赋树", "规划流放之路的异界天赋，汇总所有属性，并导入或导出链接。"],
      ["命令面板", "按 Ctrl+K 搜索构筑、天赋、物品、技能和计算结果，中文名和英文名都能搜。"],
    ],
    guidesTitle: "流派攻略，从第一个区域到异界",
    allGuides: (n) => `查看全部 ${n} 篇流派攻略`,
    guidesText: "每篇都跟随一位作者自己的构筑，并附上原作链接：每个阶段的宝石、天赋和装备，以及继续之前要准备什么。",
    treeAlt: (guide) => `攻略“${guide}”的天赋树，整条路线已点亮`,
    downloadTitle: "下载 POBT",
    downloadIntro: "需要 Path of Building Community，两代游戏任一或全部。没有的话，POBT 可以帮你安装。",
    windowsSteps: ["运行下载的安装程序。Windows 提示时，点“更多信息”，再点“仍要运行”。", "从开始菜单打开 POBT。", "选好游戏和语言，点“启动”。"],
    orScript: "也可以在 PowerShell 里安装和更新，并创建快捷方式：",
    unixText: "在终端里运行这条命令，再次运行即可更新。",
    macNote: "Apple 芯片。POBT.app 会放进“应用程序”。",
    linuxNote: "x86_64 与 arm64。会添加 pobt 命令和应用启动器入口。",
    unixNote: "脚本会先校验下载的文件。",
    copy: "复制",
    copied: "已复制",
    readScript: "查看脚本",
    allReleases: "所有版本",
    requireTitle: "运行需要",
    requirements: ["64 位 Windows 10 或 11、Apple 芯片的 macOS，或 Linux（x86_64、arm64）", "Path of Building Community", "Windows 上使用系统自带的微软雅黑字体"],
    faqTitle: "常见问题",
    faq: [
      [
        "POBT 会改动我的 Path of Building 吗？",
        "不会。POBT 原样运行 Path of Building 自己的代码和文件；你的构筑仍保存在原来的位置，Path of Building 也照常可以单独运行。",
      ],
      ["Path of Building 更新了，POBT 跟得上吗？", "跟得上。POBT 运行的就是你安装的 Path of Building。更新下载好后，构筑列表会出现更新按钮。"],
      ["能切回英文吗？", "随时按 Ctrl+Shift+T，或在标题栏把语言选为 English。"],
      [
        "POBT 会动游戏吗？",
        "剧情攻略只读取游戏日志和图片；查价像你按 Ctrl+C 一样复制物品；物品过滤器放在游戏的过滤器文件夹里。只有物价补丁会修改游戏自己的文件，而且只在你运行它时才会改。",
      ],
      ["为什么在 Windows 上启动时要管理员权限？", "腾讯客户端以管理员身份运行，Windows 不让普通程序的快捷键对它生效。选“否”的话，除了查价快捷键，其他功能都能用。"],
      ["和 PoeCharm 有什么不同？", "POBT 是基于 Native Shell 重写的新程序，思路相同，使用 PoeCharm2 贡献者们整理的翻译。"],
      ["发现翻译错误或缺失？", "翻译是仓库里的 CSV 文件，欢迎在 GitHub 提 Issue 或 Pull Request。"],
    ],
    sponsorTitle: "支持 POBT",
    sponsorIntro: "POBT 绝大多数功能都是免费的。如果它帮到了你，可以在 GitHub 上赞助，或在应用里购买 POBT Pro 来支持开发。Pro 另外提供交易和深入分析构筑的工具。",
    sponsorButton: "赞助",
    creditsTitle: "致谢",
    credits: [
      ["Path of Building Community", "POBT 运行的构筑工具", "https://github.com/PathOfBuildingCommunity/PathOfBuilding"],
      ["PoeCharm2", "翻译数据", "https://github.com/Chuanhsing/PoeCharm2"],
      ["Native Shell", "POBT 使用的框架", "https://nsh.dev"],
    ],
    footer: "POBT 以 Apache License 2.0 开源。",
    trademark: "Path of Exile（流放之路）是 Grinding Gear Games 的商标。POBT 与 Grinding Gear Games 及 Path of Building Community 无关。",
  },
};
