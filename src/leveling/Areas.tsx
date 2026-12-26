// What is in an area (data/facts-<game>.json): its bosses, its quests with what they give, where it leads, what to do
// there later, and the player's own note: an area's page, opened from the act's map (ActMap.tsx).
import { computed, Text, View } from "nsh";
import { t } from "nsh/i18n";
import { Badge, TextArea } from "../ui";
import { language } from "../editor/i18n";
import { type Campaign, type Lang, nameIn } from "./core/campaign";
import { areaLinks, type Facts, missedBefore, questsIn, questsOfAct, type Reward, rewardsIn } from "./core/facts";
import { type GuideFile, laterGuides, textIn, withoutFights } from "./core/guide";
import { GuideText } from "./GuideText";
import { BossPanel, hasLast, Medallion, PointPicture, RewardLine } from "./pictures";
import { noteOn, presetUsed, setNote } from "./presets";
import { levelingSettings } from "./settings";

const lang = (): Lang => (language() ?? "en") as Lang;

/** An act's name: "Act 3". */
export const actName = (act: string) => t("leveling.act", { act });

/** The kinds of reward the player asks for. */
export const rewardKinds = () => new Set<string>(levelingSettings().rewards);

/** An area's name, a way to its page. */
export function AreaLink(props: { campaign: Campaign; id: string; onArea: (id: string) => void }) {
  return (
    <View role="link" onPress={() => props.onArea(props.id)} accessibilityLabel={nameIn(props.campaign.areas[props.id].name, lang())} class="cursor-pointer rounded-sm hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring">
      <Text class="text-sm text-foreground underline">{nameIn(props.campaign.areas[props.id].name, lang())}</Text>
    </View>
  );
}

/** What something gives, each with its picture, of the kinds the player asks for. */
export function RewardTags(props: { game: Campaign["game"]; rewards: Reward[]; size?: number }) {
  return <Each of={props.rewards.filter((r) => rewardKinds().has(r.kind))}>{(r) => <RewardLine game={props.game} reward={r()} size={props.size} />}</Each>;
}

/** An area as a way to go: its medallion, its name. */
export function AreaWay(props: { campaign: Campaign; facts: Facts; id: string; onArea: (id: string) => void }) {
  const name = () => nameIn(props.campaign.areas[props.id].name, lang());
  return (
    <View role="link" onPress={() => props.onArea(props.id)} accessibilityLabel={name()} class="cursor-pointer flex-row items-center gap-2 rounded-sm border border-border bg-muted py-1 pl-1 pr-3 hover:border-trim-hi focus-visible:ring-2 focus-visible:ring-ring">
      <Medallion campaign={props.campaign} facts={props.facts} id={props.id} size={32} />
      <Text class="text-sm text-foreground">{name()}</Text>
    </View>
  );
}

/** The areas before `id` the player has not been to, each a way to it. */
export function NotBeen(props: { campaign: Campaign; facts: Facts; id: string; visited: ReadonlySet<string>; onArea: (id: string) => void }) {
  const missed = () => missedBefore(props.campaign, props.facts, props.campaign.acts.find((a) => a.areas.includes(props.id))?.areas ?? [], props.id, new Set([...props.visited, props.id]));
  return (
    <If when={missed().length}>
      <View class="flex-row flex-wrap items-center gap-x-3 gap-y-1 px-1" testID="leveling-missed">
        <Text class="text-sm text-muted-foreground">{t("leveling.notBeen")}</Text>
        <Each of={missed()} key={(id) => id}>
          {(id) => <AreaLink campaign={props.campaign} id={id()} onArea={props.onArea} />}
        </Each>
      </View>
    </If>
  );
}

export const Heading = (props: { text: string }) => <Text class="text-sm font-semibold text-foreground">{props.text}</Text>;

/** What the guide says to do in an area later, each part headed by what comes before it. */
export function LaterSteps(props: { campaign: Campaign; facts: Facts | undefined; file: GuideFile; id: string; now: string; onArea: (id: string) => void }) {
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
          <GuideText text={withoutFights(textIn(l().text, lang()))} link={links()} onArea={props.onArea} campaign={props.campaign} facts={props.facts} />
        </View>
      )}
    </Each>
  );
}

/** What is in an area: its quests (a town: its act's) and what they give, its bosses, points and recipes, where it
 * leads. `met`: its bosses are shown beside it already. */
export function AreaFactsList(props: { campaign: Campaign; facts: Facts; id: string; met?: boolean; onArea: (id: string) => void }) {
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
              <View class="flex-row flex-wrap items-center gap-x-3 gap-y-1">
                <Text class="text-sm text-foreground">{nameIn(q().name, lang())}</Text>
                <Each of={q().areas} key={(id) => id}>
                  {(id) => <AreaLink campaign={props.campaign} id={id()} onArea={props.onArea} />}
                </Each>
                <If when={q().optional}>
                  <Badge label={t("leveling.optional")} />
                </If>
                <RewardTags game={props.campaign.game} rewards={q().rewards ?? []} />
              </View>
            )}
          </Each>
        </View>
      </If>
      <If when={!props.met && f()?.bosses?.length}>
        <View class="gap-2">
          <Heading text={t("leveling.bosses")} />
          <Each of={f()!.bosses!}>
            {(b) => <BossPanel game={props.campaign.game} name={b()} last={hasLast(props.facts, props.id) && b() === f()!.bosses!.at(-1)} size={64} />}
          </Each>
        </View>
      </If>
      <If when={points().length}>
        <View class="gap-1.5">
          <Heading text={t("leveling.points")} />
          <View class="flex-row flex-wrap items-center gap-x-4 gap-y-1">
            <Each of={points()}>
              {(p) => (
                <View class="flex-row flex-wrap items-center gap-2">
                  {/* a boss shown already: only what it gives */}
                  <If when={!props.met || !f()?.bosses?.some((b) => b.en === p().name.en)}>
                    <PointPicture act={area().act} point={p()} size={32} />
                    <Text class="text-sm text-foreground">{nameIn(p().name, lang())}</Text>
                  </If>
                  <RewardTags game={props.campaign.game} rewards={p().gives} />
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
            <RewardTags game={props.campaign.game} rewards={rewardsIn(props.facts, props.id, new Set(["recipe"]))} />
          </View>
        </View>
      </If>
      <If when={f()?.to.length}>
        <View class="gap-1.5">
          <Heading text={t("leveling.leadsTo")} />
          <View class="flex-row flex-wrap gap-2">
            <Each of={f()!.to} key={(id) => id}>
              {(id) => <AreaWay campaign={props.campaign} facts={props.facts} id={id()} onArea={props.onArea} />}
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
