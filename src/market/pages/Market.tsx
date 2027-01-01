// The market at a glance: its prices first (the dearest, of a kind or of all, and a search of them), then the heat map
// (size is what trades, color the day's change), the movers by period and kind, and the anomalies worth a look.
import { categoryLabel, influenceLabel, itemName, leagueText, t } from "../data/i18n";
import { createMotion, type JSX, reduceMotion, resource, Scroll, signal, Text, token, View, windowSize } from "nsh";
import { Plot, Treemap } from "nsh/base/plot";
import { errorDetail, errorText } from "../data/ninja";
import { engine, marketSource } from "../data/engine";
import { fetchRows, fetchSummary, kindLabel, KINDS, retry, search } from "../data/market";
import type { Brief, HeatCell, Kind, Period, Row as MarketRow, Summary } from "../data/types";
import { baseUnit, ago, hours, inUnit, percent, price, type PriceUnit, trim } from "../ui/format";
import { CurrencyIcon, Price } from "../ui/Price";
import { ItemArt } from "../ui/ItemArt";
import { Sparkline } from "../ui/Chart";
import { ItemRow } from "../ui/ItemRow";
import { Page } from "../ui/Page";
import { isWatched, watchlist } from "../data/local";
import { ItemPanel, WatchButton } from "./Item";
import { Change } from "../ui/Stat";
import { Button, Card, Empty, ErrorState, Icon, type IconName, Input, Row, Skeleton, SkeletonList, Segmented, TooltipBubble } from "../../ui";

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

/** The table's columns, its header's and its rows' alike. */
const LINE = "flex-row items-center gap-3 px-3";
const RANK = "w-6 text-center";
const COLUMN = { week: "w-20", price: "w-28", day: "w-20", volume: "w-20", sell: "w-24", watch: "w-7" };

function PriceHeader() {
  const title = (text: string, width: string) => <Text class={`${width} text-right text-xs text-muted-foreground`}>{text}</Text>;
  return (
    <View class={`h-8 shrink-0 border-b border-border bg-card ${LINE}`}>
      <Text class={`${RANK} text-xs text-muted-foreground`}>#</Text>
      <Text class="flex-1 text-xs text-muted-foreground">{t("search.item")}</Text>
      {title(t("search.week"), COLUMN.week)}
      {title(t("search.price"), COLUMN.price)}
      {title(t("search.day"), COLUMN.day)}
      {title(t("item.volume"), COLUMN.volume)}
      {title(t("search.sellTime"), COLUMN.sell)}
      <View class={COLUMN.watch} />
    </View>
  );
}

function PriceRow(props: { row: MarketRow; divine: number; rank: number; unit: PriceUnit }) {
  const detail = () =>
    [categoryLabel(props.row.category), props.row.itemLevel ? t("common.level", { level: props.row.itemLevel }) : "", props.row.influence ? influenceLabel(props.row.influence) : ""]
      .filter(Boolean)
      .join(" · ");
  return (
    <Row onPress={() => choose(props.row.id, props.row.name)} selected={isChosen(props.row.id)} label={itemName(props.row.name)} testID={`row-${props.rank}`} class={`h-12 rounded-none border-b border-border/50 ${LINE}`}>
      <Text class={`${RANK} text-xs tabular-nums text-muted-foreground`}>{String(props.rank + 1)}</Text>
      <ItemArt icon={props.row.icon} name={props.row.name} size={32} />
      <View class="min-w-0 flex-1 gap-0.5">
        <Text class="text-sm text-foreground line-clamp-1">{itemName(props.row.name)}</Text>
        <Text class="text-xs text-muted-foreground line-clamp-1">{detail()}</Text>
      </View>
      <View class={`items-end ${COLUMN.week}`}>
        <Sparkline values={props.row.spark} />
      </View>
      <View class={`items-end ${COLUMN.price}`}>
        <Price chaos={props.row.chaos} divine={props.divine} unit={props.unit} prefix={props.row.borrowed ? "~" : ""} swap />
      </View>
      <View class={`items-end ${COLUMN.day}`}>
        <Change value={props.row.change1d} />
      </View>
      <Text class={`text-right text-sm tabular-nums text-muted-foreground ${COLUMN.volume}`}>{trim(props.row.depth)}</Text>
      <Text class={`text-right text-xs text-muted-foreground ${COLUMN.sell}`}>{hours(props.row.sellHours)}</Text>
      <View class={`items-center ${COLUMN.watch}`}>
        <WatchButton row={props.row} />
      </View>
    </Row>
  );
}

/** What the prices list shows: every kind, what is on the watchlist, a kind, or one of a kind's categories. */
type Shelf = { kind: Kind | "all" | "watched"; category?: string };

