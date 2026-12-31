// Buttons: plain solid fills in greys, one look per variant, on nsh/base's Button. `primary` is the light one; `gold`
// (Pro's) and `destructive` differ by their words' colour alone.
import { type JSX, Text, View } from "nsh";
import { Button as BaseButton, type Placement, Toolbar, Tooltip } from "nsh/base";
import { DropdownMenu, type Item as MenuEntry } from "./context-menu";
import { windowDrag } from "./drag";
import { Icon, type IconName, type Tone } from "./icon";
import { POPUP, POPUP_END, POPUP_START, PRESS, RAISED, WASH } from "./motion";
import { Spinner } from "./spinner";

export type ButtonVariant = "primary" | "gold" | "default" | "outline" | "ghost" | "destructive";
export type ButtonSize = "sm" | "md" | "lg";

const PLAIN = { box: "border border-input bg-secondary hover:bg-accent/70", text: "text-secondary-foreground", tone: "foreground" as Tone };

const VARIANT: Record<ButtonVariant, { box: string; text: string; tone: Tone }> = {
  primary: { box: "border border-primary bg-primary hover:bg-primary/95", text: "text-primary-foreground", tone: "on-primary" },
  gold: { ...PLAIN, text: "text-gold", tone: "gold" },
  default: PLAIN,
  outline: PLAIN,
  ghost: { box: "border border-transparent hover:bg-secondary", text: "text-muted-foreground", tone: "muted" },
  destructive: { ...PLAIN, text: "text-destructive", tone: "destructive" },
};

const SIZE: Record<ButtonSize, { box: string; text: string }> = {
  sm: { box: "h-[22px] gap-1 px-2", text: "text-[11px]" },
  md: { box: "h-[26px] gap-1.5 px-2.5", text: "text-xs" },
  lg: { box: "h-9 gap-2 px-5", text: "text-sm" },
};

/** A button: an icon and a label (or only an icon, its `tooltip` then saying what it does); `busy` turns a spinner
 * in place of the icon and takes no presses; `selected` keeps a toggle lit; `plain`: its label in the body's face
 * and weight (a dense panel's, the price check's). */
export function Button(props: {
  label?: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: IconName;
  trailingIcon?: IconName;
  busy?: boolean;
  disabled?: boolean;
  selected?: boolean;
  tooltip?: string;
  accessibilityLabel?: string;
  class?: string;
  testID?: string;
  plain?: boolean;
}) {
  const v = () => VARIANT[props.variant ?? "default"];
  const s = () => SIZE[props.size ?? "md"];
  const desktop = windowDrag();
  return (
    <BaseButton
      desktop={desktop}
      onPress={props.onPress}
      disabled={props.disabled || props.busy}
      busy={props.busy}
      selected={props.selected}
      accessibilityLabel={props.accessibilityLabel ?? props.label ?? props.tooltip}
      testID={props.testID}
      tooltip={props.tooltip ? <TooltipBubble text={props.tooltip} /> : undefined}
      class={`flex-row items-center justify-center select-none rounded ${s().box} ${v().box} ${WASH} ${PRESS} selected:bg-accent disabled:opacity-40 focus-visible:ring-2 focus-visible:ring-ring ${props.class ?? ""}`}
      style={props.variant === "ghost" ? undefined : RAISED}
    >
      <If when={props.busy}>
        <Spinner size="sm" />
      </If>
      <If when={props.busy ? undefined : props.icon}>{(name) => <Icon name={name()} size="sm" tone={v().tone} />}</If>
      <If when={props.label}>
        <Text class={`${s().text} truncate ${props.plain ? v().text.replace(/font-\S+|tracking-\S+/g, "") : `font-medium ${v().text}`}`}>{props.label}</Text>
      </If>
      <If when={props.trailingIcon}>{(name) => <Icon name={name()} size="sm" tone={v().tone} />}</If>
    </BaseButton>
  );
}

