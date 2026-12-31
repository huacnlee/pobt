// A menu of actions under a trigger, on nsh/base's Menu: the popover box, growing from the trigger.
import { type JSX, Text, View } from "nsh";
import { Menu as BaseMenu, MenuItem as BaseMenuItem } from "nsh/base";
import { Icon, type IconName } from "./icon";
import { popup, popupEnding, popupStarting, WASH } from "./motion";

export function Menu(props: { trigger: JSX.Element; children: JSX.Element; align?: "start" | "end" }) {
  return (
    <BaseMenu
      trigger={props.trigger}
      placement="bottom"
      align={props.align ?? "end"}
      offset={4}
      popupClass={popup}
      popupStartingClass={popupStarting}
      popupEndingClass={popupEnding}
    >
      {props.children}
    </BaseMenu>
  );
}

/** A choice of a menu; `checked` marks the chosen one of a set with a check at its right (the others keep its room). */
export function MenuItem(props: { label: string; icon?: IconName; onSelect: () => void; destructive?: boolean; checked?: boolean }) {
  return (
    <BaseMenuItem
      onSelect={props.onSelect}
      accessibilityLabel={props.label}
      class={`select-none flex-row items-center gap-2 rounded-[3px] px-2 py-1 ${WASH} hover:bg-accent focus:bg-accent`}
    >
      <If when={props.icon}>{(name) => <Icon name={name()} size="sm" tone={props.destructive ? "destructive" : "muted"} />}</If>
      <Text class={`flex-1 text-xs ${props.destructive ? "text-destructive" : "text-popover-foreground"}`}>{props.label}</Text>
      <If when={props.checked !== undefined}>
        <View class="size-4 items-center justify-center">
          <If when={props.checked}>
            <Icon name="check" size="sm" tone="primary" />
          </If>
        </View>
      </If>
    </BaseMenuItem>
  );
}
