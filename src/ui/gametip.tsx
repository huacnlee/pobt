// The game's own tooltip look, for what Path of Building draws as the game does (an item): a near-black box with a
// dark gold edge, under a header of the game's art (POB's Assets/itemsheader*: a left end, a middle stretched across,
// a right end) with the name in the display face, centred. The art is the caller's (POB's files, as the host serves
// them); without it the header is a plain band. `GameTipPanel` is the same box without a header, for what goes beside
// it (a stat comparison).
import { Image, type JSX, Scroll, View } from "nsh";

/** One piece of a header's art: the file the host serves and its size in pixels. */
export type GameTipArt = { uri: string; w: number; h: number };

/** A header's three pieces. */
export type GameTipHeader = { left: GameTipArt; middle: GameTipArt; right: GameTipArt };

export const GAME_TIP_BOX = "border-2 border-game-tip-edge bg-game-tip shadow-lg";

/** `tall`: a rare's or unique's header (two lines, POB's 58 pixels), else a normal's or magic's (one line, 38). */
export function GameTip(props: {
  header?: GameTipHeader;
  tall?: boolean;
  title: JSX.Element;
  class?: string;
  /** No box of its own: inside a card that draws one (a hover card of the `game` variant). */
  flat?: boolean;
  /** The frame's colour, as the game edges a tooltip in its title's (a rarity's, a gem's); the dark gold without one. */
  edge?: string;
  /** The body's most height: past it the body scrolls, the header and the frame staying. */
  maxBody?: number;
  children?: JSX.Element;
}) {
  const height = () => (props.tall ? 52 : 34);
  // each end keeps its art's proportions at the header's height
  const side = (a: GameTipArt) => (a.h > 0 ? Math.round((a.w * height()) / a.h) : height());
  return (
    <View class={`${props.flat ? "" : GAME_TIP_BOX} ${props.class ?? ""}`} style={props.edge ? { borderColor: props.edge } : undefined}>
      <View class="relative flex-row" style={{ height: height() }}>
        <If when={props.header} else={<View class="absolute inset-0 border-b border-game-tip-edge bg-card" />}>
          {(h) => (
            <>
              <Image src={h().left.uri} style={{ width: side(h().left), height: height() }} />
              <Image src={h().middle.uri} class="flex-1" style={{ height: height(), objectFit: "fill" }} />
              <Image src={h().right.uri} style={{ width: side(h().right), height: height() }} />
            </>
          )}
        </If>
        <View class="absolute inset-0 items-center justify-center px-12">{props.title}</View>
      </View>
      <If when={props.maxBody} else={<View class="px-4 pt-2 pb-3">{props.children}</View>}>
        <Scroll style={{ maxHeight: props.maxBody }} contentClass="px-4 pt-2 pb-3">
          {props.children}
        </Scroll>
      </If>
    </View>
  );
}

/** The rule between a game tooltip's parts: gold, fading out to both ends. */
export function GameRule(props: { class?: string }) {
  return <View class={`h-px w-4/5 self-center bg-linear-to-r from-transparent via-trim-hi to-transparent ${props.class ?? ""}`} />;
}

/** The game's tooltip box with no header. */
export function GameTipPanel(props: { class?: string; children?: JSX.Element }) {
  return <View class={`${GAME_TIP_BOX} px-3 py-2 ${props.class ?? ""}`}>{props.children}</View>;
}
