// The Tree page of POBT's build editor: the active passive tree of the build Path of Building holds
// (service/tree.lua), drawn on one canvas that fills the page, its controls floating over the edges: the build's trees and
// class at the top left, the search at the top right, node power and planning at the bottom. A click does what a click on POB's
// tree does (allocate the path, deallocate with dependants, change ascendancy, choose a mastery effect); the tooltip is
// POB's own, stat changes included.
import { computed, effect, keymap, resource, signal, untracked, View } from "nsh";
import { Button, Empty, Row, Modal, ModalScroll, Segmented, Text, Icon } from "../../ui";
import { plain } from "../ColoredText";
import { t, tr } from "../i18n";
import { build, pob, reload } from "../session";
import { loadArt } from "./tree/art";
import { type AscShift, buildModel, type Extra, loadGeometry, type TreeModel } from "./tree/model";
import { tt } from "./tree/strings";
import { Timeless } from "./tree/Timeless";
import { createPower, PowerBar, PowerPanel, PowerTools } from "./tree/Power";
import { createPlan, PlanPanel, PlanTools } from "./tree/Plan";
import { createRespec, RespecPanel, RespecTools } from "./tree/Respec";
import { Bar } from "./tree/controls";
import { createNodeMenu, type NodeChoices } from "./tree/NodeMenu";
import { type Match, SearchBar, SearchResults } from "./tree/SearchBar";
import { type Classes, SpecTools, type TreeOf } from "./tree/Specs";
import { type Jewel, type TipLine, type TreeControls, TreeView } from "./tree/TreeView";
import { buildOverlay } from "../../pro/registry";
import { onTarget } from "../goto";

type TreeState = {
  key: string;
  alloc: number[];
  granted: number[];
  className: string;
  classId: number;
  jewels?: Jewel[];
  view?: { level: number; x: number; y: number };
  ascendancy: string;
  /** PoE2: the build's ascendancy's shift into the class's portrait (tree.lua `ascShift`). */
  ascShift?: AscShift | null;
  ascendancyName: string;
  secondary: string;
  /** The build's trees in order, the one in use (1-based), and the classes there are. */
  trees: TreeOf[];
  activeTree: number;
  classes: Classes;
  ascendId: number;
  secondaryId: number;
  /** How many tattoos the tree has; absent on a game without them. */
  tattoos?: number;
  search: string;
  matches: number[];
  extra: Extra;
  /** PoE2's weapon set passives: the set a click allocates for (0: the main tree), how many sets there are, each one's
   * colour (POB's colour codes), and the allocated nodes of a set as `[id, set]`. Absent on PoE1's Path of Building. */
  weaponSets?: { mode: number; count: number; colours: string[]; nodes: [number, number][] };
  /** TreeTab's older-tree line (POB's text and its buttons' labels), when the tree is not the latest version. */
  convert?: { text: string; button: string; allButton: string; current: string; latest: string };
};

/** A popup POB opened (its title, text and buttons). */
type PobPopup = { title: string; text: string; buttons: { id: string; label: string }[] };

type NodeInfo = {
  id: number;
  alloc: boolean;
  reachable: boolean;
  path: number[];
  depends: number[];
  lines: TipLine[];
  masteries: Mastery[];
};

type Mastery = { id: number; label: string };

type ClickAnswer = {
  done?: boolean;
  confirm?: { title: string; text: string; continue: string; connect: string };
  masteries?: Mastery[];
  /** PoE2: what the choices are, when they are not a mastery's effects: an attribute passive's attributes, or a
   * multiple-choice passive's kinds. */
  kind?: "attribute" | "variant";
};

