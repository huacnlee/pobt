// A window without a title bar is moved by any point of it. The system's press goes to the nearest view that either drags
// the window or hears presses, so what is pressed inside it (a button, a picture to choose) must say it drags too: let go
// where it was pressed, it is a press; moved, it moves the window.
import { context, type JSX } from "nsh";

const everywhere = context(false);

/** Around the content of a window without a title bar: every button in it drags the window too, and every other view that
 * hears presses does with `windowDrag()`. */
export function DragsWindow(props: { children?: JSX.Element }) {
  return <everywhere.Provider value={true}>{props.children}</everywhere.Provider>;
}

/** The `desktop` of a view that hears presses, read as its component is made: it drags the window in `DragsWindow`. */
export function windowDrag(): { windowDrag: true } | undefined {
  return everywhere() ? { windowDrag: true } : undefined;
}
