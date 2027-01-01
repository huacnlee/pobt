// Containers and marks: Card (a section of a page), Badge, Separator and a group's heading.
import { type JSX, signal, Text, View } from "nsh";
import { Icon, type IconName, type Tone } from "./icon";

/** Cards folded by their `collapse` key, for as long as POBT runs. */
const folded = signal<Record<string, boolean>>({});

/** A section of a page: a card, one thin line around it; with a `title`, a 36pt title row (and `actions` at its end) over its
 * content, the row a shade lighter; `count` stands muted at its end; the content is padded by `bodyClass` (default `p-3`; a list's rows take `p-1`, a page's own layout `p-0`).
 * `collapse`: a key of its own; a press on its title row then folds it away (the chevron at its end), to leave room for what is below it. */
export function Card(props: { children: JSX.Element; title?: string; count?: string; actions?: JSX.Element; class?: string; bodyClass?: string; testID?: string; collapse?: string }) {
  const isFolded = () => !!props.collapse && !!folded()[props.collapse];
  const toggle = () => {
    const k = props.collapse;
    if (k) folded.set({ ...folded(), [k]: !folded()[k] });
  };
  return (
    <If
      when={props.title || props.actions}
      else={
        <View testID={props.testID} class={`rounded border border-border ${props.bodyClass ?? "p-3"} ${props.class ?? ""}`}>
          {props.children}
        </View>
      }
    >
      <View testID={props.testID} class={`rounded border border-border ${props.class ?? ""}`}>
        <View class={`h-[30px] flex-row items-center gap-2 px-2.5 ${isFolded() ? "" : "border-b border-border"}`}>
          <If
            when={props.collapse}
            else={
              <Text role="header" class="flex-1 truncate text-xs font-semibold text-card-foreground">
                {props.title ?? ""}
              </Text>
            }
          >
            <View role="button" accessibilityState={{ expanded: !isFolded() }} onPress={toggle} class="flex-1 flex-row items-center gap-1.5 self-stretch cursor-pointer">
              <Text role="header" class="flex-1 truncate text-xs font-semibold text-card-foreground">
                {props.title ?? ""}
              </Text>
              <If when={props.count}>
                <Text class="text-xs tabular-nums text-muted-foreground">{props.count}</Text>
              </If>
              <Icon name={isFolded() ? "chevron-down" : "chevron-up"} size="sm" tone="muted" />
            </View>
          </If>
          <If when={!props.collapse && props.count}>
            <Text class="text-xs tabular-nums text-muted-foreground">{props.count}</Text>
          </If>
          {props.actions}
        </View>
        <If when={!isFolded()}>
          <View class={props.bodyClass ?? "p-2.5"}>{props.children}</View>
        </If>
      </View>
    </If>
  );
}

export type BadgeTone = "neutral" | "up" | "down" | "warning" | "primary" | "destructive" | "gold";

const BADGE: Record<BadgeTone, { box: string; text: string; icon: Tone }> = {
  neutral: { box: "border-border bg-muted", text: "text-muted-foreground", icon: "muted" },
  up: { box: "border-up/30 bg-up/10", text: "text-up", icon: "up" },
  down: { box: "border-down/30 bg-down/10", text: "text-down", icon: "down" },
  warning: { box: "border-warning/30 bg-warning/10", text: "text-warning", icon: "warning" },
  primary: { box: "border-primary/30 bg-primary/10", text: "text-primary", icon: "primary" },
  destructive: { box: "border-destructive/30 bg-destructive/10", text: "text-destructive", icon: "destructive" },
  gold: { box: "border-gold/30 bg-gold/10", text: "text-gold", icon: "gold" },
};

/** A small tag naming a state or kind (`plain`: its label in the body's weight). It keeps its own width at the start of a column and sits on a row's line
 * (centred in a row whose items are): a row of its own around it, so no `align-self` of it pulls it to a row's top. */
export function Badge(props: { label: string; tone?: BadgeTone; icon?: IconName; plain?: boolean }) {
  const b = () => BADGE[props.tone ?? "neutral"];
  return (
    <View class="flex-row">
      <View class={`h-[18px] flex-row items-center gap-1 rounded-[3px] border px-1.5 ${b().box}`}>
        <If when={props.icon}>{(name) => <Icon name={name()} size="xs" tone={b().icon} />}</If>
        <Text class={`text-[11px] truncate ${props.plain ? "" : "font-medium"} ${b().text}`}>{props.label}</Text>
      </View>
    </View>
  );
}

/** A thin rule between groups. */
export function Separator(props: { vertical?: boolean; class?: string }) {
  return <View class={`${props.vertical ? "w-px" : "h-px"} self-stretch bg-border ${props.class ?? ""}`} />;
}

/** A group of a page: its name as POBT's group labels (small, muted), then its content. */
export function Section(props: { title: string; actions?: JSX.Element; children: JSX.Element; class?: string }) {
  return (
    <View class={`gap-2 ${props.class ?? ""}`}>
      <View class="min-h-7 flex-row items-center justify-between gap-2">
        <Text role="header" class="text-xs font-medium text-muted-foreground">
          {props.title}
        </Text>
        {props.actions}
      </View>
      {props.children}
    </View>
  );
}
