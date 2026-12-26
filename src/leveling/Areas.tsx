// What is in an area (data/facts-<game>.json): its bosses, its quests with what they give, where it leads, what to do
// there later, and the player's own note: an area's page, opened from the act's map (ActMap.tsx).
import { computed, Text, View } from "nsh";
import { t } from "nsh/i18n";
import { Badge, type IconName, TextArea } from "../ui";
import { language } from "../editor/i18n";
import { tx } from "../market/data/i18n";
import { type Campaign, type Lang, nameIn } from "./core/campaign";
import { type AreaMark, areaLinks, type Facts, missedBefore, questsIn, questsOfAct, type Reward, rewardsIn } from "./core/facts";
import { type GuideFile, laterGuides, textIn } from "./core/guide";
import { GuideText } from "./GuideText";
import { noteOn, presetUsed, setNote } from "./presets";
import { levelingSettings } from "./settings";

const lang = (): Lang => (language() ?? "en") as Lang;

/** An act's name: "Act 3". */
export const actName = (act: string) => t("leveling.act", { act });

/** POBT's icon of each mark. */
export const MARK_ICON: Record<AreaMark, IconName> = {
  boss: "skull",
  treasure: "diamond",
  passive: "star",
  gem: "gem",
  bonus: "sparkles",
  trial: "crown",
  unlock: "lock",
  item: "shield",
  currency: "scale",
  gold: "wallet",
  recipe: "hammer",
};
export const markName = (m: AreaMark) => tx(`leveling.marks.${m}`);

/** The kinds of reward the player asks for. */
export const rewardKinds = () => new Set<string>(levelingSettings().rewards);

/** An area's name, a way to its page. */
export function AreaLink(props: { campaign: Campaign; id: string; onArea: (id: string) => void }) {
  return (
    <View role="link" onPress={() => props.onArea(props.id)} accessibilityLabel={nameIn(props.campaign.areas[props.id].name, lang())} class="cursor-pointer rounded-sm hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring">
      <Text class="text-sm text-primary underline">{nameIn(props.campaign.areas[props.id].name, lang())}</Text>
    </View>
  );
}

/** What something gives, each a tag, of the kinds the player asks for. */
export function RewardTags(props: { rewards: Reward[] }) {
  return (
    <Each of={props.rewards.filter((r) => rewardKinds().has(r.kind))}>
      {(r) => <Badge label={nameIn(r().text, lang())} icon={MARK_ICON[r().kind]} tone="up" />}
    </Each>
  );
}

/** The areas before `id` the player has not been to, each a way to it. */
export function NotBeen(props: { campaign: Campaign; facts: Facts; id: string; visited: ReadonlySet<string>; onArea: (id: string) => void }) {
  const missed = () => missedBefore(props.campaign, props.facts, props.campaign.acts.find((a) => a.areas.includes(props.id))?.areas ?? [], props.id, new Set([...props.visited, props.id]));
  return (
    <If when={missed().length}>
      <View class="flex-row flex-wrap items-center gap-x-3 gap-y-1 rounded-sm bg-warning/15 px-2 py-1.5" testID="leveling-missed">
        <Text class="text-sm text-warning">{t("leveling.notBeen")}</Text>
        <Each of={missed()} key={(id) => id}>
          {(id) => <AreaLink campaign={props.campaign} id={id()} onArea={props.onArea} />}
        </Each>
      </View>
    </If>
  );
}

const Heading = (props: { text: string }) => <Text class="text-xs font-semibold text-primary">{props.text}</Text>;

/** What the guide says to do in an area later, each part headed by what comes before it. */
export function LaterSteps(props: { campaign: Campaign; file: GuideFile; id: string; now: string; onArea: (id: string) => void }) {
  const act = () => props.campaign.areas[props.id]?.act;
  const links = computed(() => areaLinks(props.campaign, act()));
  const list = () => laterGuides(props.file, props.id, act(), act() ? presetUsed(props.campaign.game).routes[act()!] : undefined).filter((l) => textIn(l.text, lang()) !== props.now);
  return (
    <Each of={list()}>
      {(l) => (
        <View class="gap-1" testID="leveling-later">
          <View class="flex-row flex-wrap items-center gap-2 border-t border-border pt-2">
            <Text class="text-xs font-semibold text-muted-foreground">
              {l().visit ? t("leveling.laterVisit", { n: l().visit! }) : l().areas.length ? t("leveling.laterArea") : t("leveling.laterSpeaker", { name: l().speakers.map((s) => s[lang()] ?? s.en ?? "").join(", ") })}
            </Text>
            <Each of={l().areas} key={(id) => id}>
              {(id) => <AreaLink campaign={props.campaign} id={id()} onArea={props.onArea} />}
            </Each>
          </View>
          <GuideText text={textIn(l().text, lang())} link={links()} onArea={props.onArea} />
        </View>
      )}
    </Each>
  );
}

