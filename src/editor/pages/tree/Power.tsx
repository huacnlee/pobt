// Node power on the Tree page (service/power.lua): Path of Building's "Show Node Power" heat map, its power report and
// its "Compare:" of two trees of the build. POB calculates every number (calcsTab:PowerBuilder, a step at a time, so the
// page shows its progress and the tree stays usable), formats them and picks the colours; this draws them.
import { batch, computed, effect, resource, Scroll, signal, untracked, View } from "nsh";
import { later } from "../../../ui/later";
import { Button, Checkbox, Icon, NumberField, ProgressBar, Row, Select, Text } from "../../../ui";
import { ColoredText, plain } from "../../ColoredText";
import { t, tr } from "../../i18n";
import { PassiveHover } from "../../PassiveHover";
import { TipLines, type TipLine } from "../../PobTip";
import { build, pob } from "../../session";
import { colours, depthOf, relist, type ReportColumn, type ReportEntry, type ReportFilter, resort, tints } from "./nodePower";
import { tt } from "./strings";

type PowerRead = {
  stats: { label: string; stat: string | null }[];
  stat: number;
  depths: string[];
  depth: number | null;
  depthHint: string;
  specs: string[];
  activeSpec: number;
  compare: number;
};

type Step = {
  stale?: boolean;
  progress?: number;
  done?: boolean;
  stat?: { label: string; stat: string | null };
  heat?: number[];
  report?: ReportEntry[] | null;
  unsupported?: string | null;
};

type Compared = { compare: number; tint: number[]; lit: number[]; lines: TipLine[] };

/** How many report rows the panel shows. */
const ROWS = 200;

/** POB's label without the colon it ends with ("Show Node Power:"), translated as POB writes it. */
const label = (text: string) => tr(text).replace(/[:：]\s*$/, "");

