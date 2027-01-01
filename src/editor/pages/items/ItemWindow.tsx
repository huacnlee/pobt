// Path of Building's windows on an item: "Craft item..." (a rarity, a type, a base), "Create custom..." and "Edit..."
// (the item's text), and those the item editor opens (anoint, corrupt, enchant, add a modifier). Each is drawn from
// POB's own window and its controls, so every option is POB's, in POB's order, with POB's tooltip of what is chosen.
// What a window makes becomes POB's display item: `onDone` says it closed so, for the editor to show it.
import { resource, Scroll, signal, Text as RawText, View } from "nsh";
import { Button as BaseButton } from "nsh/base";
import { Button, Checkbox, Input, Modal, ProgressBar, Select, Text, TextArea, WASH } from "../../../ui";
import { ColoredText, plain } from "../../ColoredText";
import { tr } from "../../i18n";
import { build } from "../../session";
import { type Popup, type PopupControl, popupClose, popupPress, popupSet, popupTip, type PopupValue, readPopup } from "./data";
import { ItemTip } from "./ItemTip";
import { Chosen, TierSlider } from "./ornament";
import { s } from "./strings";

/** What opens a window; `n` new for each opening. */
export type WindowRequest = { open: () => Promise<Popup | null>; n: number };

export function ItemWindow(props: { request: WindowRequest | null; onClose: () => void; onDone: () => void }) {
  const popup = signal<Popup | null>(null);
  const busy = signal(false);
  const error = signal("");

  // POB opens its window for each request
  const opened = resource(
    () => (props.request && build.open() ? props.request : null),
    async (req) => {
      error.set("");
      popup.set(null);
      try {
        const p = await req.open();
        popup.set(p);
        // a button that did its work with no window
        if (!p) finish();
      } catch (e) {
        error.set(String((e as Error).message ?? e));
      }
      return true;
    },
  );

  const fields = () => (popup()?.controls ?? []).filter((c) => c.shown && c.kind !== "button");
  const buttons = () => (popup()?.controls ?? []).filter((c) => c.shown && c.kind === "button");
  const leaves = (c: PopupControl) => c.name === "cancel" || c.name === "close";

  // a list POB is still ordering is asked for again until it is done
  let asking = false;
  const follow = async () => {
    if (asking) return;
    asking = true;
    try {
      while (popup()?.controls.some((c) => c.sorting !== undefined)) popup.set(await readPopup());
    } catch (e) {
      error.set(String((e as Error).message ?? e));
    } finally {
      asking = false;
    }
  };

  // POB's tooltip of what the window would make: its list that has one (the base, the notable), else its button that
  // has one ("Create": the item, or why the text is not one); asked again after every change
  const preview = resource(
    () => {
      const p = popup();
      if (!p) return null;
      const list = p.controls.find((c) => c.tip && c.kind === "list" && c.shown);
      const button = p.controls.find((c) => c.tip && c.kind === "button" && c.shown);
      const pick = list ?? button;
      return pick ? { name: pick.name, index: pick.kind === "list" ? pick.sel : undefined, key: JSON.stringify(p.controls) } : null;
    },
    (src) => popupTip(src.name, src.index).catch((): Awaited<ReturnType<typeof popupTip>> => ({ lines: [] })),
  );

  const finish = () => {
    popup.set(null);
    props.onClose();
    props.onDone();
  };
  const close = () => {
    void popupClose();
    popup.set(null);
    props.onClose();
  };

  // what is typed or dragged while POB still answers the last change waits, only the latest of each control
  const waiting = new Map<string, PopupValue>();
  let sending = false;
  const set = async (name: string, value: PopupValue) => {
    waiting.set(name, value);
    if (sending) return;
    sending = true;
    error.set("");
    try {
      while (waiting.size) {
        const [next, v] = [...waiting][0]!;
        waiting.delete(next);
        popup.set(await popupSet(next, v));
      }
      void follow();
    } catch (e) {
      error.set(String((e as Error).message ?? e));
    } finally {
      sending = false;
    }
  };

  const press = async (c: PopupControl) => {
    if (leaves(c)) return close();
    busy.set(true);
    error.set("");
    try {
      const { popup: next } = await popupPress(c.name);
      if (next) popup.set(next);
      else finish();
    } catch (e) {
      error.set(String((e as Error).message ?? e));
    } finally {
      busy.set(false);
    }
  };

  return (
    <Modal
      open={!!props.request}
      onOpenChange={(open) => open || close()}
      title={popup() ? tr(plain(popup()!.title)) : s("newItem")}
      class="w-[640px]"
      footer={
        <If when={popup()} else={<Button variant="ghost" label={tr("Cancel")} onPress={close} />}>
          <Each of={buttons()} key={(c) => c.name}>
            {(c) => (
              <Button
                variant={leaves(c()) ? "ghost" : c().name === "save" || c().name === "create" ? "primary" : "default"}
                label={tr(plain(c().label ?? c().name))}
                disabled={!c().enabled || busy()}
                onPress={() => void press(c())}
              />
            )}
          </Each>
        </If>
      }
    >
      <If when={!opened.loading()} else={<Text tone="muted">{s("loading")}</Text>}>
        <If when={popup()}>
          <Scroll class="max-h-[460px] shrink" contentClass="gap-2">
            <Each of={fields()} key={(c) => c.name}>
              {(c) => <Field control={c()} onSet={(value) => void set(c().name, { value })} onList={(v) => void set(c().name, v)} onShown={() => void follow()} />}
            </Each>
          </Scroll>
          <If when={preview()?.lines.length}>
            <Scroll class="max-h-[320px] shrink">
              <ItemTip lines={preview()?.lines ?? []} rarity="normal" class="w-[400px] self-center" />
            </Scroll>
          </If>
        </If>
      </If>
      <If when={error()}>
        <Text tone="destructive">{tr(error())}</Text>
      </If>
    </Modal>
  );
}

