// The bar over the open build, one line for all of it: which build (and the others open), whose it is and at what
// level, its passives, its loadout, then undo and redo, the ways out of it, and Save, which takes POBT's ruby while
// something is unsaved.
import { resource, signal, Text as BaseText, View } from "nsh";
import { Button as BaseButton } from "nsh/base";
import { keymap } from "nsh";
import { Button, ButtonGroup, Input, Modal, NumberField, Popover, Switch, Text, TooltipBubble } from "../ui";
import { PRESS, WASH } from "../ui/motion";
import { Diamond } from "../ui/ornament";
import { editorHeader } from "../pro/registry";
import { ColoredText, plain } from "./ColoredText";
import { t, tr } from "./i18n";
import { LoadoutSwitcher } from "./Loadouts";
import { OpenBuilds } from "./OpenBuilds";
import { plannerSync, ps } from "./planner";
import { PlannerDialog } from "./PlannerDialog";
import { build, change, pob, saveBuild, service, step } from "./session";
import { flushWrites, saveNow, saveState, savingAs } from "./saving";
import { ShareDialog } from "./ShareDialog";
import { KEYS } from "./Shortcuts";
import { wordsOf } from "./words";

const w = wordsOf({
  en: { auto: "Follow the passives", autoHint: "Path of Building works the level out from the passive points spent", level: "Character level", points: "Passive points" },
  "zh-rCN": { auto: "跟随天赋点", autoHint: "由 Path of Building 按已用的天赋点推算等级", level: "角色等级", points: "天赋点" },
  "zh-rTW": { auto: "跟隨天賦點", autoHint: "由 Path of Building 依已用的天賦點推算等級", level: "角色等級", points: "天賦點" },
  "ko-KR": { auto: "패시브에 맞춤", autoHint: "사용한 패시브 포인트로 Path of Building이 레벨을 계산합니다", level: "캐릭터 레벨", points: "패시브 포인트" },
});

const fail = (e: unknown) => build.error.set(String((e as Error).message ?? e));

/** Save As: a name for a build never saved (or saved elsewhere), in the builds folder's top. */
function SaveAs(props: { onClose: () => void }) {
  const name = signal(build.sidebar()?.summary.name ?? "");
  const exists = signal(false);
  const busy = signal(false);
  const save = async (overwrite: boolean) => {
    if (!name().trim() || busy()) return;
    busy.set(true);
    try {
      await flushWrites();
      const r = await saveBuild({ name: name().trim(), overwrite });
      if (r.exists) exists.set(true);
      else props.onClose();
    } catch (e) {
      props.onClose();
      fail(e);
    } finally {
      busy.set(false);
    }
  };
  return (
    <Modal
      open
      onOpenChange={(open) => open || props.onClose()}
      title={t("saveAs")}
      footer={
        <View class="flex-row justify-end gap-2">
          <Button label={tr("Cancel")} variant="ghost" onPress={props.onClose} />
          <If when={exists()}>
            <Button label={t("overwrite")} variant="destructive" busy={busy()} onPress={() => void save(true)} />
          </If>
          <Button label={t("save")} variant="primary" busy={busy()} disabled={!name().trim()} onPress={() => void save(false)} />
        </View>
      }
    >
      <View class="gap-2">
        <Input
          value={name()}
          onChange={(v) => {
            name.set(v);
            exists.set(false);
          }}
          onSubmit={() => void save(false)}
          accessibilityLabel={t("buildName")}
          placeholder={t("buildName")}
          autoFocus
        />
        <If when={exists()}>
          <Text tone="warning" variant="caption">
            {t("exists")}
          </Text>
        </If>
      </View>
    </Modal>
  );
}

type Level = { level: number; auto: boolean };

/** The level, pressed to change it: a number of the user's, or POB's own from the passives spent. */
function LevelButton() {
  const open = signal(false);
  const level = () => build.sidebar()?.summary.level;
  return (
    <Popover
      open={open()}
      onOpenChange={open.set}
      class="w-64 p-3"
      trigger={
        <BaseButton
          accessibilityLabel={`${w("level")} ${level() ?? ""}`}
          testID="build-level"
          class={`h-[26px] shrink-0 flex-row items-center gap-1.5 rounded border border-input bg-secondary px-2 hover:bg-accent/70 focus-visible:ring-2 focus-visible:ring-ring ${WASH} ${PRESS}`}
        >
          <BaseText class="text-xs text-muted-foreground">{t("level")}</BaseText>
          <BaseText class="text-sm font-semibold tabular-nums text-foreground">{String(level() ?? "")}</BaseText>
        </BaseButton>
      }
    >
      <LevelPanel onClose={() => open.set(false)} />
    </Popover>
  );
}

