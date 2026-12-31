// The shown socket group: its skill (its item with the gems in it, or its gem in the game's setting) with what POB makes of
// it in numbers, and under it its other gems as a table, a row each with its level and quality in place. A gem is dragged
// along the table or onto another group.
//
// Motion inventory: rows wash on hover and press (WASH, 120 ms); a drop's place lights without motion; numbers swap in
// place, dimmed while POB calculates (FADE, 240 ms).
import { type ContextMenuEvent, type JSX, View } from "nsh";
import { Badge, Button, ButtonGroup, FADE, Icon, type IconName, Select, Text } from "../../../ui";
import { SocketedItem } from "../../../ui/game";
import { Diamond, Plate, SectionTitle } from "../../../ui/motif";
import { GameArt } from "../../art";
import { ColoredText, plain } from "../../ColoredText";
import { CopyName } from "../../copy";
import { t, tr } from "../../i18n";
import { PobControl } from "../../PobControl";
import { type Control, service } from "../../session";
import { gemSockets } from "../items/Equipment";
import { artOfItem } from "../items/ItemTip";
import { arr, type Detail, type Dragged, type Gem, type Group, groupTitle, type Numbers, s, tagsOf, slotTitle, type TipLine, tipOf, weaponSetNumeral, type Worn } from "./data";
import { draggedOf, labelText } from "./GroupList";
import { GemInSetting, GemSocket } from "./SupportLine";
import { PobHover } from "./Tip";

/** What the board asks the page to do with gem `gem` of the shown group. */
export type BoardActions = {
  edit: (op: string, args?: Record<string, unknown>) => void;
  /** Opens the gem picker on gem `gem`, or on the empty socket after the last. */
  pick: (gem: number | undefined, want: "skill" | "support") => void;
  choose: (gem: number) => void;
  menu: (gem: number, e: ContextMenuEvent) => void;
  /** Something dragged was let go on gem `at` of the rail (none: after the last). */
  drop: (d: Dragged, at?: number) => void;
};

/** What a control POB does not let change shows: a list's choice, an edit box's text, a check box's state. */
function controlText(c: Control | undefined): string {
  if (!c) return "";
  if (c.kind === "list") return tr(plain(c.items?.[(c.sel ?? 1) - 1] ?? ""));
  if (c.kind === "check") return c.checked ? "✓" : "—";
  return c.text ?? "";
}

/** A control of POB's Skills tab inline, several to a row: a check box before its label, any other after it. */
export function Inline(props: { control: Control | undefined; label: string; class?: string; onAct: (value: number | string | boolean) => void }) {
  const field = () => (
    <If when={props.control?.enabled} else={<Text>{controlText(props.control)}</Text>}>
      <PobControl control={props.control} path={[]} label={tr(props.label)} class={props.class} onAct={props.onAct} />
    </If>
  );
  return (
    <If when={props.control?.shown}>
      <View class="min-h-8 flex-row items-center gap-1.5">
        <If
          when={props.control?.kind === "check"}
          else={
            <>
              <Text variant="caption" tone="muted">
                {tr(props.label)}
              </Text>
              {field()}
            </>
          }
        >
          {field()}
          <Text>{tr(props.label)}</Text>
        </If>
      </View>
    </If>
  );
}

/** PoE2's supports have no level and no quality. */
const bare = (g: Gem | undefined) => service.game() === "poe2" && !!g?.support;

/** The width of each number of a gem's row, and of its column's title. */
const NUMBER = "w-16";

/** One of a gem's numbers: POB's edit box, or its text where POB does not let it change. `named`: its label before it. */
function GemNumber(props: { control?: Control; label: string; name: string; named?: boolean; onAct: (v: string) => void }) {
  return (
    <If when={props.control && (props.control.shown || props.control.text)} else={<If when={!props.named}><View class={NUMBER} /></If>}>
      <View class="flex-row items-center gap-1.5">
        <If when={props.named}>
          <Text class="text-xs text-muted-foreground">{props.label}</Text>
        </If>
        <If
          when={props.control?.enabled && props.control?.shown}
          else={
            <View class={`h-[26px] justify-center px-2 ${NUMBER}`}>
              <Text variant="mono">{props.control?.text ?? ""}</Text>
            </View>
          }
        >
          <PobControl control={props.control} path={[]} label={`${props.name} ${props.label}`} class={`h-[26px] ${NUMBER}`} onAct={(v) => props.onAct(String(v))} />
        </If>
      </View>
    </If>
  );
}

