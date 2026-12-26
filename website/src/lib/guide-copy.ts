// The words of the build guides' pages that are not a guide's own, English and Simplified Chinese: the app's
// (locales/*.yml, `leveling.build`) where it says the same.
import type { Slot } from "../../../src/leveling/core/builds";
import type { Language } from "./copy";

export interface GuideCopy {
  guides: string;
  game: Record<"poe1" | "poe2", string>;
  indexTitle: string;
  indexDescription: string;
  /** The page's title and description, of its build. */
  /** `maps`: it goes on to maps, not only through the campaign. */
  title: (name: string, game: string, patch: string, maps: boolean) => string;
  description: (name: string, promise: string, cls: string, stages: number, has: { maps: boolean; passives: boolean; rich: boolean }) => string;
  home: string;
  crumbs: string;
  all: string;
  start: string;
  rich: string;
  checked: (patch: string, date: string) => string;
  startHint: string;
  oneWeapon: string;
  setPoints: (n: number) => string;
  example: string;
  priority: string;
  /** The same where the author does not say what first. */
  wear: string;
  way: string;
  byLevel: (list: [number, string][]) => string;
  merchant: string;
  merchantHint: string;
  merchantStage: string;
  behind: (patch: string) => string;
  before: string;
  after: string;
  todo: string;
  richHint: string;
  realmHint: string;
  /** The bar's words of the variants, and shorter for a phone. */
  barStart: [string, string];
  barRich: [string, string];
  currency: string;
  switchGuide: (now: string) => string;
  games: string;
  classes: string;
  every: string;
  count: (n: number) => string;
  /** The three tags of a build. */
  difficulty: Record<"easy" | "medium" | "hard", string>;
  cost: Record<"low" | "medium" | "high" | "later", string>;
  keys: (n: number) => string;
  whole: string;
  chapters: string;
  skills: string;
  newGem: string;
  passives: string;
  points: (n: number) => string;
  noPoints: string;
  noTree: string;
  /** Before the link to the author's page, on it and after it. */
  noPassives: [string, string, string];
  /** The author's own guide to go on with. */
  goesOn: (author: string) => string;
  ascend: string;
  anoint: string;
  refund: string;
  part: string;
  wholeTree: string;
  zoom: string;
  zoomHint: string;
  zoomIn: string;
  zoomOut: string;
  fit: string;
  fullScreen: string;
  /** Ends moving the tree with a finger, which then scrolls the page. */
  treeDone: string;
  /** What a passive on the tree is. */
  nodeKind: Record<"normal" | "notable" | "keystone" | "mastery" | "jewel" | "classStart" | "ascStart" | "ascendancy", string>;
  treeKey: [string, string];
  route: string;
  ready: string;
  gear: string;
  more: string;
  moreStage: (stage: string) => string;
  moreBuild: string;
  press: string;
  first: string;
  ups: string;
  copyName: string;
  otherNames: string;
  search: string;
  about: string;
  close: string;
  instead: string;
  change: string;
  passiveKind: Record<"notable" | "keystone" | "ascendancy", string>;
  dropped: string;
  nextStage: (name: string) => string;
  credit: string;
  ascendAlt: (names: string) => string;
  /** Whose the game's pictures are: on every page that has them. */
  art: string;
  official: string;
  tencent: string;
  /** Before the name of the league the trade links open in. */
  league: string;
  copyCode: string;
  copyLinks: string;
  plannerWhole: string;
  plannerChapter: string;
  plannerWhere: (folder: string) => string;
  /** The chapters, by name, that the whole guide's file is without. */
  plannerWithout: (chapters: string[]) => string;
  copied: string;
  levels: (from: number, to: number) => string;
  spike: string;
  treeAlt: (names: string) => string;
  links: string;
  optional: string;
  set: (n: number) => string;
  resist: Record<"fire" | "cold" | "lightning" | "chaos", string>;
  wrong: string;
  why: string;
  mechanics: string;
  compare: string;
  support: string;
  skill: string;
  level: (n: number) => string;
  given: (quest: string, act: string) => string;
  sold: (npc: string, quest: string, act: string) => string;
  traded: string;
  transfigured: string;
  mastery: string;
  targets: { life: string; energyShield: string; suppress: string; mana: string; manaUses: string; accuracyOverLife: string; dps: string };
  sample: string;
  sampleAt: (level: number, life: string, dps: string, pob: string) => string;
  uncut: (n: number, kind: "skill" | "support" | "spirit") => string;
  /** After `uncut`: a gem of a higher level does as well. */
  orMore: string;
  /** Of a skill that is no gem: the badge on it, and where it comes from. */
  ownAscendancy: string;
  fromAscendancy: string;
  byPassive: (name: string) => string;
  ownItem: string;
  fromItem: string;
  /** A support that only drops. */
  ownLineage: string;
  fromLineage: string;
  copyFailed: string;
  ours: string;
  /** The words of the drawings (components/Drawing.astro). */
  drawTiming: [string, string, string];
  drawTornado: [string, string, string];
  drawMouse: [string, string];
  act: (act: string) => string;
  slot: Record<Slot, string>;
  app: string;
  appButton: string;
  other: string;
  sep: string;
}

