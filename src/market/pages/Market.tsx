// The market at a glance: its prices first (the dearest, of a kind or of all, and a search of them), then the heat map
// (size is what trades, color the day's change), the movers by period and kind, and the anomalies worth a look.
import { categoryLabel, influenceLabel, itemName, t } from "../data/i18n";
import { createMotion, type JSX, reduceMotion, resource, signal, Text, token, View, windowSize } from "nsh";
import { Plot, Treemap } from "nsh/base/plot";
import { errorDetail, errorText } from "../data/ninja";
import { engine, marketSource } from "../data/engine";
import { fetchRows, fetchSummary, kindLabel, KINDS, retry, search } from "../data/market";
import type { Brief, HeatCell, Kind, Period, Row as MarketRow, Summary } from "../data/types";
import { baseUnit, ago, hours, percent, price } from "../ui/format";
import { ItemArt } from "../ui/ItemArt";
import { Sparkline } from "../ui/Chart";
import { ItemRow } from "../ui/ItemRow";
import { Page } from "../ui/Page";
import { ItemPanel } from "./Item";
import { Change } from "../ui/Stat";
import { Button, Card, Empty, ErrorState, Icon, Input, Row, Skeleton, SkeletonList, Segmented, TooltipBubble } from "../../ui";

type View_ = "ranking" | "heatmap" | "movers" | "anomalies";

/** The item chosen in any of the market's views, its detail at the page's right (`ItemPanel`); none at first. */
const chosen = signal<{ id: string; name: string } | null>(null);
/** Shows `id`'s detail beside the views (its Close takes it away; another item pressed brings it back). */
const choose = (id: string, name: string) => chosen.set({ id, name });
const isChosen = (id: string) => chosen()?.id === id;

/** How many items the list shows: the dearest, or the dearest that a search finds. */
const RANKED = 100;
/** The kinds "all" lists: what drops and sells as itself (a crafting base's price is for its item level, and has its
 * own choice). */
const RANKED_KINDS: Kind[] = ["currency", "card", "unique"];

function PriceHeader() {
  return (
    <View class="h-8 flex-row items-center gap-3 border-b border-border px-2.5">
      <Text class="w-8 text-right text-xs text-muted-foreground">#</Text>
      <View class="w-8" />
      <Text class="flex-1 text-xs text-muted-foreground">{t("search.item")}</Text>
      <Text class="w-20 text-xs text-muted-foreground">{t("search.week")}</Text>
      <Text class="w-24 text-right text-xs text-muted-foreground">{t("search.price")}</Text>
      <Text class="w-20 text-right text-xs text-muted-foreground">{t("search.day")}</Text>
      <Text class="w-16 text-right text-xs text-muted-foreground">{t("search.liquidity")}</Text>
      <Text class="w-24 text-right text-xs text-muted-foreground">{t("search.sellTime")}</Text>
    </View>
  );
}

function PriceRow(props: { row: MarketRow; divine: number; rank: number }) {
  const detail = () =>
    [categoryLabel(props.row.category), props.row.itemLevel ? t("common.level", { level: props.row.itemLevel }) : "", props.row.influence ? influenceLabel(props.row.influence) : ""]
      .filter(Boolean)
      .join(" · ");
  return (
    <Row onPress={() => choose(props.row.id, props.row.name)} selected={isChosen(props.row.id)} label={itemName(props.row.name)} testID={`row-${props.rank}`}>
      <Text class="w-8 text-right text-sm tabular-nums text-muted-foreground">{String(props.rank + 1)}</Text>
      <ItemArt icon={props.row.icon} name={props.row.name} size={32} />
      <View class="flex-1 gap-0.5">
        <Text class="text-sm text-foreground line-clamp-1">{itemName(props.row.name)}</Text>
        <Text class="text-xs text-muted-foreground line-clamp-1">{detail()}</Text>
      </View>
      <Sparkline values={props.row.spark} />
      <Text class="w-24 text-right text-sm tabular-nums text-foreground">{`${props.row.borrowed ? "~" : ""}${price(props.row.chaos, props.divine)}`}</Text>
      <View class="w-20">
        <Change value={props.row.change1d} />
      </View>
      <Text class="w-16 text-right text-sm tabular-nums text-muted-foreground">{`${Math.round(props.row.liquidity * 100)}%`}</Text>
      <Text class="w-24 text-right text-xs text-muted-foreground">{hours(props.row.sellHours)}</Text>
    </Row>
  );
}