/** A gem's level, quality and count. `count`: the table has a column for it. */
function GemFields(props: { gem: Gem; index: number; group: number; act: BoardActions; named?: boolean; count?: boolean }) {
  const c = () => props.gem.controls;
  const name = () => tr(props.gem.name);
  const set = (op: string, value: unknown) => props.act.edit(op, { gem: props.index, value });
  return (
    <View class={`flex-row items-center ${props.named ? "min-w-0 shrink flex-wrap gap-x-3 gap-y-2" : "gap-2"}`}>
      <GemNumber control={c().level} label={tr("Level")} name={name()} named={props.named} onAct={(v) => set("setGemLevel", v)} />
      <GemNumber control={c().quality} label={tr("Quality")} name={name()} named={props.named} onAct={(v) => set("setGemQuality", v)} />
      <If when={props.count}>
        <GemNumber control={c().count} label={tr("Count")} name={name()} named={props.named} onAct={(v) => set("setGemCount", v)} />
      </If>
    </View>
  );
}

function GemSwitch(props: { gem: Gem; index: number; group: number; act: BoardActions }) {
  return (
    <View class="size-[26px] items-center justify-center">
      <PobControl
        control={props.gem.controls.enabled}
        path={[]}
        label={`${tr(props.gem.name)} ${tr("Enabled")}`}
        onAct={(v) => props.act.edit("setGemEnabled", { gem: props.index, value: v })}
      />
    </View>
  );
}

/** What only some gems have: a Vaal gem's two skills, PoE2's corruption (`corrupt`: shown for the gem chosen), POB's
 * error about it. */
function GemExtras(props: { gem: Gem; index: number; corrupt: boolean; act: BoardActions }) {
  const c = () => props.gem.controls;
  const any = () => c().enableGlobal1.shown || c().enableGlobal2.shown || !!props.gem.errMsg || (props.corrupt && !!c().corrupt?.shown);
  const globalSwitch = (which: 1 | 2) => {
    const control = () => (which === 1 ? c().enableGlobal1 : c().enableGlobal2);
    return (
      <If when={control().shown}>
        <View class="min-h-8 flex-row items-center gap-1.5">
          <Text variant="caption" tone="muted">
            {labelText(control().label)}
          </Text>
          <PobControl control={control()} path={[]} label={labelText(control().label)} onAct={(v) => props.act.edit("setGemGlobal", { gem: props.index, which, value: !!v })} />
        </View>
      </If>
    );
  };
  return (
    <If when={any()}>
      <View class="flex-row flex-wrap items-center gap-x-4 gap-y-1">
        <Text class="font-medium">{tr(props.gem.name)}</Text>
        {globalSwitch(1)}
        {globalSwitch(2)}
        <If when={props.corrupt && c().corrupt?.shown}>
          <PobControl control={c().corrupt} path={[]} label={tr("Corrupted")} class="h-[26px] w-44" onAct={(v) => props.act.edit("setGemCorrupt", { gem: props.index, index: v })} />
        </If>
        <If when={props.gem.errMsg}>
          <ColoredText text={`^1${props.gem.errMsg ?? ""}`} class="text-xs" />
        </If>
      </View>
    </If>
  );
}

/** The gem's own card, as the game draws it. */
const gemLines = (g: Gem | undefined): TipLine[] => (g?.tip?.length ? g.tip : [{ text: g?.known ? g.name : s("unknownGem") }]);

