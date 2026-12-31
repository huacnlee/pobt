// The head of the Overview: the ascendancy's painting as its ground, whose build it is and with which skill, then
// the resistances by the game's icons of them, and the numbers the user chose (overview/stats.ts).
import { Scroll, signal, Text as BaseText, View } from "nsh";
import { Button, Checkbox, IconButton, Popover, Text } from "../../../ui";
import { PartTitle } from "../../../ui/ornament";
import { ElementIcon } from "../../../ui/game";
import { GemIcon } from "../../art";
import { ClassGround } from "../../ClassArt";
import { ColoredText, plain } from "../../ColoredText";
import { t, tr } from "../../i18n";
import { RefHover } from "../../RefHover";
import { build } from "../../session";
import { wordsOf } from "../../words";
import type { Overview, Resist, Stat } from "./data";
import { chosenStats, chooseStats, offered, shownStats } from "./stats";

const w = wordsOf({
  en: { choose: "Choose stats", reset: "Reset", cap: "cap {0}" },
  "zh-rCN": { choose: "选择要显示的属性", reset: "恢复默认", cap: "上限 {0}" },
  "zh-rTW": { choose: "選擇要顯示的屬性", reset: "恢復預設", cap: "上限 {0}" },
  "ko-KR": { choose: "표시할 능력치 선택", reset: "초기화", cap: "최대 {0}" },
});

export const statLabel = (s: Stat) => tr(s.label).replace(/[:：]\s*$/, "");

/** The elements' colours, as the game writes them: they mean the element, nothing else. */
export const ELEMENT: Record<string, { text: string; bar: string }> = {
  Physical: { text: "text-element-physical", bar: "bg-element-physical" },
  Fire: { text: "text-element-fire", bar: "bg-element-fire" },
  Cold: { text: "text-element-cold", bar: "bg-element-cold" },
  Lightning: { text: "text-element-lightning", bar: "bg-element-lightning" },
  Chaos: { text: "text-element-chaos", bar: "bg-element-chaos" },
};

function Resistance(props: { r: Resist }) {
  const element = () => props.r.stat.replace(/Resist$/, "");
  return (
    <View class="min-w-32 flex-1 flex-row items-center gap-3" accessibilityLabel={`${statLabel(props.r)} ${plain(props.r.value)}`}>
      <ElementIcon element={element()} size={32} ground={ELEMENT[element()]?.bar ?? "bg-muted-foreground"} />
      <View class="min-w-0 shrink">
        <ColoredText text={props.r.value} raw class="truncate text-sm font-semibold tabular-nums" />
        <BaseText class="truncate text-[11px] text-muted-foreground">{props.r.cap !== undefined ? w("cap", { 0: `${props.r.cap}%` }) : statLabel(props.r)}</BaseText>
      </View>
    </View>
  );
}

/** The list the user ticks the header's numbers in. */
function Chooser(props: { o: Overview }) {
  const open = signal(false);
  const on = (s: Stat) => shownStats(props.o).some((x) => x.stat === s.stat);
  const toggle = (s: Stat) => {
    // a stat this build does not have stays chosen for those that do
    const now = chosenStats() ?? shownStats(props.o).map((x) => x.stat);
    chooseStats(on(s) ? now.filter((k) => k !== s.stat) : [...now, s.stat]);
  };
  return (
    <Popover open={open()} onOpenChange={open.set} align="end" class="w-80 gap-2 p-3" trigger={<IconButton icon="settings" size="sm" label={w("choose")} testID="overview-choose" />}>
      <PartTitle title={w("choose")}>
        <Button label={w("reset")} size="sm" variant="ghost" disabled={chosenStats() === null} onPress={() => chooseStats(null)} />
      </PartTitle>
      <Scroll style={{ maxHeight: 360 }} scrollbar>
        <Each of={offered(props.o)} key={(s) => s.stat}>
          {(s) => (
            <View class="h-7 flex-row items-center gap-2 pr-3">
              <Checkbox hideLabel checked={on(s())} onChange={() => toggle(s())} label={statLabel(s())} />
              <BaseText class="min-w-0 flex-1 truncate text-xs text-foreground">{statLabel(s())}</BaseText>
              <ColoredText text={s().value} raw class="max-w-32 shrink-0 truncate text-xs tabular-nums" />
            </View>
          )}
        </Each>
      </Scroll>
    </Popover>
  );
}

export function Hero(props: { o: Overview }) {
  const sum = () => build.sidebar()?.summary;
  const ascended = () => (sum()?.ascendClassName && sum()!.ascendClassName !== "None" ? tr(sum()!.ascendClassName) : "");
  const width = signal(800);
  const height = signal(340);
  const beside = () => width() >= 560;
  const main = () => props.o.skills.find((s) => s.main);
  const skill = () => props.o.mainSkill.skill || props.o.mainSkill.group;
  return (
    <View class="relative overflow-hidden rounded border border-border bg-card" onLayout={(e) => { width.set(e.bounds.size.width); height.set(e.bounds.size.height); }}>
      <ClassGround width={width()} height={beside() ? height() : 300} across={beside() ? 0.58 : 1} />
      <View style={{ paddingTop: beside() ? 0 : 200, paddingLeft: beside() ? width() * 0.4 : 0 }}>
        <View class="min-w-0 gap-4 p-4" classList={{ "min-h-88": beside() }}>
          <View class="gap-1">
            <View class="flex-row items-center gap-2">
              <BaseText role="header" class="min-w-0 shrink truncate font-display text-2xl font-semibold text-foreground">
                {ascended() || tr(sum()?.className ?? "")}
              </BaseText>
              <If when={ascended()}>
                <BaseText class="shrink-0 text-sm text-muted-foreground">{tr(sum()?.className ?? "")}</BaseText>
              </If>
              <View class="flex-1" />
              <Chooser o={props.o} />
            </View>
            <If when={skill()}>
              {(name) => (
                <RefHover of={main()?.skill ? { kind: "skill", id: main()!.skill! } : undefined} class="self-start">
                  <View class="min-w-0 flex-row items-center gap-2">
                    <GemIcon name={main()?.gem} art={main()?.gemArt} size={22} />
                    <BaseText class="shrink truncate text-sm text-foreground" accessibilityLabel={`${t("ovMainSkill")}: ${tr(name())}`}>
                      {tr(name())}
                    </BaseText>
                  </View>
                </RefHover>
              )}
            </If>
          </View>
          <If when={props.o.resists.length}>
            <View class="flex-row flex-wrap gap-x-3 gap-y-2">
              <Each of={props.o.resists} key={(r) => r.stat}>
                {(r) => <Resistance r={r()} />}
              </Each>
            </View>
          </If>
          <View class="flex-row flex-wrap gap-x-6">
            <Each of={shownStats(props.o)} key={(s) => s.stat}>
              {(s) => (
                <View class="min-h-6 min-w-44 flex-1 flex-row items-center gap-2 border-b border-trim/25">
                  <Text variant="caption" tone="muted" class="min-w-0 flex-1 truncate">
                    {statLabel(s())}
                  </Text>
                  <ColoredText text={s().value} raw class="shrink-0 text-right text-xs font-semibold tabular-nums" />
                </View>
              )}
            </Each>
            {/* the last row's lines keep the others' width */}
            <Each of={[0, 1, 2]}>{() => <View class="min-w-44 flex-1" />}</Each>
          </View>
        </View>
      </View>
    </View>
  );
}
