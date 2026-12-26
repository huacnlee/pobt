// The Items page's runes (Path of Exile 2): what other runes and soul cores would do in the sockets of the equipped items,
// each tried by Path of Building on the whole build (service/runes.lua), a step a request; the build stays as it was until
// one is applied (one undoable change, then searched again: what is left to gain has changed).
//
// Motion inventory:
// - Searching: the progress bar grows with the runes tried (GROW, 360 ms).
import { cleanup, Scroll, signal, View } from "nsh";
import { Badge, Button, Card, Checkbox, Empty, Icon, Modal, ProgressBar, Segmented, Text, toast } from "../../../ui";
import { GameArt } from "../../art";
import { tr } from "../../i18n";
import { build, change, pob } from "../../session";
import { itemTitle, rarityOf } from "./data";
import { RARITY_TEXT } from "./ItemTip";
import { type RuneKey, us } from "./rune-strings";

type Goal = "dps" | "ehp" | "both";
type Change = { socket: number; from?: string; to: string; lines: string[] };
type Option = {
  runes: string[];
  changes: Change[];
  dps: number;
  ehp: number;
  gain: number;
  destroys: number;
  stats: { stat: string; label: string; delta: number }[];
  cheaper?: { runes: string[]; swaps: { from: string; to: string }[] };
  conditions?: string[];
  met?: number;
};
type RuneItem = {
  slot: string;
  label: string;
  id: number;
  name: string;
  title?: string;
  base?: string;
  rarity: string;
  corrupted: boolean;
  empty: number;
  runes: string[];
  bound: boolean[];
  reason?: "bound" | "corrupted" | "unknown" | "copy" | "nothing";
  options: Option[];
  waiting: Option[];
  kept: { name: string; conditions: string[]; met: number }[];
  refused?: { reason: string; option: Option };
};
type Step = {
  stale?: boolean;
  done?: boolean;
  goal?: Goal;
  dps?: number;
  ehp?: number;
  items?: RuneItem[];
  progress?: { done: number; total: number; slot?: string };
};

const NONE = "None";
const percent = (v: number) => `${v > 0 ? "+" : ""}${v.toFixed(1)}%`;
const toneOf = (v: number) => (v >= 0.05 ? "positive" : v <= -0.05 ? "negative" : "muted");
const REASONS: Record<NonNullable<RuneItem["reason"]>, RuneKey> = { bound: "bound", corrupted: "corruptedReason", unknown: "unknown", copy: "copy", nothing: "nothing" };
const REFUSED: Record<string, RuneKey> = { attributes: "attributes", reservation: "reservation", cost: "cost", resistances: "resistances", ehp: "ehpLoss", dps: "dpsLoss" };
const names = (o: Option) => o.changes.map((c) => tr(c.to)).join(" + ");