/** One control of POB's: a drop-down, a text box (the item's text is many lines), a check box, a slider, a list with a
 * search. `label` in place of POB's own caption. */
export function Field(props: { control: PopupControl; label?: string; onSet: (v: number | string | boolean) => void; onList?: (v: PopupValue) => void; onShown?: () => void }) {
  const c = () => props.control;
  const caption = () => props.label ?? (tr(plain(c().caption ?? c().label ?? "").replace(/[:：]\s*$/, "")) || tr(c().placeholder ?? c().name));
  return (
    <If when={c().kind === "rows"} else={<Plain control={c()} caption={caption()} onSet={props.onSet} />}>
      <Rows control={c()} onSet={props.onList ?? (() => {})} onShown={props.onShown} />
    </If>
  );
}

function Plain(props: { control: PopupControl; caption: string; onSet: (v: number | string | boolean) => void }) {
  const c = () => props.control;
  // a text box keeps what is typed and tells POB a moment after the typing stops
  const draft = signal(props.control.text ?? "");
  let timer: ReturnType<typeof setTimeout> | undefined;
  const type = (v: string) => {
    draft.set(v);
    if (timer !== undefined) clearTimeout(timer);
    timer = setTimeout(() => props.onSet(v), 250);
  };
  const long = () => c().kind === "edit" && c().name === "edit";
  return (
    <View class="min-h-8 flex-row items-center gap-3">
      <If when={!long()}>
        <Text variant="label" tone="muted" class="w-28">
          {props.caption}
        </Text>
      </If>
      <If when={c().kind === "list"}>
        <Select
          class="flex-1"
          label={props.caption}
          value={c().sel ? String(c().sel) : null}
          onChange={(v) => props.onSet(Number(v))}
          searchable={(c().items?.length ?? 0) > 12}
          options={(c().items ?? []).map((title, i) => ({ value: String(i + 1), title: tr(plain(title)) }))}
        />
      </If>
      <If when={long()}>
        <TextArea value={draft()} onChange={type} accessibilityLabel={s("itemText")} placeholder={s("itemText")} autoFocus class="h-56 flex-1 font-mono" />
      </If>
      <If when={c().kind === "edit" && !long()}>
        <Input value={draft()} onChange={type} accessibilityLabel={props.caption} placeholder={tr(c().placeholder ?? "")} class="flex-1" />
      </If>
      <If when={c().kind === "check"}>
        <Checkbox hideLabel checked={!!c().checked} onChange={(on) => props.onSet(on)} label={props.caption} />
      </If>
      <If when={c().kind === "slider"}>
        <Dragged value={c().value ?? 0} parts={c().parts} label={props.caption} onChange={props.onSet} />
      </If>
    </View>
  );
}

/** A slider that follows the pointer at once, POB's answer coming after. */
export function Dragged(props: { value: number; parts?: number; label: string; onChange: (value: number) => void; testID?: string }) {
  const held = signal<number | null>(null);
  return (
    <View class="flex-1 px-1.5">
      <TierSlider
        value={held() ?? props.value}
        parts={props.parts}
        label={props.label}
        testID={props.testID}
        onChange={(v) => {
          held.set(v);
          props.onChange(v);
        }}
        onDone={(v) => {
          props.onChange(v);
          // POB may put it elsewhere (a tier's edge): its own place shows once it has answered
          setTimeout(() => held.set(null), 400);
        }}
      />
    </View>
  );
}

function Rows(props: { control: PopupControl; onSet: (v: PopupValue) => void; onShown?: () => void }) {
  const c = () => props.control;
  const search = signal(props.control.search ?? "");
  let timer: ReturnType<typeof setTimeout> | undefined;
  props.onShown?.();
  return (
    <View class="gap-2">
      <View class="flex-row items-center gap-2">
        <Input
          class="flex-1"
          icon="search"
          value={search()}
          placeholder={s("searchDb")}
          onChange={(v) => {
            search.set(v);
            if (timer !== undefined) clearTimeout(timer);
            timer = setTimeout(() => props.onSet({ search: v }), 250);
          }}
        />
        <If when={c().sorts?.length}>
          <Select
            class="w-56"
            label={s("sortedBy")}
            searchable
            value={c().sort ? String(c().sort) : null}
            onChange={(v) => props.onSet({ sort: Number(v) })}
            options={(c().sorts ?? []).map((title, i) => ({ value: String(i + 1), title: tr(plain(title)) }))}
          />
        </If>
      </View>
      <If when={c().sorting !== undefined}>
        <View class="gap-1">
          <Text variant="caption" tone="muted">
            {s("sorting", c().sorting ?? 0)}
          </Text>
          <ProgressBar value={(c().sorting ?? 0) / 100} />
        </View>
      </If>
      <Scroll class="h-64 rounded-(--radius) border border-border bg-game-tip" contentClass="p-1">
        <Each of={c().items ?? []}>
          {(row, i) => (
            <View class="relative">
              <BaseButton
                selected={c().sel === i() + 1}
                onPress={() => props.onSet({ value: i() + 1 })}
                accessibilityLabel={plain(row())}
                class={`min-h-8 justify-center rounded-sm px-3 ${WASH} hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring`}
              >
                <ColoredText text={row()} class="text-sm" />
              </BaseButton>
              <If when={c().sel === i() + 1}>
                <Chosen />
              </If>
            </View>
          )}
        </Each>
        <If when={(c().total ?? 0) > (c().items?.length ?? 0)}>
          <RawText class="p-2 text-xs text-muted-foreground">{`${c().items?.length} / ${c().total}`}</RawText>
        </If>
      </Scroll>
    </View>
  );
}
