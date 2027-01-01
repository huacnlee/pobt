// POB's databases of items: every unique, and the templates of rare items, through POB's own search, filters and
// order (ItemDBControl) — ordered by a stat, POB calculates the build with each item. Wanted for a slot, only what the
// slot takes. An item is dragged onto a slot, equipped, added, or taken to the editor first.
import { effect, type InputRef, List, resource, signal, untracked, View } from "nsh";
import { Button, Empty, Input, ProgressBar, Segmented, Select, Text } from "../../../ui";
import { plain } from "../../ColoredText";
import { tr } from "../../i18n";
import { build } from "../../session";
import { type DbItem, type DbKind, type DbPage, type DbQuery, dbAdd, type ItemsData, readDb, readDbFilters } from "./data";
import { ItemRow } from "./ItemRow";
import { attempt, dbMenu, slotLabel } from "./moves";
import { Tool } from "./ornament";
import { s } from "./strings";

const PAGE = 100;
type Filter = "slot" | "type" | "league" | "requirement" | "obtainable";
const FILTERS: { key: Filter; label: () => string }[] = [
  { key: "slot", label: () => s("filterSlot") },
  { key: "type", label: () => s("filterType") },
  { key: "league", label: () => s("league") },
  { key: "requirement", label: () => s("filterReq") },
  { key: "obtainable", label: () => s("filterSource") },
];

