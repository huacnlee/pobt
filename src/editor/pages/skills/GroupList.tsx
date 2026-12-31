// The left of the Skills page: the skill set in use and what can be done with it, then its socket groups in POB's order,
// each with its skill's gem, its supports on a rail and its DPS where POB has worked it out. A group is dragged to
// another place, a gem dropped on a group goes into it; everything is also on the right-click menu.
//
// Motion inventory: rows wash on hover and press (WASH, 120 ms); popovers grow from their button (POPUP, 180 ms); a drag
// shows its place by a brass line, without motion.
import { type ContextMenuEvent, signal, View } from "nsh";
import { Badge, Button, confirm, IconButton, Input, Menu, MenuItem, Modal, Popover, Select, Text } from "../../../ui";
import { Plate, SectionTitle } from "../../../ui/motif";
import { plain } from "../../ColoredText";
import { t, tr } from "../../i18n";
import { PobControl } from "../../PobControl";
import { change, type Control } from "../../session";
import { arr, type Dragged, fill, type Group, groupTitle, type Numbers, type Options, s, slotTitle, tipOf, weaponSetNumeral } from "./data";
import { GemSocket, SupportLine } from "./SupportLine";
import { PobHover } from "./Tip";

/** A POB label as a field's name: its colour codes and trailing colon dropped, translated. */
export const labelText = (label: string | undefined) => tr(plain(label ?? "").replace(/:\s*$/, ""));

/** What a drag over the page carries, or null for something else's. */
export const draggedOf = (value: unknown): Dragged | null => {
  const v = value as { skills?: Dragged } | null;
  return v?.skills ?? null;
};

/** The skill sets: the one in use is chosen here; the menu makes, copies, renames and deletes them. */
export function SkillSets(props: { sets: string[]; active: number; onChoose: (index: number) => void; act: (op: string, args: Record<string, unknown>) => void }) {
  const naming = signal<{ op: "newSkillSet" | "copySkillSet" | "renameSkillSet"; title: string } | null>(null);
  const name = signal("");
  const current = () => tr(props.sets[props.active - 1] ?? "Default");
  const ask = (op: "newSkillSet" | "copySkillSet" | "renameSkillSet", title: string, text: string) => {
    name.set(text);
    naming.set({ op, title });
  };
  const save = () => {
    const n = naming();
    if (!n || !name().trim()) return;
    naming.set(null);
    props.act(n.op, { index: props.active, name: name().trim() });
  };
  const remove = async () => {
    const index = props.active;
    if (await confirm({ title: fill(s("deleteSetAsk"), { name: current() }), description: s("deleteSetNote"), action: t("delete"), destructive: true }))
      props.act("deleteSkillSet", { index });
  };
  return (
    <View class="h-10 flex-row items-center gap-1.5 border-b border-border pr-1.5 pl-2">
      <Select
        class="flex-1"
        options={props.sets.map((title, i) => ({ value: String(i + 1), title: tr(title) }))}
        value={String(props.active)}
        label={tr("Skill set")}
        onChange={(v) => Number(v) !== props.active && props.onChoose(Number(v))}
      />
      <Menu trigger={<Button variant="ghost" class="size-[26px] px-0" icon="settings" tooltip={tr("Skill set")} />}>
        <MenuItem icon="plus" label={s("newSet")} onSelect={() => ask("newSkillSet", s("newSet"), "")} />
        <MenuItem icon="copy" label={s("copySet")} onSelect={() => ask("copySkillSet", s("copySet"), `${current()} 2`)} />
        <MenuItem icon="file-text" label={s("renameSet")} onSelect={() => ask("renameSkillSet", s("renameSet"), current())} />
        <If when={props.sets.length > 1}>
          <MenuItem icon="trash" destructive label={s("deleteSet")} onSelect={() => void remove()} />
        </If>
      </Menu>
      <Modal
        open={naming() !== null}
        onOpenChange={(open) => open || naming.set(null)}
        title={naming()?.title ?? ""}
        class="w-[380px]"
        footer={
          <>
            <Button variant="ghost" label={tr("Cancel")} onPress={() => naming.set(null)} />
            <Button variant="primary" label={s("save")} disabled={!name().trim()} onPress={save} />
          </>
        }
      >
        <Input autoFocus value={name()} onChange={(v) => name.set(v)} onSubmit={save} maxLength={100} placeholder={s("setName")} />
      </Modal>
    </View>
  );
}

