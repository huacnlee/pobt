// The Filters page: the item filters of the game chosen. First whose (`sources`): a source POBT downloads (NeverSink's,
// filters.rs's SOURCES), a site that makes filters in its page (poe2filter.com), or the player's own file; the last two
// are imported (filters/own.rs) and share one list. Then that source's variants, as many installed as it has.
import { effect, Scroll, signal, Text, View } from "nsh";
import { later } from "./ui/later";
import { Pob } from "pobt/native";
import { appGame, appSettings } from "./app-settings";
import { BODY, BrassButton, C, DISPLAY, GoldCheckbox, Segmented, TextLink } from "./ui/launcher";
import { LootScene } from "./filters-scene";
import { language } from "./editor/i18n";
import { Select } from "./ui";

const labels = {
  en: ["Filters", "Install all 7 filters and switch in game", "Use Chinese drop sounds (51 MP3s)", "Update on startup", "Install all", "Update all", "Working…", "Installed", "Choose a POBT filter in the game's item filter settings. Reload after updates.", "Open filter folder", "Not installed", "Filter update failed"],
  "zh-rCN": ["过滤器", "一次安装 7 档，在游戏内切换", "使用中文掉落音效（51 个 MP3）", "启动时自动更新", "全部安装", "全部更新", "处理中…", "已安装", "在游戏设置的物品过滤器中选择对应的 POBT 过滤器，更新后点击重新加载。", "打开过滤器目录", "未安装", "过滤器更新失败"],
  "zh-rTW": ["過濾器", "一次安裝 7 檔，在遊戲內切換", "使用中文掉落音效（51 個 MP3）", "啟動時自動更新", "全部安裝", "全部更新", "處理中…", "已安裝", "在遊戲設定的物品過濾器中選擇對應的 POBT 過濾器，更新後重新載入。", "開啟過濾器目錄", "未安裝", "過濾器更新失敗"],
  "ko-KR": ["필터", "7단계 모두 설치 후 게임에서 전환", "중국어 드롭 사운드 사용 (MP3 51개)", "시작 시 자동 업데이트", "전체 설치", "전체 업데이트", "처리 중…", "설치됨", "게임 설정에서 원하는 POBT 필터를 선택하고 업데이트 후 다시 불러오세요.", "필터 폴더 열기", "설치되지 않음", "필터 업데이트 실패"],
};
const updateLabels = {
  en: ["Check for updates", "All filters are up to date", "Updates available", "Checking…"],
  "zh-rCN": ["检查更新", "全部过滤器已是最新", "可更新", "正在检查更新…"],
  "zh-rTW": ["檢查更新", "全部過濾器已是最新", "可更新", "正在檢查更新…"],
  "ko-KR": ["업데이트 확인", "모든 필터가 최신입니다", "업데이트 가능", "확인 중…"],
};
/** What each source is like, and the words of the imported filters. */
const sourceLabels = {
  en: {
    own: "My own file",
    neversink: "The most used filter: seven strictness levels for every stage, updated by its author with each league.",
    site: "Clean and close to the game's own look; presets by stage and class, with currency tiers by price. Filters are made on its website.",
    ownAbout: "Any .filter file you have, from a website, a friend or your own hand.",
    by: "By",
    style: "Style",
    plain: "Default",
    remove: "Remove",
    steps: ["Open the website and choose a preset.", "Press Save to file there.", "Come back and import that file."],
    noUpdate: "An imported filter does not update itself: save it again and import it again after a game or price update.",
    openSite: "Open website",
    import: "Import file…",
    imported: "Imported filters",
    none: "Nothing imported yet",
    states: { installed: "In the game's folder", missing: "Deleted from the game's folder", changed: "Changed by you: POBT leaves it alone" } as Record<string, string>,
    added: "Imported. Choose it in the game's item filter settings:",
    sounds: "It plays sound files that are not in the filter folder. Put them there, or the game may not load the filter:",
    help: "POBT keeps its name, and leaves out only the item names your installed game does not know.",
    errors: {
      "not-a-filter": "This is not an item filter file.",
      "too-large": "This file is too large for an item filter.",
      "bad-name": "Rename the file first: its name cannot be used.",
      exists: "The filter folder already has another file of this name. Rename one of them, then import again.",
      already: "This filter is already imported.",
      "pobts-own": "POBT installed this filter itself: update it under its own source.",
    } as Record<string, string>,
  },
  "zh-rCN": {
    own: "自己的文件",
    neversink: "使用最广泛的过滤器：从宽到严共 7 档，覆盖各个阶段，作者每个赛季更新。",
    site: "风格简洁，接近游戏原本的样子；按阶段和职业提供预设，通货按价格分级。过滤器在它的网站上生成。",
    ownAbout: "任何 .filter 文件都可以：网站下载的、朋友分享的，或自己写的。",
    by: "作者",
    style: "样式",
    plain: "默认",
    remove: "移除",
    steps: ["打开网站，选择一个预设。", "在网站上点「Save to file」保存。", "回到这里导入保存的文件。"],
    noUpdate: "导入的过滤器不会自动更新：游戏或价格更新后，请重新保存并再次导入。",
    openSite: "打开网站",
    import: "导入文件…",
    imported: "已导入的过滤器",
    none: "还没有导入",
    states: { installed: "已放入游戏目录", missing: "已从游戏目录删除", changed: "你修改过，POBT 不会改动它" } as Record<string, string>,
    added: "已导入。请在游戏设置的物品过滤器中选择：",
    sounds: "它用到的音效文件不在过滤器目录里。请把这些文件放进去，否则游戏可能无法加载这个过滤器：",
    help: "POBT 保留它的名字，只去掉已安装的游戏还不认识的物品名。",
    errors: {
      "not-a-filter": "这不是物品过滤器文件。",
      "too-large": "文件太大，不像是物品过滤器。",
      "bad-name": "这个文件名无法使用，请先重命名。",
      exists: "过滤器目录里已有同名的其他文件。请先重命名其中一个，再重新导入。",
      already: "这个过滤器已经导入过了。",
      "pobts-own": "这是 POBT 自己安装的过滤器，请在对应的来源里更新。",
    } as Record<string, string>,
  },
  "zh-rTW": {
    own: "自己的檔案",
    neversink: "使用最廣泛的過濾器：由寬到嚴共 7 檔，涵蓋各個階段，作者每個賽季更新。",
    site: "風格簡潔，接近遊戲原本的樣子；依階段和職業提供預設，通貨依價格分級。過濾器在它的網站上產生。",
    ownAbout: "任何 .filter 檔案都可以：網站下載的、朋友分享的，或自己寫的。",
    by: "作者",
    style: "樣式",
    plain: "預設",
    remove: "移除",
    steps: ["開啟網站，選擇一個預設。", "在網站上按「Save to file」儲存。", "回到這裡匯入儲存的檔案。"],
    noUpdate: "匯入的過濾器不會自動更新：遊戲或價格更新後，請重新儲存並再次匯入。",
    openSite: "開啟網站",
    import: "匯入檔案…",
    imported: "已匯入的過濾器",
    none: "還沒有匯入",
    states: { installed: "已放入遊戲目錄", missing: "已從遊戲目錄刪除", changed: "你修改過，POBT 不會更動它" } as Record<string, string>,
    added: "已匯入。請在遊戲設定的物品過濾器中選擇：",
    sounds: "它用到的音效檔案不在過濾器目錄裡。請把這些檔案放進去，否則遊戲可能無法載入這個過濾器：",
    help: "POBT 保留它的名稱，只去掉已安裝的遊戲還不認識的物品名。",
    errors: {
      "not-a-filter": "這不是物品過濾器檔案。",
      "too-large": "檔案太大，不像是物品過濾器。",
      "bad-name": "這個檔名無法使用，請先重新命名。",
      exists: "過濾器目錄裡已有同名的其他檔案。請先重新命名其中一個，再重新匯入。",
      already: "這個過濾器已經匯入過了。",
      "pobts-own": "這是 POBT 自己安裝的過濾器，請在對應的來源裡更新。",
    } as Record<string, string>,
  },
  "ko-KR": {
    own: "내 파일",
    neversink: "가장 널리 쓰이는 필터입니다. 단계별 7가지 엄격도가 있고 제작자가 리그마다 업데이트합니다.",
    site: "게임 본래 모습에 가까운 깔끔한 필터입니다. 단계와 직업별 프리셋이 있고 화폐를 가격으로 나눕니다. 필터는 웹사이트에서 만듭니다.",
    ownAbout: "웹사이트에서 받았거나 직접 만든 .filter 파일이면 무엇이든 됩니다.",
    by: "제작자",
    style: "스타일",
    plain: "기본",
    remove: "제거",
    steps: ["웹사이트를 열고 프리셋을 고르세요.", "그곳에서 Save to file을 누르세요.", "돌아와서 저장한 파일을 가져오세요."],
    noUpdate: "가져온 필터는 자동으로 업데이트되지 않습니다. 게임이나 가격이 바뀌면 다시 저장하고 가져오세요.",
    openSite: "웹사이트 열기",
    import: "파일 가져오기…",
    imported: "가져온 필터",
    none: "아직 가져온 필터가 없습니다",
    states: { installed: "게임 폴더에 있음", missing: "게임 폴더에서 삭제됨", changed: "직접 수정함: POBT가 건드리지 않습니다" } as Record<string, string>,
    added: "가져왔습니다. 게임의 아이템 필터 설정에서 선택하세요:",
    sounds: "이 필터가 쓰는 소리 파일이 필터 폴더에 없습니다. 폴더에 넣지 않으면 게임이 필터를 불러오지 못할 수 있습니다:",
    help: "이름은 그대로 두고, 설치된 게임이 모르는 아이템 이름만 뺍니다.",
    errors: {
      "not-a-filter": "아이템 필터 파일이 아닙니다.",
      "too-large": "아이템 필터로는 파일이 너무 큽니다.",
      "bad-name": "사용할 수 없는 파일 이름입니다. 먼저 이름을 바꾸세요.",
      exists: "필터 폴더에 같은 이름의 다른 파일이 있습니다. 하나의 이름을 바꾼 뒤 다시 가져오세요.",
      already: "이미 가져온 필터입니다.",
      "pobts-own": "POBT가 설치한 필터입니다. 해당 출처에서 업데이트하세요.",
    } as Record<string, string>,
  },
};
const words = () => sourceLabels[(appSettings().language ?? "en") as keyof typeof sourceLabels] ?? sourceLabels.en;
/** The site that makes filters in its page, for each game: opened in the browser, its files imported. Nothing is
 * downloaded from it: its filters are its author's, all rights reserved. */
