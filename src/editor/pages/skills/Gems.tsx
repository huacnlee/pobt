// The support gem optimiser of the Skills page: for the shown socket group, every support Path of Building's gem list
// offers that can link to its skill, ranked by what it adds when POB calculates the skill again with it (service/
// gems.lua: GemSelectControl:CalcOutputWithThisGem, the value POB's gem list sorts by), added to the group or in place
// of each of its supports, or every support slot searched together ("Whole link", Link.tsx). Every number is POB's;
// choosing one goes through the Skills tab (skills.setGem).
//
// Motion inventory:
// - Calculating: the progress bar grows with the gems done (GROW, 360 ms); rows take their place by value as they
//   arrive, without motion (dense data).
// - Mode and value: Segmented slides (built in); the list is calculated again.
// - Rows: POB's tooltip beside the pointer (HoverCard, opacity 120).
// All transitions carry `motion-reduce:` through the ui layer.
import { computed, effect, signal, View } from "nsh";
import { later } from "../../../ui/later";
import { Badge, Button, Empty, Icon, Input, Modal, ModalScroll, ProgressBar, Segmented, Select, Text, toast } from "../../../ui";
import { language, t, tr } from "../../i18n";
import { change, pob } from "../../session";
import { arr, askWaits, type Attr, fill, resourceName, type TipLine, type Waits, waitsText } from "./data";
import { LinkSearch } from "./Link";
import { GemSocket, SocketName, SupportLine } from "./SupportLine";
import { PobHover } from "./Tip";

type Candidate = { id: string; art?: string; name: string; attr: Attr; variant?: "awakened" | "transfigured" | "exceptional"; level: number; tags: string };
type Slot = { slot: number; id?: string; name: string; attr: Attr; level?: number; quality?: number; enabled: boolean };
type Candidates = {
  group: number;
  skills: Slot[];
  supports: Slot[];
  candidates: Candidate[];
  quality: number;
  fields: { type: string; label: string }[];
  field: string;
  base: number;
  baseText: string;
};
type Cost = { resource: string; text: string; base: number; value: number };
type Result = {
  id: string;
  value: number;
  text: string;
  delta: number;
  deltaText: string;
  pct: string;
  costs: Cost[];
  level: number;
  quality: number;
  slot?: number;
  replaces?: string;
  /** The support itself adds nothing: it may wait for something the configuration has off. */
  idle?: boolean;
};
type Mode = "add" | "replace" | "link";

/** Gems asked for in one request: POB answers each within a frame or two, so the window never waits long. */
const CHUNK = 6;

const VARIANT: Record<NonNullable<Candidate["variant"]>, "gemOptAwakened" | "gemOptTransfigured" | "gemOptExceptional"> = {
  awakened: "gemOptAwakened",
  transfigured: "gemOptTransfigured",
  exceptional: "gemOptExceptional",
};

