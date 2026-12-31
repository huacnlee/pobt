// Beside the Overview's skills: what one hit of each damage type may do at most before it kills, and the passives that
// make the build (its keystones by name, the ascendancy's and the tree's notables), each with POB's card of it.
import { type JSX, Text, View } from "nsh";
import { Icon } from "../../../ui";
import { Diamond } from "../../../ui/ornament";
import { Piece } from "../../ClassArt";
import { plain } from "../../ColoredText";
import { t, tr } from "../../i18n";
import { PassiveHover } from "../../PassiveHover";
import { wordsOf } from "../../words";
import type { MaxHit, Overview, Passive } from "./data";
import { ELEMENT } from "./Hero";

const w = wordsOf({
  en: { hits: "Largest hit survived", passives: "Passives", ascendancy: "Ascendancy", notables: "Notables", immune: "Immune", weakest: "Weakest" },
  "zh-rCN": { hits: "可承受的最大击中", passives: "天赋", ascendancy: "升华", notables: "核心天赋", immune: "免疫", weakest: "最薄弱" },
  "zh-rTW": { hits: "可承受的最大擊中", passives: "天賦", ascendancy: "昇華", notables: "核心天賦", immune: "免疫", weakest: "最薄弱" },
  "ko-KR": { hits: "버틸 수 있는 최대 타격", passives: "패시브", ascendancy: "전직", notables: "주요 패시브", immune: "면역", weakest: "가장 약함" },
});

export const hitsTitle = () => w("hits");
export const passivesTitle = () => w("passives");

/** One row a damage type: its number, and its length against the largest; the smallest is said to be so. */
export function MaxHits(props: { list: MaxHit[] }) {
  const sizes = () => props.list.filter((h) => !h.immune).map((h) => h.n ?? 0);
  const most = () => Math.max(1, ...sizes());
  const least = () => (sizes().length > 1 ? Math.min(...sizes()) : -1);
  return (
    <View class="gap-1.5 px-3 py-2">
      <Each of={props.list} key={(h) => h.type}>
        {(h) => {
          const weak = () => !h().immune && h().n === least();
          return (
            <View class="min-h-6 flex-row items-center gap-3">
              <View class="w-20 shrink-0 flex-row items-center gap-2">
                <View class={`size-[7px] shrink-0 rotate-45 ${ELEMENT[h().type]!.bar}`} />
                <Text class="min-w-0 flex-1 truncate text-xs text-foreground">{tr(h().type)}</Text>
              </View>
              <Text class="w-16 shrink-0 text-right text-xs font-semibold tabular-nums text-foreground">{h().immune ? w("immune") : plain(h().value ?? "")}</Text>
              <View class="h-1.5 max-w-[420px] min-w-0 flex-1 bg-muted">
                <View class={`h-full ${ELEMENT[h().type]!.bar}`} style={{ width: `${h().immune ? 100 : Math.max(1, ((h().n ?? 0) / most()) * 100)}%` }} />
              </View>
              <View class="w-14 shrink-0">
                <If when={weak()}>
                  <Text class="truncate text-[11px] text-warning">{w("weakest")}</Text>
                </If>
              </View>
            </View>
          );
        }}
      </Each>
    </View>
  );
}

/** A passive's icon in its ring; a diamond where there is no picture. */
function Face(props: { of: Passive; size: number }) {
  return (
    <View class="shrink-0 items-center justify-center overflow-hidden rounded-full border border-trim bg-background" style={{ width: props.size + 2, height: props.size + 2 }}>
      <If when={props.of.art} else={<Diamond size={Math.round(props.size / 3)} lit />}>
        {(art) => <Piece art={art()} size={props.size} class="rounded-full" />}
      </If>
    </View>
  );
}

function Group(props: { title: string; count: number; children: JSX.Element }) {
  return (
    <If when={props.count}>
      <View class="gap-1.5">
        <Text class="text-xs text-muted-foreground">{`${props.title} · ${props.count}`}</Text>
        {props.children}
      </View>
    </If>
  );
}

function Named(props: { list: Passive[]; size: number }) {
  return (
    <View class="flex-row flex-wrap gap-x-3 gap-y-1.5">
      <Each of={props.list} key={(n) => n.id}>
        {(n) => (
          <PassiveHover id={n().id} name={n().name} class="min-w-40 flex-1 flex-row items-center gap-2">
            <Face of={n()} size={props.size} />
            <Text class="min-w-0 flex-1 text-sm text-foreground">{tr(n().name)}</Text>
          </PassiveHover>
        )}
      </Each>
    </View>
  );
}

export function Passives(props: { o: Overview }) {
  const notables = () => props.o.notables ?? [];
  const ascendancy = () => props.o.ascendancy ?? [];
  return (
    <If
      when={props.o.keystones.length + notables().length + ascendancy().length}
      else={
        <View class="flex-row items-center gap-2 p-3">
          <Icon name="info" size="sm" tone="muted" />
          <Text class="text-xs text-muted-foreground">{t("ovNone")}</Text>
        </View>
      }
    >
      <View class="gap-3 px-3 py-2">
        <Group title={t("ovKeystones")} count={props.o.keystones.length}>
          <Named list={props.o.keystones} size={34} />
        </Group>
        <Group title={w("ascendancy")} count={ascendancy().length}>
          <Named list={ascendancy()} size={28} />
        </Group>
        <Group title={w("notables")} count={notables().length}>
          <View class="flex-row flex-wrap gap-1.5">
            <Each of={notables()} key={(n) => n.id}>
              {(n) => (
                <PassiveHover id={n().id} name={n().name}>
                  <View accessibilityLabel={tr(n().name)}>
                    <Face of={n()} size={28} />
                  </View>
                </PassiveHover>
              )}
            </Each>
          </View>
        </Group>
      </View>
    </If>
  );
}