/** The kinds and their categories, each with the picture of the item of it that trades the most. */
function shelvesOf(rows: MarketRow[]): { kind: Kind; categories: { category: string; icon?: string }[] }[] {
  const best = new Map<string, MarketRow>();
  for (const r of rows) {
    const key = `${r.kind}:${r.category}`;
    const now = best.get(key);
    if (!now || (r.icon && (!now.icon || r.chaos * r.depth > now.chaos * now.depth))) best.set(key, r);
  }
  return KINDS.map((kind) => ({ kind, categories: [...best.values()].filter((r) => r.kind === kind).map((r) => ({ category: r.category, icon: r.icon })) })).filter((k) => k.categories.length);
}

/** A choice of the shelves: its picture (or `sign`), its name, how many items it has; the one shown is lit. */
function ShelfRow(props: { label: string; icon?: string; sign?: IconName; count: number; on: boolean; onPress: () => void; testID?: string }) {
  return (
    <Row choose onPress={props.onPress} selected={props.on} label={props.label} testID={props.testID} class="h-8 cursor-pointer rounded-none pr-2.5 pl-3">
      <View class="size-5 shrink-0 items-center justify-center">
        <If when={props.sign} else={<ItemArt icon={props.icon} name={props.label} size={20} />}>
          {(sign) => <Icon name={sign()} size="sm" tone={props.on ? "foreground" : "muted"} />}
        </If>
      </View>
      <Text class={`min-w-0 flex-1 truncate text-xs ${props.on ? "font-medium text-foreground" : "text-secondary-foreground"}`}>{props.label}</Text>
      <Text class="text-[11px] tabular-nums text-muted-foreground">{String(props.count)}</Text>
    </Row>
  );
}

/** The kinds beside the prices, each a group of its categories; a kind with one category is that row alone. */
function Shelves(props: { rows: MarketRow[]; shelf: Shelf; onChange: (s: Shelf) => void }) {
  const is = (kind: Shelf["kind"], category?: string) => props.shelf.kind === kind && props.shelf.category === category;
  const count = (kind: Kind, category?: string) => props.rows.filter((r) => r.kind === kind && (!category || r.category === category)).length;
  return (
    <View class="w-52 shrink-0 self-stretch overflow-hidden rounded border border-border" testID="shelves">
      {/* these stay as the kinds scroll */}
      <View class="shrink-0 border-b border-border">
        <ShelfRow label={t("kind.all")} sign="layout-grid" count={props.rows.filter((r) => RANKED_KINDS.includes(r.kind)).length} on={is("all")} onPress={() => props.onChange({ kind: "all" })} testID="shelf-all" />
        <If when={watchlist().length}>
          <ShelfRow label={t("watch.title")} sign="star" count={props.rows.filter((r) => isWatched(r.id)).length} on={is("watched")} onPress={() => props.onChange({ kind: "watched" })} testID="shelf-watched" />
        </If>
      </View>
      <Scroll class="flex-1" contentClass="pb-1" scrollbar>
        <Each of={shelvesOf(props.rows)} key={(k) => k.kind}>
          {(k, n) => (
            <View class={n() ? "mt-1 border-t border-border pt-1" : "pt-1"}>
              <If when={k().categories.length > 1}>
                <Text class="px-3 pt-1 pb-1 text-[11px] text-muted-foreground">{kindLabel(k().kind)}</Text>
              </If>
              <ShelfRow
                label={k().categories.length > 1 ? t("search.allOf", { kind: kindLabel(k().kind) }) : kindLabel(k().kind)}
                icon={k().categories[0]?.icon}
                count={count(k().kind)}
                on={is(k().kind)}
                onPress={() => props.onChange({ kind: k().kind })}
                testID={`shelf-${k().kind}`}
              />
              <If when={k().categories.length > 1}>
                <Each of={k().categories} key={(c) => c.category}>
                  {(c) => <ShelfRow label={categoryLabel(c().category)} icon={c().icon} count={count(k().kind, c().category)} on={is(k().kind, c().category)} onPress={() => props.onChange({ kind: k().kind, category: c().category })} />}
                </Each>
              </If>
            </View>
          )}
        </Each>
      </Scroll>
    </View>
  );
}

/** What the prices are said in: each in the unit that reads best, or all in one, by its picture. */
const priceUnit = signal<PriceUnit>("auto");

function UnitChoice() {
  const part = (u: PriceUnit, label: string, child: JSX.Element) => (
    <View
      role="radio"
      accessibilityLabel={label}
      accessibilityState={{ checked: priceUnit() === u }}
      onPress={() => priceUnit.set(u)}
      class={`h-7 min-w-9 select-none items-center justify-center px-2 ${priceUnit() === u ? "bg-accent" : "hover:bg-accent/60"}`}
    >
      {child}
    </View>
  );
  return (
    <View role="radiogroup" accessibilityLabel={t("search.unit")} class="flex-row overflow-hidden rounded-(--radius-sm) border border-border">
      {part("auto", t("search.unitAuto"), <Text class="text-xs text-foreground">{t("search.unitAuto")}</Text>)}
      {part("base", inUnit("base"), <CurrencyIcon id={inUnit("base")} />)}
      {part("divine", "divine", <CurrencyIcon id="divine" />)}
    </View>
  );
}

