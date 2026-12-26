// Which passives to refund and what to take instead on the Tree page (service/respec.lua): a goal and a number of points,
// searched a request at a time by Path of Building's calculator. The plan shows on the tree (what goes in red, what comes
// lit), in the order the game takes it, and is applied as one change. POB calculates every number; this draws them.
import { batch, computed, effect, Scroll, signal, untracked, View } from "nsh";
import { Button, Checkbox, Icon, NumberField, ProgressBar, Row, Select, Text, TooltipBubble, toast } from "../../../ui";
import { ColoredText } from "../../ColoredText";
import { t, tr } from "../../i18n";
import { PassiveHover } from "../../PassiveHover";
import { build, pob, reload } from "../../session";

type Goal = "no_loss" | "dps" | "ehp";

/** A number before and after, as POB formats it; `pct` its change. */
type Change = { beforeText: string; afterText: string; pct: number };

type Passive = {
  id: number;
  name: string;
  type: string;
  /** PoE2's weapon set it is of (0: the main tree). */
  set: number;
  attribute?: number;
  /** A refund that changes none of POB's numbers. */
  silent?: boolean;
};

type RespecPlan = {
  remove: Passive[];
  add: Passive[];
  free: number;
  dps: Change;
  ehp: Change;
  minion: boolean;
  sets: { set: number; dps: Change; ehp: Change }[];
  /** All that changes, in POB's words. */
  lines: string[];
};

type RespecAnswer = {
  stale?: boolean;
  noDamage?: boolean;
  progress?: number;
  done?: boolean;
  complete?: boolean;
  waiting?: { id: number; name: string; conditions: string[] }[];
  unknown?: { id: number; name: string }[];
  plan?: RespecPlan;
};

/** How long a search may calculate, in seconds; and one asked to go on longer. */
const SECONDS = 30;
const LONGER = 120;

/** What a refunded passive's art is tinted: POB's own red of a passive only in the tree compared from. */
const REFUNDED = "#ff0000";

/** The respec of the open build: what is asked, and the plan found. */
export function createRespec() {
  const shown = signal(false);
  const goal = signal<Goal>("dps");
  const points = signal<number | null>(5);
  const waiting = signal(false);
  const progress = signal<number | null>(null);
  const result = signal<RespecAnswer | null>(null);
  /** The build's revision the plan was made on: a plan of an older build is dropped. */
  const madeOn = signal<number | null>(null);
  const failed = signal("");

  let runs = 0;
  const run = async (seconds: number, tries = 3) => {
    const id = ++runs;
    const n = Math.max(1, Math.min(20, Math.round(points() ?? 5)));
    batch(() => {
      progress.set(0);
      failed.set("");
      result.set(null);
      madeOn.set(build.revision());
    });
    try {
      const started = await pob<RespecAnswer>("respec.start", { goal: goal(), points: n, refundWaiting: waiting(), seconds });
      if (id !== runs) return;
      if (started.noDamage) {
        batch(() => {
          failed.set(t("respecNoDamage"));
          progress.set(null);
        });
        return;
      }
      for (;;) {
        const step = await pob<RespecAnswer>("respec.step");
        if (id !== runs) return;
        if (step.stale) {
          // the build changed meanwhile: again, on the build as it is now
          if (tries > 0) void run(seconds, tries - 1);
          else progress.set(null);
          return;
        }
        if (step.done) {
          batch(() => {
            result.set(step);
            madeOn.set(build.revision());
            progress.set(null);
          });
          return;
        }
        progress.set(step.progress ?? 0);
      }
    } catch (e) {
      if (id === runs) {
        batch(() => {
          failed.set(`${t("respecFailed")}: ${String((e as Error)?.message ?? e)}`);
          progress.set(null);
        });
      }
    }
  };
  const stop = () => {
    runs++;
    if (progress() === null) return;
    progress.set(null);
    void pob("respec.stop").catch(() => {});
  };
  const discard = () => {
    stop();
    batch(() => {
      result.set(null);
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
        madeOn.set(null);
      });
    }
  });
  const setShown = (value: boolean) => {
    if (value === shown()) return;
    shown.set(value);
    if (!value) discard();
  };

  const applying = signal(false);
  const apply = async () => {
    const plan = result()?.plan;
    if (!plan || applying()) return;
    applying.set(true);
    build.busy.set(true);
    try {
      const answer = await pob<{ done: boolean }>("respec.apply", {
        remove: plan.remove.map((n) => n.id),
        add: plan.add.map((n) => ({ id: n.id, set: n.set, attribute: n.attribute })),
      });
      if (!answer.done) {
        failed.set(t("respecStale"));
        return;
      }
      discard();
      await pob("settle");
      await reload();
      toast(t("respecApplied"));
    } catch (e) {
      build.error.set(String((e as Error).message ?? e));
    } finally {
      applying.set(false);
      build.busy.set(false);
    }
  };

  const plan = computed(() => (shown() ? result()?.plan : undefined));
  return {
    shown,
    setShown,
    goal,
    points,
    waiting,
    progress,
    result,
    failed,
    run: () => void run(SECONDS),
    longer: () => void run(LONGER),
    stop,
    discard,
    apply: () => void apply(),
    applying,
    /** The passives taken, drawn allocated on the tree. */
    lit: computed(() => {
      const p = plan();
      return p ? new Set(p.add.map((n) => n.id)) : null;
    }),
    /** The passives refunded, drawn red on it. */
    tint: computed(() => {
      const p = plan();
      return p ? new Map(p.remove.map((n) => [n.id, REFUNDED] as [number, string])) : null;
    }),
  };
}

