// The open build's pages: their names in the display face on a hairline, the one shown marked by the brass line sliding
// to it and the diamond on it. The groups of tools (Analysis, Trade, Compare) stand apart at the end; those the account
// does not open are together in one quiet menu, so they never crowd out what is free.
import { signal, Text, View } from "nsh";
import { Button as BaseButton, Tab, Tabs } from "nsh/base";
import { Icon, Menu, MenuItem } from "../ui";
import { WASH } from "../ui/motion";

export type NavItem = { value: string; label: string; group?: boolean; locked?: boolean };

export function PageNav(props: { items: NavItem[]; value: string; onChange: (value: string) => void }) {
  const width = signal(1200);
  const tight = () => width() < 960;
  // the page shown keeps its tab, opened by the account or not
  const own = () => props.items.filter((i) => !i.group);
  const groups = () => props.items.filter((i) => i.group && (!i.locked || i.value === props.value));
  const locked = () => props.items.filter((i) => i.group && i.locked && i.value !== props.value);
  const tab = (item: () => NavItem) => {
    const on = () => props.value === item().value;
    return (
      <Tab
        selected={on()}
        onPress={() => props.onChange(item().value)}
        class={`relative min-w-0 shrink select-none items-center justify-center hover:bg-secondary focus-visible:bg-accent ${WASH}`}
        classList={{ "px-3.5": !tight(), "px-2": tight() }}
      >
        <View class="min-w-0 flex-row items-center gap-1">
          <If when={item().locked}>
            <Icon name="crown" size="xs" tone="gold" />
          </If>
          <Text
            class={`truncate ${WASH}`}
            classList={{ "text-[13px]": !tight(), "text-xs": tight(), "font-medium text-foreground": on(), "text-muted-foreground": !on() }}
          >
            {item().label}
          </Text>
        </View>
      </Tab>
    );
  };
  return (
    <Tabs
      orientation="horizontal"
      accessibilityLabel="Build"
      class="h-9 flex-row items-stretch border-b border-border px-2"
      indicatorClass="bottom-0 mx-2 h-px bg-primary"
      onLayout={(e) => width.set(e.bounds.size.width)}
    >
      <Each of={own()} key={(i) => i.value}>
        {(i) => tab(i)}
      </Each>
      <View class="flex-1" />
      <Each of={groups()} key={(i) => i.value}>
        {(i) => tab(i)}
      </Each>
      <If when={locked().length}>
        <View class="justify-center pl-1">
          <Menu
            trigger={
              <BaseButton accessibilityLabel="POBT Pro" testID="nav-pro" class={`h-7 flex-row items-center gap-1 px-2 hover:bg-accent focus-visible:bg-accent ${WASH}`}>
                <Icon name="crown" size="xs" tone="muted" />
                <Text class="text-xs text-muted-foreground">Pro</Text>
                <Icon name="chevron-down" size="xs" tone="muted" />
              </BaseButton>
            }
          >
            <Each of={locked()} key={(i) => i.value}>
              {(i) => <MenuItem label={i().label} onSelect={() => props.onChange(i().value)} />}
            </Each>
          </Menu>
        </View>
      </If>
    </Tabs>
  );
}
