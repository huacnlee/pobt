// The Calcs page of POBT's build editor: POB's own Calcs tab (Classes/CalcsTab.lua), read through
// ext/pobt-native/src/service/calcs.lua. Its skill controls on top; on the left a navigator of its sections by POB's
// groups (offence, resources, defence) that brings one into view; its sections in columns (offence first, defence
// last, as POB arranges them), the whole kept to a width that reads at a glance however wide the window. A cell's
// breakdown previews in a card beside the pointer while the pointer rests on it; pressed, it opens in a panel at the
// page's right (its calculation, then every source summed into it), until closed or another cell is pressed.
//
// Motion inventory:
// - Cell / row hover and focus: background wash (WASH, 120 ms), instant under reduced motion.
// - Section and subsection fold: the chevron turns 90° (180 ms ease-out); the rows appear without motion (dense data).
// - Breakdown card: the pointer rests 300 ms on a cell (POB is asked as it arrives, the card waits for the answer up
//   to 600 ms), then the card shows beside the pointer at its final size and only fades in (HoverCard, opacity 120 ms
//   ease-out), fading out as the pointer leaves. Pressing the cell opens its breakdown in the side panel (no motion: the
//   page makes room for it); its Close, Escape or the cell again closes it.
// - Navigator: a section chosen scrolls into view (animated, instant under reduced motion).
// - Breakdown content arriving: fades in (FADE, 240 ms).
// - A wide table too narrow for its columns: the fade on its right edge goes as the table reaches its end (FADE).
// - Values after a recalculation: replaced in place without motion (dense data, read side by side).
// - While POB recalculates: the page dims (FADE, 240 ms).
// - Drop-downs: their popups grow from the trigger (the ui layer's POPUP).
// All transitions carry `motion-reduce:` and stop under reduced motion.
import { computed, resource, Scroll, signal, View, type ViewRef } from "nsh";
import { FADE, Row, Text } from "../../ui";
import { page } from "../BuildEditor";
import { tr } from "../i18n";
import { build, pob } from "../session";
import { BreakdownCard } from "./calcs/Breakdown";
import { type CalcsData, detailCell, label, type Part, parseKey, type SectionData, statRows, type Target } from "./calcs/data";
import { headerOf, type RowEvents, Section } from "./calcs/Sections";
import { s } from "./calcs/strings";
import { Toolbar } from "./calcs/Toolbar";
import { onTarget } from "../goto";

/** About the width of one of POB's columns, with its gaps. */
const COLUMN = 340;
/** The most columns: past them the page keeps its width rather than spreading the sections out. */
const MOST_COLUMNS = 4;
/** The widest the sections go: four columns, and a damage table whose columns read across. */
const MAX_WIDTH = 1440;
const SELECT = 1; // POB's first section: the skill selection

type Placed = { section: SectionData; si: number };

const report = (e: unknown) => build.error.set(String((e as Error)?.message ?? e));

