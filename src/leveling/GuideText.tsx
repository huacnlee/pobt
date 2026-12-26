// A guide's text drawn (core/guide.ts `pieces`).
import { Text, View } from "nsh";
import type { LinkedPiece } from "./core/facts";
import { MARKS, pieces } from "./core/guide";

/** A guide's text: its lines, colours (poenavi's, game-like on the dark theme) and marks; the areas it names pressed to
 * go to their pages, where `link` finds them. */
export function GuideText(props: { text: string; link?: (text: string) => LinkedPiece[]; onArea?: (id: string) => void; class?: string }) {
  const lines = () => {
    const out: LinkedPiece[][] = [[]];
    for (const p of props.link ? props.link(props.text) : pieces(props.text)) {
      if ("br" in p) out.push([]);
      else out.at(-1)!.push(p);
    }
    return out;
  };
  return (
    <View class={`gap-0.5 ${props.class ?? ""}`}>
      <Each of={lines()}>
        {(line) => (
          <Text class="text-sm text-foreground">
            <Each of={line()}>
              {(p) => {
                const x = p();
                if ("mark" in x) return <Text class="text-primary">{`${MARKS[x.mark]} `}</Text>;
                const words = "text" in x ? x.text : "";
                const color = "color" in x && x.color && x.color.toLowerCase() !== "#ffffff" ? { color: x.color } : undefined;
                return x.to && props.onArea ? (
                  <Text role="link" class="cursor-pointer text-primary underline" onPress={() => props.onArea!(x.to!)}>
                    {words}
                  </Text>
                ) : (
                  <Text style={color}>{words}</Text>
                );
              }}
            </Each>
            {line().length ? "" : " "}
          </Text>
        )}
      </Each>
    </View>
  );
}