export function GemOptimiser(props: { group: number | null; onClose: () => void; onApplied: () => void }) {
  const data = signal<Candidates | null>(null);
  const mode = signal<Mode>("add");
  const field = signal("");
  const filter = signal("");
  const results = signal<Map<string, Result>>(new Map());
  const progress = signal<{ done: number; total: number } | null>(null);
  /** What the supports that add nothing wait for, by id, asked once all are ranked. */
  const waits = signal<Map<string, Waits>>(new Map());
  const checking = signal(false);
  const failed = signal("");
  const applying = signal("");

  let runs = 0;
  const run = async (group: number, m: Mode, f: string) => {
    const id = ++runs;
    failed.set("");
    results.set(new Map());
    waits.set(new Map());
    checking.set(false);
    try {
      const c = await pob<Candidates>("gems.candidates", { group });
      if (id !== runs) return;
      data.set(c);
      const value = f || c.field;
      if (!f) field.set(c.field);
      // the whole link is searched when asked (Link.tsx)
      if (m === "link") return;
      if (m === "replace" && c.supports.length === 0) {
        progress.set(null);
        return;
      }
      const ids = c.candidates.map((g) => g.id);
      progress.set({ done: 0, total: ids.length });
      for (let i = 0; i < ids.length; i += CHUNK) {
        const r = await pob<{ results: Result[] }>("gems.evaluate", { group, ids: ids.slice(i, i + CHUNK), mode: m, field: value });
        if (id !== runs) return;
        const next = new Map(results());
        for (const x of r.results) next.set(x.id, x);
        results.set(next);
        progress.set({ done: Math.min(ids.length, i + CHUNK), total: ids.length });
      }
      const idle = [...results().values()].filter((x) => x.idle).map((x) => ({ id: x.id, slot: x.slot }));
      if (!idle.length) return;
      checking.set(true);
      progress.set({ done: 0, total: idle.length });
      await askWaits(
        group,
        value,
        idle,
        () => id === runs,
        (list) => waits.set(new Map([...waits(), ...list.map((w) => [w.id!, w] as const)])),
        (done) => progress.set({ done, total: idle.length }),
      );
    } catch (e) {
      if (id === runs) failed.set(String((e as Error).message ?? e));
    } finally {
      if (id === runs) progress.set(null);
    }
  };

  // a new search when the dialog opens on a group, or the mode or the value changes
  effect(() => {
    const group = props.group;
    const m = mode();
    const f = field();
    if (group === null) {
      runs++;
      return;
    }
    later(() => run(group, m, f));
  });

  const byId = computed(() => new Map((data()?.candidates ?? []).map((c) => [c.id, c] as const)));
  const rows = computed(() => {
    language();
    const q = filter().trim().toLowerCase();
    const list = (data()?.candidates ?? []).filter((c) => !q || c.name.toLowerCase().includes(q) || tr(c.name).toLowerCase().includes(q));
    const r = results();
    const w = waits();
    return list
      .filter((c) => r.has(c.id))
      // of those worth the same now, the ones that would add most with what they wait for first
      .sort((a, b) => r.get(b.id)!.value - r.get(a.id)!.value || (w.get(b.id)?.met ?? 0) - (w.get(a.id)?.met ?? 0))
      .map((c) => c.id);
  });
  const fieldItems = () => (data()?.fields ?? []).map((f) => ({ value: f.type, title: tr(f.label) }));
  const fieldLabel = () => tr(data()?.fields.find((f) => f.type === (field() || data()?.field))?.label ?? "");

  const apply = async (c: Candidate, r: Result) => {
    if (props.group === null) return;
    applying.set(c.id);
    try {
      await change("skills.setGem", { group: props.group, id: c.id, gem: mode() === "replace" ? r.slot : undefined });
      toast(fill(t("gemOptApplied"), { name: tr(c.name) }));
      props.onApplied();
      props.onClose();
    } finally {
      applying.set("");
    }
  };

  const close = () => {
    runs++;
    filter.set("");
    props.onClose();
  };

  return (
    <Modal
      open={props.group !== null}
      onOpenChange={(open) => open || close()}
      title={t("gemOptTitle")}
      description={t("gemOptNote")}
      class="w-[760px]"
    >
      <View class="gap-2">
        <View class="flex-row flex-wrap items-center gap-2">
          <Segmented<Mode>
            label={t("gemOptMode")}
            items={[
              { value: "add", label: t("gemOptAdd") },
              { value: "replace", label: t("gemOptReplace") },
              { value: "link", label: t("gemOptLink") },
            ]}
            value={mode()}
            onChange={(v) => mode.set(v as Mode)}
          />
          <Text variant="caption" tone="muted">
            {t("gemOptRankBy")}
          </Text>
          <Select class="w-40" options={fieldItems()} value={field() || data()?.field || null} label={t("gemOptRankBy")} onChange={(v) => field.set(v)} />
          <If when={mode() !== "link"}>
            <Input class="flex-1" icon="search" value={filter()} onChange={(v) => filter.set(v)} placeholder={t("gemOptFilter")} accessibilityLabel={t("gemOptFilter")} />
          </If>
        </View>

        {/* the group as it is: its skill, its supports, the value now */}
        <If when={data()}>
          <View class="flex-row flex-wrap items-center gap-x-3 gap-y-1">
            <Each of={arr(data()?.skills)}>{(g) => <SocketName name={g().name} attr={g().attr} />}</Each>
            <SupportLine supports={arr(data()?.supports).map((g) => ({ name: g.name, attr: g.attr, off: !g.enabled }))} />
            <View class="flex-1" />
            <Text variant="caption" tone="muted">
              {`${fieldLabel()} ${t("gemOptNow")}`}
            </Text>
            <Text variant="mono">{data()?.baseText ?? ""}</Text>
          </View>
        </If>

        <If when={progress()}>
          {(p) => (
            <View class="flex-row items-center gap-2">
              <ProgressBar class="flex-1" value={p().total ? p().done / p().total : null} accessibilityLabel={t("gemOptProgress")} />
              <Text variant="caption" tone="muted">
                {checking() ? `${t("gemOptChecking")} ` : ""}
                {fill(t("gemOptProgressOf"), { done: p().done, total: p().total })}
              </Text>
            </View>
          )}
        </If>

        <If when={failed()}>
          <Text tone="destructive">{failed()}</Text>
        </If>

        <If when={mode() === "link" && data() && props.group !== null}>
          <LinkSearch
            group={props.group ?? 0}
            supports={data()?.supports ?? []}
            field={field() || data()?.field || ""}
            fieldLabel={fieldLabel()}
            onApplied={props.onApplied}
            onClose={close}
          />
        </If>

        <If
          when={mode() !== "link" && (rows().length || progress())}
          else={
            <If when={mode() !== "link" && data() && !failed()}>
              <Empty
                icon="sparkles"
                title={mode() === "replace" && data()?.supports.length === 0 ? t("gemOptNoSupports") : t("gemOptEmpty")}
                description={t("gemOptEmptyHint")}
              />
            </If>
          }
        >
          <ModalScroll class="h-[460px]" contentClass="pb-1">
            <View>
              <Each of={rows()}>
                {(id) => (
                  <ResultRow
                    rank={rows().indexOf(id()) + 1}
                    candidate={byId().get(id())!}
                    result={results().get(id())!}
                    old={mode() === "replace" ? arr(data()?.supports).find((g) => g.slot === results().get(id())?.slot) : undefined}
                    waits={waits().get(id())}
                    group={props.group ?? 0}
                    mode={mode()}
                    busy={applying() === id()}
                    disabled={!!applying()}
                    onApply={() => void apply(byId().get(id())!, results().get(id())!)}
                  />
                )}
              </Each>
            </View>
          </ModalScroll>
        </If>
      </View>
    </Modal>
  );
}

