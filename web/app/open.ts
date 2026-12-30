// The builds open in the editor stay in the browser: written down as they change, their unsaved changes with them, and
// open again when the page is, or when its game is chosen again (host.js `opened`).
import { effect, untracked } from "nsh";
import type { OpenState } from "../../src/editor/open/core";
import { build, type Game, openBuilds, pob, restoreBuilds, service } from "../../src/editor/session";
import { WEB } from "../../src/on-web";

/** After the last change, in ms: a level typed is one writing. */
const REST = 500;

/** Keeps the open builds of the game shown. `linked`: opens the build the page was asked for of a game, if it was, in
 * front of those kept. */
export function keepOpenBuilds(linked: (game: Game) => (() => Promise<void>) | null) {
  // the game whose builds are open again: until then what is open is not all of it
  let game: Game | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const write = async () => {
    const of = game;
    const s = openBuilds();
    if (!of || service.state() !== "ready" || build.loading() !== null) return;
    const xml = s.active === null ? null : (await pob<{ xml: string }>("export")).xml;
    // another build or game was shown meanwhile: that change writes again
    if (game !== of || openBuilds().active !== s.active || build.loading() !== null) return;
    const list = s.list.map((b) => (b.id === s.active ? { ...b, xml } : b));
    await WEB.keep(of, JSON.stringify({ ...s, list } satisfies OpenState));
  };

  effect(() => {
    void [openBuilds(), build.sidebar(), build.loading()];
    const now = service.state() === "ready" ? service.game() : null;
    untracked(() => {
      clearTimeout(timer);
      if (!now) game = null;
      else if (game === now) timer = setTimeout(() => void write().catch((e) => console.warn(`open builds: ${e}`)), REST);
    });
  });

  effect(() => {
    const now = service.state() === "ready" ? service.game() : null;
    if (!now) return;
    void untracked(async () => {
      const open = linked(now);
      try {
        const json = await WEB.kept(now);
        if (json && service.game() === now) await restoreBuilds(JSON.parse(json) as OpenState, !!open);
      } catch (e) {
        console.warn(`open builds: ${e}`);
      }
      if (service.game() !== now || service.state() !== "ready") return;
      game = now;
      await open?.();
    });
  });
}
