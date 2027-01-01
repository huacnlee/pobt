// The Config page's scenes (service/configsets.lua): Path of Building's own config sets, as the fights the build is
// seen in. Switching, making, renaming, copying and deleting them are POB's own (ConfigTab's set list); a preset sets
// POB's options only, by their ids; a scene goes out and comes in as JSON of POB's option ids and values; the
// comparison is POB calculating the build in each set, the active one left as it was.
import { Clipboard, computed, resource, signal, View } from "nsh";
import { Button, Card, confirm, Field, IconButton, Input, Modal, Select, Text, TextArea, toast } from "../../../ui";
import { ColoredText, plain } from "../../ColoredText";
import { page } from "../../BuildEditor";
import { type StringKey, t, tr } from "../../i18n";
import { build, change, pob } from "../../session";

type SceneSet = { index: number; title: string; active: boolean; changed: number; level?: number };
const sceneLabel = (set: { title: string; level?: number }) => set.level ? `${t("level")} ${set.level} · ${set.title}` : set.title;
type PresetValue = { var: string; value: unknown; label: string; text?: string };
type Preset = { id: string; values: PresetValue[]; dropped: string[] };
type ScenesData = { sets: SceneSet[]; presets: Preset[] };
type Stats = { dps: number; ehp: number; maxHit: number; text: { dps: string; ehp: string; maxHit: string } };
type CompareRow = Stats & { index: number; title: string; active: boolean; level?: number };
type Applied = { applied: string[]; dropped: string[] };
/** A scene as POBT exports it: POB's option ids and values only. */
type SceneJson = { pobtConfigScene: 1; title: string; options: Record<string, unknown> };

const PRESET_NAME: Record<string, StringKey> = {
  dummy: "scenePresetDummy",
  mapping: "scenePresetMapping",
  boss: "scenePresetBoss",
  pinnacle: "scenePresetPinnacle",
  pinnacleShocked: "scenePresetPinnacleShocked",
  uber: "scenePresetUber",
};
const presetName = (id: string) => (PRESET_NAME[id] ? t(PRESET_NAME[id]) : id);
const stripColon = (s: string) => s.replace(/\s*[:：?？]\s*$/, "");
const fill = (text: string, vars: Record<string, string | number>) => text.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ""));

/** What a new scene starts from: a copy of the active one, POB's new set, or a preset on a copy. */
type Start = "copy" | "new" | `preset:${string}`;

/** Bumped after a change POB makes without recalculating (a rename): the strip reads again. */
const tick = signal(0);

