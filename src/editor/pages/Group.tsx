// A group of tools in the build editor (Analysis, Trade, Compare): its pages chosen in a segmented strip under the
// page tabs, each kept mounted once shown, as the page tabs keep theirs, so its state survives switching. A group of
// one page shows it with no strip.
import { type JSX, type Signal, signal, View } from "nsh";
import { Segmented, type TabItem } from "../../ui";
import { FADE } from "../../ui/motion";
import { type GroupKey, groupPages } from "../../pro/registry";
import { groupPage } from "../BuildEditor";

/** Each page's text is selected and copied as a web page's, but the pages in `ownSelection`, which have sliders (a
 * drag in a selectable view selects its text) and mark their other parts selectable themselves. */
export function GroupPage<T extends string>(props: {
  label: string;
  items: TabItem<T>[];
  value: T;
  onChange: (value: T) => void;
  pages: Record<T, () => JSX.Element>;
  ownSelection?: T[];
}) {
  // The pages shown at least once: one is made the first time it is chosen, then kept.
  const made = signal<T[]>([props.value]);
  const choose = (key: T) => {
    if (!made().includes(key)) made.set([...made(), key]);
    props.onChange(key);
  };
  // the page shown is made, whoever chose it
  const shown = () => (made().includes(props.value) ? made() : [...made(), props.value]);
  return (
    <View class="flex-1">
      <If when={props.items.length > 1}>
        <View class="h-11 flex-row items-center border-b border-border px-3">
          <Segmented items={props.items} value={props.value} onChange={choose} label={props.label} class="self-center" />
        </View>
      </If>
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
    />
  );
}
