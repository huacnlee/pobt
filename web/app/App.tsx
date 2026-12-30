// POBT on the web: the build editor (src/editor) on the official Path of Building running in this page, under a bar
// with the game, the language and the way to the desktop app, which has the rest (web/README.md).
import { mount, Text as Plain, View } from "nsh";
import { appGame, appSettings, chooseAppGame, saveSettings } from "../../src/app-settings";
import { BuildEditor, editorBack, editorBackLabel, showEditorView } from "../../src/editor/BuildEditor";
import { language, t, useLanguage } from "../../src/editor/i18n";
import { loadSamples, openSample } from "../../src/editor/SampleBuilds";
import { openBuild } from "../../src/editor/session";
import { linkedBuild, website } from "../../src/on-web";
import { IconButton, Segmented, Select, toast, Toaster } from "../../src/ui";
import { BrassButton, C, DISPLAY } from "../../src/ui/launcher";
import { keepOpenBuilds } from "./open";
import { Pob } from "pobt/native";

const WORDS: Record<string, { poe1: string; poe2: string; game: string; language: string; home: string }> = {
  en: { poe1: "Path of Exile", poe2: "Path of Exile 2", game: "Game", language: "Language", home: "POBT website" },
  "zh-rCN": { poe1: "流放之路", poe2: "流放之路 2", game: "游戏", language: "语言", home: "POBT 官网" },
  "zh-rTW": { poe1: "流亡黯道", poe2: "流亡黯道 2", game: "遊戲", language: "語言", home: "POBT 官網" },
  "ko-KR": { poe1: "패스 오브 엑자일", poe2: "패스 오브 엑자일 2", game: "게임", language: "언어", home: "POBT 웹사이트" },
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
      <View role="link" accessibilityLabel={w().home} onPress={() => Pob.openUrl(website(language()))} class="cursor-pointer rounded-(--radius) hover:opacity-80">
        <Plain style={{ fontFamily: DISPLAY, fontSize: 18, fontWeight: "700", letterSpacing: 3, color: C.goldHi }}>POBT</Plain>
      </View>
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
      <BrassButton label={t("desktopGet")} onPress={() => Pob.openUrl(`${website(language())}#download`)} testID="bar-desktop" />
    </View>
  );
}

function App() {
  void useLanguage(appSettings().language);
  let linked = linkedBuild();
  if (linked) chooseAppGame(linked.game);
  keepOpenBuilds((game) => {
    const l = linked;
    if (l?.game !== game) return null;
    linked = null;
    const open = async () => {
      const sample = l.sample ? (await loadSamples(game)).find((s) => s.id === l.sample) : undefined;
      if (sample) await openSample(sample);
      else if (l.code) await openBuild(l.code);
      showEditorView("build");
    };
    return () => open().catch((e) => void toast(String((e as Error).message ?? e), "error"));
  });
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
