// What a test opens the whole app with. As it starts, the app updates the item filters installed: in a test they would
// be the user's own, in the game's folder, rewritten in the language the test shows. So the native side's filters are
// answered here with none installed, unless the test answers them itself.
import type { open } from "nsh/test";

type Options = NonNullable<Parameters<typeof open>[1]>;
type Native = NonNullable<Options["modules"]>[string];

const NO_FILTERS = {
  "Pob.lootFilter": (_game: string, _source: string, action: string) =>
    JSON.stringify(action === "sources" ? { sources: [] } : { names: [], count: 0, total: 0, path: "", shared: "", filters: [], updates: [] }),
  "Pob.lootFilterPick": () => JSON.stringify({ error: "test" }),
};

/**
 * `native`: the native side's other answers. They are not read from `options.modules`: nshs's compiler stops where a
 * module's answers are taken out of it.
 */
export function safe(options: Omit<Options, "modules">, native: Native = {}): Options {
  return { ...options, modules: { "pobt/native": { ...NO_FILTERS, ...native } } };
}
