// The words of the build guides' pages that are not a guide's own, English and Simplified Chinese: the app's
// (locales/*.yml, `leveling.build`) where it says the same.
import type { Slot } from "../../../src/leveling/core/builds";
import type { Language } from "./copy";

type Color = "str" | "dex" | "int" | "white";

export interface GuideCopy {
  guides: string;
  game: Record<"poe1" | "poe2", string>;
  indexTitle: string;
  indexDescription: string;
  indexIntro: string;
  /** The page's title and description, of its build. */
  title: (name: string, game: string, patch: string) => string;
  description: (name: string, promise: string, cls: string, stages: number) => string;
  home: string;
  crumbs: string;
  read: string;
  all: string;
  checked: (patch: string, date: string) => string;
  start: string;
  rich: string;
  variant: string;
  realm: string;
  official: string;
  tencent: string;
  league: string;
  leagueHint: string;
  contents: string;
  next: string;
  allDone: string;
  difficulty: string;
  cost: string;
  online: string;
  sheet: string;
  sheetIntro: string;
  stage: string;
  mainLinks: string;
  copyCode: string;
  copyLinks: string;
  copyHint: string;
  copied: string;
  first: string;
  press: string;
  levels: (from: number, to: number) => string;
  goal: string;
  spike: string;
  tree: string;
  treeAlt: (names: string) => string;
  treeKey: [string, string, string];
  whole: string;
  steps: string;
  links: string;
  newGem: string;
  gone: (names: string) => string;
  optional: string;
  set: (n: number) => string;
  gear: string;
  instead: string;
  search: string;
  buy: string;
  anoint: string;
  ascend: string;
  drop: (names: string) => string;
  ready: string;
  resist: Record<"fire" | "cold" | "lightning" | "chaos", string>;
  wrong: string;
  why: string;
  mechanics: string;
  compare: string;
  judge: string;
  unverified: string;
  reference: string;
  gems: string;
  passives: string;
  items: string;
  terms: string;
  color: Record<Color, string>;
  support: string;
  skill: string;
  level: (n: number) => string;
  given: (quest: string, act: string) => string;
  sold: (npc: string, quest: string, act: string) => string;
  traded: string;
  transfigured: string;
  credit: (authors: string) => string;
  credits: string;
  by: string;
  kills: string;
  change: string;
  refund: string;
  mastery: string;
  targets: { life: string; energyShield: string; suppress: string; mana: string; manaUses: string; accuracyOverLife: string; dps: string };
  sample: string;
  sampleAt: (level: number, life: string, dps: string, pob: string) => string;
  uncut: (n: number, kind: "skill" | "support" | "spirit") => string;
  fromAscendancy: string;
  act: (act: string) => string;
  slot: Record<Slot, string>;
  app: string;
  appText: string;
  appButton: string;
  other: string;
  sep: string;
}

