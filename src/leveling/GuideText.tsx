// A guide's text drawn (core/guide.ts `pieces`), the bosses and items a line names pictured before it.
import { computed, Text, View } from "nsh";
import { language } from "../editor/i18n";
import type { Campaign, Lang } from "./core/campaign";
import type { Facts, LinkedPiece } from "./core/facts";
import { MARKS, pieces } from "./core/guide";
import { type Named, namedIn } from "./core/pictured";
import { NamedPicture } from "./pictures";
import { pictured } from "./store";

const lang = (): Lang => (language() ?? "en") as Lang;
/** The pictures a line has room for. */
const PICTURES = 3;

/** A guide's text: its lines, colours (poenavi's, game-like on the dark theme) and marks; the areas it names pressed to
 * go to their pages, where `link` finds them; with `campaign` and `facts`, the bosses and items it names pictured,
 * `picture` points across. */
export function GuideText(props: { text: string; link?: (text: string) => LinkedPiece[]; onArea?: (id: string) => void; campaign?: Campaign; facts?: Facts; picture?: number; class?: string }) {
  const lines = () => {
    const out: LinkedPiece[][] = [[]];
    for (const p of props.link ? props.link(props.text) : pieces(props.text)) {
      if ("br" in p) out.push([]);
      else out.at(-1)!.push(p);
    }
    return out;
  };
  const named = computed(() => {
    const known = props.campaign && pictured()[props.campaign.game];
    return known && props.facts ? namedIn(props.campaign!, props.facts, known, lang()) : (): Named[] => [];
  });
  return (
    <View class={`gap-0.5 ${props.class ?? ""}`}>
      <Each of={lines()}>
        {(line) => {
          const pictures = () => named()(line().map((p) => ("text" in p ? p.text : "")).join("")).slice(0, PICTURES);
          const words = () => (
            <Text class="shrink text-sm text-foreground">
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
          );
          return (
            <If when={pictures().length} else={words()}>
              <View class="flex-row items-center gap-2 py-0.5">
                <Each of={pictures()}>{(n) => <NamedPicture game={props.campaign!.game} named={n()} size={props.picture ?? 28} />}</Each>
                {words()}
              </View>
            </If>
          );
        }}
      </Each>
    </View>
  );
}