/** The tab's "Gem Options", behind a button: how new gems are levelled, which gems are offered and by what they sort. */
export function GemOptions(props: { options?: Options; onDone: () => void }) {
  const row = (name: string, c: () => Control | undefined, cls?: string) => (
    <If when={c()?.shown}>
      <View class="min-h-9 flex-row items-center gap-3">
        <Text class="flex-1">{labelText(c()?.label)}</Text>
        <PobControl
          control={c()}
          path={["skillsTab", "controls", name]}
          label={labelText(c()?.label)}
          class={cls}
          onAct={(value) => void change("skills.setOption", { name, value }).then(props.onDone)}
        />
      </View>
    </If>
  );
  return (
    <Popover class="w-80 p-3" align="end" trigger={<Button variant="ghost" class="size-[26px] px-0" icon="filter" tooltip={tr("Gem Options")} />}>
      <SectionTitle title={tr("Gem Options")} />
      {row("sortGemsByDPS", () => props.options?.sortGemsByDPS)}
      {row("sortGemsByDPSFieldControl", () => props.options?.sortGemsByDPSField, "h-[26px] w-36")}
      {row("defaultLevel", () => props.options?.defaultLevel, "h-[26px] w-36")}
      {row("defaultQuality", () => props.options?.defaultQuality, "h-[26px] w-16")}
      {row("showSupportGemTypes", () => props.options?.showSupportGemTypes, "h-[26px] w-36")}
      {row("showLegacyGems", () => props.options?.showLegacyGems)}
    </Popover>
  );
}

