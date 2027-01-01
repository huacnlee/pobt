// What a test opens the whole app with. As it starts, the app updates the item filters installed: in a test they would
// be the user's own, in the game's folder, rewritten in the language the test shows. So the native side's filters are
// answered here with none installed, unless the test answers them itself.
import type { open } from "nsh/test";

type Options = NonNullable<Parameters<typeof open>[1]>;
type Native = NonNullable<Options["modules"]>[string];

const NONE: Native = {};

const NO_FILTERS = {
  "Pob.lootFilter": (_game: string, _source: string, action: string) =>
    JSON.stringify(action === "sources" ? { sources: [] } : { names: [], count: 0, total: 0, path: "", shared: "", filters: [], updates: [] }),
  "Pob.lootFilterPick": () => JSON.stringify({ error: "test" }),
};

export function safe(options: Options): Options {
  // Read with no `?.`: nshs's compiler stops at a module's answers that may be undefined (longbridge/nshs).
  const own: Native = options.modules ? (options.modules["pobt/native"] ?? NONE) : NONE;
  const native: Native = { ...NO_FILTERS, ...own };
  return { ...options, modules: { ...options.modules, "pobt/native": native } };
}