export function Board(props: {
  group: Group;
  detail: Detail;
  /** PoE1: the item the group is socketed in. */
  worn?: Worn;
  /** Shows another group: the one of a gem pressed in that item. */
  onGroup: (group: number) => void;
  main: boolean;
  weaponSetCount?: number | null;
  numbers?: Numbers;
  /** POB is calculating: the numbers are the last ones. */
  stale: boolean;
  /** The gem chosen (1-based), 0 for none. */
  chosen: number;
  act: BoardActions;
  /** Makes it the build's main skill; none when it is. */
  onMain?: () => void;
  /** What can be done with the group. */
  tools: { icon: IconName; label: string; onPress: () => void }[];
  /** What stands at the end of the table's title (the optimiser, the minions). */
  railActions: JSX.Element;
}) {
  const gems = () => arr(props.detail.gems);
  // the skill the group is about: its first gem that is no support
  const hero = () => gems().findIndex((g) => g.known && !g.support) + 1;
  const heroGem = (): Gem | undefined => gems()[hero() - 1];
  const rail = () => gems().map((_, j) => j + 1).filter((j) => j !== hero());
  const leveled = () => rail().some((j) => !bare(gems()[j - 1]));
  const counted = () => rail().some((j) => !bare(gems()[j - 1]) && gems()[j - 1]?.controls.count.shown);
  const sets = () => {
    const list = arr(props.group.weaponSets);
    return props.weaponSetCount && list.length && list.length < props.weaponSetCount ? list.map(weaponSetNumeral).join(" ") : "";
  };
  const title = () => (heroGem() ? tr(heroGem()!.name) : groupTitle(props.group));
  return (
    <View class="gap-6">
      {/* the skill: one picture of it, what it is, what it does */}
      <View class="flex-row items-center gap-6">
        <If
          when={props.worn}
          else={
            <If when={heroGem()}>
              {(g) => (
                <PobHover center lines={() => gemLines(g())}>
                  <View class="select-none" onContextMenu={(e) => props.act.menu(hero(), e)}>
                    <GemInSetting active size={120} name={g().name} art={g().art} off={!g().enabled} />
                  </View>
                </PobHover>
              )}
            </If>
          }
        >
          {(w) => <WornItem worn={w()} slot={props.group.slot ?? ""} group={props.detail.index} onGroup={props.onGroup} />}
        </If>
        <View class="min-w-0 flex-1 gap-3">
          <View class="gap-1">
            <View class="flex-row flex-wrap items-center gap-x-2 gap-y-1">
              <PobHover center lines={() => (heroGem() ? gemLines(heroGem()) : [{ text: s("chooseSkill") }])}>
                <Text class="min-w-0 shrink font-display text-3xl font-semibold">{title()}</Text>
              </PobHover>
              <If when={heroGem()?.known}>
                <CopyName english={heroGem()?.name ?? ""} kind="gem" />
              </If>
              <If when={props.main}>
                <Badge label={s("isMain")} tone="primary" />
              </If>
              <If when={sets()}>
                <Badge label={`${s("weaponSet")} ${sets()}`} />
              </If>
            </View>
            <If when={tagsOf(heroGem()?.tags).length}>
              <Text tone="muted" class="text-sm">
                {tagsOf(heroGem()?.tags)
                  .map((x) => tr(x))
                  .join("  ·  ")}
              </Text>
            </If>
          </View>
          <If when={heroGem()}>
            {(g) => (
              <View class="flex-row items-center gap-3">
                <GemFields named gem={g()} index={hero()} group={props.detail.index} act={props.act} count={g().controls.count.shown} />
                <GemSwitch gem={g()} index={hero()} group={props.detail.index} act={props.act} />
              </View>
            )}
          </If>
          <View class="flex-row flex-wrap items-center gap-1.5">
            <If when={!heroGem() && props.detail.canAdd}>
              <Button icon="plus" label={s("chooseSkill")} onPress={() => props.act.pick(undefined, "skill")} />
            </If>
            <If when={props.onMain}>
              <Button label={s("setMain")} onPress={() => props.onMain?.()} />
            </If>
            <If when={heroGem() && !heroGem()!.fixed}>
              <Button label={s("changeGem")} onPress={() => props.act.pick(hero(), "skill")} />
            </If>
            <If when={props.tools.length}>
              <ButtonGroup label={s("settings")} items={props.tools} />
            </If>
          </View>
        </View>
        <SkillNumbers numbers={props.numbers} stale={props.stale} />
      </View>

      {/* its other gems */}
      <View class="gap-2">
        <SectionTitle title={heroGem() ? s("supports") : s("allGems")} actions={props.railActions} />
        <View class="overflow-hidden rounded border border-border">
          <If when={leveled()}>
            <View class="h-8 flex-row items-center gap-2 border-b border-border bg-secondary/40 pr-[46px]">
              <View class="flex-1" />
              <Text class={`${NUMBER} px-2 text-xs text-muted-foreground`}>{tr("Level")}</Text>
              <Text class={`${NUMBER} px-2 text-xs text-muted-foreground`}>{tr("Quality")}</Text>
              <If when={counted()}>
                <Text class={`${NUMBER} px-2 text-xs text-muted-foreground`}>{tr("Count")}</Text>
              </If>
            </View>
          </If>
          <Each of={rail()}>{(j, at) => <GemRow last={!(props.detail.canAdd && heroGem()) && at() === rail().length - 1} gem={gems()[j() - 1]} index={j()} group={props.detail.index} leveled={leveled()} count={counted()} chosen={props.chosen === j()} act={props.act} />}</Each>
          <If when={props.detail.canAdd && heroGem()}>
            <View
              class="data-drag-over:bg-primary/20"
              canDrop={(v) => !!draggedOf(v)?.gem}
              onDrop={(e) => {
                const d = draggedOf(e.value);
                if (d) props.act.drop(d);
              }}
            >
              <Plate opens onChoose={() => props.act.pick(undefined, "support")} label={s("addGem")} class="h-12 flex-row items-center gap-3 px-2.5">
                <View class="size-9 items-center justify-center">
                  <Icon name="plus" size="sm" tone="muted" />
                </View>
                <Text class="text-sm text-muted-foreground">{s("addGem")}</Text>
              </Plate>
            </View>
          </If>
        </View>
        <Each of={gems().map((_, j) => j + 1)}>
          {(j) => <If when={gems()[j() - 1]}>{(g) => <GemExtras gem={g()} index={j()} corrupt={props.chosen === j() || (props.chosen === 0 && j() === hero())} act={props.act} />}</If>}
        </Each>
      </View>
    </View>
  );
}