export function CalcsPage() {
  // The page stays mounted while another is shown: it reads POB only while it is the page shown.
  const area = signal(0);
  const visible = () => page() === "calcs";
  const bump = signal(0);
  const query = signal("");
  const showAll = signal(false);
  // the cell previewed (the pointer last came to it) and the cell pinned: one card shows the breakdown of either
  const hover = signal<string | undefined>(undefined);
  const pinned = signal<string | undefined>(undefined);
  const active = () => pinned() ?? hover();
  // a row chosen in the command palette: the search finds it, its breakdown opens beside the sections
  onTarget("calcs", (t) => {
    query.set(t.label);
    if (t.key) {
      hover.set(t.key);
      pinned.set(t.key);
    }
  });
  // the sections' views, for the navigator
  const views = new Map<number, ViewRef>();

  const data = resource(
    () => build.open() && visible() && `${build.revision()}:${bump()}`,
    () => pob<CalcsData>("calcs.read"),
  );
  const refresh = () => bump.update((n) => n + 1);

  /** POB's breakdown of the cell the card shows, again after each recalculation. */
  const breakdown = resource(
    () => (visible() && active() ? `${active()}#${build.revision()}#${bump()}` : undefined),
    async (src) => {
      const k = src.split("#")[0]!;
      return { key: k, parts: (await pob<{ parts: Part[] }>("calcs.breakdown", parseKey(k))).parts };
    },
  );

  const matches = (text: string | undefined) => {
    const q = query().trim().toLowerCase();
    if (!q) return true;
    const en = label(text).toLowerCase();
    return !!en && (en.includes(q) || tr(label(text)).toLowerCase().includes(q));
  };

  const events: RowEvents = {
    pinned: () => pinned(),
    press: (k) => {
      if (pinned() === k) pinned.set(undefined);
      else {
        hover.set(k);
        pinned.set(k);
      }
    },
    unpin: (k) => {
      if (pinned() === k) pinned.set(undefined);
    },
    peek: (k) => hover.set(k),
    ready: (k) => breakdown()?.key === k && !breakdown.loading(),
    detail: (k, isPinned) => (
      <BreakdownCard
        fill={isPinned}
        title={titleOf(k)}
        parts={breakdown()?.key === k ? breakdown()!.parts : []}
        loading={breakdown.loading() || breakdown()?.key !== k}
        pinned={isPinned}
        inset={false}
        game={!isPinned}
        closeLabel={s("close")}
        onUnpin={() => pinned.set(undefined)}
      />
    ),
    matches,
    collapse: (section, sub, collapsed) => {
      pob("calcs.collapse", { section, sub, collapsed }).then(refresh, report);
    },
  };

  const showMinion = (on: boolean) => {
    pob("calcs.showMinion", { on }).then(refresh, report);
  };

  /** The sections shown (the skill selection apart), wide ones on top, the others in columns. */
  const layout = computed(() => {
    const d = data();
    const placed: Placed[] = (d?.sections ?? [])
      .map((section, i) => ({ section, si: i + 1 }))
      .filter(({ section, si }) => si !== SELECT && (section.enabled || showAll()))
      .filter(({ section }) => !query().trim() || section.subsections.some((sub) => statRows(sub).some((r) => r.label && matches(r.label))));
    const n = Math.min(MOST_COLUMNS, Math.max(1, Math.floor(Math.min(area(), MAX_WIDTH) / COLUMN))); // area() is 0 until laid out: one column
    // CalcsTab:Draw: offence (group 1) in the first columns, defence (groups 2 and 3) in the last; as many columns
    // for each as make the tallest column shortest, so a build with little of one leaves no column half empty
    const narrow = placed.filter((p) => p.section.cols < 3);
    const fill = (defence: number) => {
      const offence = n - defence;
      const cols: Placed[][] = Array.from({ length: n }, () => []);
      const heights = new Array<number>(n).fill(0);
      for (const p of narrow) {
        const [from, to] = p.section.group === 1 || defence === 0 ? [0, offence] : [offence, n];
        let col = from;
        for (let c = from; c < to; c++) if (heights[c]! < heights[col]!) col = c;
        cols[col]!.push(p);
        heights[col]! += height(p.section);
      }
      return { cols, tallest: Math.max(...heights) };
    };
    let best = fill(n >= 2 ? 1 : 0);
    for (let defence = 2; defence < n; defence++) {
      const next = fill(defence);
      if (next.tallest < best.tallest) best = next;
    }
    return { wide: placed.filter((p) => p.section.cols >= 3), cols: best.cols, all: placed };
  });

  /** What the breakdown is of: the section and the row (with its damage type in a wide section). */
  const titleOf = (key: string | undefined) => {
    if (!key) return undefined;
    const t: Target = parseKey(key);
    const section = data()?.sections[t.section - 1];
    const sub = section?.subsections[t.sub - 1];
    const row = sub?.rows.find((r) => r.row === t.row);
    if (!section || !sub || !row) return undefined;
    const head = section.cols >= 3 ? headerOf(sub, t.col) : "";
    return {
      section: t.section === SELECT ? s("buffs") : tr(label(section.subsections[0]?.label)),
      row: [tr(label(row.label)), head && tr(label(head))].filter(Boolean).join(" · "),
    };
  };

  const select = () => data()?.sections[SELECT - 1];
  const selectHasRows = () => !!select()?.subsections.some((sub) => statRows(sub).some((r) => detailCell(r) || r.cells.length));

  return (
    <View class="flex-1">
      <Toolbar
        select={select()}
        showMinion={!!data()?.showMinion}
        onShowMinion={showMinion}
        query={query()}
        onQuery={(q) => query.set(q)}
        showAll={showAll()}
        onShowAll={(on) => showAll.set(on)}
      />
      <View class="flex-1 flex-row">
        <Navigator sections={layout().all} onPick={(si) => views.get(si)?.reveal({ vertical: "start" })} />
        <View class={`flex-1 ${FADE}`} classList={{ "opacity-60": build.busy() }} onLayout={(e) => area.set(e.bounds.size.width)}>
          {/* the whole width scrolls, so its scrollbar is at the page's edge; the sections keep their width */}
          <Scroll class="flex-1" contentClass="p-4">
            <View class="gap-3" style={{ maxWidth: MAX_WIDTH }}>
              <If when={data.error()}>
                <Text tone="destructive" variant="caption">
                  {`${s("failed")}: ${String((data.error() as Error)?.message ?? data.error())}`}
                </Text>
              </If>
              <If when={!data() && !data.error()}>
                <Text variant="caption" tone="muted">
                  {s("calculating")}
                </Text>
              </If>
              <If when={selectHasRows()}>
                <Section section={select()!} si={SELECT} events={events} narrow title={s("buffs")} />
              </If>
              <Each of={layout().wide} key="index">
                {(p) => <Section section={p().section} si={p().si} events={events} ref={(r) => views.set(p().si, r)} />}
              </Each>
              <View class="flex-row items-start gap-3">
                <Each of={layout().cols} key="index">
                  {(col) => (
                    <View class="flex-1 gap-3">
                      <Each of={col()} key="index">
                        {(p) => <Section section={p().section} si={p().si} events={events} ref={(r) => views.set(p().si, r)} />}
                      </Each>
                    </View>
                  )}
                </Each>
              </View>
              <If when={data() && query().trim() && !layout().wide.length && layout().cols.every((c) => !c.length)}>
                <Text variant="caption" tone="muted">
                  {s("noMatch")}
                </Text>
              </If>
            </View>
          </Scroll>
        </View>
        {/* the breakdown of the cell pressed, beside the sections */}
        <If when={pinned()}>
          {(k) => (
            <View class="w-[460px] shrink-0 border-l border-border bg-background px-4 pb-3" onKeyDown={(e) => e.key === "Escape" && pinned.set(undefined)}>
              {events.detail(k(), true)}
            </View>
          )}
        </If>
      </View>
    </View>
  );
}

