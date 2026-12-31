// The passive tree's floating controls: bars over the map's edges, each of what belongs together, in the game's dark
// box with its old gold edge as the zoom's (src/ui/zoom.tsx). What is on has POBT's mark: a brass hairline under it with
// a small cut diamond in its middle.
import { type JSX, Text, View } from "nsh";
import { Button as BaseButton } from "nsh/base";
import { Hint, Icon, type IconName, PRESS, WASH } from "../../../ui";

/** The box of what opens over the tree. */
export const FLOATING = "rounded border border-border bg-popover shadow-lg";

/** Controls that belong together on the tree's bar, ruled apart where a `Split` is. */
export function Bar(props: { label: string; class?: string; children: JSX.Element }) {
  return (
    <View role="toolbar" accessibilityLabel={props.label} class={`h-8 flex-row items-center ${props.class ?? ""}`}>
      {props.children}
    </View>
  );
}

export const Split = () => <View class="h-5 w-px bg-border" />;

/** The mark of what is chosen, along the bottom of its (relative) box. */
export function Chosen() {
  return (
    <View role="none" class="absolute inset-x-1.5 bottom-0 h-1.5 items-center justify-center" style={{ pointerEvents: "none" }}>
      <View class="absolute inset-x-0 top-[3px] h-px bg-gold/70" />
      <View class="size-1.5 rotate-45 bg-gold" />
    </View>
  );
}

/** A control of a bar, 32pt at the least: an icon, a label or both; `hint` says what it does (its keys after it). */
export function Tool(props: {
  icon?: IconName;
  label?: string;
  hint: string;
  shortcut?: string;
  selected?: boolean;
  disabled?: boolean;
  /** A menu or a panel opens from it. */
  opens?: boolean;
  accessibilityLabel?: string;
  onPress?: () => void;
  class?: string;
  testID?: string;
}) {
  return (
    <BaseButton
      onPress={props.onPress}
      disabled={props.disabled}
      selected={props.selected}
      accessibilityLabel={props.accessibilityLabel ?? props.label ?? props.hint}
      testID={props.testID}
      tooltip={
        <Hint>
          <View class="max-w-80 flex-row items-center gap-2">
            <Text class="shrink text-xs text-popover-foreground">{props.hint}</Text>
            <If when={props.shortcut}>
              <Text class="font-mono text-xs text-muted-foreground">{props.shortcut}</Text>
            </If>
          </View>
        </Hint>
      }
      class={`relative h-8 min-w-8 select-none flex-row items-center justify-center gap-1.5 rounded-(--radius) px-2 hover:bg-accent/70 active:bg-accent disabled:opacity-40 focus-visible:ring-2 focus-visible:ring-ring ${WASH} ${PRESS} ${props.class ?? ""}`}
    >
      <If when={props.icon}>{(name) => <Icon name={name()} size="sm" tone={props.selected ? "gold" : "foreground"} />}</If>
      <If when={props.label}>
        <Text class="shrink truncate text-xs font-medium" classList={{ "text-gold": !!props.selected, "text-foreground": !props.selected }}>
          {props.label}
        </Text>
      </If>
      <If when={props.opens}>
        <Icon name="chevron-down" size="xs" tone="muted" />
      </If>
      <If when={props.selected}>
        <Chosen />
      </If>
    </BaseButton>
  );
}
