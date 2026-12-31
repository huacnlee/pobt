// The build's sidebar: the main skill's controls and Path of Building's own stat list (its labels, values and
// breakdowns), translated, in groups that fold (sidebar/lines.ts), the folded kept
// (sidebar/prefs.ts). After a change, how far each stat went shows
// beside it for a while. A stat POB breaks down shows how it is made in a card beside it while pointed at (its
// calculation and every item, passive and other source summed into it), pinned there by a press.
import { cleanup, computed, effect, type JSX, Scroll, signal, untracked, View } from "nsh";
import { Button as BaseButton } from "nsh/base";
import { HoverCard, Icon, Text } from "../ui";
import { WASH } from "../ui/motion";
import { Diamond, PartTitle } from "../ui/ornament";
import { ColoredText, plain } from "./ColoredText";
import { t, tr } from "./i18n";
import { BreakdownCard } from "./pages/calcs/Breakdown";
import type { Part } from "./pages/calcs/data";
import { s as cs } from "./pages/calcs/strings";
import { PobControl } from "./PobControl";
import { build, openBuilds, pob, type SidebarData } from "./session";
import { type Delta, deltaOf, type GroupId, GROUPS, readLines, type StatRow } from "./sidebar/lines";
import { prefs, toggleFolded } from "./sidebar/prefs";
import { buildOverlay } from "../pro/registry";
import { wordsOf } from "./words";

const w = wordsOf({
  en: {
    offence: "Offence", full: "Full DPS", skill: "Skill", defence: "Defence", resist: "Resistances", resources: "Pools and recovery", attributes: "Attributes", other: "Other",
    minion: "Minion",
  },
  "zh-rCN": {
    offence: "进攻", full: "全局 DPS", skill: "技能", defence: "防御", resist: "抗性", resources: "资源与恢复", attributes: "属性", other: "其他",
    minion: "召唤生物",
  },
  "zh-rTW": {
    offence: "進攻", full: "全域 DPS", skill: "技能", defence: "防禦", resist: "抗性", resources: "資源與恢復", attributes: "屬性", other: "其他",
    minion: "召喚物",
  },
  "ko-KR": {
    offence: "공격", full: "전체 DPS", skill: "스킬", defence: "방어", resist: "저항", resources: "자원과 회복", attributes: "능력치", other: "기타",
    minion: "소환수",
  },
});

/** The breakdowns read, by stat line and build revision (a recalculation makes them stale). */
const breakdowns = new Map<string, Part[]>();
let breakdownsRevision = -1;

/** A stat line POB breaks down (`index`, 0-based): its breakdown beside it while pointed at, pinned by a press. */
function StatBreakdown(props: { index: number; label: string; children: JSX.Element }) {
  const parts = signal<Part[] | null>(null);
  const pinned = signal(false);
  const hovered = signal(false);
  const key = () => `${props.index}`;
  const prepare = () => {
    if (breakdownsRevision !== build.revision()) {
      breakdowns.clear();
      breakdownsRevision = build.revision();
    }
    const k = key();
    const hit = breakdowns.get(k);
    parts.set(hit ?? null);
    if (hit) return;
    const revision = build.revision();
    pob<{ parts: Part[] }>("calcs.stat", { index: props.index + 1 })
      .then((r) => {
        if (revision !== build.revision()) return;
        breakdowns.set(k, r.parts);
        if (key() === k) parts.set(r.parts);
      })
      .catch(() => parts.set([]));
  };
  return (
    <HoverCard
      onPrepare={prepare}
      ready={() => parts() !== null}
      cardClass="w-[440px]"
      variant="game"
      pinned={pinned()}
      onUnpin={() => pinned.set(false)}
      onHover={(on) => hovered.set(on)}
      content={() => (
        <BreakdownCard
          title={{ row: props.label }}
          parts={parts() ?? []}
          loading={parts() === null}
          pinned={pinned()}
          onUnpin={() => pinned.set(false)}
          inset={false}
          game
          hint={cs("hintStat")}
        />
      )}
    >
      <View
        role="button"
        accessibilityLabel={props.label}
        accessibilityState={{ selected: pinned() }}
        class="rounded-sm"
        // pinned, the line stays lit while its card is open
        classList={{ "bg-accent/60": hovered() && !pinned(), "bg-primary/15": pinned() }}
        onPress={() => {
          prepare();
          pinned.set(!pinned());
        }}
      >
        {props.children}
      </View>
    </HoverCard>
  );
}

