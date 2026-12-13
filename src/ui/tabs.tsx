// One of a few sections or modes: nsh/base's Tabs, whose indicator travels to the
// selected tab natively (a spring; at once with reduced motion). The caller keeps which is selected.
import { Text, View } from "nsh";
import { Tab, Tabs as BaseTabs } from "nsh/base";
import { Icon, type IconName } from "./icon";
import { WASH } from "./motion";

export interface TabItem<T extends string> {
  value: T;
  label: string;
  /** Its test id (the app's sections: `nav-…`). */
  testID?: string;
  /** A small gold icon before its name (a crown: POBT Pro's, not opened by the account). */
  icon?: IconName;
  /** A small dot of this colour before its name (data's colour: a weapon set's, as Path of Building colours it). */
  dot?: string;
}

/** A tab's name, after its icon when it has one. */
function Label(props: { icon?: IconName; dot?: string; class: string; classList: Record<string, boolean>; children: string }) {
  const plain = () => (
    <If when={props.dot} else={<Text class={props.class} classList={props.classList}>{props.children}</Text>}>
      {(dot) => (
        <View class="flex-row items-center gap-1.5">
          <View class="size-2 rounded-full" style={{ backgroundColor: dot() }} />
          <Text class={props.class} classList={props.classList}>
            {props.children}
          </Text>
        </View>
      )}
    </If>
  );
  return (
    <If when={props.icon} else={plain()}>
      {(icon) => (
        <View class="flex-row items-center gap-1">
          <Icon name={icon()} size="xs" tone="primary" />
          <Text class={props.class} classList={props.classList}>
            {props.children}
          </Text>
        </View>
      )}
    </If>
  );
}

/** A segmented choice among a few values: a framed strip, a raised pill sliding to the chosen one. */
/** It keeps its own width and sits at the start of a column, and in a row on the row's line (centred in a row whose
 * items are): a row of its own around it, so no `align-self` of it pulls it to a row's top. `class` places that row in
 * its parent (`self-center` in a column). */
export function Segmented<T extends string>(props: { items: TabItem<T>[]; value: T; onChange: (value: T) => void; label: string; class?: string }) {
  return (
    <View class={`flex-row ${props.class ?? ""}`}>
      <BaseTabs
        orientation="horizontal"
        accessibilityLabel={props.label}
        class="h-7 flex-row rounded-(--radius) border border-border bg-muted p-0.5"
        indicatorClass="inset-y-0.5 rounded-(--radius) border border-border bg-background"
      >
        <Each of={props.items} key={(i: TabItem<T>) => i.value}>
          {(item: () => TabItem<T>) => (
            <Tab
              selected={props.value === item().value}
              onPress={() => props.onChange(item().value)}
              testID={item().testID}
              class="select-none justify-center rounded-(--radius) px-2.5 focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Label
                icon={item().icon}
                dot={item().dot}
                class={`text-xs ${WASH}`}
                classList={{ "font-medium text-foreground": props.value === item().value, "text-muted-foreground": props.value !== item().value }}
              >
                {item().label}
              </Label>
            </Tab>
          )}
        </Each>
      </BaseTabs>
    </View>
  );
}

/** A row of tabs, an underline sliding to the selected one; `class` adds the row's frame (its height, a rule under it). */
export function Tabs<T extends string>(props: { items: TabItem<T>[]; value: T; onChange: (value: T) => void; label: string; class?: string }) {
  return (
    <BaseTabs
      orientation="horizontal"
      accessibilityLabel={props.label}
      class={`flex-row items-stretch gap-1 ${props.class ?? "h-9 border-b border-border"}`}
      indicatorClass="bottom-0 mx-2 h-0.5 rounded-full bg-primary"
    >
      <Each of={props.items} key={(i: TabItem<T>) => i.value}>
        {(item: () => TabItem<T>) => (
          <Tab
            selected={props.value === item().value}
            onPress={() => props.onChange(item().value)}
            testID={item().testID}
            class={`mt-1 select-none justify-center rounded-t-(--radius) px-3 ${WASH} hover:bg-accent/60 focus-visible:bg-accent`}
          >
            <Label
              icon={item().icon}
              class={`text-sm ${WASH}`}
              classList={{ "font-semibold text-foreground": props.value === item().value, "text-muted-foreground": props.value !== item().value }}
            >
              {item().label}
            </Label>
          </Tab>
        )}
      </Each>
    </BaseTabs>
  );
}
