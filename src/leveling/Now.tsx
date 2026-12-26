// The head of the Leveling tab, over the painting the game loads the area with: where the player is, what to do here, and
// where to go next. All else only when it is of use: a boss's fight in the area it is met in, a level too high or too
// low, a reward that stays with the character passed by.
import { computed, effect, Image, Text, untracked, View } from "nsh";
import { t } from "nsh/i18n";
import { HoverCard, Icon } from "../ui";
import { language } from "../editor/i18n";
import { actName, rewardKinds } from "./Areas";
import { labAreaName } from "./compass";
import { artOf, dropArt, wantArt } from "./campaign-art";
import type { ActPlan } from "./core/act-route";
import { type Campaign, type Lang, nameIn, placeOf } from "./core/campaign";
import { areaLinks, type Facts } from "./core/facts";
import { type GuideFile, textIn } from "./core/guide";
import { stepsOf } from "./core/steps";
import type { Run } from "./core/progress";
import { xpRating } from "./core/xp";
import { hereOf } from "./Guide";
import { GuideText } from "./GuideText";
import { BossPanel, hasLast, Medallion, RewardLine } from "./pictures";
import type { Watched } from "./store";

const lang = (): Lang => (language() ?? "en") as Lang;

const Label = (props: { text: string }) => <Text class="text-sm text-banner-foreground/70">{props.text}</Text>;

/** How to get to the plan's next area: from the town, or back in another area first; none where it is walked to. */
export function wayTo(campaign: Campaign, plan: ActPlan | undefined, here: string | null | undefined): string | undefined {
  const from = plan?.next && plan.from;
  if (!from || from === here || campaign.areas[plan.next!].town) return undefined;
  return campaign.areas[from].town ? t("leveling.fromTown") : t("leveling.goBack", { name: nameIn(campaign.areas[from].name, lang()) });
}

