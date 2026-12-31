// An element as the game draws it: the passive tree's own icon of its resistance, round in a dark iron ring. A plain
// disc of the element's colour where there is no client to read it from.
import { Image, View } from "nsh";
import { gameArt } from "./art";

/** The icon; `turn`: its colours brought to the element's own, told apart at a glance: fire red, not orange; cold a
 * white ice, not lightning's blue. */
const ICON: Record<string, { art: string; turn?: string }> = {
  Fire: { art: "fireresistnode", turn: "hue-rotate(-24deg) saturate(1.6) brightness(1.1)" },
  Cold: { art: "coldresistnode", turn: "saturate(0.6) brightness(1.7)" },
  Lightning: { art: "lightningresistnode" },
  Chaos: { art: "ChaosDamagenode", turn: "hue-rotate(-32deg)" },
};

/** `ground`: the class of the element's colour, for the plain disc. */
export function ElementIcon(props: { element: string; size: number; ground: string }) {
  const art = () => (ICON[props.element] ? gameArt("poe2", `passive/${ICON[props.element]!.art}`) : undefined);
  return (
    <View
      class="shrink-0 items-center justify-center overflow-hidden rounded-full"
      style={{ width: props.size, height: props.size, borderWidth: 1, borderColor: "#6b655a", backgroundColor: "#0a0a0a", boxShadow: "0 0 0 2px #0a0a0a, 0 0 0 3px #3a3732, 0 2px 5px rgba(0,0,0,0.7)" }}
    >
      <If when={art()} else={<View class={`rounded-full ${props.ground}`} style={{ width: props.size * 0.4, height: props.size * 0.4 }} />}>
        {(src) => <Image src={src()} style={{ width: props.size, height: props.size, objectFit: "cover", filter: ICON[props.element]?.turn }} />}
      </If>
    </View>
  );
}