const CONTROLS: { key: keyof SidebarData; label: string }[] = [
  { key: "mainSocketGroup", label: "Main Skill" },
  { key: "mainSkill", label: "Active Skill" },
  { key: "mainSkillPart", label: "Skill Part" },
  { key: "mainSkillStageCount", label: "Stages" },
  { key: "mainSkillMineCount", label: "Active Mines" },
  { key: "mainSkillMinion", label: "Minion" },
  { key: "mainSkillMinionSkill", label: "Minion Skill" },
];

const labelOf = (row: StatRow) => plain(tr(row.line.left ?? "")).replace(/[:：]\s*$/, "").trim();

/** How long a difference shows before it fades. */
const SHOWN_MS = 7000;
const FADE_MS = 900;

/** The differences the last change made, by stat, and whether they are fading out. */
function useDeltas(rows: () => StatRow[]) {
  const deltas = signal<Map<string, Delta>>(new Map());
  const fading = signal(false);
  let before: { build: number | null; values: Map<string, number | undefined> } | null = null;
  let timers: ReturnType<typeof setTimeout>[] = [];
  const stop = () => {
    timers.forEach(clearTimeout);
    timers = [];
  };
  effect(() => {
    const now = rows();
    untracked(() => {
      const id = openBuilds().active;
      const last = before;
      before = { build: id, values: new Map(now.map((r) => [r.key, r.value])) };
      // another build: it is not a change of this one
      if (!last || last.build !== id) {
        stop();
        deltas.set(new Map());
        return;
      }
      const next = new Map<string, Delta>();
      for (const r of now) {
        const d = deltaOf(r, last.values.get(r.key));
        if (d) next.set(r.key, d);
      }
      // read again with nothing changed (a save): what shows goes on showing
      if (!next.size) return;
      stop();
      fading.set(false);
      deltas.set(next);
      timers = [setTimeout(() => fading.set(true), SHOWN_MS), setTimeout(() => deltas.set(new Map()), SHOWN_MS + FADE_MS)];
    });
  });
  cleanup(stop);
  return { of: (key: string) => deltas().get(key), fading: () => fading() };
}

type Deltas = ReturnType<typeof useDeltas>;

/** How far a stat went: signed and coloured for better or worse, never by colour alone. */
function Difference(props: { of: Delta | undefined; fading: boolean }) {
  return (
    <If when={props.of}>
      {(d) => (
        <Text
          class={`shrink-0 text-[11px] font-medium tabular-nums transition-opacity duration-900 ease-out motion-reduce:transition-none ${d().good ? "text-positive" : "text-negative"}`}
          classList={{ "opacity-0": props.fading, "opacity-100": !props.fading }}
        >
          {d().text}
        </Text>
      )}
    </If>
  );
}

/** A stat with its breakdown on hover when POB has one. */
function WithBreakdown(props: { row: StatRow; children: JSX.Element }) {
  // whether POB breaks a stat down does not change while it is there
  return props.row.line.detail ? (
    <StatBreakdown index={props.row.index} label={labelOf(props.row)}>
      {props.children}
    </StatBreakdown>
  ) : (
    props.children
  );
}

/** A stat's line: a small mark in POB's colour for it, its name, how far it went, its value. */
function StatLine(props: { row: StatRow; deltas: Deltas }) {
  return (
    <WithBreakdown row={props.row}>
      <View class="px-3 py-0.5">
        <View class="min-h-5 flex-row items-center gap-2">
          <View class="size-[7px] shrink-0 rotate-45" style={{ backgroundColor: props.row.cue ?? "#55555a" }} />
          <Text class="min-w-0 flex-1 truncate text-xs">{labelOf(props.row)}</Text>
          <Difference of={props.deltas.of(props.row.key)} fading={props.deltas.fading()} />
          <ColoredText text={props.row.line.right ?? ""} raw class="shrink-0 text-xs font-medium tabular-nums" />
          {/* the other build shown beside this one (src/pro/registry.ts): its value, or how far it is */}
          <If when={buildOverlay()?.sidebarLine}>{(part) => part()(props.row.line, props.row.index)}</If>
        </View>
        <Each of={props.row.notes}>{(n) => <ColoredText text={n()} class="pl-3.5 text-[11px]" />}</Each>
      </View>
    </WithBreakdown>
  );
}

