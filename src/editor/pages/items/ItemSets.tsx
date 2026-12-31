// The build's item sets: the one in use, and what POB's "Manage Item Sets" does to them (new, copy, rename, delete).
import { signal, View } from "nsh";
import { DropdownMenu, type Item } from "../../../ui/context-menu";
import { Button, confirm, Input, Modal, Select } from "../../../ui";
import { tr } from "../../i18n";
import { build, type Control } from "../../session";
import { manageSet, setActiveSet } from "./data";
import { Tool } from "./ornament";
import { s } from "./strings";

type Naming = { what: "new" | "copy" | "rename"; title: string };

export function ItemSets(props: { sets?: Control }) {
  const naming = signal<Naming | null>(null);
  const name = signal("");
  const index = () => props.sets?.sel ?? 1;
  const current = () => props.sets?.items?.[index() - 1] ?? "Default";
  const start = (what: Naming["what"], title: string) => {
    name.set(what === "new" ? "" : tr(current()));
    naming.set({ what, title });
  };
  const save = () => {
    const n = naming();
    const title = name().trim();
    if (!n || !title) return;
    naming.set(null);
    void manageSet(n.what, index(), title);
  };
  const remove = async () => {
    if (await confirm({ title: s("removeSetTitle"), description: `${tr(current())}\n${s("removeSetBody")}`, action: s("remove"), destructive: true })) await manageSet("delete", index());
  };
  const menu = (): Item[] => [
      { label: s("newSet"), onSelect: () => start("new", s("newSet")) },
      { label: s("copySet"), onSelect: () => start("copy", s("copySet")) },
      { label: s("renameSet"), onSelect: () => start("rename", s("renameSet")) },
      { type: "separator" },
      { label: s("removeSet"), disabled: (props.sets?.items?.length ?? 1) < 2, onSelect: () => void remove() },
    ];
  return (
    <View class="flex-row items-center gap-1">
      <Select
        class="w-44"
        label={s("itemSet")}
        value={props.sets?.sel ? String(props.sets.sel) : null}
        onChange={(v) => void setActiveSet(Number(v))}
        options={(props.sets?.items ?? []).map((title, i) => ({ value: String(i + 1), title: tr(title) }))}
      />
      <DropdownMenu align="start" trigger={<Tool icon="settings" label={s("more")} disabled={build.busy()} testID="item-sets-menu" />} items={menu} />
      <Modal
        open={!!naming()}
        onOpenChange={(open) => open || naming.set(null)}
        title={naming()?.title ?? ""}
        class="w-[380px]"
        footer={
          <>
            <Button variant="ghost" label={s("cancel")} onPress={() => naming.set(null)} />
            <Button variant="primary" label={s("save")} disabled={!name().trim()} onPress={save} />
          </>
        }
      >
        <Input autoFocus value={name()} onChange={(v) => name.set(v)} onSubmit={save} accessibilityLabel={s("setName")} placeholder={s("setName")} />
      </Modal>
    </View>
  );
}
