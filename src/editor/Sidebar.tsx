// The build's sidebar as Path of Building fills it: the main skill controls and POB's own stat list (its labels,
// values and colours), translated. A stat POB breaks down shows how it is made in a card beside it while pointed at
// (its calculation and every item, passive and other source summed into it, as POB's sidebar shows it), pinned there
// by a press.
import { type JSX, Scroll, signal, View } from "nsh";
import { HoverCard, Separator, Text } from "../ui";
import { ColoredText, plain } from "./ColoredText";
import { t, tr } from "./i18n";
import { BreakdownCard } from "./pages/calcs/Breakdown";
import type { Part } from "./pages/calcs/data";
import { s as cs } from "./pages/calcs/strings";
import { PobControl } from "./PobControl";
import { build, pob, type SidebarData } from "./session";
import { buildOverlay } from "../pro/registry";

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
        classList={{ "bg-accent/60": hovered() && !pinned() }}
        // pinned, the line stays lit while its card is open (the title bar's open menus' gold)
        style={pinned() ? { backgroundColor: "rgba(216,189,133,0.18)" } : undefined}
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

export function Sidebar() {
  const s = () => build.sidebar();
  return (
    <View selectable class="w-75 border-r border-border bg-sidebar">
      <View class="gap-1.5 p-3">
        <Text variant="label" tone="muted">
          {tr("Main Skill")}
        </Text>
        <Each of={CONTROLS} key={(c) => c.key}>
          {(c) => {
            const ctl = () => s()?.[c().key] as SidebarData["mainSkill"];
            return (
              <View class="flex-row items-center gap-2">
                <If when={c().key === "mainSkillStageCount" || c().key === "mainSkillMineCount"}>
                  <If when={ctl()?.shown}>
                    <Text variant="caption" tone="muted" class="w-24">
                      {tr(c().label)}
                    </Text>
                  </If>
                </If>
                <PobControl control={ctl()} path={["controls", c().key]} label={tr(c().label)} class="flex-1" />
              </View>
            );
          }}
        </Each>
      </View>
      <Separator />
      <Scroll class="flex-1" scrollbar>
        <View class="py-2">
          <Each of={(s()?.lines ?? []).map((line, index) => ({ line, index }))}>
            {(row) => {
              const line = () => row().line;
              return !line().left && !line().right ? (
                <View class="h-2.5" />
              ) : line().center || !line().right ? (
                <ColoredText text={line().left ?? ""} class="px-3 text-center text-xs" />
              ) : (
                (() => {
                  const label = () => tr(line().left ?? "").replace(/[:：]\s*$/, "");
                  const content = (
                    <View class="min-h-5 flex-row items-baseline gap-2 px-3">
                      <ColoredText text={label()} raw class="flex-1 text-xs truncate" />
                      <ColoredText text={line().right ?? ""} raw class="font-mono text-xs" />
                      {/* the other build shown beside this one (src/pro/registry.ts): its value, or how far it is */}
                      <If when={buildOverlay()?.sidebarLine}>{(part) => part()(line(), row().index)}</If>
                    </View>
                  );
                  return line().detail ? (
                    <StatBreakdown index={row().index} label={plain(label())}>
                      {content}
                    </StatBreakdown>
                  ) : (
                    content
                  );
                })()
              );
            }}
          </Each>
          <If when={(s()?.warnings.length ?? 0) > 0}>
            <View class="m-3 gap-1 rounded-(--radius) border border-warning/40 bg-warning/10 p-2">
              <Text variant="label" tone="warning">
                {t("warnings")}
              </Text>
              <Each of={s()?.warnings ?? []}>
                {(w) => (
                  <Text variant="caption" tone="warning">
                    {tr(plain(w()))}
                  </Text>
                )}
              </Each>
            </View>
          </If>
        </View>
      </Scroll>
    </View>
  );
}
