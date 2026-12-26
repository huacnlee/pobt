// What a divine is worth in the market shown, on the app's title bar beside the league: "1 [divine] ↔ 365 [exalted]".
// Read from the market kept on this device, so it asks nobody for anything: the market updates once it is opened.
// One over a day old says so with a warning; pressed, it opens the market, which updates it.
import { resource, signal, Text, View } from "nsh";
import { engine, type Meta } from "../data/engine";
import { t } from "../data/i18n";
import { currentSource } from "../data/source";
import { readJson } from "../data/store";
import { Icon, TooltipBubble } from "../../ui";
import { ago, trim } from "./format";
import { CurrencyIcon } from "./Price";

const STALE = 24 * 3600_000;

export function DivineRate(props: { onPress: () => void }) {
  const hover = signal(false);
  const kept = resource(
    () => [currentSource().folder, engine.version()] as const,
    ([folder]) => readJson<Meta>(`${folder}/meta.json`),
  );
  const at = (m: Meta) => m.checkedAt ?? m.at;
  return (
    <If when={kept()?.divine ? kept() : undefined}>
      {(m) => (
        <View
          role="button"
          testID="bar-rate"
          accessibilityLabel={t("update.rate", { league: m().league, ago: ago(at(m())) })}
          tooltip={<TooltipBubble text={t("update.rate", { league: m().league, ago: ago(at(m())) })} />}
          onPress={props.onPress}
          onMouseEnter={() => hover.set(true)}
          onMouseLeave={() => hover.set(false)}
          class={`h-7 shrink-0 select-none flex-row items-center gap-1 rounded-(--radius-sm) px-2 ${hover() ? "bg-accent/60" : ""}`}
        >
          <Text class="text-xs tabular-nums text-foreground">1</Text>
          <CurrencyIcon id="divine" size={16} />
          <Text class="text-xs text-muted-foreground">↔</Text>
          <Text class="text-xs tabular-nums text-foreground">{trim(m().divine)}</Text>
          <CurrencyIcon id={currentSource().unit === "ex" ? "exalted" : "chaos"} size={16} />
          <If when={Date.now() - Date.parse(at(m())) > STALE}>
            <Icon name="triangle-alert" tone="warning" size="sm" />
          </If>
        </View>
      )}
    </If>
  );
}
