// What the Skills page reads from Path of Building (ext/pobt-native/src/service/skills.lua), and what only the page
// says in each language. Names, labels and slots stay as POB writes them (English) and are translated with tr().
import { language, t, tr } from "../../i18n";
import { pob, type Control } from "../../session";
import type { ItemSocket } from "../items/data";

/** A line of a tooltip POB filled (GemTooltip.AddGemTooltip, SkillsTab:AddSocketGroupTooltip). */
export type TipLine = { text?: string; size?: number; sep?: boolean };

/** A gem's attribute, the theme's gem colour it is drawn in. */
export type Attr = "str" | "dex" | "int" | "white";

/** A gem's row of controls in POB's Skills tab: its numbers are the edit boxes' own text. */
export type GemControls = {
  level: Control;
  quality: Control;
  enabled: Control;
  count: Control;
  /** PoE2's corruption list ("Not Corrupted", "Corrupted (+1)"); missing on PoE1's POB. */
  corrupt?: Control;
  enableGlobal1: Control;
  enableGlobal2: Control;
  delete: Control;
};

export type Gem = {
  /** POB's gem id (data.gems), absent for a gem POB does not know. */
  id?: string;
  /** Its base item's id in the game's data (a transfigured gem's is its base gem's), which leads to its picture. */
  art?: string;
  name: string;
  attr: Attr;
  known: boolean;
  enabled: boolean;
  support: boolean;
  /** Its tags as the game writes them ("Attack, Melee, AoE"). */
  tags?: string;
  /** POB keeps it as it is: the skill an item or a passive grants. */
  fixed?: boolean;
  errMsg?: string;
  tip?: TipLine[];
  controls: GemControls;
};

export type Group = {
  label: string;
  displayLabel: string;
  enabled: boolean;
  slotEnabled: boolean;
  includeInFullDPS: boolean;
  slot?: string;
  /** What grants the group (an item's or a passive's name): its gems cannot be changed. */
  source?: string;
  /** The name of the group's first active skill gem, for its picture. */
  activeGem?: string;
  /** That gem's base item's id, for its picture (see `Gem.art`). */
  activeArt?: string;
  /** That gem's attribute. */
  activeAttr?: Attr;
  /** Its supports in use, for the rail under it. */
  supports?: { name: string; art?: string; attr?: Attr }[];
  count: number;
  /** PoE2: the weapon sets (1 to 3) the group is used in, of those the build has; missing on POB without them. */
  weaponSets?: number[];
};

export type Detail = {
  /** The group shown, 1-based. */
  index: number;
  label: Control;
  slot: Control;
  enabled: Control;
  includeInFullDPS: Control;
  /** "Count:" of a group an item or a passive grants. */
  count: Control;
  /** "Item sockets: …" (its label), and the "Optimise Sockets" button; missing on PoE2's POB, as the imbued support. */
  sockets?: Control;
  optimiseSockets?: Control;
  /** What POB says of a group an item or a passive grants (its label). */
  sourceNote: Control;
  imbuedLabel?: Control;
  imbued?: Control;
  imbuedClear?: Control;
  /** PoE2's "Set 1:", "Set 2:", "Set 3:" boxes: the weapon sets the group is used in. */
  set1?: Control;
  set2?: Control;
  set3?: Control;
  gems: Gem[];
  /** Whether POB lets a gem be added. */
  canAdd?: boolean;
  /** One of its skills raises minions. */
  minion?: boolean;
};

/** The tab's "Gem Options", each with the label POB draws beside it. */
export type Options = {
  sortGemsByDPS: Control;
  sortGemsByDPSField: Control;
  defaultLevel: Control;
  defaultQuality: Control;
  showSupportGemTypes: Control;
  showLegacyGems: Control;
};

export type Worn = { name: string; title?: string; base?: string; rarity: string; sockets?: ItemSocket[] };

export type SkillsView = {
  options: Options;
  sets: string[];
  /** 1-based, as POB's set drop-down. */
  activeSet: number;
  /** The main socket group, 1-based (build.mainSocketGroup). */
  main: number;
  /** PoE2: how many weapon sets the build has (2, or 3); null without weapon sets per group. */
  weaponSetCount: number | null;
  groups: Group[];
  /** PoE1: by slot, the item a group is socketed in, with what is in its sockets. */
  worn?: Record<string, Worn>;
  detail: Detail | null;
};