export function NowBar(props: { w: Watched; campaign: Campaign; run: Run | undefined; facts: Facts | undefined; file: GuideFile | undefined; plan: ActPlan | undefined; onArea: (id: string) => void }) {
  const at = () => props.w.progress.area;
  const id = () => at() && placeOf(props.campaign, at()!.id);
  const known = () => props.campaign.areas[at()?.id ?? ""];
  const level = () => props.w.progress.level;
  const rating = () => (level() !== null && known() && !known()!.town ? xpRating(level()!, at()!.level) : null);
  // how to get there, unless it is walked to from where they are
  const way = () => wayTo(props.campaign, props.plan, id());
  const links = computed(() => areaLinks(props.campaign, known()?.act));
  // where to go is what the next box says: here only what is to be done
  const said = computed(() => new Set([props.plan?.next, way() ? props.plan?.from : undefined].filter((x) => x !== undefined)));
  const todo = computed(() => {
    const g = known() ? hereOf(props.w, props.campaign, props.file)?.guide : null;
    const text = textIn(g?.objective ?? g?.summary, lang());
    return text && stepsOf(links()(text), said()).length ? text : "";
  });
  const bosses = () => props.facts?.areas[id() ?? ""]?.bosses ?? [];
  const next = () => props.plan?.next;
  const missed = () => (props.plan?.lasting ?? []).filter((l) => props.plan!.missed.has(l.area) && rewardKinds().has(l.reward.kind));
  const painting = () => (props.campaign.game === "poe2" && known()?.art ? `painting/${known()!.art}` : undefined);
  effect(() => {
    const art = painting();
    if (art) untracked(() => wantArt([art]));
  });
  const line = () => [known() && !known()!.gone && actName(known()!.act), known()?.town ? t("leveling.town") : at() && t("leveling.areaLevel", { level: at()!.level })].filter(Boolean).join(" · ");
  return (
    <View class="overflow-hidden rounded-(--radius) border border-trim bg-game-tip" testID="leveling-now">
      <If when={artOf(painting())} else={<View class="absolute inset-0 bg-linear-to-r from-banner/50 to-game-tip" />}>
        {(src) => (
          <View class="absolute inset-0" testID="act-painting">
            <Image src={src()} class="absolute inset-0" style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: "50% 40%" }} onError={() => dropArt(src())} />
            <View class="absolute inset-0" style={{ backgroundImage: "linear-gradient(90deg, rgba(5,4,4,0.88), rgba(5,4,4,0.62) 45%, rgba(5,4,4,0.5))" }} />
          </View>
        )}
      </If>
      <View class="gap-4 p-5">
        <View class="flex-row flex-wrap items-center gap-x-8 gap-y-5">
          <View class="min-w-96 flex-[3] gap-4">
            <View class="flex-row items-center gap-4">
              <If when={known()} else={<Icon name="map-pin" size="xl" tone="primary" />}>
                <Medallion campaign={props.campaign} facts={props.facts} id={id()!} visited size={72} />
              </If>
              <View class="flex-1 gap-0.5">
                <Label text={t("leveling.here")} />
                <Text class="font-display text-3xl text-banner-foreground" testID="leveling-area">
                  {known() ? nameIn(known()!.name, lang()) : at() ? (labAreaName(at()!.id, lang()) ?? t("leveling.unknownArea")) : t("leveling.noArea")}
                </Text>
                <Label text={line()} />
              </View>
            </View>
            <If when={todo()}>
              {(text) => (
                <View testID="leveling-todo">
                  <GuideText text={text()} link={links()} steps={said()} campaign={props.campaign} facts={props.facts} picture={28} faces={false} size="text-base" />
                </View>
              )}
            </If>
            <If when={rating() === "high" || rating() === "low"}>
              <Text class={`text-sm ${rating() === "high" ? "text-warning" : "text-banner-foreground"}`} testID="leveling-level">
                {t(rating() === "high" ? "leveling.tooHigh" : "leveling.tooLow", { level: level()! })}
              </Text>
            </If>
          </View>
          <If when={bosses().length}>
            <View class="min-w-60 flex-[2] gap-3">
              <Each of={bosses()}>
                {(b) => {
                  const last = () => hasLast(props.facts, id()!) && b() === bosses().at(-1);
                  return (
                    <HoverCard content={() => <BossPanel game={props.campaign.game} name={b()} last={last()} size={72} />}>
                      <BossPanel game={props.campaign.game} name={b()} brief size={bosses().length > 1 ? 44 : 72} />
                    </HoverCard>
                  );
                }}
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
                class="group min-w-72 flex-[2] cursor-pointer flex-row items-center gap-3 rounded-sm border-2 border-trim-hi bg-banner/85 p-3 transition-colors duration-120 hover:border-gold hover:bg-banner-hi/85 focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
              >
                <Medallion campaign={props.campaign} facts={props.facts} id={to()} size={64} />
                <View class="flex-1 gap-0.5">
                  <Label text={t("leveling.next")} />
                  <Text class="font-display text-xl text-banner-foreground">{nameIn(props.campaign.areas[to()].name, lang())}</Text>
                  <If when={way()}>{(how) => <Label text={how()} />}</If>
                  {/* why go, where the way itself does not lead */}
                  <Each of={(props.plan?.lasting ?? []).filter((l) => l.area === to() && props.plan!.route?.some((s) => s.id === to() && s.gift) && rewardKinds().has(l.reward.kind))}>
                    {(l) => <RewardLine game={props.campaign.game} reward={l().reward} size={24} plain class="text-banner-foreground" />}
                  </Each>
                </View>
                <Icon name="chevron-right" size="lg" tone="banner" />
              </View>
            )}
          </If>
        </View>
        <If when={missed().length}>
          <View class="flex-row flex-wrap items-center gap-x-5 gap-y-2 border-t border-warning/50 pt-3" testID="leveling-missed-gifts">
            <Text class="text-sm font-semibold text-warning">{t("leveling.missed")}</Text>
            <Each of={missed()}>
              {(l) => {
                const where = () => nameIn(props.campaign.areas[l().area].name, lang());
                return (
                  <View
                    role="button"
                    accessibilityLabel={`${nameIn(l().reward.text, lang())}, ${where()}`}
                    onPress={() => props.onArea(l().area)}
                    class="cursor-pointer flex-row items-center gap-2 rounded-sm px-1 hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <RewardLine game={props.campaign.game} reward={l().reward} plain />
                    <Label text={where()} />
                  </View>
                );
              }}
            </Each>
          </View>
        </If>
      </View>
    </View>
  );
}