export function Runes(props: { open: boolean; onClose: () => void }) {
  const goal = signal<Goal>("dps");
  const resists = signal(true);
  const progress = signal<Step["progress"] | null>(null);
  const result = signal<Step | null>(null);
  const failed = signal("");
  const applying = signal(false);

  let runs = 0;
  const run = async () => {
    const id = ++runs;
    failed.set("");
    result.set(null);
    progress.set({ done: 0, total: 0 });
    try {
      await pob("runes.start", { goal: goal(), resists: resists() });
      while (id === runs) {
        const r = await pob<Step>("runes.step", { budget: 150 });
        if (id !== runs) return;
        if (r.stale) {
          failed.set(us("stale"));
          return;
        }
        if (r.done) {
          result.set(r);
          return;
        }
        progress.set(r.progress ?? null);
      }
    } catch (e) {
      if (id === runs) failed.set(String((e as Error).message ?? e));
    } finally {
      if (id === runs) progress.set(null);
    }
  };
  const stop = () => {
    runs++;
    if (!progress()) return;
    progress.set(null);
    void pob("runes.stop").catch(() => {});
  };
  // closed: the search stops, and what it found goes with it (the build may be another by the next opening)
  const close = () => {
    stop();
    result.set(null);
    failed.set("");
    props.onClose();
  };
  cleanup(stop);

  const apply = async (item: RuneItem, runes: string[]) => {
    applying.set(true);
    try {
      build.error.set("");
      await change("runes.apply", { slot: item.slot, runes, now: item.runes });
      if (build.error()) {
        failed.set(build.error());
        return;
      }
      toast(us("applied"), "success");
      void run();
    } finally {
      applying.set(false);
    }
  };

  return (
    <Modal
      open={props.open}
      onOpenChange={(o) => !o && close()}
      title={us("title")}
      description={us("description")}
      class="w-[860px]"
      footer={<Button label={us("close")} onPress={close} />}
    >
      <View class="flex-row flex-wrap items-center gap-3">
        <Text variant="label" tone="muted">
          {us("rankBy")}
        </Text>
        <Segmented
          label={us("rankBy")}
          value={goal()}
          onChange={(v) => {
            goal.set(v);
            // what is shown was ranked by the other
            if (progress() || result()) void run();
          }}
          items={(["dps", "ehp", "both"] as const).map((g) => ({ value: g, label: us(g) }))}
        />
        <Checkbox
          label={us("keepResists")}
          checked={resists()}
          onChange={(on) => {
            resists.set(on);
            if (progress() || result()) void run();
          }}
        />
        <View class="flex-1" />
        <If
          when={progress()}
          else={<Button variant="primary" icon="search" label={us(result() ? "again" : "run")} disabled={applying()} onPress={() => void run()} />}
        >
          <Button icon="x" label={us("stop")} onPress={stop} />
        </If>
      </View>
      <View class="flex-row items-center gap-2">
        <Icon name="triangle-alert" size="xs" tone="warning" />
        <Text variant="caption" tone="warning" class="flex-1">
          {us("destroys")}
        </Text>
      </View>
      <If when={progress()}>
        {(p) => (
          <View class="flex-row items-center gap-2">
            <ProgressBar class="flex-1" value={p().total ? p().done / p().total : null} accessibilityLabel={us("title")} />
            <Text variant="caption" tone="muted">
              {p().slot ? us("searching", tr(p().slot)) : us("preparing")}
            </Text>
          </View>
        )}
      </If>
      <If when={failed()}>
        <Text tone="destructive">{failed()}</Text>
      </If>
      <If when={result()} else={<Empty class="h-60" icon="gem" title={us("title")} description={us("idle")} />}>
        {(r) => (
          <If when={r().items?.length} else={<Empty class="h-60" icon="gem" title={us("none")} description={us("noneHint")} />}>
            <If when={!r().dps}>
              <Text variant="caption" tone="warning">
                {us("noDamage")}
              </Text>
            </If>
            <Scroll class="h-[460px] shrink" contentClass="gap-3">
              <Each of={r().items!} key={(i) => i.slot}>
                {(item) => <ItemRunes item={item()} busy={applying()} onApply={(runes) => void apply(item(), runes)} />}
              </Each>
            </Scroll>
          </If>
        )}
      </If>
    </Modal>
  );
}

/** An item: its runes now, the best of others for it, and what the numbers do not say. */
function ItemRunes(props: { item: RuneItem; busy: boolean; onApply: (runes: string[]) => void }) {
  return (
    <Card bodyClass="gap-2 p-3">
      <View class="flex-row flex-wrap items-center gap-2">
        <GameArt name={props.item.title ?? props.item.name} base={props.item.base} unique={rarityOf(props.item.rarity) === "unique"} size={28} />
        <Text variant="caption" tone="muted">
          {tr(props.item.label)}
        </Text>
        <Text class={`shrink truncate font-medium ${RARITY_TEXT[rarityOf(props.item.rarity)]}`}>{itemTitle(props.item)}</Text>
        <View class="flex-1" />
        <If when={props.item.empty}>
          <Badge tone="primary" label={us("empty", props.item.empty)} />
        </If>
        <If when={props.item.corrupted}>
          <Badge tone="warning" label={us("corrupted")} />
        </If>
      </View>
      <View class="flex-row flex-wrap items-center gap-x-3 gap-y-1">
        <Each of={props.item.runes}>
          {(name, i) => (
            <View class="flex-row items-center gap-1">
              <RuneName name={name() === NONE ? undefined : name()} muted />
              <If when={props.item.bound[i()]}>
                <Icon name="lock" size="xs" tone="muted" />
              </If>
            </View>
          )}
        </Each>
      </View>
      <If when={props.item.reason} else={
        <>
          <If when={props.item.options.length} else={<Text variant="caption" tone="muted">{us("noGain")}</Text>}>
            <Each of={props.item.options}>{(o) => <OptionRow option={o()} busy={props.busy} onApply={props.onApply} />}</Each>
          </If>
          <If when={props.item.refused}>
            {(x) => (
              <Text variant="caption" tone="muted">
                {`${us("refused", `${names(x().option)} (${us("dps")} ${percent(x().option.dps)}, ${us("ehp")} ${percent(x().option.ehp)})`)}${us(REFUSED[x().reason] ?? "attributes")}`}
              </Text>
            )}
          </If>
          <Each of={props.item.kept}>
            {(k) => (
              <Text variant="caption" tone="warning">
                {`${us("kept", tr(k().name))}${k().conditions.map((c) => tr(c)).join(", ")} (${percent(k().met)})`}
              </Text>
            )}
          </Each>
          <If when={props.item.waiting.length}>
            <Text variant="label" tone="muted">
              {us("waiting")}
            </Text>
            <Each of={props.item.waiting}>{(o) => <OptionRow option={o()} busy={props.busy} onApply={props.onApply} />}</Each>
          </If>
        </>
      }>
        {(reason) => (
          <Text variant="caption" tone="muted">
            {us(REASONS[reason()])}
          </Text>
        )}
      </If>
    </Card>
  );
}

