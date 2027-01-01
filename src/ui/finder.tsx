// Finding one of many (a gem for a socket): a dialog with a search field, the app's own filters over it, and rows the
// app draws. nsh/base's Command does the keys (Up, Down, Page Up and Down, Return; Escape clears the query, then closes)
// and makes only the rows in view; the app searches and sorts, so the items are its answer.
import { type JSX, Text } from "nsh";
import { Command, type CommandRef, Dialog } from "nsh/base";
import { Icon } from "./icon";
import { WASH } from "./motion";

export function Finder(props: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** What screen readers call it. */
  label: string;
  query: string;
  onQuery: (query: string) => void;
  placeholder: string;
  items: { id: string; label: string; group?: string; checked?: boolean }[];
  renderItem: (id: string) => JSX.Element;
  onSelect: (id: string) => void;
  loading?: boolean;
  /** Shown while no row is. */
  empty: string;
  /** Over the search field: a title, the filters. */
  header?: JSX.Element;
  footer?: JSX.Element;
  ref?: (ref: CommandRef) => void;
}) {
  return (
    <Dialog
      open={props.open}
      animation="fade"
      accessibilityLabel={props.label}
      onOpenChange={(e) => props.onOpenChange(e.open)}
      backdropClass="bg-overlay"
      class="m-auto h-[80%] w-[760px] max-w-[92%] overflow-hidden rounded border border-input bg-background shadow-lg"
    >
      <If when={props.open}>
        <Command
          ref={(r) => props.ref?.(r)}
          items={props.items}
          filterable={false}
          query={props.query}
          onQueryChange={(e) => props.onQuery(e.query)}
          onSelect={(e) => props.onSelect(e.id)}
          onCancel={() => props.onOpenChange(false)}
          loading={props.loading}
          autoFocus
          placeholder={props.placeholder}
          accessibilityLabel={props.label}
          class="min-h-0 flex-1"
          header={props.header}
          searchBarClass="h-11 flex-row items-center gap-2 border-y border-border px-4"
          searchPrefix={<Icon name="search" size="sm" tone="muted" />}
          searchClass="flex-1 text-sm text-foreground placeholder:text-muted-foreground"
          listClass="min-h-0 flex-1 p-1.5"
          groupClass="px-2 pt-2 pb-1"
          separatorClass="mx-2 my-1 h-px bg-border"
          itemClass={`group select-none rounded-sm border border-transparent px-2 py-1 ${WASH} hover:bg-accent/50 focus:border-primary/80 focus:bg-accent/60`}
          renderGroup={(g) => <Text class="text-xs font-semibold tracking-wide text-muted-foreground">{g.heading}</Text>}
          renderItem={(item) => props.renderItem(item.id)}
          empty={<Text class="px-3 py-10 text-center text-sm text-muted-foreground">{props.empty}</Text>}
          footer={props.footer}
        />
      </If>
    </Dialog>
  );
}
