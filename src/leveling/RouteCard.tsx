// The act's route as a list: its areas in the order the player meets them, each with its medallion, what it is worth
// going for, its level, and how it stands for the player. One pressed shows its page.
import { Text, View } from "nsh";
import { t } from "nsh/i18n";
import { Card, Icon, Row } from "../ui";
import { language } from "../editor/i18n";
import { standing, standingName } from "./ActMap";
import { actName, rewardKinds } from "./Areas";
import type { ActPlan } from "./core/act-route";
import { type Campaign, type Lang, nameIn } from "./core/campaign";
import type { Facts } from "./core/facts";
import { Medallion, RewardPicture } from "./pictures";

const lang = (): Lang => (language() ?? "en") as Lang;

export function RouteCard(props: { campaign: Campaign; facts: Facts | undefined; plan: ActPlan | undefined; visited: ReadonlySet<string>; act: string; here: string | undefined; shown: string | undefined; onArea: (id: string) => void }) {
  const areas = () => props.campaign.acts.find((a) => a.act === props.act)?.areas ?? [];
  return (
    <Card title={`${t("leveling.route")} · ${actName(props.act)}`} bodyClass="p-3 gap-2" testID="leveling-route">
      <Text class="px-2 text-xs text-muted-foreground">{t("leveling.routeHint")}</Text>
      <View class="gap-0.5">
        <Each of={areas()} key={(id) => id}>
          {(id) => {
            const area = () => props.campaign.areas[id()];
            const how = () => standing(props.plan, id(), props.here, props.visited);
            const boss = () => props.facts?.areas[id()]?.bosses?.at(-1);
            const gifts = () => (props.plan?.lasting ?? []).filter((l) => l.area === id() && rewardKinds().has(l.reward.kind));
            const tone = () => ({ here: "font-semibold text-primary", next: "font-semibold text-gold", missed: "font-semibold text-warning", been: "text-muted-foreground", ahead: "text-foreground" })[how()];
            return (
              <Row selected={props.shown === id()} onPress={() => props.onArea(id())} class="min-h-12 gap-3 px-2 py-1" testID={`route-${id()}`}>
                <Medallion campaign={props.campaign} facts={props.facts} id={id()} visited={props.visited.has(id())} size={40} />
                <View class="flex-1">
                  <Text class={`text-sm ${tone()}`}>{nameIn(area().name, lang())}</Text>
                  <If when={boss()}>{(b) => <Text class="truncate text-xs text-muted-foreground">{nameIn(b(), lang())}</Text>}</If>
                  <Each of={gifts()}>
                    {(l) => (
                      <View class="mt-0.5 flex-row items-center gap-1.5">
                        <RewardPicture game={props.campaign.game} reward={l().reward} size={22} />
                        <Text class="shrink truncate text-xs text-gold">{nameIn(l().reward.text, lang())}</Text>
                      </View>
                    )}
                  </Each>
                </View>
                <View class="items-end gap-0.5">
                  <Text class="font-mono text-sm tabular-nums text-foreground">{area().town ? "" : String(area().level)}</Text>
                  <If when={how() === "been"} else={<If when={standingName[how()]()}>{(s) => <Text class={`text-xs ${tone()}`}>{s()}</Text>}</If>}>
                    <Icon name="check" size="sm" tone="primary" label={t("leveling.visited")} />
                  </If>
                </View>
              </Row>
            );
          }}
        </Each>
      </View>
    </Card>
  );
}