function RuneName(props: { name?: string; muted?: boolean }) {
  return (
    <If when={props.name} else={<Text class="text-sm" tone="muted">{us("emptySocket")}</Text>}>
      {(name) => (
        <View class="flex-row items-center gap-1">
          <GameArt name={name()} size={20} />
          <Text class="text-sm" tone={props.muted ? "muted" : "default"}>
            {tr(name())}
          </Text>
        </View>
      )}
    </If>
  );
}

/** Runes to put in: what goes for what, what it changes, the lower tiers that give the same. */
function OptionRow(props: { option: Option; busy: boolean; onApply: (runes: string[]) => void }) {
  return (
    <View class="flex-row items-center gap-3 rounded-sm border-t border-border pt-2" testID="rune-option">
      <View class="flex-1 gap-1">
        <Each of={props.option.changes}>
          {(c) => (
            <View class="gap-0.5">
              <View class="flex-row flex-wrap items-center gap-2">
                <RuneName name={c().from} muted />
                <Icon name="arrow-right" size="xs" tone="primary" />
                <RuneName name={c().to} />
              </View>
              <Text variant="caption" tone="muted">
                {c().lines.map((l) => tr(l)).join(" / ")}
              </Text>
            </View>
          )}
        </Each>
        <If when={props.option.conditions?.length}>
          <Text variant="caption" tone="warning">
            {`${us("withCondition", percent(props.option.met ?? 0))}${props.option.conditions!.map((c) => tr(c)).join(", ")}`}
          </Text>
        </If>
        <If when={props.option.stats.length}>
          <Text variant="caption" tone="muted">
            {props.option.stats.map((x) => `${tr(x.label)} ${x.delta > 0 ? "+" : ""}${Math.round(x.delta)}`).join("  ·  ")}
          </Text>
        </If>
        <If when={props.option.cheaper}>
          {(low) => (
            <View class="flex-row flex-wrap items-center gap-2">
              <Text variant="caption" tone="positive">
                {us("same", low().swaps.map((x) => tr(x.to)).join(" + "))}
              </Text>
              <Button size="sm" variant="ghost" label={us("applySame")} disabled={props.busy} onPress={() => props.onApply(low().runes)} />
            </View>
          )}
        </If>
      </View>
      <View class="w-32 items-end">
        <Text variant="mono" class="text-xs" tone={toneOf(props.option.dps)}>
          {`${us("dps")} ${percent(props.option.dps)}`}
        </Text>
        <Text variant="mono" class="text-xs" tone={toneOf(props.option.ehp)}>
          {`${us("ehp")} ${percent(props.option.ehp)}`}
        </Text>
        <If when={props.option.destroys}>
          <Text variant="caption" tone="warning">
            {us("lost", props.option.destroys)}
          </Text>
        </If>
      </View>
      <Button size="sm" label={us("apply")} disabled={props.busy} onPress={() => props.onApply(props.option.runes)} />
    </View>
  );
}