/** PoE1: the item with every gem in it, the shown group's lit; a press on another group's gem shows that group. */
function WornItem(props: { worn: Worn; slot: string; group: number; onGroup: (group: number) => void }) {
  const cells = (): [number, number] => (/^Body/.test(props.slot) ? [2, 3] : /^Weapon/.test(props.slot) ? (arr(props.worn.sockets).length > 3 ? [2, 4] : [1, 3]) : /^(Ring|Amulet)/.test(props.slot) ? [1, 1] : [2, 2]);
  const sockets = () => arr(props.worn.sockets);
  const unit = () => Math.min(66, 208 / cells()[1]);
  return (
    <View class="items-center gap-1.5">
      <SocketedItem
        cells={cells()}
        unit={unit()}
        sockets={gemSockets(sockets())}
        lit={(n) => sockets()[n]?.gem?.group === props.group}
        onSocket={(n) => {
          const to = sockets()[n]?.gem?.group;
          if (to && to !== props.group) props.onGroup(to);
        }}
        picture={(w, h) => <GameArt {...artOfItem(props.worn)} fit={{ w, h }} />}
      />
      <Text variant="caption" tone="muted" class="max-w-32 truncate">
        {slotTitle(props.slot)}
      </Text>
    </View>
  );
}

/** What POB makes of the skill: its own number large, the others under it. */
function SkillNumbers(props: { numbers?: Numbers; stale: boolean }) {
  return (
    <View class={`w-64 shrink-0 gap-2 self-start ${FADE}`} classList={{ "opacity-50": props.stale }}>
      <If when={props.numbers} else={<Text variant="caption" tone="muted">{t("calculating")}</Text>}>
        {(n) => (
          <>
            <If when={n().head}>
              {(h) => (
                <View>
                  <Text variant="caption" tone="muted">
                    {tr(h().label)}
                  </Text>
                  <Text class="text-3xl font-medium text-foreground">{plain(h().value)}</Text>
                </View>
              )}
            </If>
            <View class="gap-1.5">
              <Each of={n().stats} key={(x) => x.stat}>
                {(x) => (
                  <View class="flex-row items-center gap-2">
                    <Text tone="muted" class="min-w-0 shrink truncate text-sm">
                      {tr(x().label)}
                    </Text>
                    <View class="flex-1 border-b border-border/60" />
                    <Text variant="mono">{plain(x().value)}</Text>
                  </View>
                )}
              </Each>
            </View>
          </>
        )}
      </If>
    </View>
  );
}

