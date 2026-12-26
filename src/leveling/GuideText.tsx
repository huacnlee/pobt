// A guide's text drawn (core/guide.ts `pieces`): the bosses and items it names with their picture, and their card as the
// pointer rests.
import { computed, Text, View } from "nsh";
import { language } from "../editor/i18n";
import type { Campaign, Lang } from "./core/campaign";
import type { Facts, LinkedPiece } from "./core/facts";
import { MARKS, pieces } from "./core/guide";
import { linesOf, stepsOf } from "./core/steps";
import { type Cut, namedIn } from "./core/pictured";
import { Named } from "./pictures";
import { pictured } from "./store";

const lang = (): Lang => (language() ?? "en") as Lang;

/** A guide's text: its lines and marks, all in one colour, what the guide stresses bold; the areas it names pressed to go to their pages, where `link`
 * finds them; `steps`: as steps to do, without those that only go to the areas in it (said beside it); with `campaign` and `facts`, the bosses and items it names pictured, `picture` points across; `faces` false: not the bosses, shown beside it already. */
export function GuideText(props: { text: string; link?: (text: string) => LinkedPiece[]; onArea?: (id: string) => void; campaign?: Campaign; facts?: Facts; picture?: number; faces?: boolean; size?: string; steps?: ReadonlySet<string>; class?: string }) {
  const lines = () => {
    const all: LinkedPiece[] = props.link ? props.link(props.text) : pieces(props.text);
    return props.steps ? stepsOf(all, props.steps) : linesOf(all);
  };
  const cut = computed(() => {
    const known = props.campaign && pictured()[props.campaign.game];
    return known && props.facts ? namedIn(props.campaign!, props.facts, known, lang()) : (line: string): Cut[] => [line];
  });
  const size = () => props.size ?? "text-sm";
  return (
    <View class={`gap-1 ${props.class ?? ""}`}>
      <Each of={lines()}>
        {(line) => (
          <Text class={`shrink text-foreground ${size()}`}>
            <Each of={line()}>
              {(p) => {
                const x = p();
                if ("mark" in x) return <Text>{`${MARKS[x.mark]} `}</Text>;
                const words = "text" in x ? x.text : "";
                const strong = "color" in x && x.color && !/^#f{3,6}$/i.test(x.color) ? "font-semibold" : "";
                if (x.to && props.onArea)
                  return (
                    <Text role="link" class={`cursor-pointer underline ${strong}`} onPress={() => props.onArea!(x.to!)}>
                      {words}
                    </Text>
                  );
                return (
                  <Each of={cut()(words)}>
                    {(c) => {
                      const y = c();
                      return typeof y === "string" ? <Text class={strong}>{y}</Text> : props.faces === false && "boss" in y.named ? <Text class="font-semibold">{y.words}</Text> : <Named game={props.campaign!.game} named={y.named} words={y.words} size={props.picture ?? 24} class={size()} />;
                    }}
                  </Each>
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
