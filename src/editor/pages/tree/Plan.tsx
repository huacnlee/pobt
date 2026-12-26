// Planning N points on the Tree page (service/power.lua `plan*`): for a number of points and a stat of node power's
// list, the passives to take one after another, each weighed by Path of Building's calculator with the picks before it
// taken, a request at a time so the page shows the picks as they come. The plan shows on the tree (its nodes lit) and is
// allocated in one change, up to the step chosen. POB calculates and formats every number; this draws them.
import { batch, computed, effect, Scroll, signal, untracked, View } from "nsh";
import { Button, Checkbox, Icon, NumberField, ProgressBar, Row, Select, Text, TooltipBubble, toast } from "../../../ui";
import { ColoredText } from "../../ColoredText";
import { t, tr } from "../../i18n";
import { PassiveHover } from "../../PassiveHover";
import { build, pob, reload } from "../../session";
import type { Power } from "./Power";

export type PlanStep = {
  id: number;
  name: string;
  type: string;
  /** The nodes the step allocates, from the tree out to its passive (the last). */
  nodes: { id: number; name: string; type: string; /** PoE2: which attribute an attribute passive is taken as. */ attribute?: number }[];
  cost: number;
  gain: number;
  gainStr: string;
  total: number;
  totalStr: string;
  value: number;
  valueStr: string;
  /** The change of effective HP: the step's, and so far. */
  ehpStr: string;
  ehpTotalStr: string;
};

/** What a floor keeps: attribute requirements, reserved pools, costs, capped resistances (service/budget.lua). */
type Floor = "attributes" | "reservation" | "cost" | "resistances";

type PlanAnswer = {
  stale?: boolean;
  progress?: number;
  done?: boolean;
  stat?: { label: string; stat: string };
  points?: number;
  spent?: number;
  base?: string;
  steps?: PlanStep[];
  /** The floor that ended the plan before its points, and the best passive it stopped. */
  blocked?: { reason: Floor; id: number; name: string };
  /** The whole plan calculated once more on the tree with it allocated. */
  final?: { gainStr: string; valueStr: string; ehpStr: string; broken?: Floor };
};

const FLOOR = {
  attributes: "planFloorAttributes",
  reservation: "planFloorReservation",
  cost: "planFloorCost",
  resistances: "planFloorResistances",
} as const;

/** The nodes of the first `upto` steps of a plan. */
export function planNodes(steps: PlanStep[], upto: number): Set<number> {
  const out = new Set<number>();
  for (const s of steps.slice(0, upto)) for (const n of s.nodes) out.add(n.id);
  return out;
}

