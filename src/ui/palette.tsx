// The command palette's look: a search field over rows grouped under small headings, in the popover box, near the
// window's top (VS Code's and Zed's place). nsh/base's Command does the keys (Up, Down, Return; Escape clears the
// query, then closes) and makes only the rows in view; the app searches (`groups`), so the rows are its answer.
import { keymap, Text, View } from "nsh";
import { Command, Dialog } from "nsh/base";
import { Icon } from "./icon";
import { WASH } from "./motion";

/** A row: its label, a line beside it (where it is, what it is), the keys that do the same. */
export type PaletteRow = { id: string; label: string; detail?: string; shortcut?: string };

export function CommandPalette(props: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  query: string;
  onQuery: (query: string) => void;
  groups: { group: string; entries: PaletteRow[] }[];
  onSelect: (id: string) => void;
  /** What screen readers call it, and the search field's placeholder. */
  label: string;
  placeholder: string;
  /** Shown while no row is. */
  empty: string;
  /** Under the rows: how to use it. */
  footer?: string;
}) {
  const rows = () => new Map(props.groups.flatMap((g) => g.entries.map((e) => [e.id, e] as const)));
  const items = () => props.groups.flatMap((g) => g.entries.map((e) => ({ id: e.id, label: e.label, group: g.group, shortcut: e.shortcut })));
  const keys = (shortcut: string | undefined) => {
    try {
      return shortcut ? keymap.label(shortcut) : "";
    } catch {
      return "";
    }
  };
  return (
    <Dialog
      open={props.open}
      animation="fade"
      accessibilityLabel={props.label}
      onOpenChange={(e) => props.onOpenChange(e.open)}
      backdropClass="bg-overlay"
      testID="command-palette"
      class="mx-auto mt-[10%] mb-auto max-h-[70%] w-[640px] max-w-[90%] overflow-hidden rounded-(--radius) border border-border bg-popover shadow-lg"
    >
      <If when={props.open}>
        <Command
          items={items()}
          filterable={false}
          query={props.query}
          onQueryChange={(e) => props.onQuery(e.query)}
          onSelect={(e) => props.onSelect(e.id)}
          onCancel={() => props.onOpenChange(false)}
          autoFocus
          placeholder={props.placeholder}
          accessibilityLabel={props.label}
          class="min-h-0 shrink"
          searchBarClass="h-11 flex-row items-center gap-2 border-b border-border px-3"
          searchPrefix={<Icon name="search" size="sm" tone="muted" />}
          searchClass="flex-1 text-sm text-foreground placeholder:text-muted-foreground"
          listClass="max-h-[420px] p-1"
          groupClass="px-2 pt-2 pb-1"
          separatorClass="mx-2 my-1 h-px bg-border"
          itemClass={`select-none rounded-sm px-2 py-1.5 ${WASH} hover:bg-accent/60 focus:bg-accent group`}
          renderGroup={(g) => <Text class="text-xs font-medium text-muted-foreground">{g.heading}</Text>}
          renderItem={(item) => (
            <View class="flex-row items-center gap-3">
              <Text class="min-w-0 shrink truncate text-sm text-popover-foreground group-focus:text-primary">{item.label}</Text>
              <View class="flex-1" />
              <If when={rows().get(item.id)?.detail}>
                {(d) => <Text class="min-w-0 shrink truncate text-xs text-muted-foreground">{d()}</Text>}
              </If>
              <If when={keys(item.shortcut ?? undefined)}>
                {(k) => <Text class="shrink-0 rounded-sm border border-border px-1.5 font-mono text-[11px] text-muted-foreground">{k()}</Text>}
              </If>
            </View>
          )}
          empty={
            <Text class="px-3 py-6 text-center text-sm text-muted-foreground">
              {props.empty}
            </Text>
          }
          footer={
            <If when={props.footer}>
              <View class="border-t border-border px-3 py-1.5">
                <Text class="text-xs text-muted-foreground">{props.footer}</Text>
              </View>
            </If>
          }
        />
      </If>
    </Dialog>
  );
}
