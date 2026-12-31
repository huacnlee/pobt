// A part's title: plain words with room for what acts on it at their end.
import { type JSX, Text, View } from "nsh";

export function Heading(props: { title: string; children?: JSX.Element }) {
  return (
    <View class="h-[30px] flex-row items-center gap-3">
      <Text role="header" class="flex-1 text-sm font-semibold text-foreground">
        {props.title}
      </Text>
      {props.children}
    </View>
  );
}
