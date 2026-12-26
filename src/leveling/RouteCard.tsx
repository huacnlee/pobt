// The act's areas and what they give, for who asks: closed under one line below the map. Each area in the order it is
// met, with its boss, its rewards that stay with the character, its level, and how it stands; one pressed shows its page.
import { Text, View } from "nsh";
import { t } from "nsh/i18n";
import { Checkbox, Icon, IconButton, Popover, Row } from "../ui";
import { language } from "../editor/i18n";
import { standing, standingName } from "./ActMap";
import { rewardKinds } from "./Areas";
import type { ActPlan } from "./core/act-route";
import { type Campaign, type Lang, nameIn } from "./core/campaign";
import { type Facts, REWARDS, type RewardKind } from "./core/facts";
import { Fold } from "./Fold";
import { MarkPicture, markName, Medallion, RewardLine } from "./pictures";
import { changeLevelingSettings, levelingSettings } from "./settings";

const lang = (): Lang => (language() ?? "en") as Lang;

/** The kinds of reward to show, chosen in a popover; its button lit when some are left out. */
function RewardChoice() {
  const all = () => levelingSettings().rewards;
  const set = (kind: RewardKind, on: boolean) => changeLevelingSettings({ rewards: REWARDS.filter((k) => (k === kind ? on : all().includes(k))) });
  return (
    <Popover trigger={<IconButton icon="filter" size="sm" label={t("leveling.rewards")} selected={all().length < REWARDS.length} testID="leveling-rewards" />} align="end" class="w-60 p-2">
      <Text class="px-2 pb-1 text-xs font-medium text-muted-foreground">{t("leveling.rewards")}</Text>
      <Each of={[...REWARDS]} key={(k) => k}>
        {(k) => (
          <Checkbox label={markName(k())} checked={all().includes(k())} onChange={(on) => set(k(), on)}>
            <View class="flex-row items-center gap-2">
              <MarkPicture mark={k()} size={24} />
              <Text class="text-sm text-foreground">{markName(k())}</Text>
            </View>
          </Checkbox>
        )}
      </Each>
    </Popover>
  );
}

interface RouteProps {
  campaign: Campaign;
  facts: Facts | undefined;
  plan: ActPlan | undefined;
  visited: ReadonlySet<string>;
  act: string;
  here: string | undefined;
  shown: string | undefined;
  onArea: (id: string) => void;
}

export function RouteCard(props: RouteProps) {
  const act = () => props.campaign.acts.find((a) => a.act === props.act);
  // as the map has them
  const areas = () => props.plan?.route?.flatMap((s) => [s.id, ...s.sides.map((x) => x.id)]) ?? act()?.areas ?? [];
  return (
    <View class="rounded-(--radius) border border-border bg-card p-3" testID="leveling-route">
      <Fold title={t("leveling.route")} testID="route-open">
        <View class="flex-row items-center gap-3 px-2">
          <Text class="flex-1 text-sm text-muted-foreground">{props.plan && props.here && props.plan.at >= 0 && !props.plan.followed ? t("leveling.notFollowed") : ""}</Text>
          <RewardChoice />
        </View>
        <View class="flex-row flex-wrap gap-1">
          <Each of={areas()} key={(id) => id}>
            {(id) => <AreaRow {...props} id={id()} />}
          </Each>
        </View>
        <If when={act()?.missions?.length}>
          <Text class="px-2 pt-2 text-sm text-muted-foreground">{t("leveling.missions")}</Text>
          <View class="flex-row flex-wrap gap-1" testID="act-missions">
            <Each of={act()!.missions!} key={(id) => id}>
              {(id) => <AreaRow {...props} id={id()} />}
            </Each>
          </View>
        </If>
      </Fold>
    </View>
  );
}

function AreaRow(props: RouteProps & { id: string }) {
  const area = () => props.campaign.areas[props.id];
  const how = () => standing(props.plan, props.id, props.here, props.visited);
  const boss = () => props.facts?.areas[props.id]?.bosses?.at(-1);
  const gifts = () => (props.plan?.lasting ?? []).filter((l) => l.area === props.id && rewardKinds().has(l.reward.kind));
  const tone = () => ({ here: "text-primary", next: "text-foreground", missed: "text-warning", been: "text-muted-foreground", ahead: "text-foreground" })[how()];
  return (
    <Row selected={props.shown === props.id} onPress={() => props.onArea(props.id)} class={`min-h-12 w-96 gap-3 px-2 py-1 ${how() === "been" ? "opacity-60" : ""}`} testID={`route-${props.id}`}>
      <Medallion campaign={props.campaign} facts={props.facts} id={props.id} visited={props.visited.has(props.id)} size={40} />
      <View class="flex-1">
        <Text class={`text-sm ${tone()}`}>{nameIn(area().name, lang())}</Text>
        <If when={boss()}>{(b) => <Text class="truncate text-xs text-muted-foreground">{nameIn(b(), lang())}</Text>}</If>
        <Each of={gifts()}>{(l) => <RewardLine game={props.campaign.game} reward={l().reward} size={22} plain />}</Each>
      </View>
      <View class="items-end gap-0.5">
        <Text class="text-xs tabular-nums text-muted-foreground">{area().town ? "" : t("leveling.level", { level: area().level })}</Text>
        <If when={how() === "been"} else={<If when={standingName[how()]()}>{(s) => <Text class={`text-xs ${tone()}`}>{s()}</Text>}</If>}>
          <Icon name="check" size="sm" tone="muted" label={t("leveling.visited")} />
        </If>
      </View>
    </Row>
  );
}