export type Respec = ReturnType<typeof createRespec>;

/** The Tree page's toolbar entry: "Respec". */
export function RespecTools(props: { respec: Respec; onPress?: () => void }) {
  const r = props.respec;
  return (
    <Button
      size="sm"
      variant="default"
      icon="repeat"
      selected={r.shown()}
      label={t("respecTitle")}
      accessibilityLabel={t("respecTitle")}
      tooltip={t("respecHint")}
      onPress={() => {
        props.onPress?.();
        r.setShown(!r.shown());
      }}
    />
  );
}

const NUMERALS = ["", "I", "II", "III"];

function percent(v: number) {
  const s = Math.abs(v) < 0.005 ? "0" : v.toFixed(Math.abs(v) < 10 ? 2 : 1);
  return v >= 0.005 ? `+${s}%` : `${s}%`;
}

function ChangeLine(props: { label: string; change: Change; small?: boolean }) {
  const c = () => props.change;
  const tone = () => (c().pct >= 0.005 ? "positive" : c().pct <= -0.005 ? "negative" : "muted");
  return (
    <View class="flex-row items-center gap-2" accessible accessibilityLabel={`${props.label}: ${c().beforeText} → ${c().afterText}, ${percent(c().pct)}`}>
      <Text variant={props.small ? "caption" : "body"} tone={props.small ? "muted" : "default"} class="flex-1 truncate">
        {props.label}
      </Text>
      <Text variant="mono" tone="muted" class="text-xs">
        {`${c().beforeText} → ${c().afterText}`}
      </Text>
      <Text variant="mono" tone={tone()} class="w-16 text-right text-xs">
        {percent(c().pct)}
      </Text>
    </View>
  );
}

/** Beside the tree: the goal and the points, what to refund and take in order (a press brings it into view), what
 * changes, what was kept and why, and applying or discarding it. */