const SITES = {
  poe1: { name: "poe1filter.com", url: "https://poe1filter.com/presets" },
  poe2: { name: "poe2filter.com", url: "https://poe2filter.com/presets" },
};
const updateText = () => updateLabels[(appSettings().language ?? "en") as keyof typeof updateLabels] ?? updateLabels.en;
const guides = {
  "zh-rCN": {
    title: "按游戏阶段选档",
    start: "新手和赛季开荒推荐直接用 2 档。剧情期间不用按角色等级换档。",
    tip: "掉落太多就提高一档，缺装备或材料就降低一档。6 档可能隐藏首领掉落的传奇物品。",
    poe1: {
      transition: "过滤器按物品等级 68 区分练级和后期规则。T 表示地图阶级。",
      stages: ["几乎不过滤，适合查看全部掉落", "想看所有稀有装备，或凑混沌石配方", "新手首选 · 剧情练级和赛季开荒", "低、中阶地图，减少低价值掉落", "高阶地图，隐藏大多数稀有装备", "T11+ 地图，重视清图速度", "T14+ 高投入地图，专捡高价值掉落"],
    },
    poe2: {
      transition: "区域等级 65 起自动使用后期规则。T 表示引路石阶级。普通练级建议避开 4–6 档。",
      stages: ["以高亮为主，想尽量看到所有掉落", "剧情中需要稀有装备和制作底材", "新手首选 · 剧情练级和赛季开荒", "低、中阶引路石，减少低价值掉落", "稳定刷高阶引路石，减少装备和底材", "T14+ 引路石，优先捡通货", "T15+ 高投入刷图，隐藏低阶引路石"],
    },
  },
  "zh-rTW": {
    title: "依遊戲階段選擇",
    start: "新手與賽季拓荒推薦直接用第 2 檔。劇情期間不必依角色等級換檔。",
    tip: "掉落太多就提高一檔，缺裝備或材料就降低一檔。第 6 檔可能隱藏首領掉落的傳奇物品。",
    poe1: {
      transition: "過濾器依物品等級 68 區分練等與後期規則。T 代表地圖階級。",
      stages: ["幾乎不過濾，適合檢視掉落", "想看所有稀有裝備或湊混沌石配方", "新手首選 · 劇情練等與賽季拓荒", "低、中階地圖，減少低價掉落", "高階地圖，隱藏多數稀有裝備", "T11+ 地圖，重視清圖速度", "T14+ 高投入地圖，專撿高價掉落"],
    },
    poe2: {
      transition: "區域等級 65 起自動使用後期規則。T 代表換界石階級。一般練等建議避開第 4–6 檔。",
      stages: ["以醒目提示為主，想看到更多掉落", "劇情中需要稀有裝備和製作基底", "新手首選 · 劇情練等與賽季拓荒", "低、中階換界石，減少低價掉落", "穩定刷高階換界石，減少裝備與基底", "T14+ 換界石，優先撿通貨", "T15+ 高投入刷圖，隱藏低階換界石"],
    },
  },
  en: {
    title: "Which filter should I use?",
    start: "Start with 2 for a new player or league. No need to switch at a specific character level.",
    tip: "Move down for less clutter or up for more gear. Filter 6 can hide boss uniques.",
    poe1: {
      transition: "The filter switches rules at item level 68. T refers to map tier.",
      stages: ["Show nearly everything", "All rares and chaos recipes", "New players and league starts", "Early to mid-tier maps", "High maps, fewer rares", "T11+ maps, faster clears", "T14+ maps, high investment"],
    },
    poe2: {
      transition: "The filter switches rules at area level 65. T refers to Waystone tier. Avoid 4–6 while leveling without gear.",
      stages: ["Highlight with minimal hiding", "All rares and crafting bases", "New players and league starts", "Early to mid-tier Waystones", "Endgame, fewer rares and bases", "T14+ Waystones, currency focus", "T15+ Waystones, high investment"],
    },
  },
  "ko-KR": {
    title: "진행 단계별 추천",
    start: "초보자와 리그 시작에는 2단계를 추천합니다. 캐릭터 레벨에 맞춰 변경할 필요는 없습니다.",
    tip: "아이템이 너무 많으면 한 단계 올리고, 장비가 부족하면 낮추세요. 6단계는 보스 고유 아이템을 숨길 수 있습니다.",
    poe1: {
      transition: "아이템 레벨 68부터 후반 규칙을 적용합니다. T는 지도 등급입니다.",
      stages: ["거의 모든 아이템 표시", "희귀 장비와 카오스 레시피", "초보자와 리그 시작 추천", "초중반 지도", "높은 등급의 지도", "T11+ 지도 빠른 진행", "T14+ 고투자 지도"],
    },
    poe2: {
      transition: "지역 레벨 65부터 후반 규칙을 적용합니다. T는 경로석 등급입니다. 레벨링 장비가 없다면 4–6단계는 피하세요.",
      stages: ["거의 모든 아이템 표시", "희귀 장비와 제작 베이스", "초보자와 리그 시작 추천", "초중반 경로석", "높은 등급의 경로석", "T14+ 화폐 위주", "T15+ 고투자 파밍"],
    },
  },
};
const guide = () => guides[(appSettings().language ?? "en") as keyof typeof guides] ?? guides.en;
const t = () => labels[(appSettings().language ?? "en") as keyof typeof labels] ?? labels.en;
export const filterLabel = () => t()[0];
type Game = "poe1" | "poe2";
type Options = { custom: boolean; auto: boolean; style?: string };
/** A source POBT downloads from, as filters.rs says it. */
type Source = { id: string; name: string; author: string; licence: string; home: string; styles: string[] };
type Own = { filters: { name: string; state: string }[]; path: string; added?: string; sounds?: string[]; error?: string };
/** The source shown: one of filters.rs's, "site" or "own". Kept while POBT runs. */
const chosen = signal("neversink");
type Status = { updates?: string[]; names: string[]; options?: Options; count: number; total: number; path: string; shared: string; error?: string };
const failures = { poe1: signal(""), poe2: signal("") };

