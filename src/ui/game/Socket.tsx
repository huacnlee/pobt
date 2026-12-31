// The sockets laid over an item: a rune or a soul core, a jewel's coloured setting, an empty one.
import { type JSX, Image, View } from "nsh";
import { socketArt, windowArt } from "./art";

export type SocketKind = "empty" | "rune" | "red" | "green" | "blue" | "diamond" | "jewel";
const ART: Record<SocketKind, string> = {
  empty: "SoulCoresSocketEmpty",
  rune: "SoulCoresSocketFilled",
  jewel: "JewelSocketEmpty",
  red: "JewelSocketFilledRed",
  green: "JewelSocketFilledGreen",
  blue: "JewelSocketFilledBlue",
  diamond: "JewelSocketFilledDiamond",
};
const FILL: Record<SocketKind, string> = { empty: "#15151a", rune: "#234a77", jewel: "#15151a", red: "#8e1c1a", green: "#23692f", blue: "#24509a", diamond: "#b9b9c4" };

/** An item's socket with `name` (a rune, a soul core, an idol) set in it, as the game shows each; `picture`: the thing's own
 * picture, for the few the game has no such one of. It fills its place. */
export function Augment(props: { name: string; picture: () => JSX.Element }) {
  return (
    <If when={socketArt(props.name)} else={<Socket kind="empty">{props.picture()}</Socket>}>
      {(src) => <Image src={src()} style={{ width: "100%", height: "100%", objectFit: "contain" }} />}
    </If>
  );
}

/** A socket `size` across (filling its place without); `children`: what is set in it, over its floor. */
export function Socket(props: { kind: SocketKind; size?: number; children?: JSX.Element }) {
  return (
    <View class="items-center justify-center" style={{ width: props.size ?? "100%", height: props.size ?? "100%" }}>
      <If
        when={windowArt(ART[props.kind])}
        else={<View class="absolute inset-0" style={{ borderRadius: 999, borderWidth: Math.max(2, (props.size ?? 0) / 10), borderColor: "#6d6558", backgroundColor: FILL[props.kind] }} />}
      >
        {(src) => <Image src={src()} style={{ position: "absolute", width: "100%", height: "100%" }} />}
      </If>
      {props.children}
    </View>
  );
}