/** Every price, the dearest first: of one kind, of one of its categories or of all, and those a search finds (by
 * either name). A price from too few listings to be one (`thin`) is left out of the ranking, so a seller asking a
 * fortune does not top it; a search finds it all the same. */
function Prices(props: { summary: Summary }) {
  const shelf = signal<Shelf>({ kind: "all" });
  const query = signal("");
  const rows = resource(engine.version, async () => (await Promise.all(KINDS.map((k) => fetchRows(k)))).flatMap((f) => f.rows));
  const shown = () => {
    const { kind, category } = shelf();
    const all = (rows() ?? []).filter((r) => (kind === "all" ? RANKED_KINDS.includes(r.kind) : kind === "watched" ? isWatched(r.id) : r.kind === kind) && (!category || r.category === category));
    const found = query().trim() ? search(all, query(), Infinity) : kind === "watched" ? all : all.filter((r) => !r.tags.includes("thin"));
    return [...found].sort((a, b) => b.chaos - a.chaos).slice(0, RANKED);
  };
  return (
    <If when={!rows.error()} else={<ErrorState message={errorText(rows.error())} detail={errorDetail(rows.error())} onRetry={() => retry(rows)} />}>
      <If when={rows()} else={<SkeletonList rows={8} rowClass="h-10" />}>
        {(all) => (
          <View class="min-h-0 flex-1 flex-row gap-3">
            <Shelves rows={all()} shelf={shelf()} onChange={(s) => shelf.set(s)} />
            <View class="min-h-0 min-w-0 flex-1 gap-3">
              <View class="flex-row items-center gap-3">
                <Input value={query()} onChange={(v) => query.set(v)} placeholder={t("search.placeholder")} icon="search" class="w-72 shrink" accessibilityLabel={t("search.label")} testID="search" />
                <View class="flex-1" />
                {/* Tencent's market: what it borrowed from the official realm's is a reference, not Tencent's price */}
                <If when={marketSource().tencent}>
                  <View class="flex-row items-center gap-1.5" testID="borrowed-alert" tooltip={<TooltipBubble text={t("market.borrowedHint")} />}>
                    <Icon name="triangle-alert" tone="warning" size="sm" />
                    <Text class="text-xs text-warning">{t("market.borrowedShort")}</Text>
                  </View>
                </If>
                <UnitChoice />
              </View>
              {/* the rows scroll under the table's own header */}
              <View class="min-h-0 flex-1 overflow-hidden rounded border border-border bg-background">
                <PriceHeader />
                <Scroll class="flex-1" scrollbar>
                  <Each of={shown().map((row, rank) => ({ row, rank }))} key={(r: { row: MarketRow; rank: number }) => r.row.id}>
                    {(r) => <PriceRow row={r().row} rank={r().rank} divine={props.summary.divine} unit={priceUnit()} />}
                  </Each>
                  <If when={!shown().length}>
                    <Empty icon="search" title={t("search.none")} description={t("search.noneHint")} />
                  </If>
                </Scroll>
              </View>
            </View>
          </View>
        )}
      </If>
    </If>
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
          onChange={(p) => period.set(p as Period)}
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
      subtitle={summary() ? t("common.updated", { league: leagueText(summary()!.league), ago: ago(summary()!.at), divine: price(summary()!.divine) }) : t("common.loading")}
      actions={
        <>
          <Segmented
            label={t("market.view")}
            value={tab()}
            onChange={(v) => tab.set(v as View_)}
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
      fill={tab() === "ranking"}
      aside={chosen() ? <ItemPanel id={chosen()!.id} name={chosen()!.name} onClose={() => chosen.set(null)} /> : undefined}
    >
      <If when={!summary.error()} else={<ErrorState message={errorText(summary.error())} detail={errorDetail(summary.error())} onRetry={() => retry(summary)} />}>
        <If when={summary()} else={<Skeleton class="h-[480px] rounded-(--radius-lg)" />}>
          {(s) => (
            <>
              <If when={tab() === "ranking"}>
                <Panel fill>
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
function Panel(props: { fill?: boolean; children: JSX.Element }) {
  const fade = createMotion({ enter: "fadeIn", duration: 240 });
  return (
    <View class={props.fill ? "min-h-0 flex-1" : ""} style={fade.style}>
      {props.children}
    </View>
  );
}