async function request<T = Status>(game: Game, source: string, action: string): Promise<T> {
  const result = JSON.parse(await Pob.lootFilter(game, source, action, appSettings().language ?? "en"));
  if (result.error) throw new Error(result.error);
  return result;
}

export function startFilters() {
  for (const game of ["poe1", "poe2"] as const) {
    void request(game, "", "startup").catch((e) => failures[game].set(String(e)));
  }
}

const muted = { fontFamily: BODY, fontSize: 13, color: C.muted };
const panel = { padding: 20, borderWidth: 1, borderColor: C.trim, backgroundColor: C.panel };
/** The Chinese drop sounds, offered in a Chinese interface only (filters.rs leaves them out in another). */
const chinese = () => (appSettings().language ?? "").startsWith("zh");

function openFolder(game: Game) {
  request<{ path: string }>(game, "neversink", "directory").then(
    ({ path }) => Pob.openDir(path),
    (e) => failures[game].set(String(e)),
  );
}

function Failure() {
  return (
    <If when={!!failures[appGame()]()}>
      <Text style={{ ...muted, color: "#f3977d" }}>
        {t()[11]} · {failures[appGame()]()}
      </Text>
    </If>
  );
}

/** What the page is for, on its picture. */
const PITCH: Record<string, [string, string]> = {
  en: ["See what is worth picking up", "Valuable drops stand out, the rest stays quiet. Installed and kept up to date by POBT."],
  "zh-rCN": ["值钱的，一眼就看到", "高价值掉落醒目提示，没用的自动隐藏。POBT 帮你安装，并随赛季更新。"],
  "zh-rTW": ["值錢的，一眼就看到", "高價值掉落醒目提示，沒用的自動隱藏。POBT 幫你安裝，並隨賽季更新。"],
  "ko-KR": ["값진 아이템이 한눈에", "값비싼 드롭은 돋보이게, 나머지는 조용하게. 설치와 업데이트는 POBT가 합니다."],
};
const pitch = () => PITCH[language() ?? "en"] ?? PITCH.en!;

