// POBT's own context menu, in place of the system's: `ContextMenu.popup(items, at)` with the items of nsh/desktop's
// `Menu.popup`, shown by the one `ContextMenuHost` of the window (in its root) as the app's other menus are. A button's
// menu is a `DropdownMenu` of the same items, under the button.
import { type JSX, signal, Text, View } from "nsh";
import { Menu, MenuItem as BaseItem, MenuSeparator, Submenu } from "nsh/base";
import type { MenuItem } from "nsh/desktop";
import { Icon } from "./icon";
import { popup, popupEnding, popupStarting, WASH } from "./motion";

export type Item = MenuItem | null | undefined | false;
type Point = { x: number; y: number };

const shown = signal<{ items: MenuItem[]; at: Point; n: number } | null>(null);
const open = signal(false);
let opened = 0;
let done: (() => void) | undefined;
let pointer: Point = { x: 0, y: 0 };

/** Where the pointer is, told by the window's root: where a menu asked for without a place opens. */
export const pointerAt = (at: Point) => {
  pointer = { x: at.x, y: at.y };
};

const isRule = (i: MenuItem | undefined) => (i as { type?: string } | undefined)?.type === "separator";
/** The items there are, with no rule at an end or beside another. */
function tidy(items: readonly Item[]): MenuItem[] {
  const there = items.filter((i): i is MenuItem => !!i);
  const kept = there.filter((i, n) => !isRule(i) || (n > 0 && !isRule(there[n - 1])));
  while (isRule(kept[kept.length - 1])) kept.pop();
  return isRule(kept[0]) ? kept.slice(1) : kept;
}

export const ContextMenu = {
  /** Shows `items` with the menu's top left corner at `at` (the window's points), else at the pointer; resolves once it
   * is closed. */
  popup(items: readonly Item[], at?: Point): Promise<void> {
    done?.();
    const list = tidy(items);
    if (!list.length) return Promise.resolve();
    shown.set({ items: list, at: at ?? pointer, n: ++opened });
    // after the press that asks for it, which would close it as a press outside
    setTimeout(() => open.set(true), 0);
    return new Promise((resolve) => (done = resolve));
  },
};

const ROW = `min-h-[26px] select-none flex-row items-center gap-6 rounded-[3px] px-2 py-1 ${WASH} hover:bg-accent focus:bg-accent disabled:opacity-40`;

function Items(props: { items: MenuItem[] }) {
  return (
    <Each of={props.items}>
      {(entry) => {
        const i = entry() as { label?: string; onSelect?: () => void; disabled?: boolean; checked?: boolean; submenu?: readonly Item[] };
        if (isRule(entry())) return <MenuSeparator class="mx-1 my-1 h-px bg-border" />;
        const label = () => <Text class="flex-1 text-xs text-popover-foreground">{i.label ?? ""}</Text>;
        if (i.submenu) {
          const inner = tidy(i.submenu);
          return (
            <Submenu
              disabled={i.disabled || !inner.length}
              trigger={
                <View class={ROW}>
                  {label()}
                  <Icon name="chevron-right" size="sm" tone="muted" />
                </View>
              }
            >
              <Items items={inner} />
            </Submenu>
          );
        }
        return (
          <BaseItem disabled={i.disabled} onSelect={() => i.onSelect?.()} accessibilityLabel={i.label} class={ROW}>
            {label()}
            <If when={i.checked}>
              <Icon name="check" size="sm" tone="primary" />
            </If>
          </BaseItem>
        );
      }}
    </Each>
  );
}

/** A button (`trigger`) and the menu it opens under it, in line with its end; `items` is asked at each opening. */
export function DropdownMenu(props: { trigger: JSX.Element; items: () => readonly Item[]; align?: "start" | "end" }) {
  return (
    <Menu
      trigger={props.trigger}
      placement="bottom"
      align={props.align ?? "end"}
      offset={4}
      popupClass={popup}
      popupStartingClass={popupStarting}
      popupEndingClass={popupEnding}
    >
      <Items items={tidy(props.items())} />
    </Menu>
  );
}

/** Where the window's context menus show; once, over everything in its root. */
export function ContextMenuHost() {
  return (
    <Each of={shown() ? [shown()!] : []} key={(m) => m.n}>
      {(m) => (
        <View class="absolute" style={{ left: m().at.x, top: m().at.y, width: 0, height: 0 }}>
          <Menu
            open={open()}
            onOpenChange={(e) => {
              if (!e.open) open.set(false);
            }}
            onClose={() => {
              done?.();
              done = undefined;
            }}
            trigger={<View style={{ width: 0, height: 0 }} />}
            placement="bottom"
            align="start"
            offset={0}
            popupClass={popup}
            popupStartingClass={popupStarting}
            popupEndingClass={popupEnding}
          >
            <Items items={m().items} />
          </Menu>
        </View>
      )}
    </Each>
  );
}