/** Every price, the dearest first: of one kind or of all, and those a search finds (by either name). A price from
 * too few listings to be one (`thin`) is left out of the ranking, so a seller asking a fortune does not top it; a
 * search finds it all the same. */
function Prices(props: { summary: Summary }) {
  const kind = signal<"all" | Kind>("all");
  const query = signal("");
  const rows = resource(
    () => [kind(), engine.version()] as const,
    async ([k]) => (await Promise.all((k === "all" ? RANKED_KINDS : [k]).map((x) => fetchRows(x)))).flatMap((f) => f.rows),
  );
  const shown = () => {
    const all = rows() ?? [];
    const found = query().trim() ? search(all, query(), Infinity) : all.filter((r) => !r.tags.includes("thin"));
    return [...found].sort((a, b) => b.chaos - a.chaos).slice(0, RANKED);
  };
  return (
    <View class="gap-4">
      <View class="flex-row items-center gap-3">
        <Segmented
          label={t("search.label")}
          value={kind()}
          onChange={(k) => kind.set(k)}
          items={[{ value: "all" as const, label: t("kind.all") }, ...KINDS.map((k) => ({ value: k, label: kindLabel(k) }))]}
        />
        <Input value={query()} onChange={(v) => query.set(v)} placeholder={t("search.placeholder")} icon="search" class="w-72" accessibilityLabel={t("search.label")} testID="search" />
        <View class="flex-1" />
        {/* Tencent's market: what it borrowed from the official realm's is a reference, not Tencent's price */}
        <If when={marketSource().tencent}>
          <View class="flex-row items-center gap-1.5" testID="borrowed-alert" tooltip={<TooltipBubble text={t("market.borrowedHint")} />}>
            <Icon name="triangle-alert" tone="warning" size="sm" />
            <Text class="text-xs text-warning">{t("market.borrowedShort")}</Text>
          </View>
        </If>
      </View>
      <If when={!rows.error()} else={<ErrorState message={errorText(rows.error())} detail={errorDetail(rows.error())} onRetry={() => retry(rows)} />}>
        <If when={rows()} else={<SkeletonList rows={8} rowClass="h-10" />}>
          <Card bodyClass="p-1">
            <PriceHeader />
            <Each of={shown().map((row, rank) => ({ row, rank }))} key={(r: { row: MarketRow; rank: number }) => r.row.id}>
              {(r) => <PriceRow row={r().row} rank={r().rank} divine={props.summary.divine} />}
            </Each>
            <If when={!shown().length}>
              <Empty icon="search" title={t("search.none")} description={t("search.noneHint")} />
            </If>
          </Card>
        </If>
      </If>
    </View>
  );
}

type Node = { id: string; parent?: string; name: string; value?: number; change?: number };

/** What the heat map's page has above and under the map (the title bar, the market's tabs and header, the line of the
 * item pointed at, the map's foot, the status bar), in points. */
const CHROME = 330;

