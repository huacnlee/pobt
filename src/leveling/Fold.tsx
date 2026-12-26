// What a page has room for and few need at once: closed under one line until pressed.
import { computed, type JSX, signal, Text, View } from "nsh";
import { Icon, Row } from "../ui";

/** `open`: how it stands at first, and again each time `of` (what it is about) changes. */
export function Fold(props: { title: string; open?: boolean; of?: string; testID?: string; children?: JSX.Element }) {
  const pressed = signal<{ of: string | undefined; open: boolean } | null>(null);
  const open = computed(() => (pressed() && pressed()!.of === props.of ? pressed()!.open : !!props.open));
  return (
    <View class="gap-3">
      <Row label={props.title} onPress={() => pressed.set({ of: props.of, open: !open() })} class="min-h-8 gap-2 px-1" testID={props.testID}>
        <Icon name={open() ? "chevron-down" : "chevron-right"} size="sm" tone="muted" />
        <Text class="text-sm text-muted-foreground">{props.title}</Text>
      </Row>
      <If when={open()}>{props.children}</If>
    </View>
  );
}