/** A gem of the table: whether it is on, its picture and name (a press changes it), its numbers. */
function GemRow(props: { gem: Gem | undefined; index: number; group: number; /** The table has columns for the numbers. */ leveled: boolean; count: boolean; chosen: boolean; last: boolean; act: BoardActions }) {
  const g = () => props.gem;
  const name = () => tr(g()?.name ?? "");
  return (
    <If when={g()}>
      {(gem) => (
        <View
          class="select-none data-dragging:opacity-40"
          dragValue={gem().fixed ? undefined : { skills: { group: props.group, gem: props.index } }}
          dragPreview={<GemSocket name={gem().name} art={gem().art} attr={gem().attr} size={40} />}
          onContextMenu={(e) => props.act.menu(props.index, e)}
        >
          <View
            class={`h-13 flex-row items-center gap-2 pr-3 ${props.last ? "" : "border-b border-border"} ${props.chosen ? "bg-accent/60" : ""} data-drag-over:bg-primary/20`}
            canDrop={(v) => {
              const d = draggedOf(v);
              return !!d?.gem && !(d.group === props.group && d.gem === props.index);
            }}
            onDrop={(e) => {
              const d = draggedOf(e.value);
              if (d) props.act.drop(d, props.index);
            }}
          >
            <PobHover center class="min-w-0 flex-1" lines={() => gemLines(gem())}>
              <Plate
                opens
                onChoose={() => (gem().fixed ? props.act.choose(props.index) : props.act.pick(props.index, gem().support || !gem().known ? "support" : "skill"))}
                label={gem().fixed ? name() : `${s("changeGem")}: ${name()}`}
                class="h-12 flex-row items-center gap-3 px-2.5"
              >
                <GemSocket name={gem().name || undefined} art={gem().art} attr={gem().attr} size={38} off={!gem().enabled} />
                <Text class={`min-w-0 shrink truncate text-base ${gem().known ? (gem().enabled ? "" : "text-muted-foreground") : "text-destructive"}`}>{name()}</Text>
                {/* another skill in the same group */}
                <If when={gem().known && !gem().support}>
                  <Diamond filled size={6} />
                </If>
              </Plate>
            </PobHover>
            <GemSwitch gem={gem()} index={props.index} group={props.group} act={props.act} />
            <If when={props.leveled}>
              <If when={bare(gem())} else={<GemFields gem={gem()} index={props.index} group={props.group} act={props.act} count={props.count} />}>
                <View class="flex-row gap-2">
                  <Each of={props.count ? [0, 1, 2] : [0, 1]}>{() => <View class={NUMBER} />}</Each>
                </View>
              </If>
            </If>
            <View class="size-[26px]">
              <If when={!gem().fixed}>
                <Button variant="ghost" class="size-[26px] px-0" icon="x" tooltip={s("removeGem")} accessibilityLabel={`${s("removeGem")}: ${name()}`} onPress={() => props.act.edit("removeGem", { gem: props.index })} />
              </If>
            </View>
          </View>
        </View>
      )}
    </If>
  );
}

/** One line of the settings: its label in a column of its own, what sets it in the next. */
function Setting(props: { label: string; children: JSX.Element }) {
  return (
    <View class="min-h-[26px] flex-row items-center gap-3">
      <Text tone="muted" class="w-24 shrink-0 truncate text-sm">
        {props.label}
      </Text>
      <View class="min-w-0 flex-1 flex-row items-center gap-2">{props.children}</View>
    </View>
  );
}

/** The width of what sets one of them. */
const FIELD = "h-[26px] w-72";