/** The plan of the open build: what is asked, the picks so far, and the nodes it lights on the tree. */
export function createPlan(power: Power) {
  const shown = signal(false);
  /** 1-based in node power's stat list; node power's own stat when it is one of its own, else the first that is. */
  const stat = signal<number | null>(null);
  const points = signal<number | null>(10);
  const keystones = signal(false);
  const floors = signal(true);
  const progress = signal<number | null>(null);
  const result = signal<PlanAnswer | null>(null);
  /** The build's revision the plan was made on: a plan of an older build is dropped. */
  const madeOn = signal<number | null>(null);
  const failed = signal("");
  /** How many steps are applied and lit: all until a step is chosen. */
  const upto = signal<number | null>(null);

  const stats = computed(() => (power.read()?.stats ?? []).map((s, i) => ({ ...s, index: i + 1 })).filter((s) => s.stat));
  const chosenStat = computed(() => {
    const s = stat();
    if (s !== null) return s;
    const own = power.stat();
    return stats().some((x) => x.index === own) ? own : (stats()[0]?.index ?? 0);
  });
  const steps = computed(() => result()?.steps ?? []);
  const shownSteps = computed(() => Math.min(upto() ?? steps().length, steps().length));

  let runs = 0;
  const run = async (tries = 3) => {
    const id = ++runs;
    const s = chosenStat();
    const n = Math.max(1, Math.min(100, Math.round(points() ?? 10)));
    batch(() => {
      progress.set(0);
      failed.set("");
      result.set(null);
      upto.set(null);
      madeOn.set(build.revision());
    });
    try {
      await pob("power.planStart", { stat: s, points: n, keystones: keystones(), floors: floors() });
      for (;;) {
        const step = await pob<PlanAnswer>("power.planStep");
        if (id !== runs) return;
        if (step.stale) {
          // the build changed meanwhile: again, on the build as it is now
          if (tries > 0) void run(tries - 1);
          else batch(() => progress.set(null));
          return;
        }
        batch(() => {
          result.set(step);
          madeOn.set(build.revision());
          progress.set(step.done ? null : (step.progress ?? 0));
        });
        if (step.done) return;
      }
    } catch (e) {
      if (id === runs) {
        batch(() => {
          failed.set(`${t("planFailed")}: ${String((e as Error)?.message ?? e)}`);
          progress.set(null);
        });
      }
    }
  };
  const stop = () => {
    runs++;
    progress.set(null);
    void pob("power.planStop").catch(() => {});
  };
  const discard = () => {
    stop();
    batch(() => {
      result.set(null);
      upto.set(null);
      failed.set("");
    });
  };
  // a plan is of the build it was made on: another revision (an allocation, a change of gear) drops it
  effect(() => {
    const r = build.revision();
    const made = untracked(madeOn);
    if (made !== null && r !== made && untracked(progress) === null && untracked(result)) {
      batch(() => {
        result.set(null);
        upto.set(null);
        madeOn.set(null);
      });
    }
  });
  const setShown = (value: boolean) => {
    shown.set(value);
    if (!value) discard();
  };

  const applying = signal(false);
  const apply = async () => {
    const k = shownSteps();
    if (!k || applying()) return;
    applying.set(true);
    build.busy.set(true);
    try {
      const picked = steps().slice(0, k);
      const attributes = Object.fromEntries(picked.flatMap((s) => s.nodes.filter((n) => n.attribute).map((n) => [String(n.id), n.attribute])));
      const answer = await pob<{ done: boolean }>("power.planApply", { steps: picked.map((s) => s.nodes.map((n) => n.id)), attributes });
      if (!answer.done) {
        failed.set(t("planStale"));
        return;
      }
      discard();
      await pob("settle");
      await reload();
      toast(t("planApplied"));
    } catch (e) {
      build.error.set(String((e as Error).message ?? e));
    } finally {
      applying.set(false);
      build.busy.set(false);
    }
  };

  const lit = computed(() => (shown() && steps().length ? planNodes(steps(), shownSteps()) : null));

  return {
    shown,
    setShown,
    stats,
    stat: chosenStat,
    setStat: (s: number) => stat.set(s),
    points,
    keystones,
    floors,
    progress,
    result,
    steps,
    failed,
    upto: shownSteps,
    setUpto: (k: number) => upto.set(k),
    run: () => void run(),
    stop,
    discard,
    apply: () => void apply(),
    applying,
    /** The plan's nodes up to the step chosen, drawn allocated on the tree. */
    lit,
  };
}

export type Plan = ReturnType<typeof createPlan>;

/** The Tree page's toolbar entry: "Plan points". */
export function PlanTools(props: { plan: Plan; onPress?: () => void }) {
  const p = props.plan;
  return (
    <Button
      size="sm"
      variant="default"
      icon="route"
      selected={p.shown()}
      label={t("planTitle")}
      accessibilityLabel={t("planTitle")}
      tooltip={t("planHint")}
      onPress={() => {
        props.onPress?.();
        p.setShown(!p.shown());
      }}
    />
  );
}

/** Beside the tree: what to plan, the picks (a press chooses how many are applied and brings the passive into view),
 * and applying or discarding them. */