export function RespecPanel(props: { respec: Respec; onFocus: (id: number) => void; has: (id: number) => boolean }) {
  const r = props.respec;
  const running = () => r.progress() !== null;
  const list = (title: string, passives: Passive[], sign: string) => (
    <If when={passives.length}>
      <View class="gap-0.5 px-1 pt-2" role="list" accessibilityLabel={title}>
        <Text variant="label" tone="muted" class="px-2 pb-1">
          {title}
        </Text>
        <Each of={passives.map((n, i) => ({ ...n, n: i + 1 }))} key={(n) => n.id}>
          {(n) => (
            <Row
              label={`${n().n}. ${sign} ${tr(n().name)}`}
              onPress={() => {
                if (props.has(n().id)) props.onFocus(n().id);
              }}
            >
              <View class="flex-1 flex-row items-center gap-1 py-0.5">
                <Text variant="mono" tone="muted" class="w-6 px-1 text-right text-xs">
                  {String(n().n)}
                </Text>
                <Text variant="mono" tone={sign === "+" ? "positive" : "negative"} class="w-4 text-center text-xs">
                  {sign}
                </Text>
                <View class="flex-1 px-1">
                  <PassiveHover id={n().id} name={n().name}>
                    <Text class="truncate" tone={n().type === "Notable" ? "primary" : "default"}>
                      {tr(n().name)}
                    </Text>
                  </PassiveHover>
                  <If when={n().silent}>
                    <Text variant="caption" tone="warning">
                      {t("respecSilent")}
                    </Text>
                  </If>
                </View>
                <If when={n().set > 0}>
                  <Text variant="caption" tone="muted" class="px-1">
                    {t("respecSet").replace("{n}", NUMERALS[n().set] ?? String(n().set))}
                  </Text>
                </If>
              </View>
            </Row>
          )}
        </Each>
      </View>
    </If>
  );
  return (
    <If when={r.shown()}>
      <View selectable class="w-[460px] border-l border-border bg-card">
        <View class="h-9 flex-row items-center gap-2 border-b border-border px-3">
          <Text variant="heading" class="flex-1 truncate">
            {t("respecTitle")}
          </Text>
          <Button size="sm" variant="ghost" icon="x" label="" accessibilityLabel={t("respecDiscard")} tooltip={t("respecDiscard")} onPress={() => r.setShown(false)} />
        </View>
        <View class="flex-row flex-wrap items-center gap-2 border-b border-border px-3 py-1.5">
          <Select
            class="w-52"
            label={t("respecGoal")}
            value={r.goal()}
            onChange={(v) => r.goal.set(v as Goal)}
            options={[
              { value: "dps", title: t("respecDps") },
              { value: "ehp", title: t("respecEhp") },
              { value: "no_loss", title: t("respecNoLoss") },
            ]}
          />
          <NumberField class="w-20" label={t("respecPoints")} value={r.points()} min={1} max={20} step={1} onChange={(v) => r.points.set(v)} />
          <View class="flex-1" />
          <If when={running()} else={<Button size="sm" variant="default" icon="wand-sparkles" label={t("respecRun")} disabled={build.busy()} onPress={r.run} />}>
            <Button size="sm" variant="default" icon="x" label={t("respecStop")} onPress={r.stop} />
          </If>
          <View tooltip={<TooltipBubble text={t("respecWaitingHint")} />}>
            <Checkbox label={t("respecWaiting")} checked={r.waiting()} onChange={(v) => r.waiting.set(v)} />
          </View>
        </View>
        <If when={running()}>
          <View class="flex-row items-center gap-2 border-b border-border px-3 py-1.5" accessibilityLiveRegion="polite">
            <Text variant="caption" tone="muted" class="shrink-0 font-mono">
              {`${t("respecRunning")}… ${Math.round(r.progress() ?? 0)}%`}
            </Text>
            <ProgressBar class="flex-1" value={(r.progress() ?? 0) / 100} accessibilityLabel={t("respecRunning")} />
          </View>
        </If>
        <If when={r.failed()}>
          <View class="flex-row items-center gap-2 border-b border-border px-3 py-1.5" role="alert">
            <Icon name="triangle-alert" size="sm" tone="destructive" />
            <Text variant="caption" tone="destructive" class="flex-1">
              {r.failed()}
            </Text>
          </View>
        </If>
        <If
          when={r.result()}
          else={
            <View class="flex-1 items-center justify-center p-6">
              <Text tone="muted" class="text-center">
                {running() ? `${t("respecRunning")}…` : t("respecEmpty")}
              </Text>
            </View>
          }
        >
          {(res) => (
            <View class="flex-1">
              <If when={!res().complete}>
                <View class="flex-row items-center gap-2 border-b border-border px-3 py-1.5">
                  <Icon name="triangle-alert" size="sm" tone="warning" />
                  <Text variant="caption" tone="warning" class="flex-1">
                    {res().plan ? t("respecTimeUp") : t("respecTimeUpNone")}
                  </Text>
                  <Button size="sm" variant="ghost" label={t("respecMore")} disabled={build.busy()} onPress={r.longer} />
                </View>
              </If>
              <Scroll class="flex-1">
                <If
                  when={res().plan}
                  else={
                    <If when={res().complete}>
                      <Text tone="muted" class="p-6 text-center">
                        {t("respecNone")}
                      </Text>
                    </If>
                  }
                >
                  {(plan) => (
                    <View>
                      <View class="gap-1 border-b border-border px-3 py-2">
                        <ChangeLine label={plan().minion ? t("respecMinionDamage") : t("respecDamage")} change={plan().dps} />
                        <ChangeLine label={t("planEhp")} change={plan().ehp} />
                        <Each of={plan().sets} key={(s) => s.set}>
                          {(s) => (
                            <View>
                              <ChangeLine small label={`${t("respecSet").replace("{n}", NUMERALS[s().set] ?? String(s().set))} · ${t("respecDamage")}`} change={s().dps} />
                              <ChangeLine small label={`${t("respecSet").replace("{n}", NUMERALS[s().set] ?? String(s().set))} · ${t("planEhp")}`} change={s().ehp} />
                            </View>
                          )}
                        </Each>
                        <If when={plan().free > 0}>
                          <Text variant="caption" tone="positive">
                            {t("respecFree").replace("{n}", String(plan().free))}
                          </Text>
                        </If>
                      </View>
                      {list(t("respecRefund"), plan().remove, "-")}
                      {list(t("respecTake"), plan().add, "+")}
                      <If when={plan().lines.length}>
                        <View class="gap-0.5 px-3 pt-3">
                          <Text variant="label" tone="muted" class="pb-1">
                            {t("respecChanges")}
                          </Text>
                          <Each of={plan().lines.map((text, i) => ({ text, i }))} key={(l) => l.i}>
                            {(l) => <ColoredText text={l().text} class="text-xs" />}
                          </Each>
                        </View>
                      </If>
                    </View>
                  )}
                </If>
                <If when={res().waiting?.length}>
                  <View class="gap-1 px-3 pt-3">
                    <Text variant="label" tone="muted">
                      {t("respecKept")}
                    </Text>
                    <Each of={res().waiting ?? []} key={(w) => w.id}>
                      {(w) => (
                        <Text variant="caption">
                          {`${tr(w().name)}: ${w()
                            .conditions.map((c) => tr(c))
                            .join(", ")}`}
                        </Text>
                      )}
                    </Each>
                  </View>
                </If>
                <If when={res().unknown?.length}>
                  <Text variant="caption" tone="muted" class="px-3 py-3">
                    {t("respecUnknown").replace("{n}", String(res().unknown?.length ?? 0))}
                  </Text>
                </If>
              </Scroll>
              <If when={res().plan}>
                <View class="gap-1.5 border-t border-border px-3 py-2">
                  <Text variant="caption" tone="muted">
                    {t("respecBest")}
                  </Text>
                  <View class="flex-row items-center justify-end gap-2">
                    <Button size="sm" variant="ghost" label={t("respecDiscard")} onPress={r.discard} />
                    <Button size="sm" variant="primary" label={t("respecApply")} tooltip={t("respecApplyHint")} busy={r.applying()} disabled={running() || build.busy()} onPress={r.apply} />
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
