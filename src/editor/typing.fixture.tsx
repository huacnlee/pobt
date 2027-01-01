// The fields of the Tree and Items pages beside what is pressed while one is still typed in (a match, the tree, an item),
// without POB: for editor.test.tsx. "f" is a single-key shortcut of the page ("keys N").
import { keymap, mount, signal, View } from "nsh";
import { Input, Text } from "../ui";
import { ItemRow } from "./pages/items/ItemRow";
import { buildModel, type Geometry } from "./pages/tree/model";
import { SearchBar, SearchResults } from "./pages/tree/SearchBar";
import { TreeView } from "./pages/tree/TreeView";

const geo: Geometry = {
  key: "two",
  nodes: { id: [1, 2], x: [0, 200], y: [0, 0], t: [0, 0], r: [20, 20], hit: [900, 900], asc: [0, 0], name: ["Node 1", "Node 2"] },
  edges: [[1, 2]],
  asc: [],
  classes: [],
  ring: 0,
  size: 200,
  bounds: [0, 0, 200, 200],
};
const model = buildModel(geo, undefined);
const query = signal("");
const stash = signal("");
const keys = signal(0);
const shown = signal(0);
const results = [{ id: 1, name: "Node 1", allocated: false }];

mount(() => {
  keymap.bind("f", () => keys.update((n) => n + 1), { when: "notEditing" });
  return (
    <View class="flex-1 gap-2 p-2">
      <SearchBar query={query()} results={results} at={null} onQuery={(q: string) => query.set(q)} onShow={() => {}} onStep={() => {}} focus={() => {}} />
      <SearchResults query={query()} results={results} at={null} onShow={(id) => shown.set(id)} />
      <Input accessibilityLabel="Search items" value={stash()} onChange={(v) => stash.set(v)} />
      <ItemRow item={{ id: 1, name: "Made-up Ring", rarity: "RARE" } as never} drag={{} as never} still onPress={() => shown.set(2)} testID="item" />
      <View class="h-[300px]">
        <TreeView
          model={model}
          alloc={new Set()}
          className=""
          classId={0}
          art={undefined}
          ascendancies={[]}
          hoverPath={[]}
          jewels={[]}
          hoverDepends={[]}
          matches={new Set()}
          hovered={null}
          tip={undefined}
          onHover={() => {}}
          onPick={() => {}}
          action=""
        />
      </View>
      <Text>{`keys ${keys()} shown ${shown()}`}</Text>
    </View>
  );
});
