// The build editor's keys: bound while a build shows (`useShortcuts`), and the list of them (Ctrl+/, the palette).
import { effect, keymap, signal, Text, View } from "nsh";
import { Modal } from "../ui";
import { PartTitle } from "../ui/ornament";
import { ENGLISH_KEYS } from "../palette/app";
import { PALETTE_KEYS } from "../palette/Palette";
import { t, tr } from "./i18n";
import { savingAs, saveNow } from "./saving";
import { build, openBuilds, step, switchTo } from "./session";
import { wordsOf } from "./words";

const w = wordsOf({
  en: { title: "Keyboard shortcuts", build: "Build", go: "Getting around", switchBuild: "Open builds", next: "Next build open", previous: "Previous build open", pages: "The pages, in their order", palette: "Search everything", list: "This list", english: "Screens in English and back" },
  "zh-rCN": { title: "键盘快捷键", build: "构筑", go: "切换", switchBuild: "打开构筑列表", next: "下一个打开的构筑", previous: "上一个打开的构筑", pages: "按顺序切换页面", palette: "搜索全部内容", list: "显示这份列表", english: "切换英文界面" },
  "zh-rTW": { title: "鍵盤快速鍵", build: "配置", go: "切換", switchBuild: "開啟配置列表", next: "下一個開啟的配置", previous: "上一個開啟的配置", pages: "依順序切換頁面", palette: "搜尋全部內容", list: "顯示這份列表", english: "切換英文介面" },
  "ko-KR": { title: "키보드 단축키", build: "빌드", go: "이동", switchBuild: "빌드 목록 열기", next: "다음 열린 빌드", previous: "이전 열린 빌드", pages: "페이지를 순서대로", palette: "전체 검색", list: "이 목록", english: "영어 화면 전환" },
});

/** The open builds' panel under the build's name, open (its button, Ctrl+O). */
export const choosingBuild = signal(false);
/** The list of keys, open. */
export const shortcutsShown = signal(false);

export const KEYS = { save: "mod+s", saveAs: "mod+shift+s", open: "mod+o", undo: "mod+z", redo: "mod+shift+z", next: "ctrl+tab", previous: "ctrl+shift+tab", list: "mod+/" } as const;
/** The key of the page at `index` (0-based), the first nine having one. */
export const pageKeys = (index: number): string | undefined => (index < 9 ? `mod+${index + 1}` : undefined);

/** Shows the build open `by` places on from the one shown, round to the first. */
function nextBuild(by: number) {
  const { list, active } = openBuilds();
  if (list.length < 2 || build.busy()) return;
  const at = list.findIndex((b) => b.id === active);
  void switchTo(list[(at + by + list.length) % list.length]!.id).catch((e) => build.error.set(String((e as Error).message ?? e)));
}

/** The keys, while the open build shows; `pages` names its pages in their order. A field being typed in keeps undo and
 * redo for its own text. */
export function useShortcuts(pages: () => string[], show: (page: string) => void) {
  effect(() =>
    keymap.bind({
      [KEYS.undo]: () => void step("undo"),
      [KEYS.redo]: () => void step("redo"),
      "mod+y": () => void step("redo"),
      [KEYS.save]: () => void saveNow(),
      [KEYS.saveAs]: () => savingAs.set(true),
      [KEYS.open]: () => choosingBuild.set(!choosingBuild()),
      [KEYS.next]: () => nextBuild(1),
      [KEYS.previous]: () => nextBuild(-1),
      [KEYS.list]: () => shortcutsShown.set(!shortcutsShown()),
      ...Object.fromEntries(
        Array.from({ length: 9 }, (_, i) => [
          pageKeys(i)!,
          () => {
            const key = pages()[i];
            if (key) show(key);
          },
        ]),
      ),
    }),
  );
}

function Line(props: { label: string; keys: string[] }) {
  return (
    <View class="min-h-7 flex-row items-center gap-3">
      <Text class="min-w-0 flex-1 truncate text-sm text-foreground">{props.label}</Text>
      <Each of={props.keys}>
        {(k) => (
          <View class="border border-trim bg-background px-1.5 py-0.5">
            <Text class="font-mono text-xs text-muted-foreground">{k()}</Text>
          </View>
        )}
      </Each>
    </View>
  );
}

/** The list of keys. */
export function Shortcuts() {
  const key = (k: string) => keymap.label(k);
  return (
    <Modal open={shortcutsShown()} onOpenChange={(open) => shortcutsShown.set(open)} title={w("title")} class="w-[460px]">
      <View class="gap-4">
        <View>
          <PartTitle title={w("build")} class="pb-1" />
          <Line label={t("save")} keys={[key(KEYS.save)]} />
          <Line label={t("saveAs")} keys={[key(KEYS.saveAs)]} />
          <Line label={t("undo")} keys={[key(KEYS.undo)]} />
          <Line label={t("redo")} keys={[key(KEYS.redo), key("mod+y")]} />
          <Line label={w("switchBuild")} keys={[key(KEYS.open)]} />
          <Line label={w("next")} keys={[key(KEYS.next)]} />
          <Line label={w("previous")} keys={[key(KEYS.previous)]} />
        </View>
        <View>
          <PartTitle title={w("go")} class="pb-1" />
          <Line label={`${w("pages")} (${t("overviewTab")}, ${tr("Tree")}, ${tr("Skills")}…)`} keys={[`${key("mod+1")} – 9`]} />
          <Line label={w("palette")} keys={PALETTE_KEYS.map(key)} />
          <Line label={w("english")} keys={[key(ENGLISH_KEYS)]} />
          <Line label={w("list")} keys={[key(KEYS.list)]} />
        </View>
      </View>
    </Modal>
  );
}
export const shortcutsTitle = () => w("title");