export const guideCopy: Record<Language, GuideCopy> = {
  en: {
    guides: "Build guides",
    game: { poe1: "Path of Exile", poe2: "Path of Exile 2" },
    indexTitle: "Path of Exile build guides, from the first area to maps",
    indexDescription: "Build guides for Path of Exile and Path of Exile 2 that go from the first area to maps, stage by stage: gem links, passive tree, gear and what to do next, for a league start or with currency.",
    indexIntro: "One page per build, from the first area to maps. Every guide has a league start and a version for a character with currency.",
    title: (name, game, patch) => `${name}: ${game} ${patch} leveling and maps guide`,
    description: (name, promise, cls, stages) => `${promise} ${name} (${cls}) from level 1 to maps in ${stages} stages: gem links, passive tree, gear, bosses and common mistakes, for a league start or with currency.`,
    home: "Home",
    crumbs: "Where this page is",
    read: "Read the guide",
    all: "All build guides",
    checked: (patch, date) => `Checked for ${patch} on ${date}`,
    start: "League start",
    rich: "With currency",
    variant: "Your character",
    realm: "Buy on",
    official: "Official site",
    tencent: "Tencent",
    league: "League",
    leagueHint: "The trade links open in this league.",
    contents: "On this page",
    next: "Do this next",
    allDone: "Everything is ticked. Good luck in your maps.",
    difficulty: "How hard it is",
    cost: "What it costs",
    online: "When it comes together",
    sheet: "The whole build at a glance",
    sheetIntro: "Every stage in a row. The first gem of a link is the skill, the rest support it.",
    stage: "Stage",
    mainLinks: "Links",
    copyCode: "Copy Path of Building code",
    copyLinks: "Copy gem links",
    copyHint: "The code has the gems and the passive tree of every stage, each as a loadout.",
    copied: "Copied",
    first: "What to get first",
    press: "What to press",
    levels: (from, to) => `Level ${from} to ${to}`,
    goal: "Goal",
    spike: "Where you get stronger",
    tree: "Passives",
    treeAlt: (names) => `The passive tree of this stage: ${names}`,
    treeKey: ["take now", "taken before", "later"],
    whole: "The whole way through the passive tree",
    steps: "What to do",
    links: "Gem links",
    newGem: "New",
    gone: (names) => `No longer needed: ${names}`,
    optional: "when a socket is free",
    set: (n) => `Weapon set ${n}`,
    gear: "Gear",
    instead: "Not found?",
    search: "Search the trade site",
    buy: "Buy",
    anoint: "By anointing your amulet",
    ascend: "Ascendancy",
    drop: (names) => `Refund ${names}`,
    ready: "Before you go on",
    resist: { fire: "Fire", cold: "Cold", lightning: "Lightning", chaos: "Chaos" },
    wrong: "What goes wrong",
    why: "Why it is built this way",
    mechanics: "How it works",
    compare: "League start and with currency, side by side",
    judge: "Is it for you",
    unverified: "Not verified",
    reference: "Everything named here",
    gems: "Gems",
    passives: "Passives",
    items: "Items",
    terms: "Words of the game",
    color: { str: "red", dex: "green", int: "blue", white: "white" },
    support: "support gem",
    skill: "skill gem",
    level: (n) => `from level ${n}`,
    given: (quest, act) => `Reward of ${quest}, ${act}`,
    sold: (npc, quest, act) => `${npc} sells it after ${quest}, ${act}`,
    traded: "From other players",
    transfigured: "The Labyrinth, or other players",
    credit: (authors) => `Made from the guides of ${authors}`,
    credits: "Credits",
    by: "by",
    kills: "Kills you",
    change: "When to change it:",
    refund: "Refund",
    mastery: "Mastery",
    targets: { life: "Life", energyShield: "Energy shield", suppress: "Spell suppression", mana: "Free mana", manaUses: "Free mana, in shots", accuracyOverLife: "Accuracy above life", dps: "Damage per second" },
    sample: "A character to compare with",
    sampleAt: (level, life, dps, pob) => `Level ${level}, ${life} life, ${dps} damage per second by Path of Building ${pob}`,
    uncut: (n, kind) => `Uncut ${kind === "spirit" ? "Spirit" : kind} gem of level ${n} or more`,
    fromAscendancy: "Given by the ascendancy",
    act: (act) => `Act ${act}`,
    slot: { weapon: "Weapon", helmet: "Helmet", offhand: "Off hand", amulet: "Amulet", body: "Body", ring: "Rings", gloves: "Gloves", belt: "Belt", boots: "Boots", flask: "Flasks", charm: "Charms", jewel: "Jewels" },
    app: "Follow it as you play",
    appText: "In POBT the same guide follows your game: it opens at your character's stage, beside the map of the act you are in.",
    appButton: "Get POBT, free",
    other: "Other builds",
    sep: ", ",
  },
  "zh-CN": {
    guides: "流派攻略",
    game: { poe1: "流放之路", poe2: "流放之路 2" },
    indexTitle: "流放之路流派攻略：从第一个区域到异界",
    indexDescription: "流放之路与流放之路 2 的流派攻略，从第一个区域一直讲到异界：每个阶段的宝石连线、天赋树、装备和下一步该做什么，分赛季开荒和有通货两种。",
    indexIntro: "一个流派一页，从第一个区域讲到异界。每份攻略都分赛季开荒和有通货两种。",
    title: (name, game, patch) => `${name}攻略：${game} ${patch} 开荒到异界`,
    description: (name, promise, cls, stages) => `${promise}${name}（${cls}）从 1 级到异界，分 ${stages} 个阶段：宝石连线、天赋树、装备、首领和常见问题，赛季开荒和有通货都有。`,
    home: "首页",
    crumbs: "当前位置",
    read: "看攻略",
    all: "全部流派攻略",
    checked: (patch, date) => `按 ${patch} 核对，${date}`,
    start: "赛季开荒",
    rich: "有通货",
    variant: "你的角色",
    realm: "在哪里买",
    official: "国际服",
    tencent: "腾讯服",
    league: "赛季",
    leagueHint: "交易链接会打开这个赛季。",
    contents: "本页内容",
    next: "下一步",
    allDone: "全都勾完了，祝异界顺利。",
    difficulty: "上手难度",
    cost: "花费",
    online: "什么时候成型",
    sheet: "整套配置一览",
    sheetIntro: "一行一个阶段。每组连线的第一颗是主技能，后面是辅助。",
    stage: "阶段",
    mainLinks: "连线",
    copyCode: "复制 Path of Building 代码",
    copyLinks: "复制宝石连线",
    copyHint: "代码里有每个阶段的宝石和天赋树，各是一套方案。",
    copied: "已复制",
    first: "先弄什么",
    press: "按键与手法",
    levels: (from, to) => `${from} 到 ${to} 级`,
    goal: "目标",
    spike: "这个阶段强在哪",
    tree: "天赋",
    treeAlt: (names) => `这个阶段的天赋树：${names}`,
    treeKey: ["现在点", "之前点过", "以后再点"],
    whole: "整条天赋路线",
    steps: "要做的事",
    links: "宝石连线",
    newGem: "新",
    gone: (names) => `不再需要：${names}`,
    optional: "有空插槽时再放",
    set: (n) => `武器组 ${n}`,
    gear: "装备",
    instead: "没有的话",
    search: "到交易网站搜索",
    buy: "购买",
    anoint: "用项链涂油获得",
    ascend: "升华",
    drop: (names) => `洗掉${names}`,
    ready: "继续之前",
    resist: { fire: "火焰", cold: "冰霜", lightning: "闪电", chaos: "混沌" },
    wrong: "常见问题",
    why: "为什么这么搭",
    mechanics: "原理",
    compare: "开荒与有通货对比",
    judge: "适不适合你",
    unverified: "未核实",
    reference: "文中提到的一切",
    gems: "宝石",
    passives: "天赋",
    items: "物品",
    terms: "游戏术语",
    color: { str: "红色", dex: "绿色", int: "蓝色", white: "白色" },
    support: "辅助宝石",
    skill: "技能宝石",
    level: (n) => `${n} 级起`,
    given: (quest, act) => `${act}任务“${quest}”奖励`,
    sold: (npc, quest, act) => `${act}任务“${quest}”后，${npc}出售`,
    traded: "向其他玩家购买",
    transfigured: "帝王试炼，或向其他玩家购买",
    credit: (authors) => `根据 ${authors} 的攻略整理`,
    credits: "攻略出处",
    by: "作者",
    kills: "致死",
    change: "什么时候换：",
    refund: "洗掉",
    mastery: "专精",
    targets: { life: "生命", energyShield: "能量护盾", suppress: "法术压制", mana: "未保留魔力", manaUses: "未保留魔力够用次数", accuracyOverLife: "命中高于生命", dps: "每秒伤害" },
    sample: "参考角色",
    sampleAt: (level, life, dps, pob) => `${level} 级，${life} 生命，每秒伤害 ${dps}（Path of Building ${pob} 计算）`,
    uncut: (n, kind) => `${n} 级或以上未切割的${kind === "spirit" ? "精魂" : kind === "support" ? "辅助" : "技能"}宝石`,
    fromAscendancy: "升华天赋给予",
    act: (act) => `第 ${act} 章`,
    slot: { weapon: "武器", helmet: "头盔", offhand: "副手", amulet: "项链", body: "胸甲", ring: "戒指", gloves: "手套", belt: "腰带", boots: "鞋子", flask: "药剂", charm: "护符", jewel: "珠宝" },
    app: "边玩边看",
    appText: "同一份攻略在 POBT 里会跟着游戏走：直接打开到你角色所处的阶段，旁边就是当前章节的地图。",
    appButton: "免费下载 POBT",
    other: "其他流派",
    sep: "、",
  },
};
