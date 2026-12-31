// The support gem optimiser's "Whole link": every support slot of the group searched together (service/gems.lua
// `linkStart`, `linkStep`): each slot tried with every support while the others hold the best link found so far, two
// passes, a change kept only when it gains enough and keeps attributes, reservations and costs payable. The search runs
// a step a request, so POB answers the page in between; the build stays as it was until the link is applied
// (`applyLink`: each gem chosen in its slot's selector, one undoable change). Every number is POB's.
//
// Motion inventory:
// - Searching: the progress bar grows with the candidates tried (GROW, 360 ms).
// - The best links: cards wash on hover and press (WASH, 120 ms); the chosen one has the brass edge.
// All transitions carry `motion-reduce:` through the ui layer.
import { cleanup, effect, signal, View } from "nsh";
import { later } from "../../../ui/later";
import { Button, Checkbox, Empty, Icon, NumberField, ProgressBar, Text, toast } from "../../../ui";
import { Diamond, Plate, SectionTitle } from "../../../ui/motif";
import { t, tr } from "../../i18n";
import { change, pob } from "../../session";
import { arr, askWaits, type Attr, fill, resourceName, s as say, type Waits, waitsText } from "./data";
import { GemSocket, GROOVE, GROOVE_SHADOW, SocketName } from "./SupportLine";

type Slot = { slot: number; id?: string; name: string; attr: Attr; enabled: boolean };
type Cost = { resource: string; text: string };
type LinkGem = { id?: string; art?: string; name: string; attr: Attr; level: number; quality: number };
type Summary = {
  value: number;
  text: string;
  delta: number;
  deltaText: string;
  pct: string;
  ehpText: string;
  ehpDelta: number;
  ehpDeltaText: string;
  costs: Cost[];
};
type Alternative = Summary & { gems: (LinkGem & { slot: number; replaces: string })[] };
type GroupResult = Summary & {
  group: number;
  baseText: string;
  baseEHPText: string;
  changed: boolean;
  slots: {
    slot: number;
    locked: boolean;
    /** Not searched: locked, or kept for what it waits for. */
    kept: boolean;
    waits?: Waits;
    enabled: boolean;
    changed: boolean;
    from: LinkGem;
    to: LinkGem;
    gain?: { delta: number; deltaText: string; pct: string };
  }[];
  alternatives: Alternative[];
};
type Step = {
  stale?: boolean;
  done?: boolean;
  groups?: GroupResult[];
  progress?: { done: number; total: number; pass: number; slot: number | null };
};

const toneOf = (delta: number) => (delta > 0 ? "positive" : delta < 0 ? "negative" : "muted");