/** What is in an area: its quests (a town: its act's) and what they give, its bosses, points and recipes, where it
 * leads. */
export function AreaFactsList(props: { campaign: Campaign; facts: Facts; id: string; onArea: (id: string) => void }) {
  const f = () => props.facts.areas[props.id];
  const area = () => props.campaign.areas[props.id];
  const quests = () => (area().town ? questsOfAct(props.facts, area().act) : questsIn(props.facts, props.id).map((q) => ({ ...q, areas: [] as string[] })));
  // a boss is said once, by its name; a point that gives something always shows
  const points = () => {
    const seen = new Set(f()?.bosses?.map((b) => b.en));
    return (f()?.points ?? []).filter((p) => p.gives.length || (!seen.has(p.name.en) && seen.add(p.name.en)));
  };
  return (
    <View class="gap-3">
      <If when={quests().length}>
        <View class="gap-1.5" testID="leveling-quests">
          <Heading text={area().town ? t("leveling.actQuests") : t("leveling.quests")} />
          <Each of={quests()} key={(q) => q.key}>
            {(q) => (
              <View class="flex-row flex-wrap items-center gap-x-2 gap-y-1">
                <Text class="text-sm text-foreground">{nameIn(q().name, lang())}</Text>
                <Each of={q().areas} key={(id) => id}>
                  {(id) => <AreaLink campaign={props.campaign} id={id()} onArea={props.onArea} />}
                </Each>
                <If when={q().optional}>
                  <Badge label={t("leveling.optional")} />
                </If>
                <RewardTags rewards={q().rewards ?? []} />
              </View>
            )}
          </Each>
        </View>
      </If>
      <If when={f()?.bosses?.length}>
        <View class="gap-1">
          <Heading text={t("leveling.bosses")} />
          <Text class="text-sm text-foreground">{f()!.bosses!.map((b) => nameIn(b, lang())).join(" · ")}</Text>
        </View>
      </If>
      <If when={points().length}>
        <View class="gap-1.5">
          <Heading text={t("leveling.points")} />
          <View class="flex-row flex-wrap items-center gap-x-4 gap-y-1">
            <Each of={points()}>
              {(p) => (
                <View class="flex-row flex-wrap items-center gap-2">
                  <Text class="text-sm text-foreground">{nameIn(p().name, lang())}</Text>
                  <RewardTags rewards={p().gives} />
                </View>
              )}
            </Each>
          </View>
        </View>
      </If>
      <If when={f()?.recipes?.length && rewardKinds().has("recipe")}>
        <View class="gap-1.5">
          <Heading text={t("leveling.recipe")} />
          <View class="flex-row flex-wrap gap-2">
            <RewardTags rewards={rewardsIn(props.facts, props.id, new Set(["recipe"]))} />
          </View>
        </View>
      </If>
      <If when={f()?.to.length}>
        <View class="gap-1">
          <Heading text={t("leveling.leadsTo")} />
          <View class="flex-row flex-wrap gap-x-4 gap-y-1">
            <Each of={f()!.to} key={(id) => id}>
              {(id) => <AreaLink campaign={props.campaign} id={id()} onArea={props.onArea} />}
            </Each>
          </View>
        </View>
      </If>
    </View>
  );
}

/** The player's own note on an area, kept as it is typed. */
export function AreaNote(props: { campaign: Campaign; id: string }) {
  return (
    <View class="gap-1" testID="leveling-note">
      <Heading text={t("leveling.note")} />
      <TextArea value={noteOn(props.campaign.game, props.id)} onChange={(v) => setNote(props.campaign.game, props.id, v)} placeholder={t("leveling.noteHint")} accessibilityLabel={t("leveling.note")} class="min-h-14" />
    </View>
  );
}
