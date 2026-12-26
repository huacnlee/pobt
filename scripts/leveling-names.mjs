// Calls what the guides to Path of Exile 2's campaign (guide-poe2.json) name as the game does, in each language: areas,
// places, monsters and items a translation worded its own way ("奇美拉湿地" for 幻缈湿地), or that have another name in the
// game now. The names are read from the game's tables; here are only the words they take the place of.
// After leveling-guides.mjs (which writes the file anew), when a league changes the campaign:
//   bun scripts/leveling-names.mjs "C:/WeGameApps/WeGameApps/rail_apps/流放之路：降临(2002052)"
import { readFileSync, writeFileSync } from "fs";
import { official, SCHEMA, table, tencent } from "./poe2-tables.mjs";
import { unpriced } from "./unpriced.mjs";

const FILE = new URL("../src/leveling/data/guide-poe2.json", import.meta.url);
const folder = process.argv[2];
if (!folder) {
  console.error('usage: bun scripts/leveling-names.mjs "<流放之路：降临 folder>"');
  process.exit(2);
}
const [EN, CN, TW, KO] = ["en", "zh-rCN", "zh-rTW", "ko-KR"];
/** A table's column, the game's English name in it, and the words that stood for it by language. */
const NAMES = [
  ["WorldAreas", "Name", "Chimeral Wetlands", { [CN]: ["奇美拉湿地"], [TW]: ["奇美拉濕地"], [KO]: ["키메랄 습지"] }],
  ["MapPins", "Name", "Dryadic Ritual", { [CN]: ["树精仪式"], [TW]: ["樹精儀式"], [KO]: ["드라이어드 의식"] }],
  ["MapPins", "Name", "Forgotten Riches", { [CN]: ["被遗忘的财宝"], [TW]: ["被遺忘的財寶"], [KO]: ["잊힌 재물"] }],
  ["MapPins", "Name", "Forgotten Cells", { [CN]: ["被遗忘的牢房"], [TW]: ["被遺忘的牢房"], [KO]: ["잊힌 독방"] }],
  ["MapPins", "Name", "Troubled Camp", { [CN]: ["危险营地"], [TW]: ["危險營地"], [KO]: ["위험한 야영지"] }],
  ["MapPins", "Name", "Sisters of Garukhan", { [CN]: ["加鲁坎姐妹"], [TW]: ["迦魯坎姊妹"] }],
  ["MapPins", "Name", "Beckoning Clam", { [EN]: ["Alluring Clam"], [CN]: ["诱人的贝壳"], [TW]: ["誘人的貝殼"], [KO]: ["유혹하는 조개"] }],
  ["MapPins", "Name", "Orok Campfire", { [EN]: ["Azak Bonfire"], [CN]: ["阿扎克篝火"], [TW]: ["阿札克營火"], [KO]: ["아자크 모닥불"] }],
  ["MapPins", "Name", "Final Letter", { [CN]: ["遗书"] }],
  ["MinimapIcons", "Name", "Haunted Treasure", { [CN]: ["幽灵宝藏"], [TW]: ["幽靈寶藏"], [KO]: ["유령의 보물"] }],
  ["MinimapIcons", "Name", "Suspicious Sarcophagus", { [CN]: ["可疑的石棺"] }],
  ["MinimapIcons", "Name", "Primal Arena", { [EN]: ["Primeval Arena"], [CN]: ["原始竞技场"], [TW]: ["原始競技場"], [KO]: ["원시의 투기장"] }],
  ["MinimapIcons", "Name", "Volcanic Nest", { [CN]: ["火山巢穴"], [TW]: ["火山巢穴"], [KO]: ["화산 둥지"] }],
  ["Chests", "Name", "Abandoned Stash", { [CN]: ["废弃的储藏箱"], [TW]: ["廢棄的倉庫箱"] }],
  ["Chests", "Name", "Fallen Dekhara", { [TW]: ["殞落的德卡拉"] }],
  ["NPCs", "Name", "Asinia, the Praetor's Consort", { [EN]: ["Asinia, the Praetors Consort"] }],
  ["NPCs", "Name", "Renly", { [CN]: ["伦利"] }],
  ["NPCs", "ShortName", "Asala", { [CN]: ["阿萨拉"], [TW]: ["艾薩拉"] }],
  ["NPCs", "ShortName", "Alva", { [TW]: ["艾爾瓦"] }],
  ["MonsterVarieties", "Name", "Jamanra, the Risen King", { [CN]: ["复苏之王，贾曼拉"], [TW]: ["復甦之王．賈曼拉"], [KO]: ["부활한 왕 자만라"] }],
  ["MonsterVarieties", "Name", "Jamanra, the Abomination", { [CN]: ["贾曼拉，憎恶者"], [TW]: ["憎惡者．賈曼拉"], [KO]: ["혐오스러운 자 자만라"] }],
  ["NPCs", "ShortName", "Jamanra", { [CN]: ["贾曼拉"], [TW]: ["賈曼拉"] }],
  ["MonsterVarieties", "Name", "The King in the Mists", { [KO]: ["안개 속의 왕"] }],
  ["MonsterVarieties", "Name", "Great White One", { [EN]: ["The Great White One"] }],
  ["MonsterVarieties", "Name", "Kabala, Constrictor Queen", { [CN]: ["卡巴拉"] }],
  ["MonsterVarieties", "Name", "Mimbok, the Enslaved", { [EN]: ["Mingbok, the Bound", "Bound Mimbok"], [CN]: ["被缚的明伯克"], [TW]: ["被縛的明伯克"], [KO]: ["속박된 밍복"] }],
  ["MonsterVarieties", "Name", "Sulphirox, the Voltaxic", { [EN]: ["Voltaxic Sulphirox"] }],
  ["MonsterVarieties", "Name", "Magmanore, the Molten", { [EN]: ["Magmanoa, the Molten"], [CN]: ["Magmanoa, the Molten"], [TW]: ["Magmanoa, the Molten"], [KO]: ["Magmanoa, the Molten"] }],
  ["BaseItemTypes", "Name", "Chapel Key", { [CN]: ["礼拜堂钥匙"], [TW]: ["禮拜堂鑰匙"] }],
  ["BaseItemTypes", "Name", "Humming Pearl", { [CN]: ["哼唱珍珠"], [TW]: ["哼唱珍珠"], [KO]: ["흥얼거리는 진주"] }],
  ["BaseItemTypes", "Name", "Pearlescent Amulet", { [EN]: ["Iridescent Amulet"], [CN]: ["虹彩护身符"], [TW]: ["虹彩項鍊"], [KO]: ["무지갯빛 목걸이"] }],
  ["BaseItemTypes", "Name", "Boat Charter", { [EN]: ["Sailing Permit"], [CN]: ["出航许可证"], [TW]: ["出航許可證"], [KO]: ["출항 허가증"] }],
  ["BaseItemTypes", "Name", "Sacrificial Heart", { [CN]: ["献祭之心"], [TW]: ["獻祭之心"] }],
  ["BaseItemTypes", "Name", "Small Soul Core", { [CN]: ["小型灵魂核心"] }],
  ["BaseItemTypes", "Name", "Iron Ring", { [CN]: ["铁戒指"], [TW]: ["鐵戒指"], [KO]: ["철 반지"] }],
  ["BaseItemTypes", "Name", "Sapphire Charm", { [CN]: ["蓝玉护符"], [TW]: ["藍玉護身符"], [KO]: ["사파이어 부적"] }],
  ["BaseItemTypes", "Name", "Topaz Charm", { [CN]: ["黄玉护符"], [KO]: ["토파즈 부적"] }],
  ["BaseItemTypes", "Name", "Uncut Spirit Gem", { [KO]: ["미가공 정신 젬"] }],
  ["BaseItemTypes", "Name", "Lesser Jeweller's Orb", { [CN]: ["低阶工匠石", "次级工匠石"], [TW]: ["次級工匠石"], [KO]: ["하급 보석세공사의 오브", "하급 보석 세공사의 오브"] }],
  ["BaseItemTypes", "Name", "Greater Jeweller's Orb", { [CN]: ["高阶工匠石"], [KO]: ["상급 쥬얼러 오브"] }],
  ["BaseItemTypes", "Name", "Perfect Jeweller's Orb", { [CN]: ["完美珠宝匠石"], [TW]: ["完美珠寶匠石"] }],
];
/** What the game says only in a sentence (the quest of the Red Vale's obelisks; charms, where no charm is named), the
 *  spaces and levels a translation set as English does, and sentences said plainer than they were translated. */
