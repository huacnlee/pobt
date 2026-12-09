// The Leveling tab alone, for leveling.test.tsx: in the system's language (POBT's dictionary of it, for a Chinese or
// Korean one), following the logs the test gives (`Pob.levelingFind` stood in for), with no Path of Building behind it.
import { locale, mount, View } from "nsh";
import { Toaster } from "../ui";
import { useLanguage } from "../editor/i18n";
import { LevelingView } from "./LevelingView";

const TRS: Record<string, string> = { "zh-CN": "zh-rCN", "zh-TW": "zh-rTW", ko: "ko-KR" };
const system = Object.keys(TRS).find((l) => locale().startsWith(l));
if (system) void useLanguage(TRS[system]);

mount(() => (
  <View class="flex-1 bg-background">
    <LevelingView />
    <Toaster />
  </View>
));
