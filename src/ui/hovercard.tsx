// A card shown beside the pointer while it rests on something (an item, a gem, a passive, an option): Path of
// Building's tooltips. It opens where the pointer is, not at an edge of a wide row, and its content is asked for as the
// pointer arrives, so the card shows once, at its final size, after a short rest.
import { effect, type JSX, signal, untracked, View } from "nsh";
import { Popover, Tooltip } from "nsh/base";

/** The card's entrance and exit: a fade only (a large card scaling redraws all of it each frame). */
const SHOW = "transition-opacity duration-120 ease-out motion-reduce:transition-none";

/** Wraps `children`; while the pointer rests on them for `delay` ms, `content` shows beside the pointer (right and
 * below; the other side where there is no room). `onPrepare` runs as the pointer arrives (start loading then);
 * `ready` says the content has come, and the card waits for it up to `wait` ms so it does not grow once shown.
 * `pinned` (optional) keeps the card open where it is, as a panel the user can work in (scroll, press), whatever the
 * pointer does: it is the same card, swapped in place with no motion; Escape or a press outside it calls `onUnpin`. */
export function HoverCard(props: {
  content: () => JSX.Element;
  onPrepare?: () => void;
  ready?: () => boolean;
  delay?: number;
  wait?: number;
  disabled?: boolean;
  class?: string;
  /** The card's own classes (its width). */
  cardClass?: string;
  /** `game`: no box of its own: its content draws the game's (GameTip, GameTipPanel), one or more side by side. */
  variant?: "default" | "game";
  /** The card stays open, pinned (see above); the app owns it. */
  pinned?: boolean;
  /** Escape or a press outside the pinned card. */
  onUnpin?: () => void;
  /** The pointer came onto what it is on (`true`) or left it: for a hover look that never misses, as the card shows. */
  onHover?: (on: boolean) => void;
  children?: JSX.Element;
}) {
  const at = signal({ x: 0, y: 0 });
  const open = signal(false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let since = 0;
  const clear = () => {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  };
  const show = () => {
    const waited = Date.now() - since;
    if (props.ready && !props.ready() && waited < (props.wait ?? 600)) {
      timer = setTimeout(show, 30);
      return;
    }
    timer = undefined;
    open.set(true);
  };
  // once unpinned, the card is gone until the pointer comes back (it does not turn back into a preview)
  let wasPinned = false;
  effect(() => {
    const p = !!props.pinned;
    if (wasPinned && !p) untracked(() => open.set(false));
    wasPinned = p;
  });
  const box = () =>
    `${props.variant === "game" ? "border-0 bg-transparent" : "rounded border border-trim bg-popover px-3 py-2 shadow-lg"} ${props.cardClass ?? "max-w-96"}`;
  return (
    <View
      class={`relative ${props.class ?? ""}`}
      // The card says it all: a hint here that never shows keeps a cut text inside from showing its own over the card.
      tooltip={<Tooltip delay={Number.POSITIVE_INFINITY} />}
      onMouseEnter={(e) => {
        props.onHover?.(true);
        if (props.disabled) return;
        at.set({ x: e.position.x, y: e.position.y });
        since = Date.now();
        props.onPrepare?.();
        clear();
        timer = setTimeout(show, props.delay ?? 150);
      }}
      onMouseMove={(e) => {
        // Until it shows, it goes where the pointer rests; once shown it stays put, as a tooltip does.
        if (!open()) at.set({ x: e.position.x, y: e.position.y });
      }}
      onMouseLeave={() => {
        props.onHover?.(false);
        clear();
        open.set(false);
      }}
    >
      {props.children}
      {/* the card's anchor: under the pointer, so it takes none (a press there is the content's) */}
      <View
        class="pointer-events-none"
        style={{ position: "absolute", left: at().x, top: at().y, width: 1, height: 1 }}
        tooltip={
          <Tooltip
            open={open() && !props.pinned}
            delay={Number.POSITIVE_INFINITY}
            placement="right"
            align="start"
            offset={14}
            margin={8}
            class={`${box()} ${SHOW}`}
            startingClass="opacity-0"
            endingClass={props.pinned ? undefined : "opacity-0"}
          >
            <If when={open() && !props.pinned}>{props.content()}</If>
          </Tooltip>
        }
      />
      <If when={props.pinned !== undefined}>
        {/* the pinned card: where the preview was, at once (no motion: it is the same card) */}
        <Popover
          open={!!props.pinned}
          onOpenChange={(e) => !e.open && props.onUnpin?.()}
          placement="right"
          align="start"
          offset={14}
          margin={8}
          trigger={<View class="pointer-events-none" style={{ position: "absolute", left: at().x, top: at().y, width: 1, height: 1 }} />}
          popupClass={box()}
        >
          {/* pinned, it stays: its text is selected and copied as a page's */}
          <View selectable>{props.content()}</View>
        </Popover>
      </If>
    </View>
  );
}
