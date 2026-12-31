// Editing an item: POB's display item, a copy, through POB's own controls of its Items tab (service/items.lua). Each
// change shows at once in the item's card, with what the item would give the build; the build itself changes only on
// "Save changes", one step of its history. An item made from a base has its affixes chosen one by one, a slider across
// their tiers; any item has its values, its quality, sockets and runes, and POB's windows (anoint, corrupt, enchant).
import { effect, Scroll, signal, untracked, View } from "nsh";
import { Button as BaseButton } from "nsh/base";
import { Button, Checkbox, NumberField, Select, Text, toast, WASH } from "../../../ui";
import { ColoredText, plain } from "../../ColoredText";
import { tr } from "../../i18n";
import { build } from "../../session";
import { addPasted, cancelPasted, type EditAffix, editPress, editSet, type Editor, openWindow, readEditor, saveDisplay } from "./data";
import { Dragged, Field, ItemWindow, type WindowRequest } from "./ItemWindow";
import { artOfItem, ItemCard, StatCompare } from "./ItemTip";
import { SectionTitle, Setting, SocketGroove, Tool } from "./ornament";
import { s } from "./strings";

const GEM: Record<string, string> = { R: "bg-gem-str", G: "bg-gem-dex", B: "bg-gem-int", W: "bg-gem-white" };

const LABELS: Record<string, () => string> = {
  displayItemVersion: () => s("version"),
  displayItemBaseVariant: () => s("variant"),
  displayItemVariant: () => s("variant"),
  displayItemQualityEdit: () => s("quality"),
  displayItemCatalyst: () => s("catalyst"),
  displayItemCatalystQualityEdit: () => s("catalystQuality"),
  displayItemInfluence: () => s("influence"),
  displayItemInfluence2: () => s("influence"),
  displayItemClusterJewelSkill: () => s("clusterSkill"),
  displayItemClusterJewelNodeCount: () => s("clusterNodes"),
};
const labelOf = (name: string) => LABELS[name]?.() ?? s("variant");

const AUTO = "auto";
const NONE = "none";