/** The sections by POB's groups (offence, resources, defence), each name bringing its section into view. */
function Navigator(props: { sections: Placed[]; onPick: (si: number) => void }) {
  const groups = () =>
    ([1, 2, 3] as const)
      .map((g) => ({ g, list: props.sections.filter((p) => p.section.group === g) }))
      .filter((x) => x.list.length);
  const heading = (g: 1 | 2 | 3) => (g === 1 ? s("navOffence") : g === 2 ? s("navResources") : s("navDefence"));
  return (
    <Scroll class="w-48 shrink-0 border-r border-border" contentClass="gap-3 px-2 py-3">
      <Each of={groups()} key={(x) => String(x.g)}>
        {(x) => (
          <View class="gap-0.5">
            <Text variant="label" class="px-2 pb-1" tone={x().g === 1 ? "warning" : x().g === 3 ? "primary" : "muted"}>
              {heading(x().g)}
            </Text>
            <Each of={x().list} key={(p) => String(p.si)}>
              {(p) => (
                <Row label={tr(label(p().section.subsections[0]?.label))} onPress={() => props.onPick(p().si)}>
                  <Text class="flex-1 truncate px-2 text-[13px]" tone={p().section.enabled ? "default" : "muted"}>
                    {tr(label(p().section.subsections[0]?.label))}
                  </Text>
                </Row>
              )}
            </Each>
          </View>
        )}
      </Each>
    </Scroll>
  );
}

/** About how many rows a section takes, to balance the columns. */
function height(section: SectionData): number {
  if (!section.enabled) return 1;
  let h = 2;
  section.subsections.forEach((sub, i) => {
    if (i > 0) h += 1;
    if (i === 0 ? !sub.collapsed : !sub.collapsed && !section.subsections[0]?.collapsed) h += statRows(sub).length;
  });
  return h;
}