export function Scenes() {
  const data = resource(
    () => page() === "config" && build.open() && `${build.revision()}:${tick()}`,
    () => pob<ScenesData>("configsets.read"),
  );
  const sets = () => data()?.sets ?? [];
  const active = () => sets().find((x) => x.active);

  // the comparison belongs to one calculation of the build: another one hides it
  const compared = signal<{ revision: number; rows: CompareRow[] } | null>(null);
  const comparing = signal(false);
  const rows = computed(() => {
    const c = compared();
    return c && c.revision === build.revision() ? c.rows : null;
  });

  const making = signal(false);
  const importing = signal(false);
  const renaming = signal(false);

  const act = async (op: string, args: unknown) => {
    await change(op, args);
    tick.update((n) => n + 1);
  };

  const compare = async () => {
    comparing.set(true);
    try {
      const revision = build.revision();
      const r = await pob<{ sets: CompareRow[] }>("configsets.compare");
      compared.set({ revision, rows: r.sets });
    } catch (e) {
      toast(String((e as Error).message ?? e), "error");
    } finally {
      comparing.set(false);
    }
  };

  const exportScene = async () => {
    const a = active();
    if (!a) return;
    try {
      const r = await pob<{ title: string; options: Record<string, unknown>; order: string[] }>("configsets.export", { index: a.index });
      // in ConfigOptions.lua's order, as POB lists them
      const options: Record<string, unknown> = {};
      for (const k of r.order) options[k] = r.options[k];
      const out: SceneJson = { pobtConfigScene: 1, title: r.title, options };
      await Clipboard.writeText(JSON.stringify(out, null, 2));
      toast(t("sceneExported"));
    } catch (e) {
      toast(String((e as Error).message ?? e), "error");
    }
  };

  const remove = async () => {
    const a = active();
    if (!a || sets().length < 2) return;
    const ok = await confirm({ title: t("sceneDelete"), description: fill(t("sceneDeleteAsk"), { name: a.title }), action: t("sceneDelete"), destructive: true });
    if (ok) await act("configsets.delete", { index: a.index });
  };

  return (
    <View class="gap-2 border-b border-border px-4 py-2">
      <View class="flex-row flex-wrap items-center gap-2">
        <Text variant="label" tone="muted">
          {t("scenes")}
        </Text>
        <Each of={sets()} key={(x) => `${x.index}:${x.title}`}>
          {(x) => (
            <Button
              size="sm"
              variant="outline"
              selected={x().active}
              label={sceneLabel(x())}
              tooltip={fill(t("sceneChanged"), { n: x().changed })}
              disabled={build.busy()}
              onPress={() => {
                if (!x().active) void act("config.selectSet", { index: x().index });
              }}
              class={x().active ? "border-primary" : ""}
            />
          )}
        </Each>
        <Button size="sm" variant="ghost" icon="plus" label={t("sceneNew")} onPress={() => making.set(true)} />
        <View class="flex-1" />
        <IconButton icon="upload" label={t("sceneImport")} onPress={() => importing.set(true)} />
        <IconButton icon="download" label={t("sceneExport")} onPress={() => void exportScene()} />
        <IconButton icon="copy" label={t("sceneCopy")} onPress={() => void act("configsets.copy", { index: active()?.index })} />
        <Button size="sm" variant="ghost" label={t("sceneRename")} onPress={() => renaming.set(true)} />
        <IconButton icon="trash" label={t("sceneDelete")} disabled={sets().length < 2} onPress={() => void remove()} />
        <Button size="sm" icon="chart-candlestick" label={t("sceneCompare")} tooltip={t("sceneCompareHint")} busy={comparing()} onPress={() => void compare()} />
      </View>
      <If when={rows()}>{(r) => <CompareTable rows={r()} onClose={() => compared.set(null)} />}</If>
      <NewScene
        open={making()}
        presets={data()?.presets ?? []}
        current={active()?.title ?? ""}
        onClose={() => making.set(false)}
        onMake={async (start, title, level) => {
          if (start === "copy") await act("configsets.copy", { index: active()?.index, title, level });
          else if (start === "new") await act("configsets.new", { title });
          else {
            const r = await pob<Applied>("configsets.preset", { preset: start.slice("preset:".length), title });
            await act("settle", {});
            if (r.dropped.length) toast(fill(t("sceneDropped"), { list: r.dropped.join(", ") }), "info");
          }
        }}
      />
      <ImportScene open={importing()} onClose={() => importing.set(false)} onDone={() => tick.update((n) => n + 1)} />
      <RenameScene
        open={renaming()}
        title={active()?.title ?? ""}
        onClose={() => renaming.set(false)}
        onName={(title) => act("configsets.rename", { index: active()?.index, title })}
      />
    </View>
  );
}

