// The build guide chosen, as the check-up of the character reads it (watch.ts `guideSource`).
import { buildOf, kept, openStage, refs } from "./build-choice";
import { stageAt } from "./core/builds";
import type { GameId } from "./store";
import { guideSource, type GuideSource } from "./watch";

const sourceOf = (game: GameId): GuideSource => ({
  followed: (level, act) => {
    const build = buildOf(game);
    const ref = refs()?.[game];
    const taken = build && ref?.routes[build.id]?.taken[kept()[game].variant];
    if (!build || !ref || !taken) return null;
    const stage = stageAt(build, level, act);
    const by = build.stages.slice(0, build.stages.indexOf(stage) + 1);
    const gemLevel = (name: string) => (ref.gems[name]?.tier === 0 ? undefined : ref.gems[name]?.level);
    return { guide: build, variant: kept()[game].variant, stage: stage.id, gemLevel, nodes: by.flatMap((s) => taken[s.id] ?? []) };
  },
  open: (stage) => {
    const build = buildOf(game);
    if (build) openStage(build.id, stage);
  },
});

/** Gives the check-up the guides, once. */
export function joinGuides() {
  guideSource.set({ poe1: sourceOf("poe1"), poe2: sourceOf("poe2") });
}
