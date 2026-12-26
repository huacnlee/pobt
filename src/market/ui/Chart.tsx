// The app's charts on nsh/base/plot: the sparkline of a list's row, and an item's price with its volume.
import { reduceMotion, signal, Text, token, View } from "nsh";
import { t } from "../data/i18n";
import { Area, Bar, Dot, Grid, Line, Plot, PlotAxis, PlotLabel } from "nsh/base/plot";
import { baseUnit, day, percent, price as fmtPrice, trim } from "./format";
import { Price } from "./Price";

/** A row's last days, static: no axes, no motion, colored by its direction. */
export function Sparkline(props: { values: number[] | undefined; class?: string }) {
  const points = () => (props.values ?? []).map((v, i) => ({ i, v }));
  const rising = () => {
    const v = props.values ?? [];
    return v.length > 1 && v[v.length - 1] >= v[0];
  };
  return (
    <If when={(props.values?.length ?? 0) > 1} else={<View class={props.class ?? "h-6 w-20"} />}>
      <Plot data={points()} y="v" interactive={false} accessibilityLabel={t("common.trend")} class={props.class ?? "h-6 w-20"}>
        <Line class={`stroke-[1.5] ${rising() ? "stroke-up" : "stroke-down"}`} />
      </Plot>
    </If>
  );
}

export interface PricePoint {
  day: string;
  chaos: number;
  depth: number;
  /** Another season's price on the same day of its league, to compare. */
  compare?: number;
}

/** An item's price by day, and its trades under it in a strip of their own (no second axis): the price a line over a
 * fading area, its last day marked, the usual range between the cheap and dear lines as a band, each
 * line named at its end. The day under the pointer heads it (its price, trades, the change since the first day) and
 * stands out among the trades. */