/** The node power of the open build: what is chosen, what POB has calculated, and the colours the tree is drawn in. */
export function createPower() {
  const read = resource(
    () => build.open() && build.revision() + 1,
    () => pob<PowerRead>("power.read"),
  );
  const on = signal(false);
  /** 1-based in POB's stat list; POB's own choice until one is made. */
  const stat = signal<number | null>(null);
  const depthChoice = signal<string | null>(null);
  const customDepth = signal<number | null>(null);
  const progress = signal<number | null>(null);
  const result = signal<Step | null>(null);
  const failed = signal("");
  const reportShown = signal(true);
  const filter = signal<ReportFilter>("unallocated");
  const masteries = signal(true);
  const column = signal<ReportColumn>("power");

  // computed, so the page reading POB again (each recalculation) starts nothing while the choice is the same
  const chosenStat = computed(() => stat() ?? read()?.stat ?? 1);
  const chosenDepth = computed(() => depthChoice() ?? (read()?.depth != null ? String(read()!.depth) : "All"));
  const depth = computed(() => depthOf(chosenDepth(), customDepth()));

  // calcsTab:PowerBuilder, resumed a request at a time until it is done; a newer run (another stat, depth or a
  // recalculated build) ends the one before
  let runs = 0;
  const run = async (s: number, d: number | null, tries = 3) => {
    const id = ++runs;
    batch(() => {
      progress.set(0);
      failed.set("");
    });
    try {
      await pob("power.start", { stat: s, depth: d });
      for (;;) {
        const step = await pob<Step>("power.step");
        if (id !== runs) return;
        if (step.stale) {
          // the build changed meanwhile: again, on the build as it is now
          if (tries > 0) void run(s, d, tries - 1);
          return;
        }
        if (step.done) {
          batch(() => {
            result.set(step);
            progress.set(null);
          });
          return;
        }
        progress.set(step.progress ?? 0);
      }
    } catch (e) {
      if (id === runs) {
        batch(() => {
          failed.set(String((e as Error)?.message ?? e));
          progress.set(null);
        });
      }
    }
  };
  effect(() => {
    if (!build.open() || !on()) return;
    build.revision();
    const s = chosenStat();
    const d = depth();
    later(() => run(s, d));
  });
  const setOn = (value: boolean) => {
    on.set(value);
    if (!value) {
      runs++;
      batch(() => {
        result.set(null);
        progress.set(null);
        failed.set("");
      });
      void pob("power.stop").catch(() => {});
    }
  };

  // TreeTab's "Compare:": the tree compared, again as the build changes
  const compareIndex = signal(0);
  const compared = resource(
    () => (build.open() ? `${compareIndex()}:${build.revision()}` : undefined),
    async (key): Promise<Compared> => {
      try {
        const c = await pob<Compared>("power.compare", { index: Number(key.split(":")[0]) });
        // a tree the build no longer has (another build opened): none compared
        if (!c.compare && untracked(compareIndex)) compareIndex.set(0);
        return c;
      } catch (e) {
        build.error.set(String((e as Error)?.message ?? e));
        return { compare: 0, tint: [], lit: [], lines: [] };
      }
    },
  );
  const compare = () => (compareIndex() > 0 && compared()?.compare ? compared() : undefined);

  const heat = computed(() => (on() && result()?.heat ? colours(result()!.heat) : null));
  const compareTint = computed(() => colours(compare()?.tint));
  const compareLit = computed(() => new Set(compare()?.lit ?? []));
  const rows = computed(() => {
    const r = result()?.report;
    return r ? resort(relist(r, filter(), masteries()), column(), filter()) : [];
  });

  return {
    read,
    on,
    setOn,
    stat: chosenStat,
    setStat: (s: number) => stat.set(s),
    depthChoice: chosenDepth,
    setDepthChoice: (d: string) => depthChoice.set(d),
    customDepth,
    progress,
    result,
    failed,
    reportShown,
    filter,
    masteries,
    column,
    rows,
    compareIndex,
    compare,
    /** The colour of each node's art, for the tree (`alloc`: the build's allocated and granted nodes). */
    tint: (alloc: Set<number>) => tints(heat(), compareTint(), alloc, compareLit()),
    /** The nodes drawn allocated besides the build's. */
    lit: (): Set<number> | "all" => (heat() ? "all" : compareLit()),
  };
}

export type Power = ReturnType<typeof createPower>;

/** The Tree page's toolbar entries: "Show Node Power" and "Compare:". */
export function PowerTools(props: { power: Power }) {
  const p = props.power;
  const specOptions = () => [
    { value: "0", title: t("powerCompareNone") },
    ...(p.read()?.specs ?? []).map((name, i) => ({ value: String(i + 1), title: tr(name) })),
  ];
  return (
    <View class="flex-row items-center gap-2">
      <Button
        size="sm"
        variant="default"
        icon="sparkles"
        selected={p.on()}
        label={label("Show Node Power:")}
        accessibilityLabel={label("Show Node Power:")}
        onPress={() => p.setOn(!p.on())}
      />
      <If when={(p.read()?.specs.length ?? 0) > 1}>
        <Select
          class="w-44"
          label={label("Compare:")}
          value={String(p.compareIndex())}
          onChange={(v) => p.compareIndex.set(Number(v))}
          options={specOptions()}
        />
      </If>
    </View>
  );
}

/** The heat map's choices under the toolbar, as TreeTab puts them beside its check box: the stat, the depth, the
 * progress of POB's calculation and the report's button. */