/** A support's place in the ranking: its name, variant, the level and quality it was tried at (and the support it
 * would replace), POB's value with it and what changes, its costs; POB's comparison on hover. */
function ResultRow(props: {
  rank: number;
  candidate: Candidate;
  result: Result;
  /** The support it would take the place of. */
  old?: Slot;
  waits?: Waits;
  group: number;
  mode: Mode;
  busy: boolean;
  disabled: boolean;
  onApply: () => void;
}) {
  const r = () => props.result;
  const c = () => props.candidate;
  const tone = () => (r().delta > 0 ? "positive" : r().delta < 0 ? "negative" : "muted");
  const load = (): Promise<TipLine[]> =>
    pob<{ lines: TipLine[] }>("gems.compare", { group: props.group, id: c().id, slot: props.mode === "replace" ? r().slot : undefined }).then((x) => x.lines);
  return (
    <PobHover id={() => `gemopt|${props.group}|${props.mode}|${c().id}|${r().slot ?? ""}`} load={load}>
      <View class="min-h-12 flex-row items-center gap-3 border-b border-border/60 px-2 py-1.5">
        <Text variant="mono" tone="muted" class="w-6 text-right text-xs">
          {String(props.rank)}
        </Text>
        {/* the gem that goes, the gem that comes */}
        <If when={props.old}>
          {(o) => (
            <>
              <GemSocket name={o().name} attr={o().attr} size={28} off />
              <Icon name="arrow-right" size="xs" tone="muted" />
            </>
          )}
        </If>
        <GemSocket name={c().name} art={c().art} attr={c().attr} size={36} />
        <View class="flex-1 gap-0.5">
          <View class="flex-row items-center gap-1.5">
            <Text class="truncate">{tr(c().name)}</Text>
            <If when={c().variant}>{(v) => <Badge label={t(VARIANT[v()])} tone="primary" />}</If>
          </View>
          <Text variant="caption" tone="muted" class="truncate">
            {[
              fill(t("gemOptLevel"), { level: r().level, quality: r().quality }),
              r().replaces ? fill(t("gemOptFor"), { name: tr(r().replaces) }) : "",
              ...r().costs.map((x) => `${resourceName(x.resource)} ${x.text}`),
            ]
              .filter(Boolean)
              .join(" · ")}
          </Text>
          <If when={props.waits}>
            {(w) => (
              <Text variant="caption" tone="warning">
                {waitsText(w())}
              </Text>
            )}
          </If>
        </View>
        <View class="w-40 items-end">
          <Text variant="mono" tone={tone()} class="text-base">
            {r().pct}
          </Text>
          <Text variant="mono" tone="muted">
            {`${r().deltaText} · ${r().text}`}
          </Text>
        </View>
        <Button variant="default" label={t("gemOptApply")} busy={props.busy} disabled={props.disabled} onPress={props.onApply} />
      </View>
    </PobHover>
  );
}
