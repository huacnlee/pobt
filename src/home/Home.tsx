// POBT's first screen: the build used last, to go on with, the ones before it, and POBT's other features beside them.
import { Image, type JSX, Scroll, signal, Text, View } from "nsh";
import { appGame, openTab } from "../app-settings";
import { showEditorView } from "../editor/BuildEditor";
import { className, usedAgo } from "../editor/BuildPicker";
import { language, t } from "../editor/i18n";
import { type LastBuild, lastBuilds } from "../editor/recent/library";
import { opened } from "../editor/recent/opened";
import { build, openFile, service, startService } from "../editor/session";
import { Icon } from "nsh-icon";
import { Download, FolderOpen } from "nsh-icon-lucide";
import { Button } from "../ui";
import { HomeButton } from "./HomeButton";
import { LivingScene, noPaintings, type Painting, paintingArt, turnPainting } from "../ui/game";
import { BODY, C, DISPLAY, textIn } from "../ui/launcher";
import { WASH } from "../ui/motion";

type Words = { last: string; go: string; start: string; first: string; firstHint: string; all: string; before: string; earlier: string; later: string };
const WORDS: Record<string, Words> = {
  en: { last: "Last build", go: "Continue", start: "Start", first: "Your first build", firstHint: "Import a build code or a character, or start an empty one.", all: "All builds", before: "Recent", earlier: "Previous picture", later: "Next picture" },
  "zh-rCN": { last: "上次的构筑", go: "继续", start: "开始", first: "第一个构筑", firstHint: "导入构筑代码或角色，也可以从空白开始。", all: "全部构筑", before: "最近", earlier: "上一张图", later: "下一张图" },
  "zh-rTW": { last: "上次的構築", go: "繼續", start: "開始", first: "第一個構築", firstHint: "匯入構築代碼或角色，也可以從空白開始。", all: "全部構築", before: "最近", earlier: "上一張圖", later: "下一張圖" },
  "ko-KR": { last: "마지막 빌드", go: "이어서 하기", start: "시작", first: "첫 번째 빌드", firstHint: "빌드 코드나 캐릭터를 가져오거나 빈 빌드로 시작하세요.", all: "모든 빌드", before: "최근", earlier: "이전 그림", later: "다음 그림" },
};
const words = (): Words => WORDS[language() ?? "en"] ?? WORDS.en!;

/** Keeps words read over a painting. */
const SHADOW = "0 1px 2px #000, 0 0 12px rgba(0,0,0,0.85)";

/** The width from which the features stand beside the builds, not under them. */
const WIDE = 980;

/** The home's widest, and the room at its sides (`px-12`): the status bar under it keeps to the same edges. */
export const HOME_WIDTH = 1480;
export const HOME_SIDE = 48;

/** Opens `e` in the build editor, once the Path of Building of its game runs. */
async function goOn(e: LastBuild) {
  const game = appGame();
  openTab("pob");
  showEditorView("build");
  try {
    await startService(game);
    // started by the editor too: it is waited for here
    while (service.state() === "loading") await new Promise((done) => setTimeout(done, 100));
    // failed, or another game chosen meanwhile: the editor says so
    if (service.state() !== "ready" || service.game() !== game) return;
    await openFile(e);
  } catch (err) {
    showEditorView("list");
    build.error.set(`${t("openFailed")}: ${String((err as Error).message ?? err)}`);
  }
}

/** Shows the builds, or the import of a code. */
const showBuilds = (view: "list" | "import") => {
  showEditorView(view);
  openTab("pob");
};

const line = (e: LastBuild) => [className(e), e.level ? `${t("level")} ${e.level}` : ""].filter(Boolean).join("  ·  ");
const when = (e: LastBuild) => {
  const o = opened().find((x) => x.path === e.path);
  return usedAgo(o?.at ?? e.usedAt, o ? true : e.opened);
};

/** A build's row that lights under the pointer. */
function Line(props: { label: string; onPress: () => void; children: (lit: () => boolean) => JSX.Element }) {
  const lit = signal(false);
  return (
    <View
      role="button"
      accessibilityLabel={props.label}
      onPress={props.onPress}
      onMouseEnter={() => lit.set(true)}
      onMouseLeave={() => lit.set(false)}
      class={`cursor-pointer select-none flex-row items-center gap-3 px-3.5 ${WASH}`}
      style={{
        height: 34,
        borderRadius: 4,
        backgroundColor: lit() ? "rgba(255,255,255,0.06)" : "transparent",
      }}
    >
      {props.children(() => lit())}
    </View>
  );
}