export function PowerBar(props: { power: Power }) {
  const p = props.power;
  const statOptions = () => (p.read()?.stats ?? []).map((s, i) => ({ value: String(i + 1), title: tr(s.label) }));
  const depthOptions = () => (p.read()?.depths ?? []).map((d) => ({ value: d, title: tr(d) }));
  const depthLabel = () => tr(p.read()?.depthHint || "Limit of Node distance to search (lower = faster)");
  return (
    <If when={p.on()}>
      <View selectable class="flex-row flex-wrap items-center gap-2 border-b border-border px-4 py-1.5">
        <Select class="w-52" searchable label={t("powerStat")} value={String(p.stat())} onChange={(v) => p.setStat(Number(v))} options={statOptions()} />
        <View accessible accessibilityHint={depthLabel()} tooltip={<Text variant="caption">{depthLabel()}</Text>}>
          <Select class="w-24" label={depthLabel()} value={p.depthChoice()} onChange={p.setDepthChoice} options={depthOptions()} />
        </View>
        <If when={p.depthChoice() === "Custom"}>
          <NumberField class="w-24" label={t("powerCustomDepth")} value={p.customDepth()} min={1} step={1} onChange={(v) => p.customDepth.set(v)} />
        </If>
        <If when={p.progress() !== null}>
          <View class="w-64 flex-row items-center gap-2" accessibilityLiveRegion="polite">
            <Text variant="caption" tone="muted" class="shrink-0 font-mono">
              {tr(`Building Power Report... (${Math.round(p.progress() ?? 0)}%)`)}
            </Text>
            <ProgressBar class="flex-1" value={(p.progress() ?? 0) / 100} accessibilityLabel={tr("Building Power Report...")} />
          </View>
        </If>
        <If when={p.failed()}>
          <Icon name="triangle-alert" size="sm" tone="destructive" />
          <Text variant="caption" tone="destructive" class="flex-1 truncate">{`${t("powerFailed")}: ${p.failed()}`}</Text>
        </If>
        <View class="flex-1" />
        <Button
          size="sm"
          variant="default"
          selected={p.reportShown()}
          label={tr(p.reportShown() ? "Hide Power Report" : "Show Power Report")}
          onPress={() => p.reportShown.set(!p.reportShown())}
        />
      </View>
    </If>
  );
}

const FILTERS: { value: ReportFilter; label: string }[] = [
  { value: "unallocated", label: "Show Unallocated" },
  { value: "clusters", label: "Show Unallocated & Clusters" },
  { value: "allocated", label: "Show Allocated" },
];

/** Beside the tree: the power report (PowerReportListControl: a press brings the node into view) and the trees
 * compared (the spec list's tooltip for the tree: its class, points and what switching to it gives). */
export function PowerPanel(props: { power: Power; onFocus: (id: number) => void; has: (id: number) => boolean }) {
  const p = props.power;
  const report = () => p.on() && p.reportShown();
  return (
    <If when={report() || p.compare()}>
      <View selectable class="w-[460px] border-l border-border bg-card">
        <If when={report()}>
          <PowerReport power={p} onFocus={props.onFocus} has={props.has} />
        </If>
        <If when={p.compare()}>
          {(c) => (
            <View class={report() ? "max-h-72 border-t border-border" : "flex-1"}>
              <View class="h-9 flex-row items-center gap-2 border-b border-border px-3">
                <Text variant="heading" class="flex-1 truncate">
                  {`${label("Compare:")} ${tr(p.read()?.specs[c().compare - 1] ?? "")}`}
                </Text>
                <Button size="sm" variant="ghost" icon="x" label="" accessibilityLabel={t("powerCompareNone")} tooltip={t("powerCompareNone")} onPress={() => p.compareIndex.set(0)} />
              </View>
              <Scroll class="flex-1">
                <View class="gap-2 px-3 py-2">
                  <Text variant="caption" tone="muted">
                    {t("powerCompareLegend")}
                  </Text>
                  <TipLines lines={c().lines} />
                </View>
              </Scroll>
            </View>
          )}
        </If>
      </View>
    </If>
  );
}