/** A gem POB's gem selector offers for the group. */
export type GemChoice = {
  id: string;
  art?: string;
  name: string;
  attr: Attr;
  support: boolean;
  canSupport: boolean;
  /** Its tags as the game writes them ("Attack, Melee, AoE"). */
  tags: string;
  /** The character level it asks for. */
  level: number;
};

/** What a gem would make of the group's skill (skills.tryGems), by the value POB's gem list sorts by. */
export type Tried = { id: string; value: number; delta: number; deltaText: string; pct: string };

/** A group's skill in numbers, as POB's sidebar writes them (skills.numbers): its own first, then the others. */
export type Stat = { stat: string; label: string; value: string };
export type Numbers = { head: Stat | null; stats: Stat[] };

export const readSkills = (group: number) => pob<SkillsView>("skills.read", { group });
export const gemChoices = (group: number, imbued = false, gem?: number) => pob<GemChoice[]>("skills.gems", { group, imbued, gem });
export const readNumbers = async (group: number): Promise<Numbers> => {
  const n = await pob<Numbers>("skills.numbers", { group });
  return { head: n.head ?? null, stats: arr(n.stats) };
};

/** A list of POB's: an empty Lua table comes as an object. */
export const arr = <T>(v: T[] | null | undefined): T[] => (Array.isArray(v) ? v : []);

/** A gem's tags one by one, in English. */
export const tagsOf = (tags: string | undefined) =>
  (tags ?? "")
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);

export const fill = (text: string, values: Record<string, string | number>) => text.replace(/\{(\w+)\}/g, (_, k: string) => String(values[k] ?? ""));

/** What is dragged on the page: a gem of a group, or a whole group (both 1-based). */
export type Dragged = { gem: number; group: number } | { group: number; gem?: undefined };

/** What POB's tooltip says (skills.tip): `what` is "group", "choice", or a gem's "quality", "enabled", "count",
 * "delete", or a group's "optimiseSockets", "imbuedClear". */
export const tipOf = async (args: { what: string; group: number; gem?: number; id?: string; imbued?: boolean }) =>
  (await pob<{ lines: TipLine[] }>("skills.tip", args)).lines;

/** Why Path of Building's number for a support is not its worth (gems.lua `waitsOf`): it waits for `conditions` (POB's
 * labels) the configuration has off, adding `share` percent now and `met` with them on; or POB calculates none of its
 * effects (`lines`). */
export type Waits = { reason: "condition" | "unknown"; conditions?: string[]; share?: number; met?: number; lines?: string[] };
export type WaitItem = { id?: string; slot?: number };

/** Asks what each of `items` waits for (gems.waits), a few a request so POB answers the page in between, until all are
 * asked or `going` says to stop; `found` gets each that waits, `asked` how many were. */
export async function askWaits(
  group: number,
  field: string,
  items: WaitItem[],
  going: () => boolean,
  found: (list: (Waits & WaitItem)[]) => void,
  asked?: (done: number) => void,
) {
  for (let i = 0; i < items.length && going(); ) {
    const r = await pob<{ checked: number; waits: (Waits & WaitItem)[] }>("gems.waits", { group, field, items: items.slice(i, i + 12), budget: 150 });
    if (!going()) return;
    // (an empty Lua table comes as an object)
    if (Array.isArray(r.waits) && r.waits.length) found(r.waits);
    i += Math.max(1, r.checked);
    asked?.(i);
  }
}

const signed = (v: number) => `${v < -0.05 ? "" : "+"}${(Math.abs(v) < 0.05 ? 0 : v).toFixed(1).replace(/\.0$/, "")}%`;
/** A Config option's label in the language in use, as the Config page shows it: without POB's colour codes and colon. */
const conditionTitle = (label: string) =>
  tr(label)
    .replace(/\^x[0-9A-Fa-f]{6}|\^\d/g, "")
    .replace(/\s*[:：]\s*$/, "");

