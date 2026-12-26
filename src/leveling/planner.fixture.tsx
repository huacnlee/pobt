// The button that puts a guide in the game alone, for planner.test.tsx: a guide of each game, no file written
// (`Pob.plannerPut` stood in for).
import { computed, locale, mount, signal, View } from "nsh";
import { useLanguage } from "../editor/i18n";
import { Button } from "../ui";
import { builds, loadBuilds, refs } from "./build-choice";
import type { Context } from "./build-parts";
import type { Variant } from "./core/builds";
import type { Campaign } from "./core/campaign";
import { PlannerButton } from "./PlannerButton";
import poe1Url from "./data/poe1.json?url";
import poe2Url from "./data/poe2.json?url";

// the names are there before the buttons
const named = signal(false);
void Promise.resolve(locale().startsWith("zh") ? useLanguage("zh-rCN") : undefined).then(() => named.set(true));
const campaigns = signal<{ poe1: Campaign; poe2: Campaign } | null>(null);
void Promise.all([poe1Url, poe2Url].map((u) => fetch(u).then((r) => r.json()))).then(([poe1, poe2]) => campaigns.set({ poe1, poe2 }));
void loadBuilds();
const variant = signal<Variant>("start");
const contexts = computed(() =>
  named() && builds() && refs() && campaigns() ? ["poe1-deadeye-one-arrow-three-links", "poe2-mercenary-permafrost"].map((id): Context => {
    const build = builds()!.find((b) => b.id === id)!;
    return { build, data: refs()![build.game], campaign: campaigns()![build.game], variant: variant() };
  }) : [],
);

mount(() => (
  <View class="flex-1 gap-4 bg-background p-4">
    <Button label="rich" testID="rich" onPress={() => variant.set("rich")} />
    <Each of={contexts()} key={(c) => c.build.id}>{(c) => <PlannerButton c={c()} />}</Each>
  </View>
));