function Heatmap(props: { summary: Summary }) {
  const hovered = signal<number | null>(null);
  const nodes = (): Node[] => {
    const kinds = [...new Set(props.summary.heatmap.map((c) => c.kind))];
    return [
      ...kinds.map((k) => ({ id: k, name: kindLabel(k) })),
      ...props.summary.heatmap.map((c: HeatCell) => ({ id: c.id, parent: c.kind, name: itemName(c.name), value: c.value, change: c.change ?? 0 })),
    ];
  };
  const shown = () => {
    const i = hovered();
    const n = i == null ? undefined : nodes()[i];
    return n?.parent ? n : undefined;
  };
  // as tall as the window leaves it under the page's bars and above its foot and the status bar, 360 at least
  const height = () => Math.max(360, windowSize().height - CHROME);
  const motion = reduceMotion() ? null : { appear: { duration: 500 }, update: { duration: 240 }, enter: { duration: 120 }, exit: { duration: 160 } };
  return (
    <View class="gap-3">
      <View class="h-9 flex-row items-center gap-3">
        <If when={shown()} else={<Text class="text-sm text-muted-foreground">{t("market.heatHint", { unit: baseUnit() })}</Text>}>
          {(n) => (
            <>
              <Text class="text-sm font-semibold text-foreground">{n().name}</Text>
              <Text class="text-sm tabular-nums text-muted-foreground">{t("market.heatDaily", { value: price(n().value ?? 0) })}</Text>
              <Change value={n().change} />
              <View class="flex-1" />
              <Button label={t("market.viewChart")} size="sm" variant="ghost" trailingIcon="chevron-right" onPress={() => choose(n().id, n().name)} />
            </>
          )}
        </If>
      </View>
      {/* a press on a cell shows its detail beside the map (the cell pointed at: the plot has no press of its own) */}
      <View role="none" onPress={() => shown() && choose(shown()!.id, shown()!.name)}>
      <Plot
        data={nodes()}
        colorScale={{ type: "diverging", domain: [-10, 10], pivot: 0, range: [token("heat-down"), token("heat-flat"), token("heat-up")] }}
        accessibilityLabel={t("market.heatLabel", { n: props.summary.heatmap.length })}
        accessibilityValue={{ text: shown() ? `${shown()!.name} ${percent(shown()!.change)}` : undefined }}
        // the last item pointed at stays (with its View chart) as the pointer goes to the button
        onHoverChange={({ index }) => index != null && hovered.set(index)}
        appearGeneration={1}
        motion={motion}
        style={{ height: height() }}
      >
        <Treemap
          id="id"
          parent="parent"
          value="value"
          colorValue="change"
          paddingInner={[4, 1]}
          paddingTop={20}
          cornerRadii={3}
          inactiveOpacity={0.5}
          label="name"
          valueLabel={(d: Node) => percent(d.change)}
          labelPlacement="center"
          labelClass="p-1 text-xs font-semibold text-foreground data-dark:text-white"
          valueLabelClass="text-xs tabular-nums text-foreground data-dark:text-white"
          groupClass="rounded-(--radius-sm) bg-muted"
          groupLabel="name"
          groupLabelClass="px-1 text-xs font-semibold text-muted-foreground"
          hoverClass="rounded-xs outline-2 outline-foreground"
        />
      </Plot>
      </View>
      <Text class="text-xs text-muted-foreground">{t("market.heatFoot")}</Text>
    </View>
  );
}

const PERIOD_KEY = { "1h": "change1h", "1d": "change1d", "7d": "change7d" } as const;

function Movers(props: { summary: Summary }) {
  const period = signal<Period>("1d");
  const kind = signal<"all" | Kind>("all");
  const rows = resource(
    () => {
      const k = kind();
      return k === "all" ? false : ([k, engine.version()] as const);
    },
    ([k]: readonly [Kind, number]) => fetchRows(k),
  );
  const lists = (): { up: Brief[]; down: Brief[] } => {
    if (kind() === "all") return props.summary.movers[period()];
    const file = rows();
    if (!file) return { up: [], down: [] };
    const key = PERIOD_KEY[period()];
    const liquid = file.rows.filter((r) => r.liquidity >= 0.4 && r[key] !== undefined && r.chaos >= 2);
    const sorted = [...liquid].sort((a, b) => b[key]! - a[key]!);
    return { up: sorted.filter((r) => r[key]! > 0).slice(0, 10), down: sorted.filter((r) => r[key]! < 0).reverse().slice(0, 10) };
  };
  const column = (title: string, list: () => Brief[]) => (
    <Card title={title} class="flex-1" bodyClass="p-1">
      <If when={list().length} else={<Text class="py-6 text-center text-sm text-muted-foreground">{t("market.noData")}</Text>}>
        <View class="gap-0.5">
          <Each of={list()} key={(b: Brief) => b.id}>
            {(b) => (
              <ItemRow item={b()} divine={props.summary.divine} change={b()[PERIOD_KEY[period()]]} selected={isChosen(b().id)} onPress={() => choose(b().id, b().name)} />
            )}
          </Each>
        </View>
      </If>
    </Card>
  );
  return (
    <View class="gap-4">
      <View class="flex-row items-center gap-3">
        <Segmented
          label={t("market.period")}
          value={period()}
          onChange={(p) => period.set(p)}
          items={[
            { value: "1h", label: t("market.hour") },
            { value: "1d", label: t("market.day") },
            { value: "7d", label: t("market.week") },
          ]}
        />
        <Segmented
          label={t("search.label")}
          value={kind()}
          onChange={(k) => kind.set(k)}
          items={[{ value: "all" as const, label: t("kind.all") }, ...KINDS.map((k) => ({ value: k, label: kindLabel(k) }))]}
        />
        <If when={period() === "1h"}>
          <Text class="text-xs text-muted-foreground">{t("market.hourOnly")}</Text>
        </If>
      </View>
      <If when={!rows.loading()} else={<SkeletonList rows={6} rowClass="h-10" />}>
        <View class="flex-row gap-3">
          {column(t("market.up"), () => lists().up)}
          {column(t("market.down"), () => lists().down)}
        </View>
      </If>
    </View>
  );
}