export function Database(props: {
  data: ItemsData;
  /** The slot items are wanted for. */
  slot?: string;
  /** Shown: it reads only then. */
  open: boolean;
  dragging: boolean;
  searchRef?: (r: InputRef) => void;
  onAdded: (id: number) => void;
  onEdit: (it: DbItem) => void;
  onMarket?: (slot: string) => void;
}) {
  const kind = signal<DbKind>("UNIQUE");
  const typed = signal("");
  const search = signal("");
  const filters = signal<Partial<Record<Filter, number>>>({});
  const sort = signal("NAME");
  const filtering = signal(false);
  const chosen = signal<number | null>(null);
  const sorting = signal<number | null>(null);
  const page = signal<DbPage | null>(null);
  const error = signal("");
  let timer: ReturnType<typeof setTimeout> | undefined;

  const offered = resource(
    () => (props.open && build.open() ? kind() : null),
    (k) => readDbFilters(k),
  );
  const query = (): DbQuery => ({ kind: kind(), search: search(), ...filters(), sort: kind() === "UNIQUE" ? sort() : undefined, fits: props.slot });

  // only the latest question's answer is shown; the last list stays until then
  let asked = 0;
  const ask = async (from: number) => {
    const mine = ++asked;
    const q = untracked(query);
    error.set("");
    try {
      const got = await readDb(q, from, PAGE, (n) => mine === asked && sorting.set(n), () => mine !== asked);
      if (!got || mine !== asked) return;
      const before = from ? (untracked(page)?.rows ?? []) : [];
      page.set({ total: got.total, rows: [...before, ...got.rows] });
    } catch (e) {
      if (mine === asked) error.set(String((e as Error).message ?? e));
    } finally {
      if (mine === asked) sorting.set(null);
    }
  };
  effect(() => {
    if (!props.open || !build.open()) {
      asked++;
      return;
    }
    build.revision();
    query();
    untracked(() => void ask(0));
  });

  const wanted = () => props.data.slots.find((x) => x.name === props.slot);
  const compared = (it: DbItem) => wanted() ?? props.data.slots.find((x) => it.fits.includes(x.name));
  const equip = (it: DbItem) => void attempt(dbAdd(it.id, props.slot ? { slot: props.slot } : { equip: true })).then((id) => id && props.onAdded(id));
  const add = (it: DbItem) => void attempt(dbAdd(it.id)).then((id) => id && props.onAdded(id));
  const active = () => Object.values(filters()).filter((v) => (v ?? 1) > 1).length;
  const gain = (n: number) => `${n > 0 ? "+" : ""}${Math.abs(n) >= 100 ? Math.round(n).toLocaleString() : Number(n.toPrecision(3))}`;

  return (
    <View class="flex-1" testID="database">
      <View class="gap-2 border-b border-border px-3 py-2">
        <View class="flex-row items-center gap-2">
          <Segmented
            label={s("database")}
            value={kind()}
            onChange={(k) => {
              kind.set(k as DbKind);
              filters.set({});
              chosen.set(null);
            }}
            items={[
              { value: "UNIQUE", label: s("uniques") },
              { value: "RARE", label: s("rares") },
            ]}
          />
          <View class="flex-1" />
          <If when={wanted()}>
            {(slot) => <If when={props.onMarket}>{(go) => <Tool icon="shopping-cart" label={`${s("market")}: ${slotLabel(slot())}`} onPress={() => go()(slot().name)} />}</If>}
          </If>
          <Tool icon="filter" label={active() ? `${s("filters")} (${active()})` : s("filters")} selected={filtering() || active() > 0} onPress={() => filtering.set(!filtering())} testID="db-filters" />
        </View>
        <Input
          icon="search"
          value={typed()}
          placeholder={s("searchDb")}
          ref={(r) => props.searchRef?.(r)}
          testID="db-search"
          onChange={(v) => {
            typed.set(v);
            if (timer !== undefined) clearTimeout(timer);
            timer = setTimeout(() => search.set(v), 250);
          }}
        />
        <If when={kind() === "UNIQUE" ? offered()?.sort : undefined}>
          {(orders) => (
            <Select
              label={s("sortedBy")}
              searchable
              value={sort()}
              onChange={(v) => sort.set(v)}
              options={orders().map((o) => ({ value: o.mode, title: tr(plain(o.label)) }))}
            />
          )}
        </If>
        <If when={filtering()}>
          <View class="gap-1.5">
            <Each of={FILTERS.filter((f) => (offered()?.[f.key]?.length ?? 0) > 1)} key={(f) => f.key}>
              {(f) => (
                <View class="flex-row items-center gap-3">
                  <Text variant="caption" tone="muted" class="w-24">
                    {f().label()}
                  </Text>
                  <Select
                    class="flex-1"
                    label={f().label()}
                    searchable={(offered()?.[f().key]?.length ?? 0) > 12}
                    value={String(filters()[f().key] ?? 1)}
                    onChange={(v) => filters.set({ ...filters(), [f().key]: Number(v) })}
                    options={(offered()?.[f().key] ?? []).map((title, i) => ({ value: String(i + 1), title: tr(plain(title)) }))}
                  />
                </View>
              )}
            </Each>
          </View>
        </If>
        <If when={sorting() !== null}>
          <View class="gap-1">
            <Text variant="caption" tone="muted">
              {s("sorting", sorting() ?? 0)}
            </Text>
            <ProgressBar value={(sorting() ?? 0) / 100} />
          </View>
        </If>
      </View>
      <If when={error()}>
        <Text tone="destructive" class="px-4 py-2">
          {tr(error())}
        </Text>
      </If>
      <List
        each={page()?.rows ?? []}
        keyExtractor={(it) => String(it.id)}
        estimatedItemSize={52}
        class="flex-1"
        contentClass="px-2 py-1"
        empty={<Empty title={page() ? s("noMatch") : s("loading")} />}
        footer={
          <If when={(page()?.total ?? 0) > (page()?.rows.length ?? 0)}>
            <View class="items-center p-2">
              <Button label={`${s("showMore")} (${page()?.rows.length} / ${page()?.total})`} onPress={() => void ask(page()?.rows.length ?? 0)} />
            </View>
          </If>
        }
      >
        {(it) => (
          <View>
            <ItemRow
              item={it()}
              db
              slot={compared(it())?.name}
              against={compared(it())?.itemId || undefined}
              selected={chosen() === it().id}
              note={it().level ? `${tr("Level")} ${it().level}` : ""}
              still={props.dragging}
              drag={{ kind: "db", id: it().id, fits: it().fits }}
              onPress={() => chosen.set(chosen() === it().id ? null : it().id)}
              onOpen={() => equip(it())}
              onMenu={(at) => dbMenu(at, it(), props.data.slots, { edit: props.onEdit, added: props.onAdded })}
              end={
                <If when={it().gain !== undefined}>
                  <Text class={`font-mono text-xs ${(it().gain ?? 0) > 0 ? "text-positive" : (it().gain ?? 0) < 0 ? "text-negative" : "text-muted-foreground"}`}>{gain(it().gain ?? 0)}</Text>
                </If>
              }
            />
            <If when={chosen() === it().id}>
              <View class="flex-row items-center gap-2 pt-1 pr-2 pb-2 pl-17">
                <Button label={s("addEquip")} disabled={build.busy() || !it().fits.length} onPress={() => equip(it())} testID="db-equip" />
                <Button label={s("addOnly")} disabled={build.busy()} onPress={() => add(it())} testID="db-add" />
                <Button label={s("customize")} onPress={() => props.onEdit(it())} testID="db-edit" />
              </View>
            </If>
          </View>
        )}
      </List>
    </View>
  );
}