export type HomeFeature = { id: string; label: string; hint?: string; icon?: string; onPress: () => void };

/** Each feature's painting and its own colour, which its foot sinks into and its edge lights in: no two alike, so that a
 * feature is found by its colour. `tint` is dark enough to write on. */
const LOOK: Record<string, { art: Painting; tint: string; edge: string }> = {
  market: { art: "Act4Trade", tint: "58,36,8", edge: "#e2ab4c" },
  patch: { art: "Act5Town", tint: "6,26,66", edge: "#58a8ff" },
  filters: { art: "AbyssalLoadingScreen", tint: "10,42,14", edge: "#7bd45a" },
  leveling: { art: "Cocoon", tint: "66,10,10", edge: "#ff6248" },
  characters: { art: "TrialOfSekhemas", tint: "40,16,72", edge: "#b184ff" },
  atlas: { art: "KiracMapping", tint: "70,30,6", edge: "#ff9a4a" },
};
const PLAIN: (typeof LOOK)[string] = { art: "CarverVillageLoadingScreen", tint: "26,28,32", edge: C.trimHi };

function Feature(props: { feature: HomeFeature; height: number }) {
  const lit = signal(false);
  const f = () => props.feature;
  const look = () => LOOK[f().id] ?? PLAIN;
  return (
    <View
      role="button"
      accessibilityLabel={f().label}
      testID={`home-${f().id.replace(":", "-")}`}
      onPress={() => f().onPress()}
      onMouseEnter={() => lit.set(true)}
      onMouseLeave={() => lit.set(false)}
      class={`min-w-0 cursor-pointer select-none justify-end overflow-hidden rounded border bg-card ${WASH}`}
      style={{ height: props.height, borderColor: lit() ? look().edge : "rgba(255,255,255,0.09)", flexGrow: 1, flexBasis: 140 }}
    >
      <If when={paintingArt(look().art, "card")} else={<If when={f().icon}>{(i) => <View class="absolute top-3 left-3"><Icon icon={i()} size={22} strokeWidth={1.5} class={textIn(C.muted)} /></View>}</If>}>
        {(src) => (
          <Image
            src={src()}
            style={{
              position: "absolute", top: 0, left: 0, right: 0, bottom: 0, objectFit: "cover", objectPosition: "50% 50%",
              transform: [{ scale: lit() ? 1.05 : 1 }], filter: lit() ? "saturate(1.15) brightness(1.35)" : "saturate(1.1) brightness(1.15)",
              transitionProperty: "transform, filter", transitionDuration: 260,
            }}
          />
        )}
      </If>
      <View class="absolute inset-0" style={{ backgroundImage: `linear-gradient(180deg, rgba(${look().tint},0) 55%, rgba(${look().tint},0.5) 78%, rgba(${look().tint},0.85))` }} />
      <View class="min-w-0 gap-0.5 px-3 pb-2.5">
        <Text class="truncate" style={{ fontFamily: DISPLAY, fontSize: 16, fontWeight: "700", color: "#f6eeda", textShadow: SHADOW }}>{f().label}</Text>
        <If when={f().hint}>{(h) => <Text class="truncate" style={{ fontFamily: BODY, fontSize: 11, color: C.text, textShadow: SHADOW }}>{h()}</Text>}</If>
      </View>
    </View>
  );
}

function Arrow(props: { step: 1 | -1 }) {
  const lit = signal(false);
  return (
    <View
      role="button"
      accessibilityLabel={props.step > 0 ? words().later : words().earlier}
      testID={props.step > 0 ? "home-picture-next" : "home-picture-previous"}
      onPress={() => turnPainting(props.step)}
      onMouseEnter={() => lit.set(true)}
      onMouseLeave={() => lit.set(false)}
      class="h-6 w-5 cursor-pointer select-none items-center justify-center"
    >
      <Text style={{ fontFamily: BODY, fontSize: 15, lineHeight: 18, color: lit() ? C.goldHi : C.dim }}>{props.step > 0 ? "›" : "‹"}</Text>
    </View>
  );
}

/** Turns the home's painting, in the bar at its foot: two small arrows, dim until pointed at. */
export function PictureTurner() {
  return (
    <If when={!noPaintings()}>
      <View class="flex-row items-center">
        <Arrow step={-1} />
        <Arrow step={1} />
      </View>
    </If>
  );
}

/** The home: the game's paintings, the build used last written on them, the ones before it at its side, POBT's other
 * features along its foot. `ready`: the game chosen has its Path of Building. */