const WORDS = {
  [EN]: [
    [/(Doryani, the Prodigium[\s\S]*?rescue )her/g, "$1Doryani"],
    [/(Asala, the Divine Sekhema[\s\S]*?rescue )her/g, "$1Asala"],
[/The Great White One/g, "Great White One"], [/\b(a )?Rust Obelisk(s?)/g, (_, a, s) => `${a ? "an " : ""}Obelisk${s} of Rust`]],
  [CN]: [
    [/(未切割的\S{2}宝石) Level (\d+)/g, "$1（等级 $2）"],
    [/锈蚀方尖碑/g, "锈蚀尖碑"],
    [/中型灵魂核心/g, "中灵核"],
    [/护身符等/g, "魔符等"],
    [/(?<!身)护符/g, "咒符"],
    [/(未切割的\S{2}宝石) Lv(\d+(?:\/\d+)?) ?/g, " $2 级$1"],
    [/ (巧匠石|巨灵币|巨狼猛扑) ?/g, "$1"],
    [/^((?:<[^>]+>)*)(?:属性|伤害)：/gm, "$1伤害类型："],
    [/假设出口在世界地图上韧木森林的方向前进，期望值最高。/g, "出口多半就在世界地图上韧木森林的方向，朝那边走。"],
    [/期望值最高/g, "最容易找到出口"],
    [/基本上相信世界地图((?:<[^>]+>)*)很重要/g, "先看世界地图$1再走"],
    [/基本上相信世界地图就行/g, "看世界地图走就行"],
    [/地图布局图大致有6种模式/g, "布局大致有 6 种"],
    [/朝检查点撞过去似的翻滚，不知为何就能/g, "朝检查点翻滚，就能"],
    [/最好留有余裕地推进/g, "不要冲得太快"],
    [/沿外圈跑就能全部找到\n• 3 个重要地点/g, "沿外圈跑就能全部找到："],
    [/但只是费事，推荐跳过/g, "但比较费时，推荐跳过"],
    [/但沿外圈跑是铁则/g, "沿外圈跑就能找到大部分"],
    [/祈祷尸体就在那里/g, "看尸体是否在那里"],
    [/尸体都不在中央，那就是运气不好。/g, "尸体都不在中央："],
    [/联赛1\.0(?:版本)?/g, "1.0"],
  ],
  [TW]: [
    [/(未切割的\S{2}寶石) Level (\d+)/g, "$1（等級 $2）"],
    [/鏽蝕方尖碑/g, "鐵鏽方尖碑"],
    [/護身符等/g, "魔符等"],
    [/稀有護身符/g, "稀有項鍊"],
    [/護身符/g, "護符"],
    [/(未切割的\S{2}寶石) Lv(\d+(?:\/\d+)?) ?/g, " $2 級$1"],
    [/ (巧匠石|巨靈之幣|巨狼猛撲) ?/g, "$1"],
    [/^((?:<[^>]+>)*)(?:屬性|傷害)：/gm, "$1傷害類型："],
    [/假設出口在世界地圖上葛瑞爾林的方向前進，期望值最高。/g, "出口多半就在世界地圖上葛瑞爾林的方向，朝那邊走。"],
    [/期望值最高/g, "最容易找到出口"],
    [/基本上相信世界地圖((?:<[^>]+>)*)很重要/g, "先看世界地圖$1再走"],
    [/基本上相信世界地圖就行/g, "看世界地圖走就行"],
    [/地圖布局圖大致有6種模式/g, "布局大致有 6 種"],
    [/朝檢查點撞過去似的翻滾，不知為何就能/g, "朝檢查點翻滾，就能"],
    [/最好留有餘裕地推進/g, "不要衝得太快"],
    [/沿外圈跑就能全部找到\n• 3 個重要地點/g, "沿外圈跑就能全部找到："],
    [/但只是費事，推薦跳過/g, "但比較費時，推薦跳過"],
    [/但沿外圈跑是鐵則/g, "沿外圈跑就能找到大部分"],
    [/祈禱屍體就在那裡/g, "看屍體是否在那裡"],
    [/屍體都不在中央，那就是運氣不好。/g, "屍體都不在中央："],
    [/聯盟1\.0(?:版本)?/g, "1.0"],
  ],
  [KO]: [
    [/(미가공 \S{2} 젬) Level (\d+)/g, "$1 ($2레벨)"],
    [/녹슨 오벨리스크/g, "녹의 오벨리스크"],
    [/(받는|퀘스트로|끼워) 부적/g, "$1 호신부"],
    // the particle after a name that ends in a vowel now
    [/호신부(\([^)]*\))?을/g, "호신부$1를"],
  ],
};