/** A group's title, pressed to fold it; folded, a mark says something in it changed. */
function GroupHead(props: { id: GroupId; folded: boolean; changed: boolean }) {
  return (
    <BaseButton onPress={() => toggleFolded(props.id)} accessibilityLabel={w(props.id)} accessibilityState={{ expanded: !props.folded }} class={`min-w-0 flex-1 select-none px-3 py-1.5 ${WASH} hover:bg-accent/40 focus-visible:bg-accent`}>
      <PartTitle title={w(props.id)} quiet>
        <If when={props.folded && props.changed}>
          <Diamond size={6} jewel />
        </If>
        <Icon name={props.folded ? "chevron-down" : "chevron-up"} size="xs" tone="muted" />
      </PartTitle>
    </BaseButton>
  );
}

export function Sidebar() {
  const s = () => build.sidebar();
  const read = computed(() => readLines(s()?.lines ?? []));
  const rows = () => read().rows;
  const byKey = computed(() => new Map(rows().map((r) => [r.key, r])));
  const deltas = useDeltas(rows);
  /** The groups with stats, in POB's order. */
  const groups = computed(() => GROUPS.map((id) => ({ id, keys: rows().filter((r) => r.group === id).map((r) => r.key) })).filter((g) => g.keys.length));
  /** Whether a control of the main skill's says something: one POB shows, and a list only with something to choose (POB
   * lists the group's one skill again under the group). */
  const worth = (key: keyof SidebarData) => {
    const c = s()?.[key] as SidebarData["mainSkill"];
    return key === "mainSocketGroup" || (!!c?.shown && (c.kind !== "list" || (c.items?.length ?? 0) > 1));
  };
  return (
    <View selectable class="w-75 border-r border-border bg-sidebar">
      <View class="gap-1.5 border-b border-border p-3">
        <Each of={CONTROLS} key={(c) => c.key}>
          {(c) => {
            const ctl = () => s()?.[c().key] as SidebarData["mainSkill"];
            return (
              <If when={worth(c().key)}>
              <View class="flex-row items-center gap-1.5">
                <If when={c().key === "mainSkillStageCount" || c().key === "mainSkillMineCount"}>
                  <If when={ctl()?.shown}>
                    <Text variant="caption" tone="muted" class="w-24">
                      {tr(c().label)}
                    </Text>
                  </If>
                </If>
                <PobControl control={ctl()} path={["controls", c().key]} label={tr(c().label)} class="min-w-0 flex-1" />
              </View>
              </If>
            );
          }}
        </Each>
      </View>
      <Scroll class="flex-1" scrollbar>
        <View class="py-2">
          <Each of={read().messages}>{(m) => <ColoredText text={m()} class="px-3 pt-0.5 pb-1.5 text-xs" />}</Each>
          <If when={(s()?.warnings.length ?? 0) > 0}>
            <View class="mx-3 mb-2 gap-1 rounded border border-warning/40 px-2.5 py-1.5">
              <Text variant="label" tone="warning">
                {t("warnings")}
              </Text>
              <Each of={s()?.warnings ?? []}>{(x) => <Text variant="caption">{tr(plain(x()))}</Text>}</Each>
            </View>
          </If>
          <Each of={groups()} key={(g) => g.id}>
            {(g) => {
              const folded = () => prefs().folded.includes(g().id);
              return (
                <View class="pb-1">
                  <View class="flex-row">
                    <GroupHead id={g().id} folded={folded()} changed={g().keys.some((k) => !!deltas.of(k))} />
                  </View>
                  <If when={!folded()}>
                    <Each of={g().keys} key={(k) => k}>
                      {(k) => <If when={byKey().get(k())}>{(row) => <StatLine row={row()} deltas={deltas} />}</If>}
                    </Each>
                  </If>
                </View>
              );
            }}
          </Each>
        </View>
      </Scroll>
    </View>
  );
}
