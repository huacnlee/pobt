// The build guide chosen, as the checks of the character read it (watch.ts `guideSource`).
import { buildOf, kept, openStage, refs } from "./build-choice";
import { stageAt } from "./core/builds";
import type { GameId } from "./store";
import { wayOf } from "./core/watch";
import { guideSource, type GuideSource } from "./watch";

const sourceOf = (game: GameId): GuideSource => ({
  followed: (level, act) => {
    const build = buildOf(game);
    const ref = refs()?.[game];
    const route = build && ref?.routes[build.id];
    if (!build || !ref || !route) return null;
    const variant = kept()[game].variant;
    const stage = stageAt(build, level, act);
    const gemLevel = (name: string) => (ref.gems[name]?.tier === 0 ? undefined : ref.gems[name]?.level);
    return { guide: build, variant, stage: stage.id, gemLevel, way: wayOf(build, route, stage.id, variant) };
  },
  open: (stage) => {
    const build = buildOf(game);
    if (build) openStage(build.id, stage);
  },
});

/** Gives the checks of the character the guides, once. */
export function joinGuides() {
  guideSource.set({ poe1: sourceOf("poe1"), poe2: sourceOf("poe2") });
}