/** `start`: the item as it was opened. `slot`: where a new item goes unless another place is chosen. */
export function ItemEditor(props: { start: Editor; slot?: string; onClose: () => void; onSaved: (id: number) => void }) {
  const editor = signal<Editor>(untracked(() => props.start));
  const window = signal<WindowRequest | null>(null);
  const saving = signal(false);
  const place = signal(untracked(() => props.slot) ?? AUTO);
  let windows = 0;
  const e = () => editor();
  const show = (next: Editor | null) => {
    if (next) editor.set(next);
    else props.onClose();
  };
  const failed = (err: unknown) => toast(String((err as Error).message ?? err), "error");

  // While POB answers, the latest value of each control waits: a drag never queues more than one of each.
  const waiting = new Map<string, number | string | boolean>();
  let sending = false;
  const set = async (name: string, value: number | string | boolean) => {
    waiting.set(name, value);
    if (sending) return;
    sending = true;
    try {
      while (waiting.size) {
        const [next, v] = [...waiting][0]!;
        waiting.delete(next);
        show(await editSet(next, v));
      }
    } catch (err) {
      waiting.clear();
      failed(err);
    } finally {
      sending = false;
    }
  };

  // the build changed under it (an undo, another page): what the item would give is compared again
  let revision = untracked(() => build.revision());
  effect(() => {
    const now = build.revision();
    if (now === revision) return;
    revision = now;
    untracked(() => {
      if (!saving()) readEditor().then(show, failed);
    });
  });

  // a button of POB's: it opens a window, or did its work at once
  const press = (name: string) =>
    window.set({
      n: ++windows,
      open: async () => {
        const { popup, editor: next } = await editPress(name);
        if (!popup) show(next);
        return popup;
      },
    });
  const act = (name: string) => editPress(name).then((r) => show(r.editor), failed);

  const save = async () => {
    // the last change goes in before it is saved
    while (sending) await new Promise((r) => setTimeout(r, 20));
    saving.set(true);
    try {
      const id = e().inBuild || place() === AUTO ? await saveDisplay() : await addPasted(place() === NONE ? undefined : place(), place() !== NONE);
      props.onSaved(id);
    } catch (err) {
      failed(err);
      saving.set(false);
    }
  };
  const cancel = () => {
    void cancelPasted();
    props.onClose();
  };

  const half = (suffix: boolean) => e().affixes.filter((a) => a.suffix === suffix);
  const runeTitle = (i: number) => tr(plain(e().runeChoices?.[i - 1]?.name ?? ""));

  return (
    <View class="flex-1" testID="item-editor">
      <View class="h-10 flex-row items-center gap-1.5 border-b border-border px-3">
        <SectionTitle title={e().inBuild ? s("editing") : s("newItem")} class="flex-1" />
        <Button variant="ghost" label={s("cancel")} onPress={cancel} testID="edit-cancel" />
        <Button variant="primary" label={e().inBuild ? s("saveChanges") : s("add")} busy={saving()} onPress={() => void save()} testID="edit-save" />
      </View>
      <Scroll class="flex-1" contentClass="gap-3 p-3">
        <If when={!e().inBuild && e().fits.length}>
          <View class="flex-row items-center gap-3">
            <Text variant="label" tone="muted" class="w-28">
              {s("equipIn")}
            </Text>
            <Select
              class="flex-1"
              label={s("equipIn")}
              value={place() === AUTO || place() === NONE || e().fits.some((f) => f.name === place()) ? place() : AUTO}
              onChange={(v) => place.set(v)}
              options={[{ value: AUTO, title: s("whereAuto") }, { value: NONE, title: s("dontEquip") }, ...e().fits.map((f) => ({ value: f.name, title: tr(f.label) }))]}
            />
          </View>
        </If>

        <View class="gap-2">
          <ItemCard lines={e().lines} header={e().header} art={artOfItem(e().item)} />
          <If when={e().compares?.length}>
            <StatCompare compares={e().compares ?? []} />
          </If>
        </View>

        <If when={e().crafted} else={<Text variant="caption" tone="muted">{s("uncrafted")}</Text>}>
          <If when={e().sorting?.items?.length}>
            <View class="flex-row items-center gap-3">
              <Text variant="label" tone="muted" class="w-28">
                {s("orderAffixes")}
              </Text>
              <Select
                class="flex-1"
                label={s("orderAffixes")}
                searchable
                value={e().sorting?.sel ? String(e().sorting!.sel) : null}
                onChange={(v) => void set("craftingSorting", Number(v))}
                options={(e().sorting?.items ?? []).map((title, i) => ({ value: String(i + 1), title: tr(plain(title)) }))}
              />
            </View>
          </If>
          <Each of={[false, true]} key={(x) => String(x)}>
            {(suffix) => (
              <If when={half(suffix()).length}>
                <View class="gap-2">
                  <SectionTitle title={suffix() ? s("suffixes") : s("prefixes")} count={`${half(suffix()).filter((a) => a.sel > 1).length} / ${half(suffix()).length}`} />
                  <Each of={half(suffix())} key={(a) => a.name}>
                    {(a) => <Affix affix={a()} label={suffix() ? s("suffixes") : s("prefixes")} onSet={(name, v) => void set(name, v)} />}
                  </Each>
                </View>
              </If>
            )}
          </Each>
        </If>

        <If when={e().ranges.length}>
          <View class="gap-1">
            <SectionTitle title={s("modifiers")} />
            <Each of={e().ranges} key={(r) => r.name ?? r.change ?? r.line}>
              {(r) => (
                <View class="gap-0.5 rounded-sm border border-border/60 px-3 py-1.5">
                  <View class="flex-row items-center gap-2">
                    <Text class="flex-1 text-sm">{tr(plain(r().line))}</Text>
                    <If when={r().change}>
                      {(name) => <Checkbox checked={r().changed} label={s("otherVersion")} onChange={(on) => void set(name(), on)} />}
                    </If>
                  </View>
                  <If when={r().name}>{(name) => <Dragged value={r().value} label={plain(r().line)} onChange={(v) => void set(name(), v)} />}</If>
                </View>
              )}
            </Each>
          </View>
        </If>

        <If when={e().custom.length}>
          <View class="gap-1">
            <SectionTitle title={s("added")} />
            <Each of={e().custom} key={(c) => c.name}>
              {(c) => (
                <View class="min-h-8 flex-row items-center gap-2 pl-3">
                  <ColoredText text={c().line} class="flex-1 text-sm" />
                  <Tool icon="x" label={s("remove")} onPress={() => void act(c().name)} />
                </View>
              )}
            </Each>
          </View>
        </If>

        <If when={e().sockets.length}>
          <View class="gap-2">
            <SectionTitle title={s("sockets")} count={String(e().sockets.length)} />
            <View class="flex-row items-center gap-2">
              <SocketGroove>
                <Each of={e().sockets} key={(x) => x.name}>
                  {(x, i) => (
                    <>
                      <Setting color={GEM[x().color]} label={`${s("socket", i() + 1)} ${x().color}: ${s("nextColor")}`} onPress={() => void set(x().name, (x().sel % x().colors) + 1)} testID={`socket-${i() + 1}`} />
                      <If when={x().link}>
                        {(link) => (
                          // the groove between two settings: gilded while they are linked
                          <BaseButton
                            role="switch"
                            onPress={() => void set(link(), !x().linked)}
                            accessibilityLabel={`${s("link")} ${i() + 1}-${i() + 2}: ${x().linked ? "✓" : "✗"}`}
                            class={`h-8 w-8 justify-center rounded-sm ${WASH} hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring`}
                          >
                            <View class={x().linked ? "h-1.5 border-y border-trim-hi bg-primary" : "h-px bg-trim/50"} />
                          </BaseButton>
                        )}
                      </If>
                    </>
                  )}
                </Each>
              </SocketGroove>
              <If when={e().addSocket}>
                <Tool icon="plus" label={s("addSocket")} onPress={() => void act("displayItemAddSocket")} />
              </If>
            </View>
          </View>
        </If>

        <If when={e().socketCount !== undefined}>
          <View class="gap-2">
            <SectionTitle title={s("sockets")} count={String(e().socketCount)} />
            <View class="flex-row items-center gap-3">
              <NumberField class="w-20" label={s("socketCount")} min={0} max={6} value={e().socketCount ?? 0} onChange={(v) => v !== null && void set("displayItemSocketRuneEdit", String(v))} />
              <If when={e().runes.length}>
                <SocketGroove>
                  <Each of={e().runes} key={(r) => r.name}>
                    {(r) => <Setting color={r().sel > 1 ? "bg-gold" : undefined} label={runeTitle(r().sel)} />}
                  </Each>
                </SocketGroove>
              </If>
              <View class="flex-1" />
              <If when={e().jewelSockets !== undefined}>
                <Text variant="caption" tone="muted">
                  {s("jewelSocketCount")}
                </Text>
                <NumberField class="w-20" label={s("jewelSocketCount")} min={0} max={6} value={e().jewelSockets ?? 0} onChange={(v) => v !== null && void set("displayItemSocketJewelEdit", String(v))} />
              </If>
            </View>
            <Each of={e().runes} key={(r) => r.name}>
              {(r, i) => (
                <Select
                  label={s("socket", i() + 1)}
                  searchable
                  value={String(r().sel)}
                  onChange={(v) => void set(r().name, Number(v))}
                  options={(e().runeChoices ?? []).map((c, n) => ({ value: String(n + 1), title: [tr(plain(c.name)), ...(c.lines ?? []).map((l) => tr(plain(l)))].join(" · ") }))}
                />
              )}
            </Each>
          </View>
        </If>

        <View class="gap-1">
          <SectionTitle title={s("properties")} />
          <Each of={e().fields} key={(f) => f.name}>
            {(f) => <Field control={f()} label={labelOf(f().name)} onSet={(v) => void set(f().name, v)} />}
          </Each>
          <View class="min-h-8 flex-row items-center gap-3">
            <Text variant="label" tone="muted" class="w-28">
              {s("itemLevel")}
            </Text>
            <NumberField class="w-24" label={s("itemLevel")} min={1} max={100} value={e().level ?? null} onChange={(v) => v !== null && void set("itemLevel", v)} />
            <View class="flex-1" />
            <Checkbox checked={e().corrupted} label={s("corrupted")} onChange={(on) => void set("corrupted", on)} />
          </View>
        </View>

        <View class="gap-2">
          <SectionTitle title={s("workshop")} />
          <View class="flex-row flex-wrap gap-2">
            <Each of={e().buttons} key={(b) => b.name}>
              {(b) => <Button label={tr(plain(b().label ?? b().name))} onPress={() => press(b().name)} />}
            </Each>
            <Button icon="file-text" label={s("rawText")} testID="edit-raw" onPress={() => window.set({ n: ++windows, open: () => openWindow("edit") })} />
          </View>
        </View>
      </Scroll>
      <ItemWindow request={window()} onClose={() => window.set(null)} onDone={() => void readEditor().then(show, failed)} />
    </View>
  );
}

