// A Path of Exile 2 guide as files of the game's build planner, made as the site is built from the guide itself
// (src/leveling/core/planner-file.ts): served by pages/guides/planner/[file].build.ts, offered by PlannerFiles.astro.
import { type Stage, type Variant, variantsOf } from "../../../src/leveling/core/builds";
import { chapterFile, type PlannerFile, wholeFile } from "../../../src/leveling/core/planner-file";
import { type Guide, guides, LANGUAGES } from "./guides";

/** The file of a chapter, or of the whole guide with none. */
export function plannerFile(g: Guide, v: Variant, s?: Stage): PlannerFile {
  const words = { lang: g.language === "en" ? ("en" as const) : ("zh-rCN" as const), plain: g.plain, item: g.item, passive: g.passive };
  return s ? chapterFile(g.b, g.refs, v, words, s) : wholeFile(g.b, g.refs, v, words);
}

/** Its address, plain letters only; the name it is saved by is the file's. */
const slug = (g: Guide, v: Variant, s?: Stage) => [g.b.id, v, ...(s ? [s.id] : []), g.language].join(".");
export const plannerPath = (g: Guide, v: Variant, s?: Stage) => `${import.meta.env.BASE_URL}guides/planner/${slug(g, v, s)}.build`;

/** Every file served. */
export const plannerRoutes = (make: (id: string, language: (typeof LANGUAGES)[number]) => Guide) =>
  guides
    .filter((b) => b.game === "poe2")
    .flatMap((b) => LANGUAGES.map((l) => make(b.id, l)))
    .flatMap((g) => variantsOf(g.b).flatMap((v) => [undefined, ...g.b.stages].map((s) => ({ params: { file: slug(g, v, s) }, props: { text: plannerFile(g, v, s).text } }))));
