// What the Items page's parts share: a rarity's dot, a part's title, an icon to press, a chosen row's mark, a value's slider
// and an item's sockets.
import { type JSX, Text, View } from "nsh";
import { Button, Slider } from "nsh/base";
import { Hint, Icon, type IconName, PRESS, type Tone, WASH } from "../../../ui";
import type { Rarity } from "./data";

/** What is recessed: a dark floor under a shadow from its upper edge, a hair of light on its lower one. */
export const RECESS = "inset 0 2px 7px rgba(0,0,0,0.9), 0 1px 0 rgba(255,236,204,0.08)";

const LIT: Record<Rarity, string> = {
  normal: "bg-rarity-normal",
  magic: "bg-rarity-magic",
  rare: "bg-rarity-rare",
  unique: "bg-rarity-unique",
};

/** A press, and a double press: `once` runs at once, `again` on a second press soon after it. */
export function twice(once: () => void, again: () => void): () => void {
  let last = 0;
  return () => {
    const now = Date.now();
    const second = now - last < 350;
    last = second ? 0 : now;
    if (second) again();
    else once();
  };
}

/** A small dot: `lit` for what is in use; with `rarity`, in that rarity's colour. */
export function Lozenge(props: { lit?: boolean; rarity?: Rarity; size?: number; class?: string }) {
  const side = () => Math.min(6, props.size ?? 6);
  return <View class={`shrink-0 rounded-full ${props.rarity ? LIT[props.rarity] : props.lit ? "bg-foreground" : "bg-trim"} ${props.class ?? ""}`} style={{ width: side(), height: side() }} />;
}

/** A section's title; `actions` at the row's end. */
export function SectionTitle(props: { title: string; count?: string; actions?: JSX.Element; class?: string }) {
  return (
    <View class={`min-h-[26px] flex-row items-center gap-2 ${props.class ?? ""}`}>
      <Text role="header" class="shrink truncate text-xs font-semibold text-foreground">
        {props.title}
      </Text>
      <If when={props.count}>
        <Text class="text-[11px] tabular-nums text-muted-foreground">{props.count}</Text>
      </If>
      <View class="flex-1" />
      {props.actions}
    </View>
  );
}

/** An icon to press. */
export function Tool(props: { icon: IconName; label: string; /** None for a menu's trigger. */ onPress?: () => void; tone?: Tone; disabled?: boolean; selected?: boolean; testID?: string }) {
  return (
    <Button
      onPress={props.onPress}
      disabled={props.disabled}
      selected={props.selected}
      accessibilityLabel={props.label}
      testID={props.testID}
      tooltip={
        <Hint>
          <Text class="text-xs text-popover-foreground">{props.label}</Text>
        </Hint>
      }
      class={`size-[26px] items-center justify-center rounded border border-transparent hover:bg-secondary selected:bg-accent focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40 ${WASH} ${PRESS}`}
    >
      <Icon name={props.icon} size="sm" tone={props.selected ? "primary" : (props.tone ?? "muted")} />
    </Button>
  );
}

/** A row that is chosen: all of it lit. Its parent is `relative`. */
export function Chosen() {
  return <View class="pointer-events-none absolute inset-0 rounded-[3px] bg-foreground/8" />;
}

/** A value along a rule. With `parts` over 1 (an affix's tiers), a small dot stands where each part
 * ends, lit up to the value; `onChange` hears every move, `onDone` the last. */
export function TierSlider(props: { value: number; parts?: number; label: string; onChange: (value: number) => void; onDone?: (value: number) => void; testID?: string }) {
  const marks = () => {
    const n = props.parts ?? 1;
    return n > 1 && n <= 24 ? Array.from({ length: n + 1 }, (_, i) => i / n) : [0, 1];
  };
  return (
    <View class="relative h-8 justify-center">
      <View class="pointer-events-none absolute inset-0 justify-center">
        <Each of={marks()} key={(m) => m}>
          {(m) => (
            <View class="absolute -ml-[2.5px]" style={{ left: `${m() * 100}%` }}>
              <Lozenge size={4} lit={m() <= props.value + 0.001} />
            </View>
          )}
        </Each>
      </View>
      <Slider
        value={props.value}
        min={0}
        max={1}
        step={0.005}
        onChange={(e) => props.onChange(e.value as number)}
        onChangeEnd={(e) => props.onDone?.(e.value as number)}
        accessibilityLabel={props.label}
        testID={props.testID}
        trackClass="h-8 justify-center"
        indicatorClass="h-px bg-trim"
        rangeClass="h-px bg-ring"
        thumbClass={`h-3.5 w-2 rounded-[2px] border border-background bg-primary ${WASH} focus-visible:ring-2 focus-visible:ring-ring`}
      />
    </View>
  );
}

/** The groove sockets are let into. */
export function SocketGroove(props: { children: JSX.Element }) {
  return (
    <View class="flex-row self-start items-center rounded-full border border-trim/40 bg-game-tip px-1.5 py-1" style={{ boxShadow: RECESS }}>
      {props.children}
    </View>
  );
}

/** A round setting in the groove, `color` (a gem colour's class) at its heart; empty without one. */
export function Setting(props: { color?: string; label: string; onPress?: () => void; selected?: boolean; testID?: string }) {
  return (
    <Button
      onPress={props.onPress}
      disabled={!props.onPress}
      selected={props.selected}
      accessibilityLabel={props.label}
      testID={props.testID}
      class={`size-8 items-center justify-center rounded-full border border-trim bg-card hover:border-trim-hi selected:border-primary focus-visible:ring-2 focus-visible:ring-ring ${WASH}`}
    >
      <View class={`size-4 rounded-full ${props.color ?? "border border-trim/60 bg-game-tip"}`} />
    </Button>
  );
}