/** What a support waits for, in words: "Now +0%, +30.4% with: Is the enemy Bleeding?"; reactive. */
export function waitsText(w: Waits): string {
  if (w.reason === "unknown") return t("gemOptUnknown");
  const values: Record<string, string> = { now: signed(w.share ?? 0), met: signed(w.met ?? 0), conditions: (w.conditions ?? []).map(conditionTitle).join(", ") };
  return t("gemOptWaits").replace(/\{(\w+)\}/g, (_, k: string) => values[k] ?? "");
}

/** The text class of a gem's attribute colour. */
export const GEM_TEXT: Record<Attr, string> = {
  str: "text-gem-str",
  dex: "text-gem-dex",
  int: "text-gem-int",
  white: "text-gem-white",
};


/** A group's name as POB's list shows it: its label, or the names of its active skills, translated. */
export function groupTitle(g: Group): string {
  const text = g.displayLabel || g.label;
  if (!text) return tr("<No active skills>");
  return text
    .split(", ")
    .map((part) => tr(part))
    .join(", ");
}

const NUMERALS = ["I", "II", "III"];

/** The weapon sets a group is used in, as the Items page names them ("Weapon set I", "Weapon set I, II"); "" for one
 * used in every set the build has, or without weapon sets. */
export function weaponSetTitle(g: Group, count: number | null | undefined): string {
  const sets = Array.isArray(g.weaponSets) ? g.weaponSets : [];
  if (!count || !sets.length || sets.length >= count) return "";
  return `${s("weaponSet")} ${sets.map((n) => NUMERALS[n - 1] ?? String(n)).join(", ")}`;
}

/** A weapon set's numeral, as the Items page's (I, II, III). */
export const weaponSetNumeral = (n: number) => NUMERALS[n - 1] ?? String(n);

/** A slot's name ("Weapon 1 Swap" as "Weapon 1 (Swap)", the form POB's dictionaries know). */
export function slotTitle(slot: string): string {
  const swap = slot.match(/^(.*) Swap$/);
  return swap ? tr(`${swap[1]} (Swap)`) : tr(slot);
}