export function Filters() {
  const sources = signal<Source[]>([]);
  effect(() => {
    const game = appGame();
    later(() =>
      request<{ sources: Source[] }>(game, "", "sources").then(
        (r) => sources.set(r.sources),
        (e) => failures[game].set(String(e)),
      ),
    );
  });
  const site = () => SITES[appGame()];
  const items = () => [...sources().map((s) => ({ value: s.id, label: s.name })), { value: "site", label: site().name }, { value: "own", label: words().own }];
  // a source the other game does not have: the first
  const current = () => (items().some((i) => i.value === chosen()) ? chosen() : items()[0].value);
  const source = () => sources().find((s) => s.id === current());
  return (
    <Scroll class="flex-1">
      <LootScene height={300}>
        <Text style={{ fontFamily: DISPLAY, fontSize: 32, lineHeight: 40, fontWeight: "700", color: "#efe9dc" }}>{pitch()[0]}</Text>
        <Text style={{ fontFamily: BODY, fontSize: 13, lineHeight: 20, color: C.gold }}>{pitch()[1]}</Text>
      </LootScene>
      <View style={{ gap: 16, paddingHorizontal: 24, paddingBottom: 24 }}>
        <View style={{ width: 480 }}>
          <Segmented items={items()} value={current()} onChange={(v) => chosen.set(v)} />
        </View>
        <If when={source()} else={<Imported site={current() === "site" ? site() : null} />}>
          {(s) => <Downloaded source={s()} />}
        </If>
      </View>
    </Scroll>
  );
}