/** A socket group: its gem, its name, where it is, its rail, its DPS. */
export function GroupRow(props: {
  group: Group;
  index: number;
  main: boolean;
  shown: boolean;
  weaponSetCount?: number | null;
  numbers?: Numbers;
  onChoose: () => void;
  onMenu: (e: ContextMenuEvent) => void;
  /** Something was let go on it: a gem to take in, or a group to put before (`after`: after) it. */
  onDrop: (what: Dragged, after: boolean) => void;
}) {
  const title = () => groupTitle(props.group);
  const off = () => !props.group.enabled || !props.group.slotEnabled;
  const where = () => [props.group.slot ? slotTitle(props.group.slot) : "", props.group.source ? tr(props.group.source) : "", off() ? s("disabled") : ""].filter(Boolean).join(" · ");
  // PoE2: the weapon sets it is used in, when not every one
  const sets = () => {
    const list = arr(props.group.weaponSets);
    return props.weaponSetCount && list.length && list.length < props.weaponSetCount ? list.map(weaponSetNumeral).join(" ") : "";
  };
  const name = () => (
    <>
      <Text class="min-w-0 shrink truncate text-sm">{title()}</Text>
      <If when={props.main}>
        <View class="shrink-0">
          <Badge label={s("isMain")} tone="gold" />
        </View>
      </If>
    </>
  );
  const dps = () => (
    <If when={props.numbers?.head}>
      {(h) => (
        <Text variant="mono" class="shrink-0">
          {plain(h().value)}
        </Text>
      )}
    </If>
  );
  const marks = () => (
    <>
      <If when={sets()}>
        <Badge label={sets()} />
      </If>
      <If when={props.group.includeInFullDPS}>
        <Badge label={s("fullDps")} />
      </If>
      <SupportLine compact supports={arr(props.group.supports)} />
    </>
  );
  // where what is dragged over it would go: into it (a gem), or before or after it (a group)
  const over = signal<"in" | "before" | "after" | null>(null);
  return (
    <View
      class="relative select-none data-dragging:opacity-40"
      dragValue={{ skills: { group: props.index } }}
      dragPreview={<GemSocket name={props.group.activeGem} art={props.group.activeArt} attr={props.group.activeAttr} size={40} />}
      canDrop={(v) => {
        const d = draggedOf(v);
        return !!d && d.group !== props.index;
      }}
      onDragOver={(e) => over.set(draggedOf(e.value)?.gem ? "in" : e.y < e.height / 2 ? "before" : "after")}
      onDragLeave={() => over.set(null)}
      onDrop={(e) => {
        over.set(null);
        const d = draggedOf(e.value);
        if (d) props.onDrop(d, e.y >= e.height / 2);
      }}
      onContextMenu={props.onMenu}
    >
      <PobHover id={() => `group|${props.index}`} load={() => tipOf({ what: "group", group: props.index })}>
        <Plate
          chosen={props.shown}
          onChoose={props.onChoose}
          label={title()}
          hint={[props.main ? s("isMain") : "", where(), sets()].filter(Boolean).join(", ")}
          class="flex-row items-center gap-3 px-2.5 py-2"
        >
          {/* the build's main skill, whichever is shown */}
          <If when={props.main}>
            <View class="pointer-events-none absolute inset-0 rounded-[3px] border border-gold/35" />
          </If>
          <GemSocket name={props.group.activeGem} art={props.group.activeArt} attr={props.group.activeAttr} size={44} off={off()} />
          {/* where it is under its name; with no such line (PoE2) the name stands in the middle */}
          <If
            when={where()}
            else={
              <View class="min-w-0 flex-1 flex-row items-center gap-2" classList={{ "opacity-55": off() }}>
                <View class="min-w-0 flex-1 flex-row items-center gap-1.5">{name()}</View>
                <View class="shrink-0 items-end gap-1">
                  {dps()}
                  <View class="flex-row items-center gap-1.5">{marks()}</View>
                </View>
              </View>
            }
          >
            <View class="min-w-0 flex-1 gap-0.5" classList={{ "opacity-55": off() }}>
              <View class="flex-row items-center gap-1.5">
                {name()}
                <View class="flex-1" />
                {dps()}
              </View>
              <View class="min-h-5 flex-row items-center gap-1.5">
                <Text variant="caption" tone="muted" class="min-w-0 flex-1 truncate">
                  {where()}
                </Text>
                {marks()}
              </View>
            </View>
          </If>
        </Plate>
      </PobHover>
      <If when={over() === "in"}>
        <View class="pointer-events-none absolute inset-0 rounded-sm border-2 border-primary" />
      </If>
      <If when={over() === "before" || over() === "after"}>
        <View class={`pointer-events-none absolute inset-x-1 h-0.5 bg-primary ${over() === "before" ? "-top-px" : "-bottom-px"}`} />
      </If>
    </View>
  );
}

/** The list's head: a new group (a gem dropped on it gets a group of its own), one from the clipboard, the options. */
export function GroupsHead(props: { options?: Options; onOptions: () => void; onNew: () => void; onPaste: () => void; onDropGem: (d: Dragged) => void; newKey: string; pasteKey: string }) {
  return (
    <View class="h-10 justify-center border-b border-border pr-1.5 pl-3">
      <SectionTitle
        title={s("groups")}
        actions={
          <View class="flex-row items-center">
            <GemOptions options={props.options} onDone={props.onOptions} />
            <IconButton icon="clipboard" label={`${s("pasteGroup")} (${props.pasteKey})`} onPress={props.onPaste} />
            <View
              class="rounded-sm data-drag-over:bg-primary/25"
              canDrop={(v) => !!draggedOf(v)?.gem}
              onDrop={(e) => {
                const d = draggedOf(e.value);
                if (d) props.onDropGem(d);
              }}
            >
              <Button variant="ghost" class="size-[26px] px-0" icon="plus" tooltip={`${s("newGroup")} (${props.newKey}). ${s("dropNew")}`} onPress={props.onNew} />
            </View>
          </View>
        }
      />
    </View>
  );
}