/** Each scene's DPS, EHP and max hit as POB calculates them, and how far each is from the active scene's. */
function CompareTable(props: { rows: CompareRow[]; onClose: () => void }) {
  const base = () => props.rows.find((r) => r.active);
  const KEYS = [
    ["dps", "sceneDps"],
    ["ehp", "sceneEhp"],
    ["maxHit", "sceneMaxHit"],
  ] as const;
  const delta = (r: CompareRow, k: "dps" | "ehp" | "maxHit") => {
    const b = base()?.[k];
    if (r.active || !b) return null;
    const pct = (r[k] / b - 1) * 100;
    if (Math.abs(pct) < 0.05) return null;
    return { text: `${pct > 0 ? "+" : ""}${pct.toFixed(1)}%`, up: pct > 0 };
  };
  return (
    <Card
      bodyClass="py-1"
      title={t("sceneCompare")}
      actions={<IconButton icon="x" size="sm" label={t("sceneClose")} onPress={props.onClose} />}
    >
      <View class="flex-row border-b border-border px-3 py-1">
        <Text variant="caption" tone="muted" class="flex-1">
          {t("scenes")}
        </Text>
        <Each of={KEYS}>
          {(k) => (
            <Text variant="caption" tone="muted" class="w-40 text-right">
              {t(k()[1])}
            </Text>
          )}
        </Each>
      </View>
      <Each of={props.rows} key={(r) => r.index}>
        {(r) => (
          <View class="min-h-8 flex-row items-center px-3">
            <Text class={`flex-1 truncate ${r().active ? "text-primary" : ""}`}>{r().active ? `${sceneLabel(r())} · ${t("sceneActive")}` : sceneLabel(r())}</Text>
            <Each of={KEYS}>
              {(k) => (
                <View class="w-40 flex-row items-center justify-end gap-1">
                  <Text variant="mono">{r().text[k()[0]]}</Text>
                  <If when={delta(r(), k()[0])}>
                    {(d) => (
                      <Text variant="caption" tone={d().up ? "positive" : "negative"} class="w-14 text-right">
                        {d().text}
                      </Text>
                    )}
                  </If>
                  <If when={!delta(r(), k()[0])}>
                    <View class="w-14" />
                  </If>
                </View>
              )}
            </Each>
          </View>
        )}
      </Each>
    </Card>
  );
}

function NewScene(props: {
  open: boolean;
  presets: Preset[];
  current: string;
  onClose: () => void;
  onMake: (start: Start, title: string, level?: number) => Promise<void>;
}) {
  const start = signal<Start>("copy");
  const level = signal("");
  const target = () => start() === "copy" ? level().trim() : "";
  const valid = () => !target() || /^(?:[1-9]\d?|100)$/.test(target());
  const name = signal("");
  const busy = signal(false);
  const preset = () => {
    const s = start();
    return s.startsWith("preset:") ? props.presets.find((p) => p.id === s.slice(7)) : undefined;
  };
  const options = () => [
    { value: "copy", title: t("sceneFromCopy") },
    { value: "new", title: t("sceneFromNew") },
    ...props.presets.map((p) => ({ value: `preset:${p.id}`, title: presetName(p.id) })),
  ];
  const fallback = () => {
    if (target()) return props.current;
    const p = preset();
    return p ? presetName(p.id) : start() === "copy" ? `${props.current} (Copy)` : t("sceneNew");
  };
  const done = async () => {
    if (busy() || !valid()) return;
    busy.set(true);
    try {
      await props.onMake(start(), name().trim() || fallback(), target() ? Number(target()) : undefined);
      level.set("");
      name.set("");
      props.onClose();
    } finally {
      busy.set(false);
    }
  };
  return (
    <Modal
      open={props.open}
      onOpenChange={(open) => open || props.onClose()}
      title={t("sceneNew")}
      footer={
        <View class="flex-row justify-end gap-2">
          <Button label={tr("Cancel")} variant="ghost" onPress={props.onClose} />
          <Button label={t("ok")} variant="primary" disabled={!valid()} busy={busy()} onPress={() => void done()} />
        </View>
      }
    >
      <View class="gap-3">
        <Field label={t("sceneFrom")}>
          <Select options={options()} value={start()} onChange={(v) => start.set(v as Start)} label={t("sceneFrom")} />
        </Field>
        <If when={start() === "copy"}>
          <Field label={t("sceneLevel")}>
            <Input value={level()} onChange={(v) => level.set(v)} onSubmit={() => void done()} placeholder="1–100" accessibilityLabel={t("sceneLevel")} />
          </Field>
        </If>
        <If when={preset()}>
          {(p) => (
            <View class="gap-1">
              <Text variant="caption" tone="muted">
                {t("scenePresetSets")}
              </Text>
              <Each of={p().values} key={(v) => v.var}>
                {(v) => (
                  <View class="flex-row items-center gap-2">
                    <ColoredText raw text={stripColon(tr(v().label))} class="flex-1 text-sm" />
                    <Text variant="mono">{valueText(v())}</Text>
                  </View>
                )}
              </Each>
              <If when={p().dropped.length}>
                <Text variant="caption" tone="warning">
                  {fill(t("sceneDropped"), { list: p().dropped.join(", ") })}
                </Text>
              </If>
            </View>
          )}
        </If>
        <Field label={t("sceneName")}>
          <Input value={name()} onChange={(v) => name.set(v)} onSubmit={() => void done()} placeholder={fallback()} accessibilityLabel={t("sceneName")} />
        </Field>
      </View>
    </Modal>
  );
}