/** A filter imported: what the site or a file is, how to, and the list of those imported before. */
function Imported(props: { site: { name: string; url: string } | null }) {
  const own = signal<Own | null>(null);
  const custom = signal(false);
  const busy = signal(false);
  const error = signal("");
  async function act(game: Game, ask: () => Promise<Own | null>) {
    if (busy()) return;
    busy.set(true);
    error.set("");
    try {
      const result = await ask();
      if (result && game === appGame()) own.set(result);
    } catch (e) {
      const why = e instanceof Error ? e.message : String(e);
      error.set(words().errors[why] ?? why);
    } finally {
      busy.set(false);
    }
  }
  effect(() => {
    const game = appGame();
    later(() => {
      own.set(null);
      error.set("");
      void request<Own>(game, "own", "status").then((r) => game === appGame() && own.set(r), (e) => error.set(String(e)));
    });
  });
  const pick = () => {
    const game = appGame();
    void act(game, async () => {
      const said = await Pob.lootFilterPick(game, chinese() && custom());
      if (!said) return null;
      const result: Own = JSON.parse(said);
      if (result.error) throw new Error(result.error);
      return result;
    });
  };
  return (
    <View style={{ flexDirection: "row", gap: 16 }}>
      <View style={{ ...panel, width: 372, gap: 18 }}>
        <Text style={{ fontFamily: BODY, fontSize: 17, color: C.gold }}>{`${props.site?.name ?? words().own} · ${appGame() === "poe2" ? "Path of Exile 2" : "Path of Exile"}`}</Text>
        <Text style={{ ...muted, color: C.text }}>{props.site ? words().site : words().ownAbout}</Text>
        <If when={props.site}>
          {(site) => (
            <View style={{ gap: 6 }}>
              <Each of={words().steps}>{(step, i) => <Text style={muted}>{`${i() + 1}. ${step()}`}</Text>}</Each>
              <View style={{ flexDirection: "row", paddingTop: 6 }}>
                <BrassButton dark testID="filter-site" label={words().openSite} onPress={() => Pob.openUrl(site().url)} />
              </View>
            </View>
          )}
        </If>
        <Text style={{ ...muted, color: C.gold }}>{words().noUpdate}</Text>
        <If when={chinese()}>
          <GoldCheckbox checked={custom()} onChange={(v) => custom.set(v)} label={t()[2]} />
        </If>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 18 }}>
          <BrassButton testID="filter-import" label={busy() ? t()[6] : words().import} onPress={pick} />
          <TextLink label={t()[9]} onPress={() => openFolder(appGame())} />
        </View>
        <If when={!!error()}>
          <Text testID="filter-error" style={{ ...muted, color: "#f3977d" }}>{error()}</Text>
        </If>
        <Failure />
        <Text style={muted}>{words().help}</Text>
      </View>
      <View style={{ ...panel, flex: 1, gap: 12 }}>
        <Text style={{ ...muted, fontSize: 17, color: C.gold }}>{words().imported}</Text>
        <Text style={muted}>{own()?.path ?? ""}</Text>
        <If when={own()?.added}>
          {(name) => <Text style={{ ...muted, color: C.gold }}>{`${words().added} ${name()}`}</Text>}
        </If>
        <If when={own()?.sounds?.length}>
          <Text testID="filter-sounds" style={{ ...muted, color: "#f3977d" }}>{`${words().sounds} ${own()!.sounds!.join(", ")}`}</Text>
        </If>
        <If when={own()?.filters.length} else={<Text style={muted}>{words().none}</Text>}>
          <View style={{ gap: 3 }}>
            <Each of={own()?.filters ?? []} key={(f) => f.name}>
              {(f) => (
                <View style={{ flexDirection: "row", gap: 12, padding: 9, alignItems: "center", backgroundColor: "rgba(255,255,255,0.03)" }}>
                  <Text style={{ ...muted, flex: 1, color: C.text }}>{f().name}</Text>
                  <Text style={{ ...muted, color: f().state === "installed" ? C.muted : "#f3977d" }}>{words().states[f().state] ?? f().state}</Text>
                  <TextLink
                    label={words().remove}
                    onPress={() => {
                      const game = appGame();
                      const name = f().name;
                      void act(game, () => request<Own>(game, "own", `remove:${name}`));
                    }}
                  />
                </View>
              )}
            </Each>
          </View>
        </If>
      </View>
    </View>
  );
}

