// A group of tools in the build editor (Analysis, Trade, Compare): its pages chosen in a segmented strip under the
// page tabs, each kept mounted once shown, as the page tabs keep theirs, so its state survives switching. A group of
// one page shows it with no strip. A panel put beside the group (Pro's try-it panel) stays beside every page, resized
// by its edge, closed and opened again from the strip; a part put at the strip's end (Pro's skill and its DPS) stays there.
import { type JSX, type Signal, signal, View } from "nsh";
import { ResizablePanel, ResizablePanelGroup } from "nsh/base";
import { Button, Segmented, type TabItem } from "../../ui";
import { FADE } from "../../ui/motion";
import { type GroupBar, type GroupKey, type GroupSide, groupBar, groupPages, groupSide } from "../../pro/registry";
import { groupPage } from "../BuildEditor";

/** The side panel's width as last dragged, and whether it was closed (for as long as POBT runs). */
const sideWidth = signal(380);
const closed = signal(false);

/** Each page's text is selected and copied as a web page's, but the pages in `ownSelection`, which have sliders (a
 * drag in a selectable view selects its text) and mark their other parts selectable themselves. */
export function GroupPage<T extends string>(props: {
  label: string;
  items: TabItem<T>[];
  value: T;
  onChange: (value: T) => void;
  pages: Record<T, () => JSX.Element>;
  ownSelection?: T[];
  /** A panel beside every page (src/pro/registry.ts `registerGroupSide`). */
  side?: GroupSide | null;
  /** A part at the end of the strip, for every page (`registerGroupBar`). */
  bar?: GroupBar | null;
}) {
  // The pages shown at least once: one is made the first time it is chosen, then kept.
  const made = signal<T[]>([props.value]);
  const choose = (key: T) => {
    if (!made().includes(key)) made.set([...made(), key]);
    props.onChange(key);
  };
  // the page shown is made, whoever chose it
  const shown = () => (made().includes(props.value) ? made() : [...made(), props.value]);
  // the side panel: beside the page shown when it says so, until it is closed
  const sideFits = () => !!props.side && (props.side.shown?.(props.value) ?? true);
  const sideShown = () => sideFits() && !closed();
  const sideClosed = () => sideFits() && closed();
  const barShown = () => !!props.bar && (props.bar.shown?.(props.value) ?? true);
  return (
    <View class="flex-1">
      <If when={props.items.length > 1 || sideClosed() || barShown()}>
        <View class="h-11 flex-row items-center gap-3 border-b border-border px-3">
          <If when={props.items.length > 1}>
            <Segmented items={props.items} value={props.value} onChange={choose} label={props.label} class="self-center" />
          </If>
          <View class="flex-1" />
          <If when={barShown()}>{props.bar!.render()}</If>
          {/* the side panel closed: opened again here */}
          <If when={sideClosed()}>
            <Button size="sm" variant="outline" icon={props.side!.icon} label={props.side!.label()} onPress={() => closed.set(false)} />
          </If>
        </View>
      </If>
      <ResizablePanelGroup
        class="flex-1"
        handleClass="w-px bg-border group-hover:w-[3px] group-hover:bg-primary/60 group-active:w-[3px] group-active:bg-primary"
        handleAccessibilityLabel={props.side?.label() ?? props.label}
        onResize={(e) => {
          const w = e.sizes[1];
          if (w) sideWidth.set(Math.round(w));
        }}
      >
      <ResizablePanel minSize={420}>
      <View class="flex-1">
        <Each of={shown()}>
          {(key) => (
            <View
              selectable={!props.ownSelection?.includes(key())}
              class={`absolute inset-0 ${FADE}`}
              classList={{ "opacity-0": props.value !== key(), "opacity-100": props.value === key() }}
              style={{ display: props.value === key() ? "flex" : "none" }}
            >
              {props.pages[key()]?.()}
            </View>
          )}
        </Each>
      </View>
      </ResizablePanel>
      <ResizablePanel fixed size={sideWidth()} minSize={300} maxSize={640} visible={sideShown()}>
        <If when={sideShown()}>{props.side!.render(() => closed.set(true))}</If>
      </ResizablePanel>
      </ResizablePanelGroup>
    </View>
  );
}

/** The group `group` with the pages registered for it (src/pro/registry.ts), `value` the page chosen. */
export function GroupView(props: { group: GroupKey; label: string; value: Signal<string> }) {
  const pages = () => groupPages(props.group);
  return (
    <GroupPage<string>
      label={props.label}
      items={pages().map((p) => ({ value: p.key, label: p.label(), icon: p.locked?.() ? ("crown" as const) : undefined }))}
      value={groupPage(props.group)}
      onChange={(k) => props.value.set(k)}
      pages={Object.fromEntries(pages().map((p) => [p.key, p.render]))}
      ownSelection={pages().filter((p) => p.ownSelection).map((p) => p.key)}
      side={groupSide(props.group)}
      bar={groupBar(props.group)}
    />
  );
}