function PowerReport(props: { power: Power; onFocus: (id: number) => void; has: (id: number) => boolean }) {
  const p = props.power;
  const statLabel = () => tr(p.result()?.stat?.label ?? p.read()?.stats[p.stat() - 1]?.label ?? "");
  const heading = (text: string, col: ReportColumn | null, cls: string) =>
    col ? (
      <Button
        size="sm"
        variant="ghost"
        class={`h-6 px-1 ${cls}`}
        selected={p.column() === col}
        label={text}
        tooltip={t("powerSortHint")}
        onPress={() => p.column.set(col)}
      />
    ) : (
      <Text variant="label" tone="muted" class={`px-1 ${cls}`}>
        {text}
      </Text>
    );
  const points = (r: ReportEntry) => (typeof r.pathDist === "number" ? String(r.pathDist) : tr(r.pathDist));
  return (
    <View class="flex-1">
      <View class="h-9 flex-row items-center gap-2 border-b border-border px-3">
        <Text variant="heading" class="flex-1 truncate">
          {statLabel()}
        </Text>
        <Checkbox label={label("Show Masteries:")} checked={p.masteries()} onChange={(v) => p.masteries.set(v)} />
        <Select
          class="w-44"
          label={tr("Show Unallocated")}
          value={p.filter()}
          onChange={(v) => p.filter.set(v as ReportFilter)}
          options={FILTERS.map((f) => ({ value: f.value, title: tr(f.label) }))}
        />
      </View>
      <If
        when={p.result()}
        else={
          <View class="flex-1 items-center justify-center p-6">
            <Text tone="muted">{tr("Building Tree...")}</Text>
          </View>
        }
      >
        {(res) => (
          <If
            when={res().report}
            else={
              <View class="flex-1 items-center justify-center p-6">
                <ColoredText text={res().unsupported ?? ""} class="text-center" />
              </View>
            }
          >
            <View class="flex-row items-center gap-1 border-b border-border px-2 py-1">
              {heading(tr("Type"), "type", "w-16")}
              {heading(tr("Node Name"), null, "flex-1")}
              {heading(statLabel(), "power", "w-24 justify-end")}
              {heading(tr("Points"), "points", "w-12 justify-end")}
              {heading(tr("Per Point"), "perPoint", "w-20 justify-end")}
            </View>
            <Scroll class="flex-1">
              <View class="gap-0.5 p-1" role="list" accessibilityLabel={statLabel()}>
                <Each of={p.rows().slice(0, ROWS)} key={(r) => `${r.id}:${r.effect?.join("/") ?? ""}`}>
                  {(r) => (
                    <Row
                      label={`${tr(r().name)} ${plain(r().powerStr)}`}
                      onPress={() => props.has(r().id) && props.onFocus(r().id)}
                    >
                      <View class="flex-1 flex-row items-center gap-1 py-0.5">
                        <Text variant="caption" tone="muted" class="w-16 truncate px-1">
                          {tr(r().type)}
                        </Text>
                        <View class="flex-1 px-1">
                          <PassiveHover id={r().id} name={r().name}>
                            <Text class="truncate" tone={r().type === "Keystone" || r().type === "Notable" ? "primary" : "default"}>
                              {tr(r().name)}
                            </Text>
                          </PassiveHover>
                          <If when={r().effect}>
                            {(e) => (
                              <Text variant="caption" tone="muted">
                                {e()
                                  .map((l) => tr(l))
                                  .join(" / ")}
                              </Text>
                            )}
                          </If>
                        </View>
                        <ColoredText raw text={r().powerStr} class="w-24 px-1 text-right font-mono text-xs" />
                        <Text variant="mono" class="w-12 px-1 text-right text-xs">
                          {points(r())}
                        </Text>
                        <ColoredText raw text={r().pathPowerStr} class="w-20 px-1 text-right font-mono text-xs" />
                      </View>
                    </Row>
                  )}
                </Each>
                <If when={p.rows().length > ROWS}>
                  <Text variant="caption" tone="muted" class="px-2.5 py-1">
                    {`+${p.rows().length - ROWS} ${tt("more")}`}
                  </Text>
                </If>
              </View>
            </Scroll>
            <View class="border-t border-border px-3 py-1">
              <Text variant="caption" tone="muted">
                {tr("Click to focus node on tree")}
              </Text>
            </View>
          </If>
        )}
      </If>
    </View>
  );
}