export function LinkSearch(props: { group: number; supports: Slot[]; field: string; fieldLabel: string; onApplied: () => void; onClose: () => void }) {
  const locked = signal<Set<number>>(new Set());
  // the supports that wait for something the configuration has off, or whose worth POB does not know (by slot): kept
  // unless released
  const waits = signal<Map<number, Waits>>(new Map());
  const released = signal<Set<number>>(new Set());
  const kept = (slot: number) => locked().has(slot) || (waits().has(slot) && !released().has(slot));
  const minGain = signal<number | null>(1);
  const maxCost = signal<number | null>(null);
  const progress = signal<Step["progress"] | null>(null);
  const result = signal<GroupResult | null>(null);
  const chosen = signal(0);
  const failed = signal("");
  const applying = signal(-1);

  let asks = 0;
  const ask = async (group: number, field: string, slots: number[]) => {
    const id = ++asks;
    waits.set(new Map());
    try {
      await askWaits(
        group,
        field,
        slots.map((slot) => ({ slot })),
        () => id === asks,
        (list) => waits.set(new Map([...waits(), ...list.map((w) => [w.slot!, w] as const)])),
      );
    } catch {
      // the search asks again itself, and says what is wrong
    }
  };
  effect(() => {
    const { group, field } = props;
    const slots = props.supports.filter((g) => g.enabled).map((g) => g.slot);
    later(() => ask(group, field, slots));
  });

  let runs = 0;
  const run = async () => {
    const id = ++runs;
    failed.set("");
    result.set(null);
    progress.set({ done: 0, total: 0, pass: 1, slot: null });
    try {
      await pob("gems.linkStart", {
        group: props.group,
        locked: [...locked()],
        release: [...released()],
        field: props.field || undefined,
        minGain: minGain() ?? 0,
        maxCostIncrease: maxCost() ?? undefined,
      });
      for (;;) {
        if (id !== runs) return;
        const r = await pob<Step>("gems.linkStep", { budget: 150 });
        if (id !== runs) return;
        if (r.stale) {
          failed.set(t("gemOptLinkStale"));
          return;
        }
        if (r.done) {
          result.set(r.groups?.[0] ?? null);
          chosen.set(0);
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
    progress.set(null);
    void pob("gems.linkStop").catch(() => {});
  };

  // the dialog closed, or another way of searching chosen: the search stops
  cleanup(() => {
    asks++;
    if (progress()) stop();
  });

  const apply = async (i: number) => {
    const alt = result()?.alternatives[i];
    if (!alt || applying() >= 0) return;
    applying.set(i);
    try {
      await change("gems.applyLink", { group: props.group, gems: alt.gems.map((g) => ({ slot: g.slot, id: g.id })) });
      toast(fill(t("gemOptLinkApplied"), { count: alt.gems.length }));
      props.onApplied();
      props.onClose();
    } finally {
      applying.set(-1);
    }
  };

  const toggle = (slot: number, on: boolean) => {
    const next = new Set(locked());
    if (on) next.add(slot);
    else next.delete(slot);
    locked.set(next);
    if (!waits().has(slot)) return;
    const free = new Set(released());
    if (on) free.delete(slot);
    else free.add(slot);
    released.set(free);
  };

  // the slots of link `i`: the group's supports, each with the gem it would hold
  const slotsOf = (i: number) => {
    const r = result();
    const alt = r?.alternatives[i];
    if (!r) return [];
    return arr(r.slots).map((s) => {
      const to = alt?.gems.find((g) => g.slot === s.slot);
      return { ...s, to: to ?? s.from, changed: !!to, gain: i === 0 ? s.gain : undefined };
    });
  };

  return (
    <View class="gap-2">
      <Text variant="caption" tone="muted">
        {t("gemOptLinkNote")}
      </Text>

      {/* what to search with: the supports kept, the least gain, the most a cost may rise */}
      <If when={!result()}>
        <View class="gap-0.5">
          <Each of={props.supports}>
            {(g) => (
              <View class="min-h-10 flex-row items-center gap-2 border-b border-border/60 px-2" classList={{ "opacity-50": !g().enabled }}>
                <SocketName name={g().name} attr={g().attr} />
                <View class="flex-1">
                  <WaitsNote waits={waits().get(g().slot)} />
                </View>
                <Checkbox label={t("gemOptLinkKeep")} checked={kept(g().slot)} disabled={!g().enabled || !!progress()} onChange={(on) => toggle(g().slot, on)} />
              </View>
            )}
          </Each>
        </View>
      </If>
      <View class="flex-row flex-wrap items-center gap-2">
        <Text variant="caption" tone="muted">
          {t("gemOptLinkMinGain")}
        </Text>
        <NumberField class="w-24" label={t("gemOptLinkMinGain")} value={minGain()} min={0} step={0.5} suffix="%" onChange={(v) => minGain.set(v)} />
        <Text variant="caption" tone="muted">
          {t("gemOptLinkMaxCost")}
        </Text>
        <NumberField class="w-24" label={t("gemOptLinkMaxCost")} value={maxCost()} min={0} step={5} suffix="%" placeholder={t("gemOptLinkNoLimit")} onChange={(v) => maxCost.set(v)} />
        <View class="flex-1" />
        <If
          when={progress()}
          else={<Button icon="sparkles" label={t("gemOptLinkRun")} disabled={!props.supports.length || applying() >= 0} onPress={() => void run()} />}
        >
          <Button variant="default" icon="x" label={t("gemOptLinkStop")} onPress={stop} />
        </If>
      </View>

      <If when={progress()}>
        {(p) => (
          <View class="flex-row items-center gap-2">
            <ProgressBar class="flex-1" value={p().total ? p().done / p().total : null} accessibilityLabel={t("gemOptProgress")} />
            <Text variant="caption" tone="muted">
              {p().slot ? fill(t("gemOptLinkPass"), { pass: p().pass, slot: p().slot ?? "" }) : t("gemOptProgress")}
            </Text>
          </View>
        )}
      </If>

      <If when={failed()}>
        <Text tone="destructive">{failed()}</Text>
      </If>

      <If when={!result() && !progress() && !failed()}>
        <Empty icon="link" title={props.supports.length ? t("gemOptLinkRun") : t("gemOptNoSupports")} description={t("gemOptLinkIdle")} />
      </If>

      <If when={result()}>
        {(r) => (
          <View class="gap-2">
            <If
              when={r().alternatives.length}
              else={<Empty icon="search" title={t("gemOptLinkNone")} description={t("gemOptLinkNoneHint")} />}
            >
              {/* the best whole links POB calculated in full, each as the rail it would be */}
              <SectionTitle title={t("gemOptLinkBest")} />
              <View class="gap-1.5">
                <Each of={r().alternatives.map((_, i) => i)}>
                  {(i) => (
                    <If when={r().alternatives[i()]}>
                      {(alt) => (
                        <View class="flex-row items-center gap-3">
                          <Plate
                            chosen={chosen() === i()}
                            onChoose={() => chosen.set(i())}
                            label={`${alt().pct}: ${slotsOf(i())
                              .map((x) => tr(x.to.name))
                              .join(", ")}`}
                            class="min-w-0 flex-1 flex-row items-center gap-4 px-3 py-2"
                          >
                            <LinkRail slots={slotsOf(i())} />
                            <View class="flex-1" />
                            <View class="items-end">
                              <Text variant="mono" tone={toneOf(alt().delta)} class={i() === 0 ? "text-xl" : "text-base"}>
                                {alt().pct}
                              </Text>
                              <Text variant="mono" tone="muted">
                                {alt().text}
                              </Text>
                            </View>
                          </Plate>
                          <Button
                            variant={i() === 0 ? "primary" : "default"}
                            label={t("gemOptApply")}
                            tooltip={t("gemOptLinkApply")}
                            busy={applying() === i()}
                            disabled={applying() >= 0}
                            onPress={() => void apply(i())}
                          />
                        </View>
                      )}
                    </If>
                  )}
                </Each>
              </View>

              {/* before → after of the chosen link */}
              <Totals r={r()} alt={r().alternatives[chosen()]} fieldLabel={props.fieldLabel} />
              <View>
                <Each of={slotsOf(chosen())}>
                  {(s) => (
                    <View class="min-h-10 flex-row items-center gap-2 border-b border-border/60 px-2 py-1" classList={{ "opacity-50": !s().enabled }}>
                      <View class="w-56 flex-row items-center gap-1.5">
                        <SocketName name={s().from.name} attr={s().from.attr} art={s().from.art} muted={s().changed} />
                        <If when={s().kept}>
                          <Icon name="lock" size="xs" tone="muted" />
                        </If>
                      </View>
                      <Icon name="arrow-right" size="xs" tone={s().changed ? "primary" : "muted"} />
                      <View class="flex-1">
                        <If when={s().changed} else={s().waits ? <WaitsNote waits={s().waits} /> : <Text variant="caption" tone="muted">{say("noEffect")}</Text>}>
                          <SocketName name={s().to.name} attr={s().to.attr} art={s().to.art} />
                        </If>
                      </View>
                      <If when={s().changed}>
                        <Text variant="caption" tone="muted">
                          {fill(t("gemOptLevel"), { level: s().to.level, quality: s().to.quality })}
                        </Text>
                      </If>
                      <View class="w-28 items-end">
                        <If when={s().gain}>
                          {(g) => (
                            <Text variant="mono" tone={toneOf(g().delta)} class="text-xs">
                              {`${g().deltaText} (${g().pct})`}
                            </Text>
                          )}
                        </If>
                      </View>
                    </View>
                  )}
                </Each>
              </View>
            </If>
            <View class="flex-row justify-end">
              <Button variant="ghost" label={t("gemOptLinkDiscard")} disabled={applying() >= 0} onPress={() => result.set(null)} />
            </View>
          </View>
        )}
      </If>
    </View>
  );
}

/** Why a support is kept though its number says nothing: what it waits for. */
function WaitsNote(props: { waits?: Waits }) {
  return (
    <If when={props.waits}>
      {(w) => (
        <Text variant="caption" tone="warning">
          {waitsText(w())}
        </Text>
      )}
    </If>
  );
}

/** The value, EHP and costs of the group before and with link `alt`. */
function Totals(props: { r: GroupResult; alt?: Alternative; fieldLabel: string }) {
  const a = () => props.alt ?? props.r;
  return (
    <View class="flex-row flex-wrap items-center gap-x-4 gap-y-1 rounded-sm bg-muted px-2 py-1.5">
      <View class="flex-row items-center gap-1.5">
        <Text variant="caption" tone="muted">
          {props.fieldLabel}
        </Text>
        <Text variant="mono" class="text-sm">{`${props.r.baseText} → ${a().text}`}</Text>
        <Text variant="mono" tone={toneOf(a().delta)} class="text-xs">{`${a().deltaText} (${a().pct})`}</Text>
      </View>
      <View class="flex-row items-center gap-1.5">
        <Text variant="caption" tone="muted">
          {t("gemOptLinkEhp")}
        </Text>
        <Text variant="mono" class="text-sm">{`${props.r.baseEHPText} → ${a().ehpText}`}</Text>
        <If when={a().ehpDelta !== 0}>
          <Text variant="mono" tone={toneOf(a().ehpDelta)} class="text-xs">
            {a().ehpDeltaText}
          </Text>
        </If>
      </View>
      <Each of={a().costs}>
        {(c) => (
          <View class="flex-row items-center gap-1.5">
            <Text variant="caption" tone="muted">
              {resourceName(c().resource)}
            </Text>
            <Text variant="mono" class="text-xs">
              {c().text}
            </Text>
          </View>
        )}
      </Each>
    </View>
  );
}

/** A link as a rail: every slot's gem, a diamond on each that changes. */
function LinkRail(props: { slots: { to: LinkGem; changed: boolean; enabled: boolean }[] }) {
  return (
    <View class={`flex-row items-center gap-1.5 rounded-full border px-2 py-1.5 ${GROOVE}`} style={{ boxShadow: GROOVE_SHADOW }}>
      <Each of={props.slots}>
        {(s) => (
          <View class="relative items-center">
            <GemSocket name={s().to.name} art={s().to.art} attr={s().to.attr} size={38} off={!s().enabled} />
            <If when={s().changed}>
              <Diamond filled size={7} class="absolute -bottom-1" />
            </If>
          </View>
        )}
      </Each>
    </View>
  );
}