/** What one area's guide says wrong or leaves out, by its texts' keys: whom the cocoons of Act 6's dreams hold, whose
 *  arena the Hunting Grounds' map shows, that its Farmlands come after Freythorn (their waypoint, taken on the way, is said with the layout), and a monster the
 *  game has no such name of. */
const unquoted = /act(?:2_area01|3_area02)\/default\/objective$/;
const hunting = /act1_area10\/default\/(objective|summary|layout)$/;
const dream = (n, names) => [
  [new RegExp(`act6_area0${n}/`), EN, /to rescue her/g, `to rescue ${names[EN]}`],
  [new RegExp(`act6_area0${n}/`), CN, /打开茧囊救出(?!\S*拉|\S*尼|\S*凯)/g, `打开茧囊救出${names[CN]}`],
  [new RegExp(`act6_area0${n}/`), TW, /開啟繭囊救出(?!\S*拉|\S*尼|\S*凱)/g, `開啟繭囊救出${names[TW]}`],
  [new RegExp(`act6_area0${n}/`), KO, /고치를 열어 구출/g, `고치를 열고 ${names[KO]}를 구출`],
];
const SAID = [
  ...dream(3, { [EN]: "Asala", [CN]: "艾萨拉", [TW]: "阿薩拉", [KO]: "아살라" }),
  ...dream(4, { [EN]: "Doryani", [CN]: "多里亚尼", [TW]: "多里亞尼", [KO]: "도리아니" }),
  ...dream(5, { [EN]: "Tavakai", [CN]: "塔瓦凯", [TW]: "塔瓦凱", [KO]: "타바카이" }),
  [hunting, EN, /\n(?:<[^>]+>)*• Go to the “Ogham Farmlands” and grab the WP(?:<\/span>)?/g, ""],
  [hunting, CN, /\n(?:<[^>]+>)*• 前往「欧甘农地」，开启传送点(?:<\/span>)?/g, ""],
  [hunting, TW, /\n(?:<[^>]+>)*• 前往「奧格姆農地」，開啟傳送點(?:<\/span>)?/g, ""],
  [hunting, KO, /\n(?:<[^>]+>)*• 「오검 농지」로 가서 웨이포인트 확보(?:<\/span>)?/g, ""],
  // an area to go to is quoted, as everywhere: the page finds it by that
  [unquoted, EN, /^• Go to (Mawdun Quarry|The Venom Crypts)$/gm, "• Go to “$1”"],
  [unquoted, CN, /^• 前往(莫丹采石场|蛇毒地窟)$/gm, "• 前往「$1」"],
  [unquoted, TW, /^• 前往(莫頓挖石場|劇毒墓穴)$/gm, "• 前往「$1」"],
  [unquoted, KO, /^• (독액 지하실)로 이동$/gm, "• 「$1」로 이동"],
  [hunting, EN, /boss room of ③/g, "boss room of ②"],
  [hunting, CN, /③的首领房间/g, "②的首领房间"],
  [hunting, TW, /③的首領房間/g, "②的首領房間"],
  [hunting, KO, /③의 보스 방/g, "②의 보스 방"],
  [hunting, EN, /the rare mob <\/span>(<[^>]+>)“Amberbellow” guarantees/g, "the rare monster </span>$1guarantees"],
  [hunting, CN, /「Amberbellow」/g, ""],
  [hunting, TW, /「Amberbellow」/g, ""],
  [hunting, KO, /희귀 몹 <\/span>(<[^>]+>)「Amberbellow」를 /g, "희귀 몬스터를 </span>$1"],
];

