// POBT on the web: the build editor (src/editor) on the official Path of Building running in this page, under a bar
// with the game, the language and the way to the desktop app, which has the rest (web/README.md).
import { effect, mount, Text as Plain, View } from "nsh";
import { appGame, appSettings, chooseAppGame, saveSettings } from "../../src/app-settings";
import { BuildEditor, editorBack, editorBackLabel, showEditorView } from "../../src/editor/BuildEditor";
import { language, useLanguage } from "../../src/editor/i18n";
import { openBuild, service } from "../../src/editor/session";
import { linkedBuild } from "../../src/on-web";
import { Button, IconButton, later, Segmented, Select, toast, Toaster } from "../../src/ui";
import { C, DISPLAY } from "../../src/ui/launcher";
import { Pob } from "pobt/native";

const SITE = "https://huacnlee.github.io/pobt/";

const WORDS: Record<string, { poe1: string; poe2: string; game: string; language: string; desktop: string; back: string }> = {
  en: { poe1: "Path of Exile", poe2: "Path of Exile 2", game: "Game", language: "Language", desktop: "Get the desktop app", back: "Back" },
  "zh-rCN": { poe1: "流放之路", poe2: "流放之路 2", game: "游戏", language: "语言", desktop: "下载桌面版", back: "返回" },
  "zh-rTW": { poe1: "流亡黯道", poe2: "流亡黯道 2", game: "遊戲", language: "語言", desktop: "下載桌面版", back: "返回" },
  "ko-KR": { poe1: "패스 오브 엑자일", poe2: "패스 오브 엑자일 2", game: "게임", language: "언어", desktop: "데스크톱 앱 받기", back: "뒤로" },
};
const LANGUAGES = [
  { value: "", title: "English" },
  { value: "zh-rCN", title: "简体中文" },
  { value: "zh-rTW", title: "繁體中文" },
  { value: "ko-KR", title: "한국어" },
];

function choose(lang: string) {
  saveSettings({ language: lang || null });
  void useLanguage(lang || null);
}

function Bar() {
  const w = () => WORDS[language() ?? "en"] ?? WORDS.en!;
  return (
    <View class="h-11 flex-row items-center gap-3 border-b border-border bg-card px-3">
      <If when={editorBackLabel()}>
        {(label) => <IconButton icon="chevron-left" label={label()} onPress={() => void editorBack()} />}
      </If>
      <Plain style={{ fontFamily: DISPLAY, fontSize: 18, fontWeight: "700", letterSpacing: 3, color: C.goldHi }}>POBT</Plain>
      <Segmented
        label={w().game}
        items={[
          { value: "poe1", label: w().poe1 },
          { value: "poe2", label: w().poe2 },
        ]}
        value={appGame()}
        onChange={(g) => chooseAppGame(g as "poe1" | "poe2")}
      />
      <View class="flex-1" />
      <Select label={w().language} options={LANGUAGES} value={language() ?? ""} onChange={choose} class="w-32" />
      <Button size="sm" label={w().desktop} onPress={() => Pob.openUrl(SITE)} />
    </View>
  );
}

function App() {
  void useLanguage(appSettings().language);
  const linked = linkedBuild();
  if (linked) {
    chooseAppGame(linked.game);
    let opened = false;
    effect(() => {
      if (opened || service.state() !== "ready" || service.game() !== linked.game) return;
      opened = true;
      later(() => void openBuild(linked.code).then(() => showEditorView("build"), (e) => toast(String((e as Error).message ?? e), "error")));
    });
  }
  return (
    <View class="flex-1 bg-background">
      <Bar />
      <View class="flex-1">
        <Each of={[appGame()]}>{(game) => <BuildEditor game={game()} onBack={() => {}} />}</Each>
      </View>
      <Toaster />
    </View>
  );
}

mount(App);