/** `shown`: whether the page shows; it stays made when another does. */
export function TreePage(props: { shown?: boolean }) {
  // read again after each recalculation, and after a change POB does not recalculate for (the weapon set the tree
  // allocates for: `reads`)
  const reads = signal(0);
  const state = resource(
    () => build.open() && `${build.revision()}:${reads()}`,
    () => pob<TreeState>("tree.read"),
  );
  const geometry = resource(
    () => state()?.key,
    (key) => loadGeometry(key),
  );
  const model = computed<TreeModel | undefined>(() => {
    const g = geometry();
    const s = state();
    return g && s && g.key === s.key ? buildModel(g, s.extra, s.ascShift) : undefined;
  });
  // POB's tree art, read once per tree and cluster jewel layout; the tree is drawn plain until it arrives
  const art = resource(
    () => model()?.key,
    (key) => loadArt(key),
  );
  const alloc = computed(() => new Set([...(state()?.alloc ?? []), ...(state()?.granted ?? [])]));
  const ascendancies = computed(() => [state()?.ascendancy ?? "", state()?.secondary ?? ""].filter(Boolean));
  // node power (POB's heat map and report) and the tree compared
  const power = createPower();
  // N points planned (its nodes drawn allocated)
  const plan = createPlan(power);
  // passives to refund (red) and what to take instead (drawn allocated); it and the planner take turns
  const respec = createRespec();
  // another build shown on the tree (src/pro/registry.ts), while the heat map, the tree compared, a plan and a respec do not show
  const overlay = () => (power.on() || power.compare() || plan.lit() || respec.lit() ? undefined : buildOverlay()?.tree);
  const tint = computed(() => {
    const own = overlay()?.tint() ?? undefined;
    const refunded = respec.tint();
    return refunded ? new Map([...(own ?? []), ...refunded]) : own;
  });
  const lit = computed(() => overlay()?.lit() ?? plan.lit() ?? respec.lit() ?? undefined);
  // PoE2's weapon set passives, drawn in their set's colour
  const weaponSets = computed(() => {
    const w = state()?.weaponSets;
    if (!w) return undefined;
    return { colours: w.colours.map((c) => c.replace(/^\^x/, "#")), of: new Map(w.nodes) };
  });
  const allocFor = async (set: number) => {
    build.busy.set(true);
    try {
      await pob("tree.allocMode", { set });
      await reload();
      reads.set(reads() + 1);
    } catch (e) {
      build.error.set(String((e as Error).message ?? e));
    } finally {
      build.busy.set(false);
    }
  };

  // the node under the pointer, and what POB says of it
  const hovered = signal<number | null>(null);
  // the node POB is asked about: the hovered one once the pointer has rested on it 80 ms, so a quick sweep across
  // the tree does not queue a tooltip per node on POB's thread
  const asked = signal<number | null>(null);
  let hoverTimer: ReturnType<typeof setTimeout> | undefined;
  const hover = (id: number | null, shift = false) => {
    if (shift && id !== null) trace(id);
    hovered.set(id);
    clearTimeout(hoverTimer);
    if (id === null) asked.set(null);
    else hoverTimer = setTimeout(() => asked.set(id), 80);
  };
  // a path traced by hand (Shift held): the passives from the tree out, each node come to added as POB adds it, one
  // request after another
  const traced = signal<number[]>([]);
  let tracing = 0;
  let steps: Promise<unknown> = Promise.resolve();
  const trace = (id: number) => {
    const run = tracing;
    steps = steps.then(async () => {
      if (run !== tracing) return;
      try {
        const answer = await pob<{ path: number[] }>("tree.trace", { id, path: untracked(traced) });
        if (run === tracing) traced.set(answer.path);
      } catch (e) {
        build.error.set(String((e as Error).message ?? e));
      }
    });
  };
  const endTrace = () => {
    tracing++;
    if (untracked(traced).length) traced.set([]);
  };
  /** The path traced to `id`, when it ends there. */
  const tracedTo = (id: number) => (traced().at(-1) === id ? traced() : undefined);

  const info = resource(
    () => {
      const id = asked();
      return id === null ? undefined : `${id}:${build.revision()}:${(tracedTo(id) ?? []).join(",")}`;
    },
    // POB failing to say shows why in the tooltip (after its title line, which the tooltip skips), not "calculating"
    (key) => {
      const [node, , way] = key.split(":");
      const id = Number(node);
      return pob<NodeInfo>("tree.node", { id, path: way ? way.split(",").map(Number) : undefined }).catch(
        (e): NodeInfo => ({
          id,
          alloc: false,
          reachable: false,
          path: [],
          depends: [],
          lines: [{ text: "" }, { text: `^xDD0022${String((e as Error).message ?? e)}` }],
          masteries: [],
        }),
      );
    },
  );
  const current = () => {
    const i = info();
    return i && i.id === hovered() ? i : undefined;
  };
  const action = () => {
    const i = current();
    const n = hovered() !== null ? model()?.byId.get(hovered()!) : undefined;
    if (!i || !n || n.kind === "classStart" || n.kind === "ascStart") return "";
    if (i.alloc) return tt("clickDeallocate");
    if (!i.reachable) return tt("noPath");
    if (n.kind === "mastery" && i.masteries.length) return tt("clickChoose");
    return `${tt("clickAllocate")} · ${tt("traceHint")}`;
  };

  // search: what is typed, sent to POB's search box as typing stops
  const draft = signal<string | null>(null);
  const found = signal<{ search: string; matches: number[] } | null>(null);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const query = () => draft() ?? state()?.search ?? "";
  const matchIds = () => {
    const f = found();
    return f && f.search === query() ? f.matches : (state()?.matches ?? []);
  };
  const matches = computed(() => new Set(matchIds()));
  const search = (text: string) => {
    draft.set(text);
    chosen.set(null);
    clearTimeout(timer);
    timer = setTimeout(async () => {
      try {
        found.set(await pob<{ search: string; matches: number[] }>("tree.search", { text }));
      } catch (e) {
        build.error.set(String((e as Error).message ?? e));
      }
    }, 300);
  };
  const results = computed<Match[]>(() => {
    const m = model();
    if (!m) return [];
    return matchIds()
      .map((id) => m.byId.get(id))
      .filter((n) => !!n)
      .map((n) => ({ id: n!.id, name: n!.name, allocated: alloc().has(n!.id) }));
  });
  const focus = signal<{ id: number; seq: number } | undefined>(undefined);
  const chosen = signal<number | null>(null);
  const show = (id: number) => {
    chosen.set(id);
    focus.set({ id, seq: (focus()?.seq ?? 0) + 1 });
    hover(id);
  };
  /** Goes to the match `by` places on, round from the last to the first. */
  const step = (by: 1 | -1) => {
    const list = results();
    if (!list.length) return;
    const i = list.findIndex((x) => x.id === chosen());
    show(list[i < 0 ? (by > 0 ? 0 : list.length - 1) : (i + by + list.length) % list.length]!.id);
  };
  // a passive chosen in the command palette, once the tree is placed
  onTarget("tree", (t) => show(t.node), () => !!model());

  // a click, as PassiveTreeView takes it; a class change or a mastery asks first
  const confirm = signal<{ op: string; args: object; ask: NonNullable<ClickAnswer["confirm"]> } | null>(null);
  const mastery = signal<(NodeChoices & { path?: number[] }) | null>(null);
  /** Runs a change of the tree; whether it was done (not asked about first, nor refused). */
  const run = async (op: string, args: unknown): Promise<boolean> => {
    build.busy.set(true);
    build.error.set("");
    try {
      const answer = await pob<ClickAnswer>(op, args);
      if (answer.confirm) {
        confirm.set({ op, args: args as object, ask: answer.confirm });
        return false;
      }
      if (answer.masteries) {
        const { id, path } = args as { id: number; path?: number[] };
        mastery.set({ id, name: model()?.byId.get(id)?.name ?? "", effects: answer.masteries, kind: answer.kind, path });
        return false;
      }
      if (answer.done === false && state()?.weaponSets) {
        build.error.set(tt("globalBlocked"));
        return false;
      }
      await pob("settle");
      await reload();
      return answer.done !== false;
    } catch (e) {
      build.error.set(String((e as Error).message ?? e));
      return false;
    } finally {
      build.busy.set(false);
    }
  };
  const fixed = (id: number) => {
    const n = model()?.byId.get(id);
    return !n || n.kind === "classStart" || n.kind === "ascStart";
  };
  const pick = (id: number) => {
    if (build.busy() || fixed(id)) return;
    const path = tracedTo(id);
    endTrace();
    void run("tree.click", { id, path });
  };
  const again = (choice: "connect" | "continue") => {
    const c = confirm();
    confirm.set(null);
    if (c) void run(c.op, { ...c.args, choice });
  };
  const menu = createNodeMenu({ pick, choose: (c) => mastery.set(c), centre: show, run });

  // the keys, while the page shows
  let view: TreeControls | undefined;
  let focusSearch = () => {};
  const bringKind = (which: (n: { id: number; kind: string; ascendancy?: string }) => boolean) => view?.bring((model()?.nodes ?? []).filter(which).map((n) => n.id));
  effect(() => {
    if (props.shown === false || !build.open()) return;
    const typing = keymap.bind({ "mod+f": () => focusSearch() });
    const keys = keymap.bind(
      {
        "/": () => focusSearch(),
        f: () => view?.fit(),
        h: () => bringKind((n) => n.kind === "classStart" && alloc().has(n.id)),
        a: () => bringKind((n) => !!n.ascendancy && ascendancies().includes(n.ascendancy)),
        p: () => power.setOn(!power.on()),
      },
      { when: "notEditing" },
    );
    return () => {
      typing();
      keys();
    };
  });

  // TreeTab's "Convert to …" buttons, by POB's own onClick: POB's confirmation (convert all) and its message after
  const convertAsk = signal<PobPopup | null>(null);
  const convertDone = signal<PobPopup | null>(null);
  const convert = async (args: { all?: boolean; button?: string }) => {
    build.busy.set(true);
    try {
      const answer = await pob<{ done?: boolean; confirm?: PobPopup; message?: PobPopup }>("tree.convert", args);
      if (answer.confirm) {
        convertAsk.set(answer.confirm);
        return;
      }
      await pob("settle");
      await reload();
      if (answer.message) convertDone.set(answer.message);
    } catch (e) {
      build.error.set(String((e as Error).message ?? e));
    } finally {
      build.busy.set(false);
    }
  };
  const lines = (text: string) => text.split("\n").map((l) => tr(plain(l)));

  return (
    <If when={build.open()} else={<Empty class="flex-1" title={t("noBuild")} />}>
      <View class="flex-1">
        {/* TreeTab's line for an older tree version, with its two convert buttons */}
        <If when={state()?.convert}>
          {(c) => (
            <View selectable class="flex-row flex-wrap items-center gap-2 border-b border-border px-4 py-1.5" role="alert" accessibilityLiveRegion="polite">
              <Icon name="triangle-alert" size="sm" tone="warning" />
              <Text variant="caption" tone="warning" class="flex-1">
                {tr(plain(c().text))}
              </Text>
              <Button size="sm" variant="default" label={tr(plain(c().allButton))} disabled={build.busy()} onPress={() => void convert({ all: true })} />
              <Button size="sm" variant="primary" label={tr(plain(c().button))} disabled={build.busy()} onPress={() => void convert({})} />
            </View>
          )}
        </If>
        {/* the tree's one bar, under the pages' tabs: nothing but the zoom stands on the tree itself */}
        <View class="min-h-10 flex-row flex-wrap items-center gap-x-3 gap-y-1 border-b border-border px-2 py-1">
          <SpecTools
            trees={state()?.trees ?? []}
            active={state()?.activeTree ?? 1}
            classes={state()?.classes}
            classId={state()?.classId ?? 0}
            ascendId={state()?.ascendId ?? 0}
            secondaryId={state()?.secondaryId ?? 0}
            tattoos={state()?.tattoos}
            power={power}
            run={run}
          />
          <If when={state()?.weaponSets}>
            {(w) => (
              <View class="flex-row items-center gap-2" accessibilityHint={tt("allocForHint")}>
                <Text variant="label" tone="muted">
                  {tt("allocFor")}
                </Text>
                <Segmented
                  label={tt("allocFor")}
                  value={String(w().mode)}
                  onChange={(k) => void allocFor(Number(k))}
                  items={[
                    { value: "0", label: tt("mainTree") },
                    ...w().colours.map((colour, i) => ({ value: String(i + 1), label: ["I", "II", "III"][i] ?? String(i + 1), dot: colour.replace(/^\^x/, "#") })),
                  ]}
                />
              </View>
            )}
          </If>
          <View class="flex-1" />
          <Bar label={tt("tools")}>
            <PowerTools power={power} />
            <PlanTools plan={plan} onPress={() => respec.setShown(false)} />
            <RespecTools respec={respec} onPress={() => plan.setShown(false)} />
            <Timeless onShow={show} />
          </Bar>
          <SearchBar query={query()} onQuery={search} results={results()} at={chosen()} onShow={show} onStep={step} focus={(to) => (focusSearch = to)} />
        </View>
        <PowerBar power={power} />
        <View class="flex-1 flex-row">
          <View class="relative min-w-0 flex-1">
            <If
              when={model()}
              else={
                <Empty class="flex-1" title={state.error() || geometry.error() ? tt("failed") : tt("loading")} description={String(state.error() ?? geometry.error() ?? "") || undefined} />
              }
            >
              <TreeView
                model={model()}
                alloc={alloc()}
                className={state()?.className ?? ""}
                classId={state()?.classId ?? 0}
                art={art()}
                shown={props.shown}
                jewels={state()?.jewels ?? []}
                ascShift={state()?.ascShift ?? undefined}
                view={state()?.view}
                ascendancies={ascendancies()}
                hoverPath={traced().length ? traced() : (current()?.path ?? [])}
                hoverDepends={current()?.alloc && !traced().length ? (current()?.depends ?? []) : []}
                matches={matches()}
                match={chosen() !== null && matches().has(chosen()!) ? chosen()! : undefined}
                power={power.embers()}
                best={power.best()}
                differences={power.differences()}
                hovered={hovered()}
                tip={current()?.lines}
                onHover={hover}
                onPick={pick}
                onShiftUp={endTrace}
                onMenu={(id, at) => void menu.show(id, model()?.byId.get(id)?.name ?? "", fixed(id), at)}
                controls={(to) => (view = to)}
                action={action()}
                focus={focus()}
                tint={tint()}
                lit={lit()}
                weaponSets={weaponSets()}
              />
            </If>
            <SearchResults query={query()} results={results()} at={chosen()} onShow={show} />
          </View>
          <PowerPanel power={power} onFocus={show} has={(id) => !!model()?.byId.has(id)} />
          <PlanPanel plan={plan} onFocus={show} has={(id) => !!model()?.byId.has(id)} />
          <RespecPanel respec={respec} onFocus={show} has={(id) => !!model()?.byId.has(id)} />
          <If when={overlay()?.panel}>{(panel) => panel()()}</If>

        </View>

        <menu.Dialogs />

        {/* POB's "Convert all to Version …" popup: its text and buttons */}
        <Modal
          open={!!convertAsk()}
          onOpenChange={(open) => {
            if (!open) convertAsk.set(null);
          }}
          title={tr(convertAsk()?.title ?? "")}
          footer={
            <Each of={convertAsk()?.buttons ?? []} key={(b) => b.id}>
              {(b) => (
                <Button
                  variant={b().id === "convert" ? "destructive" : "ghost"}
                  label={tr(b().label)}
                  onPress={() => {
                    convertAsk.set(null);
                    if (b().id !== "cancel") void convert({ all: true, button: b().id });
                  }}
                />
              )}
            </Each>
          }
        >
          <Each of={lines(convertAsk()?.text ?? "")}>{(line) => <Text>{line()}</Text>}</Each>
        </Modal>

        {/* POB's "Tree Converted" message */}
        <Modal
          open={!!convertDone()}
          onOpenChange={(open) => {
            if (!open) convertDone.set(null);
          }}
          title={tr(convertDone()?.title ?? "")}
          footer={<Button variant="primary" label={tr(convertDone()?.buttons[0]?.label ?? "Ok")} onPress={() => convertDone.set(null)} />}
        >
          <Each of={lines(convertDone()?.text ?? "")}>{(line) => <Text>{line()}</Text>}</Each>
        </Modal>

        <Modal
          open={!!confirm()}
          onOpenChange={(open) => {
            if (!open) confirm.set(null);
          }}
          title={tr(confirm()?.ask.title ?? "")}
          footer={
            <>
              <Button variant="ghost" label={tt("cancel")} onPress={() => confirm.set(null)} />
              <Button
                variant="default"
                label={tr(confirm()?.ask.connect ?? "")}
                onPress={() => again("connect")}
              />
              <Button
                variant="destructive"
                label={tr(confirm()?.ask.continue ?? "")}
                onPress={() => again("continue")}
              />
            </>
          }
        >
          <Each of={(confirm()?.ask.text ?? "").split("\n")}>{(line) => <Text>{tr(line())}</Text>}</Each>
        </Modal>

        <Modal
          open={!!mastery()}
          onOpenChange={(open) => {
            if (!open) mastery.set(null);
          }}
          title={`${tr(mastery()?.name ?? "")} · ${tt(mastery()?.kind === "attribute" ? "chooseAttribute" : mastery()?.kind === "variant" ? "chooseVariant" : "chooseMastery")}`}
        >
          <If when={mastery()?.effects.length} else={<Text tone="muted">{tt("noEffects")}</Text>}>
            <ModalScroll class="max-h-96">
              <View class="gap-0.5" role="list" accessibilityLabel={tt("chooseMastery")}>
                <Each of={mastery()?.effects ?? []} key={(e) => e.id}>
                  {(e) => (
                    <Row
                      label={e().label.split(" / ").map((s) => tr(s)).join(" / ")}
                      onPress={() => {
                        const m = mastery();
                        mastery.set(null);
                        if (m) void run("tree.mastery", { id: m.id, effect: e().id, kind: m.kind, path: m.path });
                      }}
                    >
                      <View class="flex-1 gap-0.5 py-1">
                        <Each of={e().label.split(" / ")}>{(s) => <Text>{tr(s())}</Text>}</Each>
                      </View>
                    </Row>
                  )}
                </Each>
              </View>
            </ModalScroll>
          </If>
        </Modal>
      </View>
    </If>
  );
}