function Anomalies(props: { summary: Summary }) {
  return (
    <If
      when={props.summary.anomalies.length}
      else={<Empty icon="info" title={t("market.noAnomalies")} description={t("market.anomaliesHint")} />}
    >
      <View class="gap-2">
        <Text class="text-xs text-muted-foreground">{t("market.anomaliesHint")}</Text>
        <Card bodyClass="p-1 gap-0.5">
          <Each of={props.summary.anomalies} key={(b: Brief) => b.id}>
            {(b) => <ItemRow item={b()} divine={props.summary.divine} change={b().change1d} showTags selected={isChosen(b().id)} onPress={() => choose(b().id, b().name)} />}
          </Each>
        </Card>
      </View>
    </If>
  );
}

export function Market() {
  const tab = signal<View_>("ranking");
  // Again whenever an update brings a new market.
  const summary = resource(engine.version, () => fetchSummary());
  return (
    <Page
      title={t("market.title")}
      subtitle={summary() ? t("common.updated", { league: summary()!.league, ago: ago(summary()!.at), divine: price(summary()!.divine) }) : t("common.loading")}
      actions={
        <>
          <Segmented
            label={t("market.view")}
            value={tab()}
            onChange={(v) => tab.set(v)}
            items={[
              { value: "ranking", label: t("market.ranking") },
              { value: "heatmap", label: t("market.heatmap") },
              { value: "movers", label: t("market.movers") },
              { value: "anomalies", label: t("market.anomalies") },
            ]}
          />
        </>
      }
      testID="page-market"
      aside={chosen() ? <ItemPanel id={chosen()!.id} name={chosen()!.name} onClose={() => chosen.set(null)} /> : undefined}
    >
      <If when={!summary.error()} else={<ErrorState message={errorText(summary.error())} detail={errorDetail(summary.error())} onRetry={() => retry(summary)} />}>
        <If when={summary()} else={<Skeleton class="h-[480px] rounded-(--radius-lg)" />}>
          {(s) => (
            <>
              <If when={tab() === "ranking"}>
                <Panel>
                  <Prices summary={s()} />
                </Panel>
              </If>
              <If when={tab() === "heatmap"}>
                <Panel>
                  <Heatmap summary={s()} />
                </Panel>
              </If>
              <If when={tab() === "movers"}>
                <Panel>
                  <Movers summary={s()} />
                </Panel>
              </If>
              <If when={tab() === "anomalies"}>
                <Panel>
                  <Anomalies summary={s()} />
                </Panel>
              </If>
            </>
          )}
        </If>
      </If>
    </Page>
  );
}

/** A tab's panel, fading in when it shows. */
function Panel(props: { children: JSX.Element }) {
  const fade = createMotion({ enter: "fadeIn", duration: 240 });
  return <View style={fade.style}>{props.children}</View>;
}