export function PlanPanel(props: { plan: Plan; onFocus: (id: number) => void; has: (id: number) => boolean }) {
  const p = props.plan;
  const statOptions = () => p.stats().map((s) => ({ value: String(s.index), title: tr(s.label) }));
  const statLabel = () => tr(p.result()?.stat?.label ?? p.stats().find((s) => s.index === p.stat())?.label ?? "");
  const running = () => p.progress() !== null;
  const via = (s: PlanStep) =>
    s.nodes
      .slice(0, -1)
      .map((n) => tr(n.name))
      .join(" → ");
  return (
    <If when={p.shown()}>
      <View selectable class="w-[520px] border-l border-border bg-card">
        <View class="h-9 flex-row items-center gap-2 border-b border-border px-3">
          <Text variant="heading" class="flex-1 truncate">
            {t("planTitle")}
          </Text>
          <Button size="sm" variant="ghost" icon="x" label="" accessibilityLabel={t("planDiscard")} tooltip={t("planDiscard")} onPress={() => p.setShown(false)} />
        </View>
        <View class="flex-row flex-wrap items-center gap-2 border-b border-border px-3 py-1.5">
          <Select class="w-44" searchable label={t("powerStat")} value={String(p.stat())} onChange={(v) => p.setStat(Number(v))} options={statOptions()} />
          <NumberField class="w-24" label={t("planPoints")} value={p.points()} min={1} max={100} step={1} onChange={(v) => p.points.set(v)} />
          <Checkbox label={t("planKeystones")} checked={p.keystones()} onChange={(v) => p.keystones.set(v)} />
          <View tooltip={<TooltipBubble text={t("planFloorsHint")} />}>
            <Checkbox label={t("planFloors")} checked={p.floors()} onChange={(v) => p.floors.set(v)} />
          </View>
          <View class="flex-1" />
          <If
            when={running()}
            else={<Button size="sm" variant="default" icon="wand-sparkles" label={t("planRun")} disabled={!p.stat() || build.busy()} onPress={p.run} />}
          >
            <Button size="sm" variant="default" icon="x" label={t("planStop")} onPress={p.stop} />
          </If>
        </View>
        <If when={running()}>
          <View class="flex-row items-center gap-2 border-b border-border px-3 py-1.5" accessibilityLiveRegion="polite">
            <Text variant="caption" tone="muted" class="shrink-0 font-mono">
              {`${t("planRunning")}… ${Math.round(p.progress() ?? 0)}%`}
            </Text>
            <ProgressBar class="flex-1" value={(p.progress() ?? 0) / 100} accessibilityLabel={t("planRunning")} />
          </View>
        </If>
        <If when={p.failed()}>
          <View class="flex-row items-center gap-2 border-b border-border px-3 py-1.5" role="alert">
            <Icon name="triangle-alert" size="sm" tone="destructive" />
            <Text variant="caption" tone="destructive" class="flex-1">
              {p.failed()}
            </Text>
          </View>
        </If>
        <If
          when={p.result()}
          else={
            <View class="flex-1 items-center justify-center p-6">
              <Text tone="muted" class="text-center">
                {t("planEmpty")}
              </Text>
            </View>
          }
        >
          {(res) => (
            <View class="flex-1">
              <View class="flex-row items-center gap-2 border-b border-border px-3 py-1">
                <Text variant="caption" tone="muted" class="flex-1 truncate">
                  {`${statLabel()} · ${t("planBase")} ${res().base ?? ""}`}
                </Text>
                <Text variant="caption" tone="muted" class="font-mono">
                  {t("planSpent").replace("{spent}", String(res().spent ?? 0)).replace("{points}", String(res().points ?? 0))}
                </Text>
              </View>
              <If when={res().blocked}>
                {(b) => (
                  <View class="flex-row items-center gap-2 border-b border-border px-3 py-1.5">
                    <Icon name="shield" size="sm" tone="warning" />
                    <Text variant="caption" tone="warning" class="flex-1">
                      {t("planBlocked").replace("{floor}", t(FLOOR[b().reason])).replace("{passive}", tr(b().name))}
                    </Text>
                  </View>
                )}
              </If>
              <If
                when={p.steps().length}
                else={
                  <View class="flex-1 items-center justify-center p-6">
                    <Text tone="muted" class="text-center">
                      {running() ? `${t("planRunning")}…` : res().blocked ? t("planAllBlocked") : t("planNone")}
                    </Text>
                  </View>
                }
              >
                <View class="flex-row items-center gap-1 border-b border-border px-2 py-1">
                  <Text variant="label" tone="muted" class="w-8 px-1 text-right">
                    #
                  </Text>
                  <Text variant="label" tone="muted" class="flex-1 px-1">
                    {t("planPassive")}
                  </Text>
                  <Text variant="label" tone="muted" class="w-10 px-1 text-right">
                    {tr("Points")}
                  </Text>
                  <Text variant="label" tone="muted" class="w-20 px-1 text-right">
                    {t("planGain")}
                  </Text>
                  <Text variant="label" tone="muted" class="w-20 px-1 text-right">
                    {t("planEhp")}
                  </Text>
                  <Text variant="label" tone="muted" class="w-24 px-1 text-right">
                    {t("planTotal")}
                  </Text>
                </View>
                <Scroll class="flex-1">
                  <View class="gap-0.5 p-1" role="list" accessibilityLabel={t("planTitle")}>
                    <Each of={p.steps().map((s, i) => ({ ...s, n: i + 1 }))} key={(s) => `${s.n}:${s.id}`}>
                      {(s) => (
                        <Row
                          label={`${s().n}. ${tr(s().name)}`}
                          selected={s().n <= p.upto()}
                          onPress={() => {
                            p.setUpto(s().n);
                            if (props.has(s().id)) props.onFocus(s().id);
                          }}
                        >
                          <View class="flex-1 flex-row items-center gap-1 py-0.5">
                            <Text variant="mono" tone="muted" class="w-8 px-1 text-right text-xs">
                              {String(s().n)}
                            </Text>
                            <View class="flex-1 px-1">
                              <PassiveHover id={s().id} name={s().name}>
                                <Text class="truncate" tone={s().type === "Keystone" || s().type === "Notable" ? "primary" : "default"}>
                                  {tr(s().name)}
                                </Text>
                              </PassiveHover>
                              <If when={s().nodes.length > 1}>
                                <Text variant="caption" tone="muted" class="truncate">
                                  {`${t("planVia")} ${via(s())}`}
                                </Text>
                              </If>
                            </View>
                            <Text variant="mono" class="w-10 px-1 text-right text-xs">
                              {String(s().cost)}
                            </Text>
                            <ColoredText raw text={s().gainStr} class="w-20 px-1 text-right font-mono text-xs" />
                            <ColoredText raw text={s().ehpStr} class="w-20 px-1 text-right font-mono text-xs" />
                            <View class="w-24 px-1 items-end">
                              <ColoredText raw text={s().totalStr} class="text-right font-mono text-xs" />
                              <Text variant="caption" tone="muted" class="font-mono">
                                {s().valueStr}
                              </Text>
                            </View>
                          </View>
                        </Row>
                      )}
                    </Each>
                  </View>
                </Scroll>
                <View class="gap-1.5 border-t border-border px-3 py-2">
                  <If when={res().final}>
                    {(f) => (
                      <View class="gap-1">
                        <View class="flex-row items-center gap-2" accessible accessibilityLabel={t("planFinal")}>
                          <Text variant="caption" class="flex-1">
                            {t("planFinal")}
                          </Text>
                          <Text variant="mono" class="text-xs">
                            {f().valueStr}
                          </Text>
                          <ColoredText raw text={f().gainStr} class="font-mono text-xs" />
                          <Text variant="caption" tone="muted">
                            {t("planEhp")}
                          </Text>
                          <ColoredText raw text={f().ehpStr} class="font-mono text-xs" />
                        </View>
                        <View class="flex-row items-center gap-2">
                          <Text variant="caption" tone="muted" class="flex-1">
                            {t("planSum")}
                          </Text>
                          <ColoredText raw text={p.steps().at(-1)?.totalStr ?? ""} class="font-mono text-xs" />
                          <Text variant="caption" tone="muted">
                            {t("planEhp")}
                          </Text>
                          <ColoredText raw text={p.steps().at(-1)?.ehpTotalStr ?? ""} class="font-mono text-xs" />
                        </View>
                        <If when={f().broken}>
                          {(floor) => (
                            <Text variant="caption" tone="warning">
                              {t("planBroken").replace("{floor}", t(FLOOR[floor()]))}
                            </Text>
                          )}
                        </If>
                      </View>
                    )}
                  </If>
                  <Text variant="caption" tone="muted">
                    {t("planPickHint")}
                  </Text>
                  <View class="flex-row items-center justify-end gap-2">
                    <Button size="sm" variant="ghost" label={t("planDiscard")} onPress={p.discard} />
                    <Button
                      size="sm"
                      variant="primary"
                      label={p.upto() < p.steps().length ? t("planApplyTo").replace("{step}", String(p.upto())) : t("planApply")}
                      tooltip={t("planApplyHint")}
                      busy={p.applying()}
                      disabled={running() || build.busy() || !p.upto()}
                      onPress={p.apply}
                    />
                  </View>
                </View>
              </If>
            </View>
          )}
        </If>
      </View>
    </If>
  );
}
