// The build guide chosen, as the check-up of the character reads it (watch.ts `guideSource`).
import { builds, buildOf, choose, keep, kept, refs } from "./build-choice";
import { stageAt } from "./core/builds";
import type { GameId } from "./store";
import { guideSource, type GuideSource } from "./watch";

const sourceOf = (game: GameId): GuideSource => ({
  followed: (level, act) => {
    const build = builds() && buildOf(game);
    const gems = refs()?.[game].gems;
    if (!build || !gems) return null;
    return { guide: build, variant: kept()[game].variant, stage: stageAt(build, level, act).id, gemLevel: (name) => gems[name]?.level };
  },
  open: (stage) => {
    choose(game, { stage });
    keep({ view: "guide" });
  },
});

/** Gives the check-up the guides, once. */
export function joinGuides() {
  guideSource.set({ poe1: sourceOf("poe1"), poe2: sourceOf("poe2") });
}