function LevelPanel(props: { onClose: () => void }) {
  const state = resource(
    () => `${build.revision()}:${build.sidebar()?.summary.level}`,
    () => pob<Level>("overview.level"),
  );
  const typed = signal<number | null>(null);
  const set = (args: Partial<Level>) => {
    typed.set(null);
    void change("overview.level", args).catch(fail);
  };
  const commit = () => {
    const n = typed();
    if (n !== null && n !== state()?.level) set({ level: n });
    props.onClose();
  };
  return (
    <View class="gap-3">
      <View class="flex-row items-center gap-2">
        <Text class="flex-1">{w("level")}</Text>
        <NumberField label={w("level")} min={1} max={100} step={1} value={typed() ?? state()?.level ?? null} onChange={(v) => typed.set(v)} onSubmit={commit} class="w-24" />
      </View>
      <Switch checked={!!state()?.auto} onChange={(auto) => set({ auto })} label={w("auto")} />
      <Text variant="caption" tone="muted">
        {w("autoHint")}
      </Text>
      <View class="flex-row justify-end">
        <Button label={tr("Set")} variant="primary" size="sm" disabled={typed() === null || typed() === (state()?.level ?? null)} onPress={commit} />
      </View>
    </View>
  );
}

/** Save: a button as the others of the bar, its words muted when all is saved, its diamond lit when not. */
function Save() {
  const unsaved = () => !!build.sidebar()?.summary.unsaved;
  const label = () => (saveState() === "saving" ? t("saving") : saveState() === "saved" ? t("saved") : t("save"));
  return (
    <BaseButton
      onPress={() => void saveNow()}
      busy={saveState() === "saving"}
      accessibilityLabel={unsaved() ? `${t("save")} (${t("unsavedMark")})` : t("save")}
      tooltip={<TooltipBubble text={`${unsaved() ? `${t("unsavedMark")} · ` : ""}${keymap.label(KEYS.save)}`} />}
      testID="build-save"
      class={`h-[26px] shrink-0 flex-row items-center gap-1.5 rounded border border-input bg-secondary px-2.5 hover:bg-accent/70 focus-visible:ring-2 focus-visible:ring-ring ${WASH} ${PRESS}`}
    >
      <Diamond size={7} lit={unsaved()} />
      <BaseText class="text-xs" classList={{ "text-secondary-foreground": unsaved(), "text-muted-foreground": !unsaved() }}>
        {label()}
      </BaseText>
    </BaseButton>
  );
}

/** The bar; `onList` leads to every build. */
export function BuildBar(props: { onList: () => void }) {
  const planning = signal(false);
  const sharing = signal(false);
  const sum = () => build.sidebar()?.summary;
  const history = () => build.history();
  const who = () => {
    const s = sum();
    return tr(s?.ascendClassName && s.ascendClassName !== "None" ? s.ascendClassName : (s?.className ?? ""));
  };
  // Undo and Redo of the whole build (service.lua's history: a try-on, an allocation, a config change, each one step)
  const steps = () => [
    { icon: "undo" as const, label: `${t("undo")} (${keymap.label(KEYS.undo)})`, onPress: () => void step("undo"), disabled: !history().undo || build.busy(), testID: "undo" },
    { icon: "redo" as const, label: `${t("redo")} (${keymap.label(KEYS.redo)})`, onPress: () => void step("redo"), disabled: !history().redo || build.busy(), testID: "redo" },
  ];
  const tools = () => [
    ...(service.game() === "poe2" ? [{ icon: "map" as const, label: plannerSync() ? `${ps("title")} · ${ps("syncOn")}` : ps("title"), onPress: () => planning.set(true) }] : []),
    { icon: "share-2" as const, label: t("ovShare"), onPress: () => sharing.set(true) },
    { icon: "file-plus" as const, label: t("saveAs"), onPress: () => savingAs.set(true) },
  ];
  return (
    <View selectable class="h-12 flex-row items-center gap-3 border-b border-trim/60 bg-card px-3">
      <OpenBuilds name={sum()?.name ?? ""} onOpenAnother={props.onList} />
      <BaseText class="min-w-0 shrink truncate text-sm text-foreground">{who()}</BaseText>
      <LevelButton />
      <If when={sum()?.points}>
        {(points) => (
          // POB's own points line ("118 / 123   8 / 8"), as it draws it, and what it says of it
          <View class="shrink-0" tooltip={<TooltipBubble text={[w("points"), plain(sum()?.pointsReq ?? "").trim()].filter(Boolean).join("\n")} />}>
            <ColoredText text={points()} raw class="font-mono text-xs" />
          </View>
        )}
      </If>
      {/* the middle: the build's versions (POB's loadouts); on a narrow window it narrows first, its choice down to a
          minimum, so nothing in the bar is drawn over another */}
      <View class="min-w-0 flex-1 flex-row items-center justify-center">
        <LoadoutSwitcher />
      </View>
      <If when={build.busy()}>
        <Text variant="caption" tone="muted" class="truncate">
          {build.loading() ? `${t("switchingTo")} ${build.loading()}…` : t("calculating")}
        </Text>
      </If>
      {/* what Pro adds (the market everything trade-related follows) */}
      <Each of={editorHeader()}>{(part) => part()(service.game() ?? "poe1")}</Each>
      <ButtonGroup label={t("history")} items={steps()} />
      <ButtonGroup label={ps("tools")} items={tools()} />
      <Save />
      <If when={planning()}>
        <PlannerDialog onClose={() => planning.set(false)} />
      </If>
      <If when={sharing()}>
        <ShareDialog onClose={() => sharing.set(false)} />
      </If>
      <If when={savingAs()}>
        <SaveAs onClose={() => savingAs.set(false)} />
      </If>
    </View>
  );
}