const STRINGS = {
  en: {
    supports: "Supports",
    allGems: "Gems",
    changeGem: "Change gem",
    chooseSkill: "Choose a skill gem",
    addGem: "Add a gem",
    pickSkill: "Choose a skill gem",
    pickSupport: "Choose a support gem",
    pickSearch: "Search by name or tag",
    pickAll: "All",
    pickFits: "Only what fits",
    pickSkills: "Skills",
    pickSupports: "Supports",
    sortBy: "Sort by",
    sortChange: "Change",
    sortName: "Name",
    sortLevel: "Level",
    tagAny: "Any tag",
    pickNone: "No gem matches",
    pickKeys: "Up and Down to move, Enter to socket, Esc to close",
    noEffect: "no change",
    needs: "Level {n}",
    duplicate: "Duplicate",
    copyGroup: "Copy group",
    pasteGroup: "Paste group",
    copied: "Group copied",
    pasteNone: "No socket group on the clipboard",
    moveUp: "Move up",
    moveDown: "Move down",
    moveLeft: "Move left",
    moveRight: "Move right",
    moveTo: "Move to",
    aNewGroup: "A new group",
    enable: "Enable",
    disable: "Disable",
    addFullDps: "Count in Full DPS",
    dropFullDps: "Leave out of Full DPS",
    deleted: "Group deleted. Undo puts it back.",
    newSet: "New skill set",
    copySet: "Copy skill set",
    renameSet: "Rename skill set",
    deleteSet: "Delete skill set",
    deleteSetAsk: "Delete the skill set “{name}”?",
    deleteSetNote: "Its socket groups go with it. Undo puts them back.",
    setName: "Skill set name",
    save: "Save",
    dropNew: "Drop a gem here for a new group",
    settings: "Group settings",
    perSecond: "{0} per second",
    groups: "Socket groups",
    newGroup: "New group",
    setMain: "Set as main skill",
    isMain: "Main skill",
    support: "Support gems",
    imbuedNone: "No imbued support",
    deleteGroup: "Delete group",
    removeGem: "Remove gem",
    unknownGem: "Not a gem Path of Building knows",
    noGroup: "No socket group selected",
    noGroups: "This skill set has no socket groups.",
    disabled: "Disabled",
    fullDps: "Full DPS",
    weaponSet: "Weapon set",
  },
  "zh-rCN": {
    supports: "辅助宝石",
    allGems: "宝石",
    changeGem: "更换宝石",
    chooseSkill: "选择技能宝石",
    addGem: "添加宝石",
    pickSkill: "选择技能宝石",
    pickSupport: "选择辅助宝石",
    pickSearch: "按名称或标签搜索",
    pickAll: "全部",
    pickFits: "只看可用的",
    pickSkills: "技能",
    pickSupports: "辅助",
    sortBy: "排序",
    sortChange: "提升",
    sortName: "名称",
    sortLevel: "等级",
    tagAny: "任意标签",
    pickNone: "没有符合的宝石",
    pickKeys: "上下键移动，回车镶嵌，Esc 关闭",
    noEffect: "无变化",
    needs: "等级 {n}",
    duplicate: "复制一份",
    copyGroup: "复制插槽组",
    pasteGroup: "粘贴插槽组",
    copied: "已复制插槽组",
    pasteNone: "剪贴板里没有插槽组",
    moveUp: "上移",
    moveDown: "下移",
    moveLeft: "左移",
    moveRight: "右移",
    moveTo: "移到",
    aNewGroup: "新的插槽组",
    enable: "启用",
    disable: "禁用",
    addFullDps: "计入最终总和DPS",
    dropFullDps: "不计入最终总和DPS",
    deleted: "已删除插槽组，可撤销恢复。",
    newSet: "新建技能集",
    copySet: "复制技能集",
    renameSet: "重命名技能集",
    deleteSet: "删除技能集",
    deleteSetAsk: "删除技能集“{name}”？",
    deleteSetNote: "其中的插槽组会一起删除，可撤销恢复。",
    setName: "技能集名称",
    save: "保存",
    dropNew: "把宝石拖到这里新建插槽组",
    settings: "插槽组设置",
    perSecond: "每秒{0}",
    groups: "插槽组",
    newGroup: "新建插槽组",
    setMain: "设为主技能",
    isMain: "主技能",
    support: "辅助宝石",
    imbuedNone: "无灌注辅助",
    deleteGroup: "删除插槽组",
    removeGem: "移除宝石",
    unknownGem: "Path of Building 不认识这颗宝石",
    noGroup: "未选择插槽组",
    noGroups: "这个技能集没有插槽组。",
    disabled: "已禁用",
    fullDps: "最终总和DPS",
    weaponSet: "武器组",
  },
  "zh-rTW": {
    supports: "輔助寶石",
    allGems: "寶石",
    changeGem: "更換寶石",
    chooseSkill: "選擇技能寶石",
    addGem: "新增寶石",
    pickSkill: "選擇技能寶石",
    pickSupport: "選擇輔助寶石",
    pickSearch: "以名稱或標籤搜尋",
    pickAll: "全部",
    pickFits: "只看可用的",
    pickSkills: "技能",
    pickSupports: "輔助",
    sortBy: "排序",
    sortChange: "提升",
    sortName: "名稱",
    sortLevel: "等級",
    tagAny: "任意標籤",
    pickNone: "沒有符合的寶石",
    pickKeys: "上下鍵移動，Enter 鑲嵌，Esc 關閉",
    noEffect: "無變化",
    needs: "等級 {n}",
    duplicate: "複製一份",
    copyGroup: "複製插槽組",
    pasteGroup: "貼上插槽組",
    copied: "已複製插槽組",
    pasteNone: "剪貼簿裡沒有插槽組",
    moveUp: "上移",
    moveDown: "下移",
    moveLeft: "左移",
    moveRight: "右移",
    moveTo: "移到",
    aNewGroup: "新的插槽組",
    enable: "啟用",
    disable: "停用",
    addFullDps: "計入最終總和DPS",
    dropFullDps: "不計入最終總和DPS",
    deleted: "已刪除插槽組，可復原。",
    newSet: "新增技能集",
    copySet: "複製技能集",
    renameSet: "重新命名技能集",
    deleteSet: "刪除技能集",
    deleteSetAsk: "刪除技能集「{name}」？",
    deleteSetNote: "其中的插槽組會一起刪除，可復原。",
    setName: "技能集名稱",
    save: "儲存",
    dropNew: "把寶石拖到這裡新增插槽組",
    settings: "插槽組設定",
    perSecond: "每秒{0}",
    groups: "插槽組",
    newGroup: "新增插槽組",
    setMain: "設為主技能",
    isMain: "主技能",
    support: "輔助寶石",
    imbuedNone: "無灌注輔助",
    deleteGroup: "刪除插槽組",
    removeGem: "移除寶石",
    unknownGem: "Path of Building 不認識這顆寶石",
    noGroup: "未選擇插槽組",
    noGroups: "此技能集沒有插槽組。",
    disabled: "已停用",
    fullDps: "最終總和DPS",
    weaponSet: "武器組",
  },
  "ko-KR": {
    supports: "보조 젬",
    allGems: "젬",
    changeGem: "젬 변경",
    chooseSkill: "스킬 젬 선택",
    addGem: "젬 추가",
    pickSkill: "스킬 젬 선택",
    pickSupport: "보조 젬 선택",
    pickSearch: "이름이나 태그로 검색",
    pickAll: "전체",
    pickFits: "맞는 젬만",
    pickSkills: "스킬",
    pickSupports: "보조",
    sortBy: "정렬",
    sortChange: "변화",
    sortName: "이름",
    sortLevel: "레벨",
    tagAny: "모든 태그",
    pickNone: "맞는 젬이 없습니다",
    pickKeys: "위아래로 이동, Enter로 장착, Esc로 닫기",
    noEffect: "변화 없음",
    needs: "레벨 {n}",
    duplicate: "복제",
    copyGroup: "그룹 복사",
    pasteGroup: "그룹 붙여넣기",
    copied: "그룹을 복사했습니다",
    pasteNone: "클립보드에 소켓 그룹이 없습니다",
    moveUp: "위로",
    moveDown: "아래로",
    moveLeft: "왼쪽으로",
    moveRight: "오른쪽으로",
    moveTo: "이동",
    aNewGroup: "새 그룹",
    enable: "활성화",
    disable: "비활성화",
    addFullDps: "전체 DPS에 포함",
    dropFullDps: "전체 DPS에서 제외",
    deleted: "그룹을 삭제했습니다. 실행 취소로 되돌릴 수 있습니다.",
    newSet: "새 스킬 세트",
    copySet: "스킬 세트 복사",
    renameSet: "스킬 세트 이름 변경",
    deleteSet: "스킬 세트 삭제",
    deleteSetAsk: "스킬 세트 “{name}”을(를) 삭제할까요?",
    deleteSetNote: "소켓 그룹도 함께 삭제됩니다. 실행 취소로 되돌릴 수 있습니다.",
    setName: "스킬 세트 이름",
    save: "저장",
    dropNew: "젬을 여기에 놓으면 새 그룹이 됩니다",
    settings: "그룹 설정",
    perSecond: "초당 {0}",
    groups: "소켓 그룹",
    newGroup: "새 그룹",
    setMain: "주 스킬로 설정",
    isMain: "주 스킬",
    support: "보조 젬",
    imbuedNone: "주입된 보조 없음",
    deleteGroup: "그룹 삭제",
    removeGem: "젬 제거",
    unknownGem: "Path of Building이 모르는 젬",
    noGroup: "선택한 소켓 그룹 없음",
    noGroups: "이 스킬 세트에는 소켓 그룹이 없습니다.",
    disabled: "비활성",
    fullDps: "전체 DPS",
    weaponSet: "무기 세트",
  },
};

/** What only this page says, in the language in use; reactive. */
export function s(key: keyof (typeof STRINGS)["en"]): string {
  const lang = language();
  return (lang && STRINGS[lang as keyof typeof STRINGS]?.[key]) || STRINGS.en[key];
}

/** A cost's name: POB's of the resource, "PerSecond" and "Percent" (as its outputs are named) in words. */
export function resourceName(resource: string): string {
  const base = resource.replace(/PerSecond$/, "").replace(/Percent$/, "");
  const name = `${tr(base === "ES" ? "Energy Shield" : base)}${/Percent/.test(resource) ? " %" : ""}`;
  return /PerSecond$/.test(resource) ? s("perSecond").replace("{0}", name) : name;
}