/** A preset's value as POB's control shows it: a list's entry, a check box's state, a number. */
function valueText(v: PresetValue): string {
  if (v.text) return plain(tr(v.text));
  if (typeof v.value === "boolean") return v.value ? t("sceneOn") : t("sceneOff");
  return String(v.value);
}

function ImportScene(props: { open: boolean; onClose: () => void; onDone: () => void }) {
  const text = signal("");
  const name = signal("");
  const error = signal("");
  const busy = signal(false);
  const parsed = computed((): SceneJson | null => {
    try {
      const j = JSON.parse(text()) as SceneJson;
      return j && typeof j === "object" && j.options && typeof j.options === "object" && !Array.isArray(j.options) ? j : null;
    } catch {
      return null;
    }
  });
  const done = async () => {
    const j = parsed();
    if (!j) {
      error.set(t("sceneImportBad"));
      return;
    }
    busy.set(true);
    try {
      const r = await pob<Applied>("configsets.import", { title: name().trim() || String(j.title ?? "") || t("sceneImport"), options: j.options });
      await change("settle", {});
      props.onDone();
      toast(r.dropped.length ? fill(t("sceneDropped"), { list: r.dropped.join(", ") }) : t("sceneImported"), r.dropped.length ? "info" : "success");
      text.set("");
      name.set("");
      error.set("");
      props.onClose();
    } catch (e) {
      error.set(String((e as Error).message ?? e));
    } finally {
      busy.set(false);
    }
  };
  return (
    <Modal
      open={props.open}
      onOpenChange={(open) => open || props.onClose()}
      title={t("sceneImport")}
      description={t("sceneImportHint")}
      footer={
        <View class="flex-row justify-end gap-2">
          <Button label={tr("Cancel")} variant="ghost" onPress={props.onClose} />
          <Button label={t("ok")} variant="primary" busy={busy()} disabled={!text().trim()} onPress={() => void done()} />
        </View>
      }
    >
      <View class="gap-2">
        <View class="flex-row justify-end">
          <Button size="sm" icon="clipboard" label={t("paste")} onPress={async () => text.set(await Clipboard.readText())} />
        </View>
        <TextArea
          value={text()}
          onChange={(v) => {
            text.set(v);
            error.set("");
          }}
          accessibilityLabel={t("sceneImport")}
          class="h-40 font-mono"
        />
        <Input value={name()} onChange={(v) => name.set(v)} placeholder={parsed()?.title || t("sceneName")} accessibilityLabel={t("sceneName")} />
        <If when={error()}>
          <Text tone="destructive" variant="caption">
            {error()}
          </Text>
        </If>
      </View>
    </Modal>
  );
}

function RenameScene(props: { open: boolean; title: string; onClose: () => void; onName: (title: string) => Promise<void> }) {
  const name = signal("");
  const busy = signal(false);
  const done = async () => {
    const v = name().trim();
    if (!v) return;
    busy.set(true);
    try {
      await props.onName(v);
      name.set("");
      props.onClose();
    } finally {
      busy.set(false);
    }
  };
  return (
    <Modal
      open={props.open}
      onOpenChange={(open) => open || props.onClose()}
      title={t("sceneRename")}
      footer={
        <View class="flex-row justify-end gap-2">
          <Button label={tr("Cancel")} variant="ghost" onPress={props.onClose} />
          <Button label={t("ok")} variant="primary" busy={busy()} disabled={!name().trim()} onPress={() => void done()} />
        </View>
      }
    >
      <Input value={name()} onChange={(v) => name.set(v)} onSubmit={() => void done()} placeholder={props.title} accessibilityLabel={t("sceneName")} autoFocus />
    </Modal>
  );
}