export function PriceChart(props: {
  points: PricePoint[];
  divine: number;
  zones?: { cheap: number; dear: number };
  compareLabel?: string;
}) {
  const hovered = signal<number | null>(null);
  const motion = reduceMotion() ? null : { appear: { duration: 500 }, update: { duration: 240 } };
  const top = () => Math.max(1, ...props.points.map((p) => Math.max(p.chaos, p.compare ?? 0)), props.zones?.dear ?? 0);
  // Dear items are drawn in divines, so the axis takes round steps of the unit the price is read in.
  const unit = () => (props.divine > 0 && top() >= props.divine ? props.divine : 1);
  const unitName = () => (unit() === 1 ? baseUnit() : "div");
  const max = () => (top() / unit()) * 1.12;
  const last = () => props.points.length - 1;
  // About five ticks along the days.
  const dayTicks = () => {
    const n = props.points.length;
    const step = Math.max(1, Math.ceil((n - 1) / 4));
    return Array.from({ length: Math.floor((n - 1) / step) + 1 }, (_, i) => i * step);
  };
  const shownIndex = () => hovered() ?? last();
  const shown = () => props.points[shownIndex()];
  const change = () => {
    const first = props.points[0]?.chaos;
    const now = shown()?.chaos;
    return first && now !== undefined && shownIndex() > 0 ? ((now - first) / first) * 100 : undefined;
  };
  const hasCompare = () => props.points.some((p) => p.compare !== undefined);
  const tag = (chaos: number) => `${trim(chaos / unit())} ${unitName()}`;
  // The names of the cheap and dear lines, at their right ends.
  const labels = () => {
    const texts: { text: string; x: number; y: number; align: "right" | "center"; class: string }[] = [];
    const z = props.zones;
    if (z) {
      texts.push({ text: t("item.zoneHigh", { v: tag(z.dear) }), x: last(), y: z.dear / unit(), align: "right", class: "-translate-y-full pb-0.5 text-up/80" });
      texts.push({ text: t("item.zoneLow", { v: tag(z.cheap) }), x: last(), y: z.cheap / unit(), align: "right", class: "pt-0.5 text-down/80" });
    }
    return texts;
  };
  return (
    <View class="gap-1">
      <View class="flex-row items-center gap-3">
        <Text class="text-sm text-muted-foreground">{shown() ? day(shown()!.day) : ""}</Text>
        <If when={shown()}>{(p) => <Price chaos={p().chaos} divine={props.divine} size={22} class="text-xl font-semibold text-foreground" />}</If>
        <If when={change() !== undefined}>
          <Text class={`text-sm font-medium tabular-nums ${change()! >= 0 ? "text-up" : "text-down"}`}>
            {`${change()! >= 0 ? "▲" : "▼"} ${percent(change())}`}
          </Text>
        </If>
        <If when={hasCompare() && shown()?.compare !== undefined}>
          <Text class="text-xs tabular-nums text-chart-2">{`${props.compareLabel ?? t("item.compareShort")} ${fmtPrice(shown()?.compare ?? 0, props.divine)}`}</Text>
        </If>
      </View>
      <Text class="text-xs text-muted-foreground">{t("item.sinceFirst", { n: props.points.length })}</Text>
      <Plot
        data={props.points}
        y={(p: PricePoint) => p.chaos / unit()}
        yScale={{ type: "linear", domain: [0, max()] }}
        motion={motion}
        appearGeneration={1}
        onHoverChange={({ index }) => hovered.set(index)}
        accessibilityLabel={t("item.chartLabel", { n: props.points.length })}
        crossLineClass="w-px h-full bg-foreground/25"
        dotClass="size-3 rounded-full border-2 border-card bg-chart-1"
        class="mt-2 ml-14 h-60"
      >
        <Grid ticks={4} class="stroke-border/50" />
        <If when={props.zones}>
          {(z) => (
            <>
              <Area y1={() => z().dear / unit()} y0={z().cheap / unit()} curve="linear" hoverDotClass="hidden" class="fill-muted-foreground/[0.06]" />
              <Line y={() => z().dear / unit()} curve="linear" class="stroke-up stroke-1 opacity-50" style={{ strokeDasharray: "4 4" }} />
              <Line y={() => z().cheap / unit()} curve="linear" class="stroke-down stroke-1 opacity-50" style={{ strokeDasharray: "4 4" }} />
            </>
          )}
        </If>
        <Area
          y1={(p: PricePoint) => p.chaos / unit()}
          curve="linear"
          hoverDotClass="hidden"
          backgroundClass="bg-linear-to-b from-chart-1/30 via-chart-1/10 to-chart-1/0"
        />
        <If when={hasCompare()}>
          <Line
            y={(p: PricePoint) => (p.compare === undefined ? Number.NaN : p.compare / unit())}
            curve="linear"
            hoverDotClass="hidden"
            class="stroke-chart-2 stroke-[1.5] opacity-80"
            style={{ strokeDasharray: "5 3" }}
          />
        </If>
        <Line curve="linear" class="stroke-chart-1 stroke-2" />
        <Dot value={(p: PricePoint, i: number) => (i === last() ? p.chaos / unit() : Number.NaN)} r={4} hoverDotClass="hidden" class="fill-chart-1 stroke-card stroke-2" />
        <PlotLabel texts={labels()} class="text-[10px] tabular-nums" />
        <PlotAxis placement="left" ticks={4} format={(v) => `${trim(v)} ${unitName()}`} labelClass="pr-2 text-xs tabular-nums text-muted-foreground" />
      </Plot>
      {/* the trades of each day, the day under the pointer standing out */}
      <View class="ml-14 flex-row items-center justify-between pt-1">
        <Text class="text-[10px] text-muted-foreground">{t("item.volume")}</Text>
        <Text class="text-[10px] tabular-nums text-muted-foreground">{shown() ? trim(shown()!.depth) : ""}</Text>
      </View>
      <Plot
        data={props.points}
        y="depth"
        yScale={{ type: "linear", domain: [0, Math.max(1, ...props.points.map((p) => p.depth))] }}
        colorScale={{ type: "ordinal", domain: ["on", "off"], range: [token("chart-1"), token("muted-foreground")] }}
        motion={motion}
        appearGeneration={1}
        onHoverChange={({ index }) => hovered.set(index)}
        accessibilityLabel={t("item.volume")}
        crossLineClass="hidden"
        class="mb-6 ml-14 h-12"
      >
        <Bar value="depth" stagger={0.4} color={(_: PricePoint, i: number) => (i === shownIndex() ? "on" : "off")} class="opacity-60 rounded-t-[2px]" />
        <PlotAxis
          placement="bottom"
          tickValues={dayTicks()}
          format={(v) => (props.points[Math.round(v)] ? day(props.points[Math.round(v)].day) : "")}
          labelClass="pt-1.5 text-xs text-muted-foreground"
        />
      </Plot>
    </View>
  );
}

export { token };
