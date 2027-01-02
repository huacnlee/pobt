// Choosing a gem for a socket of the shown group: every gem Path of Building's selector offers there (its own list and
// options), searched by name or tag, filtered by attribute, tag and whether it fits, and each worked out in the socket
// by POB (skills.tryGems) as its selector does for its list: what it changes, as an amount and a percent.
//
// Motion inventory:
// - The dialog fades in (Finder); a row's edge and wash follow the highlight (WASH, 120 ms).
// - The changes arrive a few at a time: rows take their place without motion (dense data).
// - A gem: POB's gem tooltip beside the pointer (HoverCard, opacity 120).
import { computed, effect, signal, untracked, View } from "nsh";
import type { CommandRef } from "nsh/base";
import { Button, Checkbox, later, Segmented, Select, Text } from "../../../ui";
import { Finder } from "../../../ui/finder";
import { SectionTitle } from "../../../ui/motif";
import { language, t, tr } from "../../i18n";
import { pob } from "../../session";
import { arr, type Attr, fill, type GemChoice, gemChoices, s, tagsOf, tipOf, type Tried } from "./data";
import { GemSocket } from "./SupportLine";
import { PobHover } from "./Tip";

/** The socket a gem is chosen for: gem `gem` of the group (1-based), or (without) the empty one after its gems. */
export type Socket = { group: number; gem?: number; want: Kind; current?: string };
type Kind = "all" | "skill" | "support";
type Sort = "change" | "name" | "level";

/** Gems worked out in one request: POB answers each within a frame or two. */
const CHUNK = 6;
const ATTRS: { attr: Attr; name: string }[] = [
  { attr: "str", name: "Strength" },
  { attr: "dex", name: "Dexterity" },
  { attr: "int", name: "Intelligence" },
];

export function GemPicker(props: { socket: Socket | null; onPick: (id: string) => void; onClose: () => void }) {
  const list = signal<GemChoice[] | null>(null);
  const tried = signal<Map<string, Tried>>(new Map());
  const progress = signal<{ done: number; total: number } | null>(null);
  const valueName = signal("");
  const failed = signal("");
  const query = signal("");
  const kind = signal<Kind>("support");
  const attr = signal<Attr | null>(null);
  const tag = signal("");
  const fits = signal(true);
  const sort = signal<Sort>("change");
  let command: CommandRef | undefined;

  let runs = 0;
  const load = async (at: Socket) => {
    const id = ++runs;
    list.set(null);
    tried.set(new Map());
    progress.set(null);
    failed.set("");
    query.set("");
    attr.set(null);
    tag.set("");
    kind.set(at.want);
    try {
      const gems = arr(await gemChoices(at.group, false, at.gem));
      if (id !== runs) return;
      list.set(gems);
      // those POB's own selector works out: the supports that fit the group's skill
      const ids = gems.filter((g) => g.canSupport).map((g) => g.id);
      for (let i = 0; i < ids.length; i += CHUNK) {
        progress.set({ done: i, total: ids.length });
        const r = await pob<{ label: string; results: Tried[] }>("skills.tryGems", { group: at.group, gem: at.gem, ids: ids.slice(i, i + CHUNK) });
        if (id !== runs) return;
        valueName.set(r.label);
        tried.set(new Map([...tried(), ...arr(r.results).map((x) => [x.id, x] as const)]));
      }
    } catch (e) {
      if (id === runs) failed.set(String((e as Error).message ?? e));
    } finally {
      if (id === runs) progress.set(null);
    }
  };
  effect(() => {
    const at = props.socket;
    if (at) later(() => load(at));
    else runs++;
  });

  const byId = computed(() => new Map((list() ?? []).map((g) => [g.id, g] as const)));
  /** Whether a gem can go to work in the socket: a support that fits the group's skill, or any skill. */
  const useful = (g: GemChoice) => !g.support || g.canSupport;
  const ofKind = (g: GemChoice) => kind() === "all" || (kind() === "support") === g.support;
  const tags = computed(() => {
    language();
    const names = new Set((list() ?? []).filter(ofKind).flatMap((g) => tagsOf(g.tags)));
    return [{ value: "*", title: s("tagAny") }, ...[...names].map((x) => ({ value: x, title: tr(x) })).sort((a, b) => a.title.localeCompare(b.title))];
  });
  const rows = computed(() => {
    language();
    const q = query().trim().toLowerCase();
    const got = tried();
    const by = sort();
    return (list() ?? [])
      .filter(
        (g) =>
          ofKind(g) &&
          (!fits() || useful(g)) &&
          (!attr() || g.attr === attr()) &&
          (!tag() || tagsOf(g.tags).includes(tag())) &&
          (!q || [g.name, tr(g.name), g.tags, ...tagsOf(g.tags).map((x) => tr(x))].some((x) => x.toLowerCase().includes(q))),
      )
      .map((g) => ({ g, title: tr(g.name), delta: got.get(g.id)?.delta }))
      .sort(
        (a, b) =>
          Number(b.g.canSupport) - Number(a.g.canSupport) ||
          (by === "change" ? (b.delta ?? -Infinity) - (a.delta ?? -Infinity) || 0 : by === "level" ? a.g.level - b.g.level : 0) ||
          a.title.localeCompare(b.title),
      );
  });
  const items = () => rows().map((r) => ({ id: r.g.id, label: r.title, checked: r.g.id === props.socket?.current }));
  /** A filter pressed leaves the keyboard in the search field. */
  const then = (f: () => void) => {
    f();
    command?.focus();
  };

  return (
    <Finder
      ref={(r) => (command = r)}
      open={props.socket !== null}
      onOpenChange={(open) => open || props.onClose()}
      label={kind() === "skill" ? s("pickSkill") : s("pickSupport")}
      placeholder={s("pickSearch")}
      query={query()}
      onQuery={(q) => query.set(q)}
      items={items()}
      loading={list() === null && !failed()}
      empty={failed() || s("pickNone")}
      onSelect={(id) => props.onPick(id)}
      renderItem={(id) => <Choice gem={byId().get(id)} tried={tried().get(id)} waiting={!!progress()} socket={props.socket} />}
      header={
        <View class="gap-2 px-4 pt-3 pb-2.5">
          <SectionTitle title={kind() === "skill" ? s("pickSkill") : s("pickSupport")} />
          <View class="flex-row flex-wrap items-center gap-x-3 gap-y-2">
            <Segmented<Kind>
              label={s("allGems")}
              items={[
                { value: "support", label: s("pickSupports") },
                { value: "skill", label: s("pickSkills") },
                { value: "all", label: s("pickAll") },
              ]}
              value={kind()}
              onChange={(v) => then(() => kind.set(v as Kind))}
            />
            <View class="flex-row items-center gap-1">
              <Each of={ATTRS}>
                {(a) => (
                  <Button
                    size="sm"
                    variant="ghost"
                    selected={attr() === a().attr}
                    label={tr(a().name)}
                    onPress={() => then(() => attr.set(untracked(attr) === a().attr ? null : a().attr))}
                  />
                )}
              </Each>
            </View>
            <Select class="w-36" searchable options={tags()} value={tag() || "*"} label={s("tagAny")} onChange={(v) => then(() => tag.set(v === "*" ? "" : v))} />
            <Checkbox label={s("pickFits")} checked={fits()} onChange={(on) => then(() => fits.set(on))} />
            <View class="flex-1" />
            <Segmented<Sort>
              label={s("sortBy")}
              items={[
                { value: "change", label: s("sortChange") },
                { value: "name", label: s("sortName") },
                { value: "level", label: s("sortLevel") },
              ]}
              value={sort()}
              onChange={(v) => then(() => sort.set(v as Sort))}
            />
          </View>
        </View>
      }
      footer={
        <View class="h-9 flex-row items-center gap-3 border-t border-border px-4">
          <Text variant="caption" tone="muted" class="flex-1 truncate">
            {s("pickKeys")}
          </Text>
          <If when={progress()}>
            {(p) => (
              <Text variant="caption" tone="muted">
                {`${t("gemOptProgress")} ${fill(t("gemOptProgressOf"), p())}`}
              </Text>
            )}
          </If>
          <Text variant="caption" tone="muted">
            {tr(valueName())}
          </Text>
        </View>
      }
    />
  );
}

