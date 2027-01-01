// The build's passive trees and the class they are of (service/tree.lua): choosing, making, copying, naming, ordering
// and deleting a tree, reading one from a link and copying its link; the class and ascendancy; the tree compared.
import { Clipboard, type ContextMenuEvent, Scroll, signal, View } from "nsh";
import { ContextMenu } from "../../../ui/context-menu";
import { Button, confirm, Field, Input, Modal, Popover, Row, Separator, Text, toast } from "../../../ui";
import { t, tr } from "../../i18n";
import { build, pob } from "../../session";
import { Bar, Chosen, Split, Tool } from "./controls";
import type { Power } from "./Power";
import { tt } from "./strings";

export type TreeOf = { title: string; class: string; ascendancy: string; points: number; ascPoints: number; version: string; latest: boolean };
export type Choice = { id: number; name: string };
export type Classes = { list: (Choice & { ascendancies: Choice[] })[]; secondary: Choice[] };

type Run = (op: string, args: unknown) => Promise<boolean>;

type Asked = { kind: "new" } | { kind: "copy"; index: number } | { kind: "rename"; index: number } | { kind: "import" };

export function SpecTools(props: {
  trees: TreeOf[];
  active: number;
  classes: Classes | undefined;
  classId: number;
  ascendId: number;
  secondaryId: number;
  tattoos?: number;
  power: Power;
  run: Run;
}) {
  const open = signal<"trees" | "class" | "compare" | null>(null);
  const shows = (which: "trees" | "class" | "compare") => (o: boolean) => open.set(o ? which : null);
  const asked = signal<Asked | null>(null);
  const name = signal("");
  const link = signal("");
  const now = () => props.trees[props.active - 1];
  const title = (tree: TreeOf | undefined) => tr(tree?.title ?? "");
  const who = (tree: TreeOf) => tr(tree.ascendancy && tree.ascendancy !== "None" ? tree.ascendancy : tree.class);

  const act = (op: string, args: unknown) => {
    open.set(null);
    void props.run(op, args);
  };
  const ask = (what: Asked) => {
    open.set(null);
    const of = "index" in what ? props.trees[what.index - 1] : undefined;
    name.set(what.kind === "rename" ? (of?.title ?? "") : what.kind === "copy" ? tt("copyOf").replace("{name}", of?.title ?? "") : "");
    link.set("");
    asked.set(what);
  };
  const ready = () => !!name().trim() && (asked()?.kind !== "import" || !!link().trim()) && !build.busy();
  const answer = async () => {
    const what = asked();
    if (!what || !ready()) return;
    const args = { ...("index" in what ? { index: what.index } : {}), name: name(), link: what.kind === "import" ? link() : undefined };
    const op = { new: "tree.specNew", copy: "tree.specCopy", rename: "tree.specRename", import: "tree.linkImport" }[what.kind];
    // left open when it could not be done: what was typed stays
    if (await props.run(op, args)) asked.set(null);
  };
  const copyLink = async () => {
    open.set(null);
    try {
      const { url, official } = await pob<{ url: string; official: boolean }>("tree.link");
      await Clipboard.writeText(url);
      // a Path of Exile 2 tree has no page on the game's site: only the code Path of Building reads
      toast(tt(official ? "linkCopied" : "codeCopied"));
    } catch (e) {
      build.error.set(String((e as Error).message ?? e));
    }
  };
  const remove = async (index: number) => {
    open.set(null);
    if (await confirm({ title: tt("deleteTree"), description: title(props.trees[index - 1]), action: tt("delete"), destructive: true })) await props.run("tree.specDelete", { index });
  };
  const reset = async (tattoos: boolean) => {
    open.set(null);
    const what = tt(tattoos ? "resetTattoos" : "resetTree");
    if (await confirm({ title: what, description: title(now()), action: what, destructive: true })) await props.run("tree.reset", { tattoos });
  };
  const menu = (index: number, e: ContextMenuEvent) =>
    void ContextMenu.popup(
      [
        { label: tt("rename"), onSelect: () => ask({ kind: "rename", index }) },
        { label: tt("copyTree"), onSelect: () => ask({ kind: "copy", index }) },
        { type: "separator" },
        { label: tt("moveUp"), disabled: index === 1, onSelect: () => act("tree.specMove", { index, to: index - 1 }) },
        { label: tt("moveDown"), disabled: index === props.trees.length, onSelect: () => act("tree.specMove", { index, to: index + 1 }) },
        { type: "separator" },
        { label: tt("deleteTree"), disabled: props.trees.length < 2, onSelect: () => void remove(index) },
      ],
      e.pagePosition,
    );

  const ascendancies = () => props.classes?.list.find((c) => c.id === props.classId)?.ascendancies ?? [];
  const nameIn = (list: Choice[], id: number) => list.find((c) => c.id === id)?.name;
  const className = () => {
    const asc = props.ascendId ? nameIn(ascendancies(), props.ascendId) : undefined;
    return tr(asc ?? nameIn(props.classes?.list ?? [], props.classId) ?? "");
  };

  /** One of a list's choices, the chosen one marked. */
  const pick = (c: { key: string; label: string; detail?: string; on: boolean; press: () => void }) => (
    <Row class="relative" selected={c.on} label={c.label} hint={c.detail} onPress={c.press}>
      <Text class="flex-1 truncate">{c.label}</Text>
      <If when={c.detail}>
        <Text variant="caption" tone="muted" class="truncate">
          {c.detail}
        </Text>
      </If>
      <If when={c.on}>
        <Chosen />
      </If>
    </Row>
  );
  const column = (heading: string, list: Choice[], on: number, op: string, more?: object) => (
    <View class="min-w-0 flex-1 gap-0.5">
      <Text variant="label" tone="muted" class="px-2.5 py-1">
        {heading}
      </Text>
      <Each of={list} key={(c) => c.id}>
        {(c) =>
          pick({
            key: String(c().id),
            label: tr(c().name),
            on: c().id === on,
            press: () => (c().id === on ? open.set(null) : act(op, { id: c().id, ...more })),
          })
        }
      </Each>
    </View>
  );

  return (
    <>
      <Bar label={tt("spec")}>
        <Popover
          open={open() === "trees"}
          onOpenChange={shows("trees")}
          class="w-[420px] gap-1 p-1.5"
          trigger={<Tool class="max-w-56" label={title(now())} hint={tt("treesHint")} accessibilityLabel={`${tt("spec")}: ${title(now())}`} opens selected={open() === "trees"} />}
        >
          <Scroll class="max-h-80">
            <View class="gap-0.5" role="list" accessibilityLabel={tt("spec")}>
              <Each of={props.trees.map((tree, i) => ({ tree, index: i + 1 }))} key={(x) => x.index}>
                {(x) => (
                  <View class="flex-row items-center" onContextMenu={(e) => menu(x().index, e)}>
                    <Row
                      class="relative min-w-0 flex-1"
                      selected={x().index === props.active}
                      label={title(x().tree)}
                      hint={`${who(x().tree)}, ${x().tree.points}`}
                      onPress={() => (x().index === props.active ? open.set(null) : act("tree.spec", { index: x().index }))}
                    >
                      <Text class="flex-1 truncate">{title(x().tree)}</Text>
                      <If when={!x().tree.latest}>
                        <Text variant="caption" tone="warning">
                          {x().tree.version}
                        </Text>
                      </If>
                      <Text variant="caption" tone="muted" class="truncate">
                        {who(x().tree)}
                      </Text>
                      <Text variant="mono" class="w-8 text-right text-xs">
                        {String(x().tree.points)}
                      </Text>
                      <If when={x().index === props.active}>
                        <Chosen />
                      </If>
                    </Row>
                    <Tool icon="copy" hint={tt("copyTree")} onPress={() => ask({ kind: "copy", index: x().index })} />
                    <Tool icon="file-text" hint={tt("rename")} onPress={() => ask({ kind: "rename", index: x().index })} />
                    <Tool icon="chevron-up" hint={tt("moveUp")} disabled={x().index === 1} onPress={() => void props.run("tree.specMove", { index: x().index, to: x().index - 1 })} />
                    <Tool icon="trash" hint={tt("deleteTree")} disabled={props.trees.length < 2} onPress={() => void remove(x().index)} />
                  </View>
                )}
              </Each>
            </View>
          </Scroll>
          <Separator />
          <View class="flex-row flex-wrap items-center">
            <Tool icon="plus" label={tt("newTree")} hint={tt("newTreeHint")} onPress={() => ask({ kind: "new" })} />
            <Tool icon="download" label={tt("importLink")} hint={tt("importLinkHint")} onPress={() => ask({ kind: "import" })} />
            <Tool icon="link" label={tt("copyLink")} hint={tt("copyLinkHint")} onPress={() => void copyLink()} />
            <Tool icon="rotate-ccw" label={tt("resetTree")} hint={tt("resetTreeHint")} onPress={() => void reset(false)} />
            <If when={props.tattoos}>
              <Tool icon="rotate-ccw" label={`${tt("resetTattoos")} (${props.tattoos})`} hint={tt("resetTattoos")} onPress={() => void reset(true)} />
            </If>
          </View>
        </Popover>
        <Split />
        <Popover
          open={open() === "class"}
          onOpenChange={shows("class")}
          class="w-[480px] p-1.5"
          trigger={<Tool class="max-w-48" label={className()} hint={tt("classHint")} accessibilityLabel={`${tt("class")}: ${className()}`} opens selected={open() === "class"} />}
        >
          <Scroll class="max-h-96">
            <View class="flex-row items-start gap-1">
              {column(tt("class"), props.classes?.list ?? [], props.classId, "tree.class")}
              {column(tt("ascendancy"), ascendancies(), props.ascendId, "tree.ascend")}
              <If when={props.classes?.secondary.length}>{column(tt("secondAscendancy"), props.classes?.secondary ?? [], props.secondaryId, "tree.ascend", { secondary: true })}</If>
            </View>
          </Scroll>
        </Popover>
        <If when={props.trees.length > 1}>
          <Split />
          <Popover
            open={open() === "compare"}
            onOpenChange={shows("compare")}
            class="w-80 gap-0.5 p-1.5"
            trigger={
              <Tool
                class="max-w-56"
                icon="scale"
                label={props.power.compareIndex() ? title(props.trees[props.power.compareIndex() - 1]) : undefined}
                hint={tt("compareHint")}
                accessibilityLabel={tt("compare")}
                selected={props.power.compareIndex() > 0}
              />
            }
          >
            <Text variant="label" tone="muted" class="px-2.5 py-1">
              {tt("compare")}
            </Text>
            {pick({ key: "0", label: t("powerCompareNone"), on: !props.power.compareIndex(), press: () => (props.power.compareIndex.set(0), open.set(null)) })}
            <Each of={props.trees.map((tree, i) => ({ tree, index: i + 1 })).filter((x) => x.index !== props.active)} key={(x) => x.index}>
              {(x) =>
                pick({
                  key: String(x().index),
                  label: title(x().tree),
                  detail: `${who(x().tree)} · ${x().tree.points}`,
                  on: props.power.compareIndex() === x().index,
                  press: () => (props.power.compareIndex.set(x().index), open.set(null)),
                })
              }
            </Each>
          </Popover>
        </If>
      </Bar>

      <Modal
        open={!!asked()}
        onOpenChange={(o) => {
          if (!o) asked.set(null);
        }}
        title={tt(({ new: "newTree", copy: "copyTree", rename: "rename", import: "importLink" } as const)[asked()?.kind ?? "new"])}
        description={asked()?.kind === "import" ? tt("importLinkHint") : asked()?.kind === "new" ? tt("newTreeHint") : undefined}
        footer={
          <>
            <Button variant="ghost" label={tt("cancel")} onPress={() => asked.set(null)} />
            <Button variant="primary" label={tt(asked()?.kind === "rename" ? "rename" : asked()?.kind === "import" ? "importLink" : "create")} disabled={!ready()} onPress={() => void answer()} />
          </>
        }
      >
        <Field label={tt("treeName")}>
          <Input autoFocus value={name()} onChange={name.set} onSubmit={() => void answer()} accessibilityLabel={tt("treeName")} />
        </Field>
        <If when={asked()?.kind === "import"}>
          <Field label={tt("treeLink")}>
            <Input value={link()} onChange={link.set} onSubmit={() => void answer()} placeholder="https://www.pathofexile.com/passive-skill-tree/…" accessibilityLabel={tt("treeLink")} />
          </Field>
          <If when={build.error()}>
            <Text tone="destructive" role="alert">
              {build.error()}
            </Text>
          </If>
        </If>
      </Modal>
    </>
  );
}
