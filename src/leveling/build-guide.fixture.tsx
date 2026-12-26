// The build guides, which the app does not show yet (they are read on the website), for build-guide.test.tsx and
// watch.test.tsx: the guide's page, or what it says beside the campaign with the Leveling tab under it, followed by the
// checks of the character.
import { locale, mount, Scroll, View } from "nsh";
import { appGame } from "../app-settings";
import { useLanguage } from "../editor/i18n";
import { Toaster } from "../ui";
import { BuildGuide, BuildNow } from "./BuildGuide";
import { keep, kept, loadBuilds, loadChosen } from "./build-choice";
import { joinGuides } from "./guide-source";
import { LevelingView } from "./LevelingView";
import { campaigns, startLeveling, watched } from "./store";

if (locale().startsWith("zh-CN")) void useLanguage("zh-rCN");
void startLeveling();
void loadBuilds();
void loadChosen();
joinGuides();
const campaign = () => campaigns()?.[appGame()];
const back = () => keep({ view: "campaign" });

mount(() => (
  <View class="flex-1 bg-background">
    <If when={campaign()}>
      {(c) => (
        <If when={kept().view === "campaign"} else={<Scroll class="flex-1"><BuildGuide w={watched()[0]} campaign={c()} onArea={watched()[0] ? back : undefined} /></Scroll>}>
          <If when={watched()[0]}>{(w) => <BuildNow w={w()} campaign={c()} area={w().progress.area?.id} onArea={back} />}</If>
          <LevelingView />
        </If>
      )}
    </If>
    <Toaster />
  </View>
));
