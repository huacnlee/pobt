// The minion library of the Skills page: the spectres Path of Building knows (PoE2's beasts for a companion), or the
// minions a skill's own list offers, searchable, each with what it gives the build when chosen for the skill — POB
// calculating the build again with it raised (service/minions.lua) — and chosen as POB's spectre library and its
// sidebar's minion drop-down do. Every number is POB's.
//
// Motion inventory:
// - Calculating: the progress bar grows with the minions done (GROW, 360 ms); rows take their place by value as they
//   arrive, without motion (dense data).
// - Which minions (recommended, all, in the build): Segmented slides (built in); the list is replaced.
// - Rows: POB's tooltip beside the pointer (HoverCard, opacity 120).
// All transitions carry `motion-reduce:` through the ui layer.
import { computed, effect, Scroll, signal, untracked, View } from "nsh";
import { later } from "../../../ui/later";
import { Badge, Button, Empty, IconButton, Input, Modal, ProgressBar, Segmented, Select, Text, toast } from "../../../ui";
import { language, t, tr } from "../../i18n";
import { change, pob } from "../../session";
import type { TipLine } from "./data";
import { PobHover } from "./Tip";

type MinionSkill = { group: number; skill: number; name: string; label: string; library: "spectre" | "beast" | null; minion: string | null; main?: boolean };
type Minion = { id: string; name: string; category: string; recommended: boolean; corpse: boolean; inBuild: boolean };
type Library = {
  skills: MinionSkill[];
  library?: "spectre" | "beast" | null;
  minions?: Minion[];
  current?: string | null;
  fields?: { type: string; label: string }[];
  field?: string;
};
type Result = {
  id: string;
  value: number;
  text: string;
  delta: number;
  deltaText: string;
  pct: string;
  lifeText: string;
  esText: string;
  es: number;
  speedText: string;
};
type Show = "recommended" | "all" | "build";

/** Minions asked for in one request: each is a calculation of the build. */
const CHUNK = 4;

const fill = (text: string, values: Record<string, string | number>) => text.replace(/\{(\w+)\}/g, (_, k: string) => String(values[k] ?? ""));
const keyOf = (s: { group: number; skill: number }) => `${s.group}:${s.skill}`;

