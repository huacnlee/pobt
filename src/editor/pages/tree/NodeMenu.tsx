// A passive's own menu on the tree (its right click): taking or freeing it, changing what it grants, its tattoo, the
// jewel of its socket, its text. Path of Building says what each passive takes (service/tree.lua `menu`).
import { Clipboard, resource, signal, View } from "nsh";
import { ContextMenu } from "../../../ui/context-menu";
import { Empty, Input, Modal, ModalScroll, Row, Spinner, Text, toast } from "../../../ui";
import { ColoredText, plain } from "../../ColoredText";
import { tr } from "../../i18n";
import { build, pob } from "../../session";
import { Chosen } from "./controls";
import { tt } from "./strings";

export type NodeChoices = { id: number; name: string; effects: { id: number; label: string }[]; kind?: "attribute" | "variant" };

type MenuOf = {
  id: number;
  alloc: boolean;
  reachable: boolean;
  text: string;
  tattoo: boolean;
  tattooed: boolean;
  depends: number;
  choices?: { id: number; label: string }[];
  kind?: "attribute" | "variant" | "mastery";
  socket?: boolean;
};

type Tattoos = { list: { id: string; name: string; lines: string[] }[]; count: number; tattooed: boolean };
type Sockets = { list: { index: number; label: string; elsewhere: boolean }[]; selected: number };

export function createNodeMenu(on: {
  pick: (id: number) => void;
  choose: (choices: NodeChoices) => void;
  centre: (id: number) => void;
  run: (op: string, args: unknown) => Promise<boolean>;
}) {
  const tattooing = signal<{ id: number; name: string } | null>(null);
  const socketing = signal<{ id: number; name: string } | null>(null);
  const filter = signal("");
  const failed = (e: unknown) => build.error.set(String((e as Error)?.message ?? e));

  /** Opens the menu of node `id` at `at`; `fixed`: where a class starts, neither taken nor freed. */
  const show = async (id: number, name: string, fixed: boolean, at: { x: number; y: number }) => {
    let m: MenuOf;
    try {
      m = await pob<MenuOf>("tree.menu", { id });
    } catch (e) {
      failed(e);
      return;
    }
    const node = { id, name };
    const also = m.depends > 1 ? ` (${m.depends})` : "";
    const { choices, kind } = m;
    void ContextMenu.popup(
      [
        !fixed && (m.alloc || m.reachable) && { label: m.alloc ? `${tt("deallocate")}${also}` : tt("allocate"), disabled: build.busy(), onSelect: () => on.pick(id) },
        !!choices?.length && {
          label: tt(kind === "attribute" ? "chooseAttribute" : kind === "variant" ? "chooseVariant" : "chooseMastery"),
          onSelect: () => on.choose({ id, name, effects: choices, kind: kind === "mastery" ? undefined : kind }),
        },
        !!m.socket && { label: tt("chooseJewel"), onSelect: () => socketing.set(node) },
        m.tattoo && {
          label: tt("chooseTattoo"),
          onSelect: () => {
            filter.set("");
            tattooing.set(node);
          },
        },
        m.tattooed && { label: tt("removeTattoo"), onSelect: () => void on.run("tree.tattoo", { id }) },
        { type: "separator" as const },
        { label: tt("centreNode"), onSelect: () => on.centre(id) },
        {
          label: tt("copyText"),
          onSelect: () => {
            const text = m.text
              .split("\n")
              .map((l) => tr(plain(l)))
              .join("\n");
            void Clipboard.writeText(text).then(() => toast(tt("copied")), failed);
          },
        },
      ],
      at,
    );
  };

  const tattoos = resource(
    () => tattooing() ?? undefined,
    async (of) => ({ of, ...(await pob<Tattoos>("tree.tattoos", { id: of.id })) }),
  );
  const jewels = resource(
    () => socketing() ?? undefined,
    async (of) => ({ of, ...(await pob<Sockets>("tree.socket", { id: of.id })) }),
  );
  // of the passive asked about, never the one before's
  const tattooList = () => (tattoos()?.of === tattooing() ? tattoos() : undefined);
  const jewelList = () => (jewels()?.of === socketing() ? jewels() : undefined);
  const found = () => {
    const words = filter().trim().toLowerCase().split(/\s+/).filter(Boolean);
    return (tattooList()?.list ?? []).filter((x) => {
      const text = [x.name, tr(x.name), ...x.lines.flatMap((l) => [l, tr(l)])].join("\n").toLowerCase();
      return words.every((w) => text.includes(w));
    });
  };
  const waiting = (error: unknown) => (
    <View class="h-32 items-center justify-center">{error ? <Text tone="destructive">{String((error as Error)?.message ?? error)}</Text> : <Spinner />}</View>
  );

  const Dialogs = () => (
    <>
      <Modal
        open={!!tattooing()}
        onOpenChange={(o) => {
          if (!o) tattooing.set(null);
        }}
        title={`${tr(tattooing()?.name ?? "")} · ${tt("chooseTattoo")}`}
        class="w-[560px]"
      >
        <If when={tattooList()} else={waiting(tattoos.error())}>
          <Input autoFocus icon="search" value={filter()} onChange={filter.set} placeholder={tt("searchTattoos")} accessibilityLabel={tt("searchTattoos")} />
          <If when={found().length} else={<Empty title={tt("noTattoos")} />}>
            <ModalScroll class="max-h-96">
              <View class="gap-0.5" role="list" accessibilityLabel={tt("chooseTattoo")}>
                <Each of={found()} key={(x) => x.id}>
                  {(x) => (
                    <Row
                      label={tr(x().name)}
                      onPress={() => {
                        const n = tattooing();
                        tattooing.set(null);
                        if (n) void on.run("tree.tattoo", { id: n.id, tattoo: x().id });
                      }}
                    >
                      <View class="flex-1 gap-0.5 py-0.5">
                        <Text>{tr(x().name)}</Text>
                        <Each of={x().lines}>{(l) => <ColoredText text={l()} class="text-xs" />}</Each>
                      </View>
                    </Row>
                  )}
                </Each>
              </View>
            </ModalScroll>
          </If>
        </If>
      </Modal>
      <Modal
        open={!!socketing()}
        onOpenChange={(o) => {
          if (!o) socketing.set(null);
        }}
        title={tt("chooseJewel")}
        description={tt("chooseJewelHint")}
      >
        <If when={jewelList()} else={waiting(jewels.error())}>
          {(j) => (
            <ModalScroll class="max-h-96">
              <View class="gap-0.5" role="list" accessibilityLabel={tt("chooseJewel")}>
                <Each of={j().list} key={(x) => x.index}>
                  {(x) => (
                    <Row
                      class="relative"
                      selected={x().index === j().selected}
                      label={plain(tr(x().label))}
                      onPress={() => {
                        const n = socketing();
                        const same = x().index === j().selected;
                        socketing.set(null);
                        if (n && !same) void on.run("tree.equip", { id: n.id, index: x().index });
                      }}
                    >
                      <ColoredText text={x().label} class="flex-1 truncate" />
                      <If when={x().elsewhere}>
                        <Text variant="caption" tone="muted">
                          {tt("inAnotherSocket")}
                        </Text>
                      </If>
                      <If when={x().index === j().selected}>
                        <Chosen />
                      </If>
                    </Row>
                  )}
                </Each>
              </View>
            </ModalScroll>
          )}
        </If>
      </Modal>
    </>
  );
  return { show, Dialogs };
}
