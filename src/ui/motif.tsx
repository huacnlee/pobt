// What the editor's pages share over src/ui: a dot that marks the one in use, a part's title, a row chosen in a list.
import { type JSX, Text, View } from "nsh";
import { Button } from "nsh/base";
import { WASH } from "./motion";

/** A small dot: `filled` for what is in use, else a dim one. */
export function Diamond(props: { filled?: boolean; size?: number; class?: string }) {
  const side = () => Math.min(6, props.size ?? 6);
  return <View class={`shrink-0 rounded-full ${props.filled ? "bg-foreground" : "bg-trim"} ${props.class ?? ""}`} style={{ width: side(), height: side() }} />;
}

/** A part of a page: its name, what it can do at the end. */
export function SectionTitle(props: { title: string; actions?: JSX.Element; class?: string }) {
  return (
    <View class={`min-h-[26px] flex-row items-center gap-2 ${props.class ?? ""}`}>
      <Text role="header" class="min-w-0 flex-1 truncate text-xs font-semibold text-foreground">
        {props.title}
      </Text>
      {props.actions}
    </View>
  );
}

/** A row of a list that is chosen as the pointer goes down.
 * `opens`: it opens something instead, once the press is let go (so it can still be dragged). */
export function Plate(props: { chosen?: boolean; onChoose: () => void; label: string; hint?: string; opens?: boolean; class?: string; testID?: string; children?: JSX.Element }) {
  // the press that went down chose already; the keyboard's press has no pointer down before it
  let down = false;
  return (
    <Button
      selected={props.chosen}
      accessibilityLabel={props.label}
      accessibilityHint={props.hint}
      testID={props.testID}
      onPressDown={() => {
        if (props.opens) return;
        down = true;
        props.onChoose();
      }}
      onPressUp={() => setTimeout(() => (down = false), 0)}
      onPress={() => {
        if (!down) props.onChoose();
        down = false;
      }}
      class={`relative select-none rounded-[3px] hover:bg-secondary selected:bg-accent focus-visible:ring-2 focus-visible:ring-ring ${WASH} ${props.class ?? ""}`}
    >
      {props.children}
    </Button>
  );
}