export const guideCopy: Record<Language, GuideCopy> = {
  en: {
    guides: "Build guides",
    game: { poe1: "Path of Exile", poe2: "Path of Exile 2" },
    indexTitle: "Pick a build, follow it from the first area to maps",
    indexDescription: "Build guides for Path of Exile and Path of Exile 2 that go from the first area to maps, stage by stage: gem links, passive tree, gear and what to do next, for a league start or with currency.",
    title: (name, game, patch, maps) => `${name}: ${game} ${patch} leveling ${maps ? "and maps " : ""}guide`,
    description: (name, promise, cls, stages, has) =>
      `${promise} ${name} (${cls}) from level 1 to ${has.maps ? "maps" : "the end of the campaign"} in ${stages} stages: gem links, ${has.passives ? "passive tree, " : ""}gear and bosses, for a league start${has.rich ? " or with currency" : ""}.`,
    home: "Home",
    crumbs: "Where this page is",
    all: "All build guides",
    start: "League start",
    rich: "With currency",
    checked: (patch, date) => `Made for ${patch}, ${date}.`,
    setPoints: (n) => `${n} points for weapon set passives`,
    oneWeapon: "The same weapon goes in both weapon sets.",
    example: "The picture is an example: any base of your level will do.",
    way: "On the way",
    byLevel: (l) => `By level: ${l.map(([n, x]) => `${x} at ${n}`).join(", ")}.`,
    merchant: "Copy vendor search",
    merchantHint: "Paste it in a vendor's or your stash's search box: items with one of these stats light up.",
    merchantStage: "Copy the vendor search of this chapter",
    behind: (p) => `Not checked for ${p} yet.`,
    priority: "What to change first, and why",
    wear: "What to wear, and why",
    before: "The chapter before",
    after: "The next chapter",
    todo: "What to do in this chapter",
    startHint: "What drops and vendors give, for a first character",
    richHint: "With currency to spend",
    realmHint: "Where names are copied for, and the trade links go",
    barStart: ["League start", "Start"],
    barRich: ["With currency", "Rich"],
    currency: "How much currency you have",
    switchGuide: (now) => `${now}: choose another guide`,
    games: "Game",
    classes: "Class",
    every: "All classes",
    count: (n) => `${n} ${n === 1 ? "build" : "builds"}`,
    difficulty: { easy: "Easy to play", medium: "Takes some practice", hard: "Hard to play" },
    cost: { low: "Cheap", medium: "Mid-priced", high: "Expensive", later: "Cheap to level, dear to finish" },
    keys: (n) => `${n} ${n === 1 ? "button" : "buttons"}`,
    whole: "The whole build at a glance",
    chapters: "Chapters",
    skills: "Skills",
    newGem: "New",
    passives: "Passives",
    points: (n) => `${n} points in this chapter`,
    noPoints: "No points in this chapter: refund and swap only",
    noTree: "The author lists none for this chapter",
    noPassives: ["For the passive tree, see ", "the author's own guide", "."],
    goesOn: (author) => `${author} goes on with`,
    ascend: "Ascendancy",
    anoint: "Anoint your amulet with it",
    refund: "Refund",
    part: "This chapter",
    wholeTree: "Whole tree",
    zoom: "Zoom",
    zoomHint: "Click the tree or hold Ctrl to zoom with the wheel",
    zoomIn: "Zoom in",
    zoomOut: "Zoom out",
    fit: "Back to the view",
    fullScreen: "Full screen",
    treeDone: "Done",
    nodeKind: { normal: "Passive", notable: "Notable", keystone: "Keystone", mastery: "Mastery", jewel: "Jewel socket", classStart: "Class", ascStart: "Ascendancy", ascendancy: "Ascendancy passive" },
    treeKey: ["take now", "taken before"],
    route: "Where to go",
    ready: "Before you go on",
    gear: "Gear",
    more: "More",
    moreStage: (stage) => `More on ${stage}: gear, common mistakes`,
    moreBuild: "More on the build: what to get first, why it is built this way, is it for you",
    press: "How to play it",
    first: "What to get first",
    ups: "Good and bad",
    copyName: "Copy name",
    otherNames: "Other languages",
    search: "Search the trade site",
    about: "Something about",
    close: "Close",
    instead: "Not found?",
    change: "Change it:",
    passiveKind: { notable: "Notable passive", keystone: "Keystone", ascendancy: "Ascendancy passive" },
    dropped: "Drops, vendors, or other players",
    nextStage: (name) => `On to ${name}`,
    credit: "From the guides of",
    ascendAlt: (names) => `The ascendancy passives: ${names}`,
    art: "The game's icons, art and passive tree pictures are the copyright of Grinding Gear Games. POBT is an unofficial fan project.",
    official: "Global",
    tencent: "Tencent",
    league: "Trade links are for",
    copyCode: "Copy Path of Building code",
    copyLinks: "Copy gem links",
    plannerWhole: "Download for the in-game Build Planner",
    plannerChapter: "This chapter for the in-game Build Planner",
    plannerWhere: (folder) => `One file for the guide, by level. Put it in Documents\\${folder} and restart the game, then open the passive tree (P) and choose it in the Build Planner at the top left.`,
    plannerWithout: (chapters) => `Not in it, as the author gives no level for them: ${chapters.join(", ")}. Each has a file of its own at its end.`,
    copied: "Copied",
    levels: (from, to) => `Level ${from} to ${to}`,
    spike: "Where you get stronger",
    treeAlt: (names) => `The passive tree of this stage: ${names}`,
    links: "Gem links",
    optional: "when a socket is free",
    set: (n) => `Weapon set ${n}`,
    resist: { fire: "Fire", cold: "Cold", lightning: "Lightning", chaos: "Chaos" },
    wrong: "What goes wrong",
    why: "Why it is built this way",
    mechanics: "What to get right",
    compare: "League start and with currency, side by side",
    support: "support gem",
    skill: "skill gem",
    level: (n) => `from level ${n}`,
    given: (quest, act) => `Reward of ${quest}, ${act}`,
    sold: (npc, quest, act) => `${npc} sells it after ${quest}, ${act}`,
    traded: "From other players",
    transfigured: "The Labyrinth, or other players",
    mastery: "Mastery",
    targets: { life: "Life", energyShield: "Energy shield", suppress: "Spell suppression", mana: "Free mana", manaUses: "Free mana, in shots", accuracyOverLife: "Accuracy above life", dps: "Damage per second" },
    sample: "A character to compare with",
    sampleAt: (level, life, dps, pob) => `Level ${level}, ${life} life, ${dps} damage per second by Path of Building ${pob}`,
    uncut: (n, kind) => `Level ${n} uncut ${kind === "spirit" ? "Spirit" : kind} gem`,
    orMore: "or higher",
    ownAscendancy: "Ascendancy",
    fromAscendancy: "Given by your ascendancy: no gem to find",
    byPassive: (name) => `Given by the ascendancy passive ${name}: no gem to find`,
    ownItem: "From the item",
    fromItem: "Given by an item you hold or wear: no gem to find",
    ownLineage: "Drop only",
    fromLineage: "A lineage support: it drops, no uncut gem makes it",
    copyFailed: "Could not copy",
    ours: "added by POBT",
    drawTiming: ["Hold", "Flash", "Let go now"],
    drawTornado: ["Boss", "Tornado", "3 copies"],
    drawMouse: ["Left click", "Right click"],
    act: (act) => `Act ${act}`,
    slot: { weapon: "Weapon", helmet: "Helmet", offhand: "Off hand", amulet: "Amulet", body: "Body", ring: "Rings", gloves: "Gloves", belt: "Belt", boots: "Boots", flask: "Flasks", charm: "Charms", jewel: "Jewels" },
    app: "Follow it as you play",
    appButton: "Get POBT, free",
    other: "Other builds",
    sep: ", ",
  },
  "zh-CN": {
    guides: "流派攻略",
    game: { poe1: "流放之路", poe2: "流放之路 2" },
    indexTitle: "选一个流派，从第一个区域跟到异界",
    indexDescription: "流放之路与流放之路 2 的流派攻略，从第一个区域一直讲到异界：每个阶段的宝石连线、天赋树、装备和下一步该做什么，分赛季开荒和有通货两种。",
    title: (name, game, patch, maps) => `${name}攻略：${game} ${patch} ${maps ? "开荒到异界" : "剧情开荒"}`,
    description: (name, promise, cls, stages, has) =>
      `${promise}${name}（${cls}）从 1 级到${has.maps ? "异界" : "剧情结束"}，分 ${stages} 个阶段：宝石连线、${has.passives ? "天赋树、" : ""}装备和首领，${has.rich ? "赛季开荒和有通货都有" : "按赛季开荒写"}。`,
    home: "首页",
    crumbs: "当前位置",
    all: "全部流派攻略",
    start: "赛季开荒",
    rich: "有通货",
    checked: (patch, date) => `按 ${patch} 整理，${date}。`,
    setPoints: (n) => `另用 ${n} 点武器组天赋`,
    oneWeapon: "两个武器组放同一把武器。",
    example: "图只是举例，这个等级段的底子都行。",
    way: "路上还会点到",
    byLevel: (l) => `按等级换：${l.map(([n, x]) => `${n} 级${x}`).join("，")}。`,
    merchant: "复制商人搜索",
    merchantHint: "粘贴到商人或仓库的搜索框，带有其中任意一条词缀的物品会亮起。",
    merchantStage: "复制这一章的商人搜索",
    behind: (p) => `尚未按 ${p} 核对。`,
    priority: "先换哪件，为什么",
    wear: "穿什么，为什么",
    before: "上一章",
    after: "下一章",
    todo: "这章要做的",
    startHint: "第一个号，靠掉落和商人",
    richHint: "有通货可花",
    realmHint: "复制的名称和交易链接用哪个服",
    barStart: ["开荒", "开荒"],
    barRich: ["有通货", "有通货"],
    currency: "通货多少",
    switchGuide: (now) => `${now}：换一份攻略`,
    games: "游戏",
    classes: "职业",
    every: "全部职业",
    count: (n) => `${n} 个流派`,
    difficulty: { easy: "上手简单", medium: "需要练练", hard: "操作较难" },
    cost: { low: "花费低", medium: "花费中等", high: "花费高", later: "剧情便宜，毕业贵" },
    keys: (n) => `${n} 个键`,
    whole: "看整套配置",
    chapters: "章节",
    skills: "技能",
    newGem: "新",
    passives: "天赋",
    points: (n) => `这一章点 ${n} 点`,
    noPoints: "这一章不加新点，只洗点换点",
    noTree: "作者没写这一章点哪些",
    noPassives: ["天赋树请看", "作者原文", "。"],
    goesOn: (author) => `${author} 的后续攻略`,
    ascend: "升华",
    anoint: "用项链涂油获得",
    refund: "洗掉",
    part: "本章",
    wholeTree: "整棵树",
    zoom: "放大",
    zoomHint: "点一下天赋盘或按住 Ctrl，再用滚轮缩放",
    zoomIn: "放大",
    zoomOut: "缩小",
    fit: "回到视图",
    fullScreen: "全屏",
    treeDone: "完成",
    nodeKind: { normal: "天赋", notable: "核心天赋", keystone: "基石天赋", mastery: "专精", jewel: "珠宝插槽", classStart: "职业", ascStart: "升华", ascendancy: "升华天赋" },
    treeKey: ["现在点", "之前点过"],
    route: "路线",
    ready: "过关前",
    gear: "装备",
    more: "更多",
    moreStage: (stage) => `${stage}更多：装备细节、常见问题`,
    moreBuild: "这个流派更多：先弄什么、为什么这么搭、适不适合你",
    press: "怎么打",
    first: "先弄什么",
    ups: "好处和坏处",
    copyName: "复制名称",
    otherNames: "其他语言",
    search: "去交易网站搜索",
    about: "关于",
    close: "关闭",
    instead: "没有的话：",
    change: "什么时候换：",
    passiveKind: { notable: "核心天赋", keystone: "基石天赋", ascendancy: "升华天赋" },
    dropped: "掉落、商人，或向其他玩家购买",
    nextStage: (name) => `下一章：${name}`,
    credit: "整理自",
    ascendAlt: (names) => `升华天赋：${names}`,
    art: "游戏图标、美术和天赋树图片版权归 Grinding Gear Games 所有。POBT 是非官方的爱好者项目。",
    official: "国际服",
    tencent: "腾讯服",
    league: "交易链接对应",
    copyCode: "复制 Path of Building 代码",
    copyLinks: "复制宝石连线",
    plannerWhole: "下载到游戏内 BuildPlanner",
    plannerChapter: "只下载这一章的 BuildPlanner 文件",
    plannerWhere: (folder) => `一个文件，按等级显示各章。放进「文档」\\${folder}，重启游戏，再打开天赋树（P 键），在左上角的 BuildPlanner 里选它。`,
    plannerWithout: (chapters) => `作者没写等级的章节不在这个文件里：${chapters.join("、")}。请到各章末尾单独下载。`,
    copied: "已复制",
    levels: (from, to) => `${from} 到 ${to} 级`,
    spike: "这个阶段强在哪",
    treeAlt: (names) => `这个阶段的天赋树：${names}`,
    links: "宝石连线",
    optional: "有空插槽时再放",
    set: (n) => `武器组 ${n}`,
    resist: { fire: "火焰", cold: "冰霜", lightning: "闪电", chaos: "混沌" },
    wrong: "常见问题",
    why: "为什么这么搭",
    mechanics: "关键操作",
    compare: "开荒与有通货对比",
    support: "辅助宝石",
    skill: "技能宝石",
    level: (n) => `${n} 级起`,
    given: (quest, act) => `${act}任务“${quest}”奖励`,
    sold: (npc, quest, act) => `${act}任务“${quest}”后，${npc}出售`,
    traded: "向其他玩家购买",
    transfigured: "帝王试炼，或向其他玩家购买",
    mastery: "专精",
    targets: { life: "生命", energyShield: "能量护盾", suppress: "法术压制", mana: "未保留魔力", manaUses: "未保留魔力够用次数", accuracyOverLife: "命中高于生命", dps: "每秒伤害" },
    sample: "参考角色",
    sampleAt: (level, life, dps, pob) => `${level} 级，${life} 生命，每秒伤害 ${dps}（Path of Building ${pob} 计算）`,
    uncut: (n, kind) => `需要 ${n} 级未切割的${kind === "spirit" ? "精魂" : kind === "support" ? "辅助" : "技能"}宝石`,
    orMore: "或以上",
    ownAscendancy: "升华自带",
    fromAscendancy: "升华给的技能，不用找宝石",
    byPassive: (name) => `升华「${name}」给的技能，不用找宝石`,
    ownItem: "装备自带",
    fromItem: "手上或身上的装备自带，不用找宝石",
    ownLineage: "只能打到",
    fromLineage: "传承辅助宝石：靠掉落，未切割的宝石做不出来",
    copyFailed: "没能复制",
    ours: "POBT 补充",
    drawTiming: ["按住", "闪光", "马上松手"],
    drawTornado: ["首领", "龙卷风", "3 支复制品"],
    drawMouse: ["左键", "右键"],
    act: (act) => `第 ${act} 章`,
    slot: { weapon: "武器", helmet: "头盔", offhand: "副手", amulet: "项链", body: "胸甲", ring: "戒指", gloves: "手套", belt: "腰带", boots: "鞋子", flask: "药剂", charm: "护符", jewel: "珠宝" },
    app: "边玩边看",
    appButton: "免费下载 POBT",
    other: "其他流派",
    sep: "、",
  },
};