const schema = await (await fetch(SCHEMA)).json();
const client = await official();
const cn = await tencent(folder);
const LANGS = { [EN]: [client, ""], [CN]: [cn, "Simplified Chinese"], [TW]: [client, "Traditional Chinese"], [KO]: [client, "Korean"] };
const tables = {};
/** The game's name in a language, of the row an English name is on (by its id: Tencent's rows are in their own order). */
async function named(name, column, english, lang) {
  const rows = async (l) => {
    const [loader, dir] = LANGS[l];
    return (tables[`${name} ${column} ${l}`] ??= new Map((await table(loader, schema, dir, name, ["Id", column])).map((r) => [r.Id, r[column]])));
  };
  const words = await rows(lang);
  for (const [id, said] of await rows(EN)) if (said === english && words.get(id)) return unpriced(words.get(id));
  throw new Error(`${name} has no ${english} in ${lang}`);
}

const guide = JSON.parse(readFileSync(FILE, "utf8"));
const texts = Object.entries(guide.texts).filter(([key]) => /^(?:pobt\/)?poe2\//.test(key)).map(([, text]) => text);
let changed = 0;
function change(lang, by) {
  for (const text of texts) {
    if (!text[lang]) continue;
    const next = by(text[lang]);
    if (next !== text[lang]) changed++;
    text[lang] = next;
  }
}
for (const [name, column, english, words] of NAMES)
  for (const [lang, wrong] of Object.entries(words)) {
    const right = await named(name, column, english, lang);
    // what is already the game's name stays (키메랄 습지대 has 키메랄 습지 in it)
    for (const w of wrong) change(lang, (text) => text.split(right).map((part) => part.replaceAll(w, right)).join(right));
  }
for (const [lang, rules] of Object.entries(WORDS)) for (const [from, to] of rules) change(lang, (text) => text.replace(from, to));
for (const [of, lang, from, to] of SAID)
  for (const [key, text] of Object.entries(guide.texts)) {
    if (!of.test(key) || !text[lang]) continue;
    const next = text[lang].replace(from, to);
    if (next !== text[lang]) changed++;
    text[lang] = next;
  }
writeFileSync(FILE, JSON.stringify(guide) + "\n");
console.log(`guide-poe2.json: ${changed} changes of wording`);