/** A square ghost button with a well-known icon; its label is for screen readers and its hint. */
export function IconButton(props: {
  icon: IconName;
  label: string;
  onPress?: () => void;
  tone?: Tone;
  size?: ButtonSize;
  disabled?: boolean;
  selected?: boolean;
  testID?: string;
}) {
  const desktop = windowDrag();
  return (
    <BaseButton
      desktop={desktop}
      onPress={props.onPress}
      disabled={props.disabled}
      selected={props.selected}
      accessibilityLabel={props.label}
      testID={props.testID}
      tooltip={<TooltipBubble text={props.label} />}
      class={`items-center justify-center rounded hover:bg-secondary selected:bg-accent focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 ${WASH} ${PRESS} ${
        props.size === "sm" ? "size-[22px]" : "size-[26px]"
      }`}
    >
      <Icon name={props.icon} size="sm" tone={props.tone ?? "muted"} />
    </BaseButton>
  );
}

/** A hint bubble, given as a view's `tooltip` (`<View tooltip={<Hint>…</Hint>}>`): it grows from its trigger after a
 * rest. `onOpen`: it is about to show (load what it says then). */
export function Hint(props: {
  placement?: Placement;
  delay?: number;
  onOpen?: () => void;
  /** `game`: no box of its own, for content that draws the game's tooltip (GameTip). */
  variant?: "default" | "game";
  children?: JSX.Element;
}) {
  return (
    <Tooltip
      delay={props.delay ?? 500}
      placement={props.placement ?? "top"}
      class={`${props.variant === "game" ? "max-w-[440px]" : "max-w-96 gap-1 rounded border border-trim bg-popover px-2.5 py-2 shadow-lg"} ${POPUP}`}
      startingClass={POPUP_START}
      endingClass={POPUP_END}
      onOpenChange={(e) => e.open && props.onOpen?.()}
    >
      {props.children}
    </Tooltip>
  );
}

/** The hint every icon button has: its label. */
export function TooltipBubble(props: { text: string }) {
  return (
    <Hint>
      <Text class="text-xs text-popover-foreground">{props.text}</Text>
    </Hint>
  );
}

/** A row of buttons that belong together. */
export function ButtonRow(props: { children: JSX.Element; class?: string }) {
  return <View class={`flex-row items-center gap-2 ${props.class ?? ""}`}>{props.children}</View>;
}

/** A few actions of one kind side by side (new folder, new build): icon buttons in one frame, a rule between them, each
 * saying what it does in its hint. A toolbar for the keyboard and screen readers: Tab enters it, the arrows move along. One with
 * a `menu` opens it under itself. */
export function ButtonGroup(props: {
  label: string;
  items: { icon: IconName; label: string; onPress?: () => void; menu?: () => readonly MenuEntry[]; disabled?: boolean; testID?: string }[];
}) {
  return (
    <Toolbar accessibilityLabel={props.label} class="h-[26px] flex-row items-stretch overflow-hidden rounded border border-input bg-secondary">
      <Each of={props.items} key={(i) => i.label}>
        {(item, index) => {
          const button = () => (
          <BaseButton
            onPress={item().menu ? undefined : item().onPress}
            disabled={item().disabled}
            accessibilityLabel={item().label}
            testID={item().testID}
            tooltip={<TooltipBubble text={item().label} />}
            class={`w-8 items-center justify-center hover:bg-accent/70 focus-visible:bg-accent disabled:opacity-50 ${WASH} ${PRESS}`}
            classList={{ "border-l border-border": index() > 0 }}
          >
            <Icon name={item().icon} size="sm" tone="foreground" />
          </BaseButton>
          );
          return (
            <If when={item().menu} else={button()}>
              {(menu) => <DropdownMenu align="start" trigger={button()} items={menu()} />}
            </If>
          );
        }}
      </Each>
    </Toolbar>
  );
}