/** `group`: the socket group shown on the Skills page, whose minion skill is chosen first; null while closed. */
export function MinionLibrary(props: { open: boolean; group: number; onClose: () => void; onApplied: () => void }) {
  const lib = signal<Library | null>(null);
  const chosen = signal("");
  const show = signal<Show>("recommended");
  const field = signal("");
  const filter = signal("");
  // what was calculated belongs to one skill, value and build: kept with the run it came from, it reads empty once
  // another is chosen
  const runKey = () => `${chosen()}|${field()}|${changes()}`;
  const keyed = <T,>(empty: T) => {
    const held = signal<{ key: string; value: T }>({ key: "", value: empty });
    return Object.assign((): T => (held().key === runKey() ? held().value : empty), {
      set: (value: T) => held.set({ key: untracked(runKey), value }),
    });
  };
  const results = keyed<Map<string, Result>>(new Map());
  const base = keyed("");
  const progress = keyed<{ done: number; total: number } | null>(null);
  const failed = signal("");
  const busy = signal("");
  const changes = signal(0);

  const skill = () => lib()?.skills.find((s) => keyOf(s) === chosen()) ?? null;

  // the skills, and the minions of the chosen one
  let reads = 0;
  effect(() => {
    if (!props.open) {
      reads++;
      return;
    }
    const want = chosen();
    changes();
    const id = ++reads;
    later(async () => {
      failed.set("");
      try {
        const all = await pob<Library>("minions.list", {});
        const pick =
          all.skills.find((s) => keyOf(s) === want) ??
          all.skills.find((s) => s.group === props.group) ??
          all.skills.find((s) => s.main) ??
          all.skills[0];
        if (id !== reads) return;
        if (!pick) {
          lib.set(all);
          return;
        }
        const one = await pob<Library>("minions.list", { group: pick.group, skill: pick.skill });
        if (id !== reads) return;
        lib.set(one);
        if (keyOf(pick) !== want) chosen.set(keyOf(pick));
        if (!one.library && show() === "recommended") show.set("all");
      } catch (e) {
        if (id === reads) failed.set(String((e as Error).message ?? e));
      }
    });
  });

  const listed = computed(() => {
    language();
    const q = filter().trim().toLowerCase();
    const s = show();
    const library = lib()?.library;
    return (lib()?.minions ?? []).filter(
      (m) =>
        (!library || s === "all" || (s === "recommended" ? m.recommended : m.inBuild)) &&
        (!q || m.name.toLowerCase().includes(q) || tr(m.name).toLowerCase().includes(q) || m.category.toLowerCase().includes(q)),
    );
  });
  const rows = computed(() => {
    const r = results();
    return [...listed()].sort((a, b) => (r.get(b.id)?.value ?? -Infinity) - (r.get(a.id)?.value ?? -Infinity) || a.name.localeCompare(b.name));
  });

  // calculates the minions listed, a few at a time
  let runs = 0;
  const rank = async () => {
    const sk = skill();
    if (!sk) return;
    const id = ++runs;
    const ids = listed()
      .map((m) => m.id)
      .filter((m) => !results().has(m));
    failed.set("");
    progress.set({ done: 0, total: ids.length });
    try {
      for (let i = 0; i < ids.length; i += CHUNK) {
        const r = await pob<{ results: Result[]; baseText: string }>("minions.evaluate", {
          group: sk.group,
          skill: sk.skill,
          ids: ids.slice(i, i + CHUNK),
          field: field() || lib()?.field,
        });
        if (id !== runs) return;
        base.set(r.baseText);
        const next = new Map(results());
        for (const x of r.results) next.set(x.id, x);
        results.set(next);
        progress.set({ done: Math.min(ids.length, i + CHUNK), total: ids.length });
      }
    } catch (e) {
      if (id === runs) failed.set(String((e as Error).message ?? e));
    } finally {
      if (id === runs) progress.set(null);
    }
  };

  // a run of another skill, value or build is left behind (its answers dropped)
  effect(() => {
    runKey();
    runs++;
  });

  const apply = async (m: Minion) => {
    const sk = skill();
    if (!sk) return;
    busy.set(m.id);
    try {
      await change("minions.apply", { group: sk.group, skill: sk.skill, id: m.id });
      toast(fill(t("spectreApplied"), { name: tr(m.name) }));
      props.onApplied();
      changes.update((n) => n + 1);
    } finally {
      busy.set("");
    }
  };
  const remove = async (m: Minion) => {
    busy.set(m.id);
    try {
      await change("minions.remove", { library: lib()?.library ?? "spectre", id: m.id });
      props.onApplied();
      changes.update((n) => n + 1);
    } finally {
      busy.set("");
    }
  };

  const close = () => {
    runs++;
    filter.set("");
    props.onClose();
  };

  const skillItems = () =>
    (lib()?.skills ?? []).map((s) => ({ value: keyOf(s), title: `${tr(s.name)}${s.label ? ` — ${s.label.split(", ").map((p) => tr(p)).join(", ")}` : ""}` }));
  const fieldItems = () => (lib()?.fields ?? []).map((f) => ({ value: f.type, title: tr(f.label) }));
  const fieldLabel = () => tr(lib()?.fields?.find((f) => f.type === (field() || lib()?.field))?.label ?? "");
  const unranked = () => listed().filter((m) => !results().has(m.id)).length;

  return (
    <Modal
      open={props.open}
      onOpenChange={(open) => open || close()}
      title={t("spectreTitle")}
      description={t("spectreNote")}
      class="w-[760px]"
      footer={<Button variant="ghost" label={tr("Close")} onPress={close} />}
    >
      <If
        when={lib() === null || (lib()?.skills.length ?? 0) > 0}
        else={<Empty icon="info" title={t("spectreNone")} description={t("spectreNoneHint")} />}
      >
        <View class="gap-2">
          <View class="flex-row flex-wrap items-center gap-2">
            <Select class="h-7 w-72" options={skillItems()} value={chosen() || null} label={t("spectreSkill")} onChange={(v) => chosen.set(v)} />
            <Text variant="caption" tone="muted">
              {t("gemOptRankBy")}
            </Text>
            <Select class="h-7 w-40" options={fieldItems()} value={field() || lib()?.field || null} label={t("gemOptRankBy")} onChange={(v) => field.set(v)} />
          </View>
          <View class="flex-row flex-wrap items-center gap-2">
            <If when={lib()?.library}>
              <Segmented<Show>
                label={t("spectreShow")}
                items={[
                  { value: "recommended", label: t("spectreRecommended") },
                  { value: "all", label: t("spectreAll") },
                  { value: "build", label: t("spectreInBuild") },
                ]}
                value={show()}
                onChange={(v) => show.set(v)}
              />
            </If>
            <Input class="h-7 flex-1" icon="search" value={filter()} onChange={(v) => filter.set(v)} placeholder={t("spectreSearch")} accessibilityLabel={t("spectreSearch")} />
            <Button
              variant="primary"
              size="sm"
              label={fill(t("spectreRank"), { n: unranked() })}
              busy={!!progress()}
              disabled={!skill() || unranked() === 0}
              onPress={() => void rank()}
            />
          </View>

          <View class="flex-row items-center gap-2">
            <Text variant="caption" tone="muted" class="flex-1">
              {fill(t("spectreCount"), { n: listed().length })}
            </Text>
            <If when={base()}>
              <Text variant="caption" tone="muted">
                {`${fieldLabel()} ${t("gemOptNow")}`}
              </Text>
              <Text variant="mono">{base()}</Text>
            </If>
          </View>

          <If when={progress()}>
            {(p) => (
              <View class="flex-row items-center gap-2">
                <ProgressBar class="flex-1" value={p().total ? p().done / p().total : null} accessibilityLabel={t("gemOptProgress")} />
                <Text variant="caption" tone="muted">
                  {fill(t("gemOptProgressOf"), { done: p().done, total: p().total })}
                </Text>
              </View>
            )}
          </If>
          <If when={failed()}>
            <Text tone="destructive">{failed()}</Text>
          </If>

          <Scroll class="h-[400px]">
            <View class="gap-0.5">
              <Each of={rows()} key={(m) => m.id}>
                {(m) => (
                  <MinionRow
                    minion={m()}
                    result={results().get(m().id)}
                    skill={skill()}
                    current={lib()?.current === m().id}
                    library={!!lib()?.library}
                    busy={busy() === m().id}
                    disabled={!!busy()}
                    onApply={() => void apply(m())}
                    onRemove={() => void remove(m())}
                  />
                )}
              </Each>
            </View>
          </Scroll>
        </View>
      </If>
    </Modal>
  );
}

