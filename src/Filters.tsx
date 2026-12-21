import { effect, Scroll, signal, Text, View } from "nsh";
import { later } from "./ui/later";
import { Pob } from "pobt/native";
import { appGame, appSettings } from "./app-settings";
import { BODY, BrassButton, C, GoldCheckbox, TextLink } from "./ui/launcher";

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
const updateText = () => updateLabels[appSettings().language as keyof typeof updateLabels] ?? updateLabels.en;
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
const guide = () => guides[appSettings().language as keyof typeof guides] ?? guides.en;
const t = () => labels[appSettings().language as keyof typeof labels] ?? labels.en;
export const filterLabel = () => t()[0];
type Game = "poe1" | "poe2";
type Options = { custom: boolean; auto: boolean };
type Status = { updates?: string[]; names: string[]; options?: Options; count: number; total: number; path: string; shared: string; error?: string };
const failures = { poe1: signal(""), poe2: signal("") };

async function request(game: Game, action: string): Promise<Status> {
  const result: Status = JSON.parse(await Pob.lootFilter(game, action, appSettings().language ?? "en"));
  if (result.error) throw new Error(result.error);
  return result;
}

export function startFilters() {
  for (const game of ["poe1", "poe2"] as const) {
    void request(game, "startup").catch((e) => failures[game].set(String(e)));
  }
}

export function Filters() {
  const status = signal<Status | null>(null);
  const custom = signal(false);
  const auto = signal(true);
  const operation = signal("");
  const busy = () => !!operation();
  const updates = signal<string[] | null>(null);
  let sequence = 0;
  async function load(game: Game, action: string) {
    const id = ++sequence;
    operation.set(action);
    updates.set(null);
    if (action === "status") status.set(null);
    try {
      const result = await request(game, action);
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
    } catch (e) {
      failures[game].set(String(e));
    } finally {
      if (sequence === id) operation.set("");
    }
  }
  // the game's filters read again for the game chosen, after the run that noticed it
  effect(() => {
    const game = appGame();
    later(() => load(game, "status"));
  });
  const installed = () => !!status()?.count;
  async function openFolder() {
    const game = appGame();
    try {
      const { path } = await request(game, "directory");
      Pob.openDir(path);
    } catch (e) {
      failures[game].set(String(e));
    }
  }
  // The Chinese drop sounds, offered in a Chinese interface only (filters.rs leaves them out in another).
  const chinese = () => (appSettings().language ?? "").startsWith("zh");
  const apply = () => {
    if (!busy()) void load(appGame(), JSON.stringify({ custom: chinese() && custom(), auto: auto() }));
  };
  const muted = { fontFamily: BODY, fontSize: 13, color: C.muted };
  return (
    <Scroll class="flex-1" contentClass="p-6">
      <View style={{ flexDirection: "row", gap: 16 }}>
        <View style={{ width: 372, gap: 18, padding: 20, borderWidth: 1, borderColor: C.trim, backgroundColor: C.panel }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
            <Text style={{ fontFamily: BODY, fontSize: 17, color: C.gold }}>NeverSink · {appGame() === "poe2" ? "Path of Exile 2" : "Path of Exile"}</Text>
            <TextLink label="GitHub" onPress={() => Pob.openUrl("https://github.com/NeverSinkDev/NeverSink-Filter" + (appGame() === "poe2" ? "-for-PoE2" : ""))} />
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
            <Text style={{ ...muted, color: C.text }}>{operation() === "check" ? updateText()[3] : busy() ? t()[6] : installed() ? `${t()[7]} ${status()?.count} / ${status()?.total}` : t()[10]}</Text>
            <If when={installed() && !busy()}>
              <TextLink label={updateText()[0]} onPress={() => void load(appGame(), "check")} />
            </If>
          </View>
          <If when={updates() !== null}>
            <Text style={{ ...muted, color: C.gold }}>{updates()?.length ? updateText()[2] + " · " + updates()!.join(" · ") : updateText()[1]}</Text>
          </If>
          <Text style={muted}>{status()?.path ?? ""}</Text>
          <Text style={{ ...muted, color: C.gold }}>{t()[1]}</Text>
          <GoldCheckbox checked={auto()} onChange={(v) => { if (!busy()) auto.set(v); }} label={t()[3]} />
          <If when={chinese()}>
            <GoldCheckbox checked={custom()} onChange={(v) => { if (!busy()) custom.set(v); }} label={t()[2]} />
          </If>
          <If when={chinese() && custom()}>
            <Text style={muted}>{status()?.shared ?? ""}</Text>
          </If>
          <If when={!!failures[appGame()]()}>
            <Text style={{ ...muted, color: "#f3977d" }}>{t()[11]} · {failures[appGame()]()}</Text>
          </If>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 18 }}>
            <BrassButton testID="filter-install" label={busy() ? t()[6] : installed() && status()?.count === status()?.total ? t()[5] : t()[4]} onPress={apply} />
            <TextLink label={t()[9]} onPress={openFolder} />
          </View>
          <Text style={muted}>{t()[8]}</Text>
        </View>
        <View style={{ flex: 1, gap: 12, padding: 20, borderWidth: 1, borderColor: C.trim, backgroundColor: C.panel }}>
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
    </Scroll>
  );
}