/** One affix: which modifier, its place across the modifier's tiers (a diamond where each tier ends), and what it says
 * there. */
function Affix(props: { affix: EditAffix; label: string; onSet: (name: string, value: number) => void }) {
  const a = () => props.affix;
  const tier = () => {
    const slider = a().slider;
    if (!slider || slider.parts < 2) return undefined;
    // POB's modifiers go from the lowest to the highest; the game counts from the highest
    return slider.parts - Math.max(1, Math.ceil(slider.value * slider.parts)) + 1;
  };
  const says = () => (a().lines ?? []).filter((l) => !l.sep && plain(l.text ?? "").trim());
  return (
    <View class="gap-0.5 rounded-sm border border-border/60 p-2">
      <View class="flex-row items-center gap-2">
        <Select
          class="flex-1"
          label={props.label}
          searchable
          value={String(a().sel || 1)}
          onChange={(v) => props.onSet(a().name, Number(v))}
          options={a().items.map((title, i) => ({ value: String(i + 1), title: tr(plain(title)) }))}
        />
        <If when={tier()}>
          <Text class="w-12 text-right text-xs font-semibold text-gold">{s("tier", tier() ?? 1)}</Text>
        </If>
      </View>
      <If when={a().slider}>
        {(slider) => (
          <>
            <Dragged value={slider().value} parts={slider().parts} label={plain(a().items[a().sel - 1] ?? "")} onChange={(v) => props.onSet(slider().name, v)} testID={slider().name} />
            <Each of={a().rolls} key={(r) => r.name}>
              {(r) => <Dragged value={r().value} label={plain(a().items[a().sel - 1] ?? "")} onChange={(v) => props.onSet(r().name, v)} />}
            </Each>
            <Each of={says()}>{(l) => <ColoredText text={l().text ?? ""} affixes class="px-1 text-[13px] leading-[20px]" />}</Each>
          </>
        )}
      </If>
    </View>
  );
}