/** A minion: its name and kind, whether the build has it and the skill raises it; once calculated, POB's value with it
 * and the minion's life and speed; POB's minion tooltip and comparison on hover. */
function MinionRow(props: {
  minion: Minion;
  result: Result | undefined;
  skill: MinionSkill | null;
  current: boolean;
  library: boolean;
  busy: boolean;
  disabled: boolean;
  onApply: () => void;
  onRemove: () => void;
}) {
  const m = () => props.minion;
  const r = () => props.result;
  const tone = () => ((r()?.delta ?? 0) > 0 ? "positive" : (r()?.delta ?? 0) < 0 ? "negative" : "muted");
  const load = (): Promise<TipLine[]> =>
    pob<{ lines: TipLine[] }>("minions.compare", { id: m().id, group: props.skill?.group, skill: props.skill?.skill }).then((x) => x.lines);
  return (
    <PobHover id={() => `minion|${props.skill ? keyOf(props.skill) : ""}|${m().id}`} load={load}>
      <View class="min-h-8 flex-row items-center gap-2 rounded-sm border-b border-border px-2 py-1">
        <View class="flex-1 gap-0.5">
          <View class="flex-row items-center gap-1.5">
            <Text class="truncate text-sm" tone={props.current ? "primary" : "default"}>
              {tr(m().name)}
            </Text>
            <If when={props.current}>
              <Badge label={t("spectreCurrent")} tone="primary" />
            </If>
            <If when={m().inBuild && !props.current}>
              <Badge label={t("spectreInBuild")} />
            </If>
            <If when={m().corpse}>
              <Badge label={t("spectreCorpse")} tone="warning" />
            </If>
          </View>
          <Text variant="caption" tone="muted" class="truncate">
            {[
              m().category ? tr(m().category) : "",
              r() ? `${tr("Life")} ${r()!.lifeText}` : "",
              r() && r()!.es > 0 ? `${tr("Energy Shield")} ${r()!.esText}` : "",
              r() ? `${t("spectreSpeed")} ${r()!.speedText}` : "",
            ]
              .filter(Boolean)
              .join(" · ")}
          </Text>
        </View>
        <View class="w-32 items-end">
          <If when={r()} else={<Text variant="caption" tone="muted">—</Text>}>
            <Text variant="mono" class="text-sm">
              {r()?.text ?? ""}
            </Text>
            <Text variant="mono" tone={tone()} class="text-xs">
              {`${r()?.deltaText ?? ""} (${r()?.pct ?? ""})`}
            </Text>
          </If>
        </View>
        <Button size="sm" variant="default" label={t("spectreApply")} busy={props.busy} disabled={props.disabled || props.current || !props.skill} onPress={props.onApply} />
        <View class="w-7">
          <If when={props.library && m().inBuild}>
            <IconButton icon="x" size="sm" label={t("spectreRemove")} disabled={props.disabled} onPress={props.onRemove} />
          </If>
        </View>
      </View>
    </PobHover>
  );
}
