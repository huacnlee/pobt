// The head of the Leveling tab: where the player is, over the painting the game loads the area with, and the short
// answer to "what now": what to do here, the boss they meet here and how it fights, where to go next.
import { computed, effect, Image, Text, untracked, View } from "nsh";
import { t } from "nsh/i18n";
import { Badge, Icon } from "../ui";
import { language } from "../editor/i18n";
import { actName, rewardKinds } from "./Areas";
import { labAreaName } from "./compass";
import { artOf, dropArt, wantArt } from "./campaign-art";
import type { ActPlan } from "./core/act-route";
import { type Campaign, type Lang, nameIn, placeOf } from "./core/campaign";
import type { Facts } from "./core/facts";
import { type GuideFile, textIn } from "./core/guide";
import type { Run } from "./core/progress";
import { xpRating } from "./core/xp";
import { hereOf } from "./Guide";
import { GuideText } from "./GuideText";
import { BossPanel, hasLast, Medallion, RewardLine } from "./pictures";
import type { Watched } from "./store";

const lang = (): Lang => (language() ?? "en") as Lang;

const Label = (props: { text: string }) => <Text class="text-sm font-semibold text-gold">{props.text}</Text>;

export function NowBar(props: { w: Watched; campaign: Campaign; run: Run | undefined; facts: Facts | undefined; file: GuideFile | undefined; plan: ActPlan | undefined; onArea: (id: string) => void }) {
  const at = () => props.w.progress.area;
  const id = () => at() && placeOf(props.campaign, at()!.id);
  const known = () => props.campaign.areas[at()?.id ?? ""];
  const visit = () => props.run?.visits[at()?.id ?? ""] ?? 0;
  const level = () => props.w.progress.level;
  const rating = () => (level() !== null && known() && !known()!.town ? xpRating(level()!, at()!.level) : null);
  const todo = computed(() => {
    const g = known() ? hereOf(props.w, props.campaign, props.file)?.guide : null;
    return textIn(g?.objective ?? g?.summary, lang());
  });
  const bosses = () => props.facts?.areas[id() ?? ""]?.bosses ?? [];
  const next = () => props.plan?.next;
  const nextGifts = () => (props.plan?.lasting ?? []).filter((l) => l.area === next() && rewardKinds().has(l.reward.kind));
  const painting = () => (props.campaign.game === "poe2" && known()?.art ? `painting/${known()!.art}` : undefined);
  effect(() => {
    const art = painting();
    if (art) untracked(() => wantArt([art]));
  });
  return (
    <View class="overflow-hidden rounded-(--radius) border border-trim bg-game-tip" testID="leveling-now">
      <If when={artOf(painting())} else={<View class="absolute inset-0 bg-linear-to-r from-banner/50 to-game-tip" />}>
        {(src) => (
          <View class="absolute inset-0" testID="act-painting">
            <Image src={src()} class="absolute inset-0" style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: "50% 40%" }} onError={() => dropArt(src())} />
            <View class="absolute inset-0" style={{ backgroundImage: "linear-gradient(90deg, rgba(5,4,4,0.8), rgba(5,4,4,0.35) 45%, rgba(5,4,4,0.4))" }} />
          </View>
        )}
      </If>
      <View class="flex-row flex-wrap items-start gap-5 p-5">
        <View class="min-w-80 flex-[3] gap-3">
          <View class="flex-row items-center gap-4">
            <If when={known()} else={<Icon name="map-pin" size="xl" tone="primary" />}>
              <Medallion campaign={props.campaign} facts={props.facts} id={id()!} visited size={72} />
            </If>
            <View class="flex-1 gap-1">
              <Label text={t("leveling.here")} />
              <Text class="font-display text-3xl text-banner-foreground" testID="leveling-area">
                {known() ? nameIn(known()!.name, lang()) : at() ? (labAreaName(at()!.id, lang()) ?? t("leveling.unknownArea")) : t("leveling.noArea")}
              </Text>
              <View class="flex-row flex-wrap items-center gap-1.5">
                <If when={known()?.gone ? undefined : known()}>{(a) => <Badge label={actName(a().act)} tone="primary" />}</If>
                <If when={at()}>{(a) => <Badge label={t("leveling.areaLevel", { level: a().level })} tone={rating() === "high" ? "warning" : "neutral"} />}</If>
                <If when={visit() > 1}>
                  <Badge label={t("leveling.visitN", { n: visit() })} tone="warning" />
                </If>
                <If when={known()?.town}>
                  <Badge label={t("leveling.town")} icon="flag" />
                </If>
                <If when={known()?.wp}>
                  <Badge label={t("leveling.waypoint")} icon="route" />
                </If>
              </View>
            </View>
          </View>
          <If when={rating()}>
            {(r) => (
              <Text class={`text-sm ${r() === "high" ? "text-warning" : "text-banner-foreground"}`} testID="leveling-level">
                {r() === "high" ? t("leveling.tooHigh", { level: level()! }) : r() === "low" ? t("leveling.tooLow", { level: level()! }) : t("leveling.levelRight", { level: level()! })}
              </Text>
            )}
          </If>
          <If when={todo()}>
            {(text) => (
              <View class="gap-1.5 rounded-sm border border-trim/60 bg-game-tip/80 p-3" testID="leveling-todo">
                <Label text={t("leveling.todo")} />
                <GuideText text={text()} campaign={props.campaign} facts={props.facts} picture={32} />
              </View>
            )}
          </If>
        </View>
        <If when={bosses().length}>
          <View class="min-w-72 flex-[2] gap-3 rounded-sm border border-trim/60 bg-game-tip/80 p-3">
            <Label text={t("leveling.bossHere")} />
            <Each of={bosses()}>
              {(b) => <BossPanel game={props.campaign.game} name={b()} last={hasLast(props.facts, id()!) && b() === bosses().at(-1)} size={bosses().length > 1 ? 56 : 88} />}
            </Each>
          </View>
        </If>
        <If when={next()}>
          {(to) => (
            <View
              role="button"
              accessibilityLabel={`${t("leveling.next")}: ${nameIn(props.campaign.areas[to()].name, lang())}`}
              onPress={() => props.onArea(to())}
              testID="act-next"
              class="group min-w-64 flex-[2] cursor-pointer gap-3 rounded-sm border-2 border-trim-hi bg-banner/85 p-3 transition-colors duration-120 hover:border-gold hover:bg-banner-hi/85 focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
            >
              <Label text={t("leveling.next")} />
              <View class="flex-row items-center gap-3">
                <Medallion campaign={props.campaign} facts={props.facts} id={to()} size={64} />
                <View class="flex-1 gap-0.5">
                  <Text class="font-display text-xl text-banner-foreground">{nameIn(props.campaign.areas[to()].name, lang())}</Text>
                  <Text class="text-sm text-banner-foreground/85">{props.campaign.areas[to()].town ? t("leveling.town") : t("leveling.areaLevel", { level: props.campaign.areas[to()].level })}</Text>
                  <If when={props.facts?.areas[to()]?.bosses?.at(-1)}>{(b) => <Text class="text-sm text-banner-foreground/85">{`${t("leveling.marks.boss")}: ${nameIn(b(), lang())}`}</Text>}</If>
                </View>
                <Icon name="chevron-right" size="lg" tone="banner" />
              </View>
              <Each of={nextGifts()}>{(l) => <RewardLine game={props.campaign.game} reward={l().reward} class="font-semibold text-gold" />}</Each>
            </View>
          )}
        </If>
      </View>
    </View>
  );
}