export function Home(props: { ready: boolean; top: number; features: HomeFeature[] }) {
  const width = signal(0);
  const height = signal(700);
  const wide = () => width() >= WIDE;
  // a larger window has larger words and cards, not only more room around them
  const k = () => Math.max(1, Math.min(1.45, Math.min(height() / 760, width() / 1100)));
  const builds = () => (props.ready ? lastBuilds(appGame()) : []);
  const last = () => builds()[0];
  const before = () => builds().slice(1, 6);
  return (
    <View class="flex-1" style={{ backgroundColor: C.bg }} onLayout={(e) => { width.set(e.bounds.size.width); height.set(e.bounds.size.height); }}>
      <LivingScene height={Math.max(360, height())} />
      <Scroll class="flex-1" contentClass="min-h-full items-center" scrollbar>
        <View class="w-full flex-1 gap-8 px-12" style={{ maxWidth: HOME_WIDTH, paddingTop: props.top + 24 }}>
          {/* past a small window's height the content stands off the foot too */}
          <View style={{ flexGrow: 3, minHeight: 60 }} />
          <View class={wide() ? "flex-row items-end gap-16" : "gap-8"}>
            <View class="gap-6" style={wide() ? { flex: 3, minWidth: 0 } : undefined}>
              <View class="gap-2">
                <Text style={{ fontFamily: BODY, fontSize: 13, color: C.gold, textShadow: SHADOW }}>{last() ? words().last : words().first}</Text>
                <Text class="line-clamp-2" style={{ fontFamily: DISPLAY, fontSize: (last() ? 52 : 40) * k(), lineHeight: (last() ? 62 : 50) * k(), fontWeight: "700", color: "#f6eeda", textShadow: SHADOW }}>
                  {last()?.name ?? "Path of Building"}
                </Text>
                <Text style={{ fontFamily: BODY, fontSize: 13, color: C.text, textShadow: SHADOW }}>
                  {last() ? [line(last()!), when(last()!)].filter(Boolean).join("  ·  ") : words().firstHint}
                </Text>
              </View>
              <View class="flex-row flex-wrap items-center gap-3">
                <HomeButton primary label={last() ? words().go : words().start} onPress={() => (last() ? void goOn(last()!) : openTab("pob"))} testID="home-pob" />
                <If when={props.ready}>
                  <HomeButton label={t("importCode")} icon={Download} onPress={() => showBuilds("import")} testID="home-import" />
                  <If when={!before().length}>
                    <HomeButton label={words().all} icon={FolderOpen} onPress={() => showBuilds("list")} testID="home-builds" />
                  </If>
                </If>
              </View>
            </View>
            <If when={before().length}>
              <View style={{ ...(wide() ? { flex: 2, minWidth: 420 } : {}), marginHorizontal: -14 }}>
                <View class="h-9 flex-row items-center justify-between pr-1.5 pl-3.5">
                  <Text role="header" style={{ fontFamily: BODY, fontSize: 13, color: C.muted, textShadow: SHADOW }}>{words().before}</Text>
                  <Button size="sm" variant="ghost" label={words().all} icon="folder-open" onPress={() => showBuilds("list")} testID="home-builds" />
                </View>
                <Each of={before()} key={(e: LastBuild) => e.path}>
                  {(e) => (
                    <Line label={e().name ?? ""} onPress={() => void goOn(e())}>
                      {(lit) => (
                        <>
                          <Text class="min-w-0 flex-1 truncate" style={{ fontFamily: BODY, fontSize: 13, fontWeight: "500", color: lit() ? "#ffffff" : C.goldHi, textShadow: SHADOW }}>{e().name ?? ""}</Text>
                          <Text class="truncate" style={{ width: 92, fontFamily: BODY, fontSize: 12, color: C.text, textShadow: SHADOW }}>{className(e())}</Text>
                          <Text class="text-right tabular-nums" style={{ width: 28, fontFamily: BODY, fontSize: 12, color: C.text, textShadow: SHADOW }}>{e().level ? String(e().level) : ""}</Text>
                          <Text class="truncate text-right" style={{ width: 104, fontFamily: BODY, fontSize: 12, color: C.gold, textShadow: SHADOW }}>{when(e())}</Text>
                        </>
                      )}
                    </Line>
                  )}
                </Each>
              </View>
            </If>
          </View>
          <View class="flex-row flex-wrap gap-2 pb-4">
            <Each of={props.features} key={(f: HomeFeature) => f.id}>{(f) => <Feature feature={f()} height={Math.round(132 * k())} />}</Each>
          </View>
          <View style={{ flexGrow: 2, maxHeight: Math.max(0, (height() - 700) * 0.4), marginTop: -32 }} />
        </View>
      </Scroll>
    </View>
  );
}