/** A source POBT downloads: its style, how it is kept, and its variants. */
function Downloaded(props: { source: Source }) {
  const status = signal<Status | null>(null);
  const custom = signal(false);
  const auto = signal(true);
  const style = signal("");
  const operation = signal("");
  const busy = () => !!operation();
  const updates = signal<string[] | null>(null);
  let sequence = 0;
  async function load(game: Game, source: string, action: string) {
    const id = ++sequence;
    operation.set(action);
    updates.set(null);
    if (action === "status") status.set(null);
    try {
      const result = await request(game, source, action);
      if (action !== "status") failures[game].set("");
      if (sequence !== id) return;
      if (action === "check") {
        updates.set(result.updates ?? null);
        return;
      }
      status.set(result);
      const options = result.options;
      custom.set(options?.custom ?? false);
      auto.set(options?.auto ?? true);
      style.set(options?.style ?? "");
    } catch (e) {
      failures[game].set(String(e));
    } finally {
      if (sequence === id) operation.set("");
    }
  }
  // the game's filters read again for the game chosen, after the run that noticed it
  effect(() => {
    const game = appGame();
    const source = props.source.id;
    later(() => load(game, source, "status"));
  });
  const installed = () => !!status()?.count;
  const apply = () => {
    if (!busy()) void load(appGame(), props.source.id, JSON.stringify({ custom: chinese() && custom(), auto: auto(), ...(style() && { style: style() }) }));
  };
  return (
    <View style={{ flexDirection: "row", gap: 16 }}>
      <View style={{ ...panel, width: 372, gap: 18 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
          <Text style={{ fontFamily: BODY, fontSize: 17, color: C.gold }}>{props.source.name} · {appGame() === "poe2" ? "Path of Exile 2" : "Path of Exile"}</Text>
          <TextLink label="GitHub" onPress={() => Pob.openUrl(props.source.home)} />
        </View>
        <If when={props.source.id === "neversink"}>
          <Text style={{ ...muted, color: C.text }}>{words().neversink}</Text>
        </If>
        <Text style={muted}>{`${words().by} ${props.source.author} · ${props.source.licence}`}</Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
          <Text style={{ ...muted, color: C.text }}>{operation() === "check" ? updateText()[3] : busy() ? t()[6] : installed() ? `${t()[7]} ${status()?.count} / ${status()?.total}` : t()[10]}</Text>
          <If when={installed() && !busy()}>
            <TextLink label={updateText()[0]} onPress={() => void load(appGame(), props.source.id, "check")} />
            <TextLink label={words().remove} onPress={() => void load(appGame(), props.source.id, "remove")} />
          </If>
        </View>
        <If when={updates() !== null}>
          <Text style={{ ...muted, color: C.gold }}>{updates()?.length ? updateText()[2] + " · " + updates()!.join(" · ") : updateText()[1]}</Text>
        </If>
        <Text style={muted}>{status()?.path ?? ""}</Text>
        <Text style={{ ...muted, color: C.gold }}>{t()[1]}</Text>
        <If when={props.source.styles.length}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <Text style={{ ...muted, color: C.text }}>{words().style}</Text>
            <Select
              label={words().style}
              options={["", ...props.source.styles].map((v) => ({ value: v, title: v ? v[0].toUpperCase() + v.slice(1) : words().plain }))}
              value={style()}
              onChange={(v) => { if (!busy()) style.set(v); }}
              class="w-44"
            />
          </View>
        </If>
        <GoldCheckbox checked={auto()} onChange={(v) => { if (!busy()) auto.set(v); }} label={t()[3]} />
        <If when={chinese()}>
          <GoldCheckbox checked={custom()} onChange={(v) => { if (!busy()) custom.set(v); }} label={t()[2]} />
        </If>
        <If when={chinese() && custom()}>
          <Text style={muted}>{status()?.shared ?? ""}</Text>
        </If>
        <Failure />
        <View style={{ flexDirection: "row", alignItems: "center", gap: 18 }}>
          <BrassButton testID="filter-install" label={busy() ? t()[6] : installed() && status()?.count === status()?.total ? t()[5] : t()[4]} onPress={apply} />
          <TextLink label={t()[9]} onPress={() => openFolder(appGame())} />
        </View>
        <Text style={muted}>{t()[8]}</Text>
      </View>
      <View style={{ ...panel, flex: 1, gap: 12 }}>
        <Text style={{ ...muted, fontSize: 17, color: C.gold }}>{guide().title}</Text>
        <Text style={{ ...muted, color: C.text }}>{guide().start}</Text>
        <View style={{ gap: 3 }}>
          <Each of={status()?.names ?? []}>
            {(name, index) => (
              <View style={{ flexDirection: "row", gap: 8, padding: 9, alignItems: "center", backgroundColor: "rgba(255,255,255,0.03)" }}>
                <Text style={{ ...muted, width: 158, color: C.text }}>{name()}</Text>
                <Text style={{ ...muted, flex: 1 }}>{guide()[appGame()].stages[index()]}</Text>
              </View>
            )}
          </Each>
        </View>
        <Text style={muted}>{guide().tip}</Text>
        <Text style={muted}>{guide()[appGame()].transition}</Text>
        <View style={{ flexDirection: "row" }}>
          <TextLink label="FilterBlade ↗" onPress={() => Pob.openUrl("https://www.filterblade.xyz/?game=" + (appGame() === "poe2" ? "Poe2" : "Poe1") + "&strictness=1")} />
        </View>
      </View>
    </View>
  );
}