/** The group's own settings (POB's detail above the gems), after what is changed most: a form of one column. */
export function GroupSettings(props: {
  detail: Detail;
  edit: (op: string, args?: Record<string, unknown>) => void;
  imbued: { items: { value: string; title: string }[]; value: string | null };
}) {
  const d = () => props.detail;
  const imbuedLabel = () => labelText(d().imbuedLabel?.label);
  // POB says the sockets in one text, "Item sockets: R=B=G"
  const sockets = () => {
    const text = tr(plain(d().sockets?.label ?? ""));
    const at = text.search(/[:：]/);
    return at < 0 ? { label: "", value: text } : { label: text.slice(0, at), value: text.slice(at + 1).trim() };
  };
  const field = (control: () => Control | undefined, label: string, width: string, onAct: (v: number | string | boolean) => void) => (
    <If when={control()?.shown}>
      <Setting label={tr(label)}>
        <If when={control()?.enabled} else={<Text>{controlText(control())}</Text>}>
          <PobControl control={control()} path={[]} label={tr(label)} class={width} onAct={onAct} />
        </If>
      </Setting>
    </If>
  );
  return (
    <View class="gap-2.5">
      <SectionTitle title={s("settings")} />
      {field(() => d().label, "Label", FIELD, (v) => props.edit("setLabel", { text: String(v) }))}
      {field(() => d().slot, "Socketed in", FIELD, (v) => props.edit("setSlot", { index: v }))}
      {field(() => d().count, "Count", "h-[26px] w-16", (v) => props.edit("setGroupCount", { value: String(v) }))}
      <If when={d().imbuedLabel?.shown}>
        <Setting label={imbuedLabel()}>
          <If when={d().imbued?.enabled} else={<Text tone="muted">{tr(d().imbued?.text) || s("imbuedNone")}</Text>}>
            <Select
              class="w-72"
              options={props.imbued.items}
              value={props.imbued.value}
              searchable
              placeholder={s("imbuedNone")}
              label={imbuedLabel()}
              onChange={(id) => id !== props.imbued.value && props.edit("setImbued", { id })}
            />
          </If>
          {/* only with one to take away */}
          <If when={d().imbuedClear?.enabled && d().imbued?.text}>
            <PobHover id={() => `imbuedClear|${d().index}`} load={() => tipOf({ what: "imbuedClear", group: d().index })}>
              <Button variant="ghost" class="size-[26px] px-0" icon="x" accessibilityLabel={imbuedLabel()} onPress={() => props.edit("clearImbued")} />
            </PobHover>
          </If>
        </Setting>
      </If>
      <If when={d().sockets?.shown}>
        <Setting label={sockets().label}>
          <Text variant="mono">{sockets().value}</Text>
          <If when={d().optimiseSockets?.shown}>
            <PobHover id={() => `optimise|${d().index}`} load={() => tipOf({ what: "optimiseSockets", group: d().index })}>
              <Button label={tr(d().optimiseSockets?.label)} disabled={!d().optimiseSockets?.enabled} onPress={() => props.edit("optimiseSockets")} />
            </PobHover>
          </If>
        </Setting>
      </If>
      {/* PoE2: the weapon sets the group is used in (POB's "Set 1: Set 2: Set 3:") */}
      <If when={d().set1?.shown}>
        <Setting label={s("weaponSet")}>
          <View class="flex-row items-center gap-5">
            <Each of={[1, 2, 3] as const}>
              {(n) => <Inline control={d()[`set${n()}`]} label={weaponSetNumeral(n())} onAct={(v) => props.edit("setWeaponSet", { set: n(), on: v })} />}
            </Each>
          </View>
        </Setting>
      </If>
      <If when={d().enabled?.shown || d().includeInFullDPS?.shown}>
        <Setting label="">
          <View class="flex-row flex-wrap items-center gap-x-5">
            <Inline control={d().enabled} label="Enabled" onAct={(v) => props.edit("setEnabled", { on: v })} />
            <Inline control={d().includeInFullDPS} label="Include in Full DPS" onAct={(v) => props.edit("setFullDPS", { on: v })} />
          </View>
        </Setting>
      </If>
      <If when={d().sourceNote.shown}>
        <View>
          <Each of={(d().sourceNote.label ?? "").split("\n")}>{(line) => <ColoredText text={line().replace(/\t/g, "    ")} class="text-xs leading-tight" />}</Each>
        </View>
      </If>
    </View>
  );
}