/** A gem offered: its socket, its name and tags, the level it asks for, what it changes. */
function Choice(props: { gem?: GemChoice; tried?: Tried; waiting: boolean; socket: Socket | null }) {
  const g = () => props.gem;
  const tone = () => ((props.tried?.delta ?? 0) > 0.5 ? "positive" : (props.tried?.delta ?? 0) < -0.5 ? "negative" : "muted");
  return (
    <If when={g()}>
      <PobHover
        class="min-h-10 flex-1 flex-row items-center gap-3"
        center
        id={() => `choice|${props.socket?.group}|${props.socket?.gem ?? "new"}|${g()?.id}`}
        load={() => tipOf({ what: "choice", group: props.socket?.group ?? 0, gem: props.socket?.gem, id: g()?.id })}
      >
        <GemSocket name={g()?.name} art={g()?.art} attr={g()?.attr} size={34} />
        <View class="min-w-0 flex-1">
          <Text class="truncate">{tr(g()?.name ?? "")}</Text>
          <Text variant="caption" tone="muted" class="truncate">
            {tagsOf(g()?.tags)
              .map((x) => tr(x))
              .join(" · ")}
          </Text>
        </View>
        <Text variant="caption" tone="muted" class="w-16 text-right">
          {fill(s("needs"), { n: g()?.level ?? 1 })}
        </Text>
        <View class="w-32 items-end">
          <If when={props.tried} else={<Text variant="mono" tone="muted">{g()?.canSupport && props.waiting ? "…" : ""}</Text>}>
            {(r) => (
              <If when={Math.abs(r().delta) >= 0.5} else={<Text variant="caption" tone="muted">{s("noEffect")}</Text>}>
                <Text variant="mono" class="text-sm" tone={tone()}>
                  {r().deltaText}
                </Text>
                <Text variant="mono" tone={tone()}>
                  {r().pct}
                </Text>
              </If>
            )}
          </If>
        </View>
      </PobHover>
    </If>
  );
}
