// POBT's motion tokens (DESIGN.md "Motion"): every transition in the build screens takes its duration and easing from
// here, as class fragments, so one change retimes them all. `motion-reduce:` turns them off for reduced motion.

/** Durations in ms. */
export const DURATION = { instant: 120, fast: 180, base: 240, slow: 360, slower: 500 } as const;

/** Colour washes (hover, pressed, selected backgrounds and text). */
export const WASH = "transition-colors duration-120 ease-out motion-reduce:transition-none";
/** A press: a control darkens a little where it is, and keeps its size. */
export const PRESS = "active:brightness-90";
/** Opacity: content that fades in as it arrives. */
export const FADE = "transition-opacity duration-240 ease-out motion-reduce:transition-none";
/** Width: bars that fill. */
export const GROW = "transition-all duration-360 ease-out motion-reduce:transition-none";
/** Popups: they grow from their trigger. */
export const POPUP_START = "opacity-0 scale-95";
export const POPUP_END = "opacity-0 scale-95";
export const POPUP = "transition duration-180 ease-out motion-reduce:transition-none";

/** The popup surface every menu, select and popover shares (the popover box), with its motion. */
export const popup = `min-w-40 rounded border border-input bg-popover p-1 shadow-lg ${POPUP}`;

export const popupStarting = POPUP_START;
export const popupEnding = POPUP_END;

/** What a raised control stands on: a hair of light along its upper edge, a short shadow under it. */
export const RAISED = { boxShadow: "inset 0 1px 0 rgba(255,255,255,0.05), 0 1px 2px rgba(0,0,0,0.55)" };
/** What a field is cut into: a shadow from its upper edge. */
export const SUNK = { boxShadow: "inset 0 1px 2px rgba(0,0,0,0.6)" };
