// The Leveling tab alone, for leveling.test.tsx: in the system's language (POBT's dictionary of it, for a Chinese or
// Korean one), following the logs the test gives (`Pob.levelingFind` stood in for), with no Path of Building behind it.
// A test's web view shows no page: what poelab's page would post (`COMPASS_SCRIPT`), the test keeps in Storage
// ("test.poelabMessage"), and a button here hands it to what the web view's `onMessage` calls.
import { locale, mount, Storage, View } from "nsh";
import { Button, Toaster } from "../ui";
import { onPoelabMessage } from "./Lab";
import { useLanguage } from "../editor/i18n";
import { LevelingView } from "./LevelingView";

const TRS: Record<string, string> = { "zh-CN": "zh-rCN", "zh-TW": "zh-rTW", ko: "ko-KR" };
const system = Object.keys(TRS).find((l) => locale().startsWith(l));
if (system) void useLanguage(TRS[system]);

mount(() => (
  <View class="flex-1 bg-background">
    <LevelingView />
    <Button label="poelab's page posts" testID="poelab-posts" onPress={() => void Storage.getItem("test.poelabMessage").then((m) => m && onPoelabMessage(m))} />
    <Toaster />
  </View>
));
