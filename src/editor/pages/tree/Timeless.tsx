// The timeless jewel tool of the Tree page: Path of Building's own (its "Find a Timeless Jewel" window, through
// service/timeless.lua). One jewel: a type, conqueror, socket and seed show what every node in the jewel's radius
// becomes and what the build gains, POB's tree and calculator with the jewel in place. Search: POB's weighted search
// across the seeds of a socket or all of them, a socket a request (progress, Stop), its results ranked, each with its
// trade link (official or Tencent site) and a press to place it in the tree. Path of Exile 1 only.
import { Clipboard, computed, resource, Scroll, signal, Text as Label, View } from "nsh";
import { Button as BaseButton } from "nsh/base";
import { Pob } from "pobt/native";
import { Badge, Button, Checkbox, Field, IconButton, Input, Modal, NumberField, Popover, ProgressBar, Row, Segmented, Select, Spinner, Text, toast, TooltipBubble, WASH } from "../../../ui";
import { ColoredText, plain } from "../../ColoredText";
import { t, tr } from "../../i18n";
import { type League, marketRealm, realmName } from "../../market-realm";
import { build, pob, reload, service } from "../../session";
import { Tool } from "./controls";
import {
  type Jewel,
  hostOf,
  leagues,
  type Options,
  options,
  parseRows,
  type Preview,
  type Result,
  type Row as SearchRow,
  type Site,
  type Socket,
  type Step,
  type Trade,
} from "./legion";

/** How many ranked results the list shows. */
const SHOWN = 200;

const message = (e: unknown) => String((e as Error).message ?? e);

/** Clockwise from the top. */
const angle = (s: { x: number; y: number }) => (Math.atan2(s.x, -s.y) + 2 * Math.PI) % (2 * Math.PI);

const MAP = 224;
const DOT = 22;

/** The jewel sockets where they are on the tree, lettered: a press chooses one. The build's allocated ones are ringed
 * in gold, the chosen one filled. */
function SocketMap(props: { sockets: Socket[]; letters: Map<number, string>; chosen: number; name: (id: number) => string; onPick: (id: number) => void }) {
  const at = computed(() => {
    const r = Math.max(1, ...props.sockets.map((s) => Math.max(Math.abs(s.x), Math.abs(s.y))));
    const k = (MAP - DOT) / 2 / r;
    return (s: Socket) => ({ left: MAP / 2 + s.x * k - DOT / 2, top: MAP / 2 + s.y * k - DOT / 2 });
  });
  return (
    <View style={{ width: MAP, height: MAP }} role="list" accessibilityLabel={t("tjPickSocket")}>
      {/* the tree's middle and its outer reach, for bearings */}
      <View class="absolute rounded-full border border-border/60" style={{ left: MAP / 2 - 30, top: MAP / 2 - 30, width: 60, height: 60 }} />
      <View class="absolute rounded-full border border-border/60" style={{ left: DOT / 2, top: DOT / 2, width: MAP - DOT, height: MAP - DOT }} />
      <Each of={props.sockets} key={(s) => s.id}>
        {(s) => (
          <View class="absolute" style={at()(s())}>
            <BaseButton
              onPress={() => props.onPick(s().id)}
              selected={props.chosen === s().id}
              accessibilityLabel={tr(props.name(s().id))}
              tooltip={<TooltipBubble text={tr(props.name(s().id))} />}
              class={`size-[22px] items-center justify-center rounded-full border ${s().allocated ? "border-primary" : "border-border"} bg-muted hover:bg-accent selected:bg-primary focus-visible:ring-2 focus-visible:ring-ring ${WASH}`}
            >
              <Label class={`text-[10px] font-semibold ${props.chosen === s().id ? "text-primary-foreground" : "text-foreground"}`}>{props.letters.get(s().id) ?? ""}</Label>
            </BaseButton>
          </View>
        )}
      </Each>
    </View>
  );
}

export function Timeless(props: { onShow: (id: number) => void }) {
  const open = signal(false);
  const tab = signal<"single" | "search">("single");

  // the jewel: type, conqueror, socket (-1 all, search only), devotion modifiers, seed
  const type = signal<number | null>(null);
  const conqueror = signal(2);
  const socket = signal(-1);
  const devotion1 = signal(1);
  const devotion2 = signal(1);
  const seed = signal<number | null>(null);

  const opts = resource(
    () => (open() ? (type() ?? 0) : undefined),
    async (t0) => {
      const o = await options(t0 || undefined);
      if (type() !== o.type) {
        // first opened: the build's last choices in POB's window
        type.set(o.type);
        conqueror.set(Math.max(1, o.saved.conqueror));
        socket.set(o.saved.socket);
        devotion1.set(o.saved.devotion1);
        devotion2.set(o.saved.devotion2);
        rows.set(parseRows(o.saved.searchList));
        fallback.set(parseRows(o.saved.searchListFallback));
        filter.set(o.saved.filter);
        distance.set(o.saved.distance);
        fallbackMode.set(String(o.saved.fallbackMode || 1));
        tradeType.set(String(o.saved.tradeType || 1));
        realm.set(String(o.saved.realm || 1));
      }
      return o;
    },
  );
  const o = (): Options | undefined => opts();
  const jewel = (): Jewel => ({ type: type() ?? 1, conqueror: conqueror(), socket: socket(), devotion1: devotion1(), devotion2: devotion2() });
  const chooseType = (v: string) => {
    if (Number(v) === type()) return;
    // another jewel: its conquerors, seeds and nodes are its own
    conqueror.set(2);
    seed.set(null);
    preview.set(null);
    rows.set([]);
    fallback.set([]);
    type.set(Number(v));
  };
  // the sockets lettered from the tree's centre outwards, clockwise from the top
  const letters = computed(() => {
    const list = [...(o()?.sockets ?? [])].sort((a, b) => {
      const ra = Math.round(Math.hypot(a.x, a.y) / 1000);
      const rb = Math.round(Math.hypot(b.x, b.y) / 1000);
      return ra - rb || angle(a) - angle(b);
    });
    return new Map(list.map((s, i) => [s.id, String.fromCharCode(65 + i)]));
  });
  const socketName = (id: number) => {
    const s = o()?.sockets.find((x) => x.id === id);
    return s ? `${letters().get(s.id)} · ${s.allocated ? "● " : ""}${tr(s.keystone)} · ${s.id}` : t("tjAllSockets");
  };
  const picking = signal(false);

  // ---- one jewel
  const preview = signal<Preview | null>(null);
  const previewing = signal(false);
  const placing = signal(false);
  const error = signal("");
  const show = async (j: Jewel) => {
    previewing.set(true);
    error.set("");
    try {
      preview.set(await pob<Preview>("timeless.preview", j));
    } catch (e) {
      preview.set(null);
      error.set(message(e));
    } finally {
      previewing.set(false);
    }
  };
  const place = async (j: Jewel) => {
    placing.set(true);
    error.set("");
    try {
      const done = await pob<{ socketed: boolean }>("timeless.place", j);
      await pob("settle");
      await reload();
      toast(done.socketed ? t("tjPlaced") : t("tjAddedOnly"));
    } catch (e) {
      error.set(message(e));
    } finally {
      placing.set(false);
    }
  };
  // a result of the search, as one jewel (its conqueror the first when the search took any)
  const pick = (r: Result) => {
    conqueror.set(Math.max(2, conqueror()));
    socket.set(r.socket);
    seed.set(r.seed);
    tab.set("single");
    void show({ ...jewel(), socket: r.socket, seed: r.seed });
  };

  // ---- search
  const rows = signal<SearchRow[]>([]);
  const fallback = signal<SearchRow[]>([]);
  const fallbackMode = signal("1");
  const generating = signal(false);
  const filter = signal(false);
  const distance = signal(0);
  const minTotal = signal<number | null>(null);
  const step = signal<Step | null>(null);
  const running = signal(false);
  const results = signal<{ count: number; list: Result[] } | null>(null);
  const chosen = signal<number | null>(null);
  let stopped = false;

  const modName = (id: string) => o()?.mods.find((m) => m.id === id)?.name ?? id;
  const setRow = (id: string, change: Partial<SearchRow>) => rows.update((list) => list.map((r) => (r.id === id ? { ...r, ...change } : r)));
  const addRow = (id: string) => {
    if (!rows().some((r) => r.id === id)) rows.update((list) => [...list, { id, w1: 1, w2: 0, min: 0 }]);
  };
  const generate = async () => {
    generating.set(true);
    error.set("");
    try {
      const g = await pob<{ text: string }>("timeless.generate", { ...jewel(), mode: Number(fallbackMode()) });
      fallback.set(parseRows(g.text));
    } catch (e) {
      error.set(message(e));
    } finally {
      generating.set(false);
    }
  };
  const search = async () => {
    running.set(true);
    stopped = false;
    error.set("");
    results.set(null);
    chosen.set(null);
    trade.set(null);
    try {
      const start = await pob<{ job: number; total: number }>("timeless.searchStart", {
        ...jewel(),
        rows: rows(),
        fallback: fallback(),
        filter: filter(),
        distance: distance(),
        minTotal: minTotal() ?? undefined,
      });
      step.set({ job: start.job, done: 0, total: start.total, finished: false, count: 0, seconds: 0 });
      // a socket a request: the editor and POB's other requests go on between them
      for (;;) {
        if (stopped) {
          await pob("timeless.cancel");
          return;
        }
        const s = await pob<Step>("timeless.searchStep", { job: start.job });
        step.set(s);
        if (s.finished) break;
      }
      const r = await pob<{ count: number; results: Result[] }>("timeless.results", { job: start.job, limit: SHOWN });
      results.set({ count: r.count, list: r.results });
    } catch (e) {
      if (!stopped) error.set(message(e));
    } finally {
      running.set(false);
    }
  };

  // ---- trade
  // the site of the search: the market's (market-realm.ts)
  const site = () => marketRealm("poe1").id as Site;
  const realm = signal("1");
  const tradeType = signal("1");
  const more = signal(false);
  // the league chosen on each site: a result's buy buttons use the site's own
  const leagueBy = signal<Record<Site, string>>({ pc: "", tencent: "", garena: "", kakao: "" });
  const league = () => leagueBy()[site()];
  const setLeague = (v: string, on: Site = site()) => leagueBy.update((x) => ({ ...x, [on]: v }));
  const trade = signal<Trade | null>(null);
  const linking = signal(false);
  const leagueList = resource(
    () => (open() ? site() : undefined),
    async (s) => {
      const list = await leagues(s).catch((): League[] => []);
      if (!list.some((l) => l.id === leagueBy()[s])) setLeague(list[0]?.id ?? leagueBy()[s], s);
      return list;
    },
  );
  /** POB's trade link: from the chosen result (its batch, or the next after the last link), or one jewel's seed. */
  const link = async (next: boolean, single?: Jewel, on: Site = site()): Promise<string | null> => {
    linking.set(true);
    error.set("");
    try {
      let lg = leagueBy()[on];
      if (!lg) {
        // a site not chosen yet: its first league
        lg = (await leagues(on).catch((): League[] => []))[0]?.id ?? "";
        if (!lg) throw new Error(t("tjLeague"));
        setLeague(lg, on);
      }
      const args = { site: on, host: hostOf(on), realm: Number(realm()), league: lg, tradeType: Number(tradeType()), more: more() };
      if (single) return (await pob<Trade>("timeless.trade", { ...args, ...single })).url;
      const job = step()?.job;
      const start = next && trade() ? trade()!.finish + 1 : (chosen() ?? 1);
      const done = await pob<Trade>("timeless.trade", { ...args, job, start });
      trade.set(done);
      return done.url;
    } catch (e) {
      error.set(message(e));
      return null;
    } finally {
      linking.set(false);
    }
  };
  const openLink = async (next: boolean, single?: Jewel) => {
    const url = await link(next, single);
    if (url) Pob.openUrl(url);
  };
  const copyLink = async (single?: Jewel) => {
    const url = await link(false, single);
    if (!url) return;
    await Clipboard.writeText(url);
    toast(t("tjCopied"));
  };

  const tradeBar = (single?: () => Jewel) => (
    <View class="flex-row flex-wrap items-end gap-2">
      <If when={site() === "pc"}>
        <View class="w-24">
          <Field label={t("tjRealm")}>
            <Select label={t("tjRealm")} value={realm()} onChange={(v) => realm.set(v)} options={(o()?.realms ?? []).map((r, i) => ({ value: String(i + 1), title: r }))} />
          </Field>
        </View>
      </If>
      <View class="w-44">
        <Field label={t("tjLeague")}>
          <If when={leagueList()?.length} else={<Input value={league()} onChange={(v) => setLeague(v)} placeholder={t("tjLeague")} accessibilityLabel={t("tjLeague")} />}>
            <Select label={t("tjLeague")} value={league()} onChange={(v) => setLeague(v)} options={(leagueList() ?? []).map((l) => ({ value: l.id, title: l.text }))} />
          </If>
        </Field>
      </View>
      <View class="w-52">
        <Field label={t("tjListing")}>
          <Select label={t("tjListing")} value={tradeType()} onChange={(v) => tradeType.set(v)} options={(o()?.tradeTypes ?? []).map((x, i) => ({ value: String(i + 1), title: tr(x) }))} />
        </Field>
      </View>
      <If when={!single}>
        <View class="h-7 flex-row items-center">
          <Checkbox label={t("tjMore")} checked={more()} onChange={(v) => more.set(v)} />
        </View>
      </If>
      <View class="flex-1" />
      <IconButton icon="copy" label={t("tjCopy")} disabled={!league().trim() || linking()} onPress={() => void copyLink(single?.())} />
      <If when={!single && trade()}>
        <Button label={t("tjNext")} trailingIcon="chevron-right" disabled={!league().trim() || (trade()?.finish ?? 0) >= (results()?.count ?? 0)} busy={linking()} onPress={() => void openLink(true)} />
      </If>
      <Button variant="primary" icon="external-link" label={t("tjOpen")} disabled={!league().trim()} busy={linking()} onPress={() => void openLink(false, single?.())} />
    </View>
  );

  const singleJewel = (): Jewel | null => {
    const sd = seed();
    return sd !== null && socket() !== -1 ? { ...jewel(), seed: sd } : null;
  };

  return (
    <If when={service.game() !== "poe2"}>
      <Tool icon="gem" label={t("tjTitle")} hint={t("tjHint")} disabled={!build.open()} selected={open()} onPress={() => open.set(true)} />
      <Modal open={open()} onOpenChange={(v) => open.set(v)} title={t("tjTitle")} description={t("tjHint")} class="w-[960px]">
        <If when={o()} else={<View class="h-40 items-center justify-center">{opts.error() ? <Text tone="destructive">{message(opts.error())}</Text> : <Spinner />}</View>}>
          {/* the jewel */}
          <View class="flex-row flex-wrap items-end gap-2">
            <View class="w-44">
              <Field label={t("tjType")}>
                <Select label={t("tjType")} value={String(type() ?? 1)} onChange={chooseType} options={(o()?.types ?? []).map((x) => ({ value: String(x.id), title: tr(x.label) }))} />
              </Field>
            </View>
            <View class="w-56">
              <Field label={t("tjConqueror")}>
                <Select
                  label={t("tjConqueror")}
                  value={String(conqueror())}
                  onChange={(v) => conqueror.set(Number(v))}
                  options={(o()?.conquerors ?? []).filter((c) => tab() === "search" || c.id > 1).map((x) => ({ value: String(x.id), title: tr(x.label) }))}
                />
              </Field>
            </View>
            <View class="w-56">
              <Field label={t("tjSocket")}>
                <Select
                  label={t("tjSocket")}
                  value={String(socket())}
                  onChange={(v) => socket.set(Number(v))}
                  searchable
                  options={[
                    ...(tab() === "search" ? [{ value: "-1", title: t("tjAllSockets") }] : []),
                    ...(o()?.sockets ?? []).map((x) => ({ value: String(x.id), title: socketName(x.id) })),
                  ]}
                />
              </Field>
            </View>
            <Popover
              open={picking()}
              onOpenChange={(v) => picking.set(v)}
              trigger={<IconButton icon="map" label={t("tjPickSocket")} onPress={() => picking.set(true)} />}
              class="p-2"
            >
              <SocketMap
                sockets={o()?.sockets ?? []}
                letters={letters()}
                chosen={socket()}
                name={socketName}
                onPick={(id) => (socket.set(id), picking.set(false))}
              />
            </Popover>
            <If when={socket() !== -1}>
              <IconButton icon="chevron-right" label={t("tjShowSocket")} onPress={() => (open.set(false), props.onShow(socket()))} />
            </If>
            <If when={o()?.devotion}>
              <View class="w-48">
                <Field label={t("tjDevotion")}>
                  <Select label={t("tjDevotion")} value={String(devotion1())} onChange={(v) => devotion1.set(Number(v))} options={(o()?.devotions ?? []).map((x, i) => ({ value: String(i + 1), title: tr(x.label) }))} />
                </Field>
              </View>
              <View class="w-48">
                <Field label={t("tjDevotion")}>
                  <Select label={t("tjDevotion")} value={String(devotion2())} onChange={(v) => devotion2.set(Number(v))} options={(o()?.devotions ?? []).map((x, i) => ({ value: String(i + 1), title: tr(x.label) }))} />
                </Field>
              </View>
            </If>
          </View>
          <Segmented
            label={t("tjTitle")}
            value={tab()}
            onChange={(v) => {
              // one jewel has a conqueror and a socket of its own; "any" and "all" are the search's
              if (v === "single" && conqueror() === 1) conqueror.set(2);
              tab.set(v as "single" | "search");
            }}
            items={[
              { value: "single", label: t("tjSingle") },
              { value: "search", label: t("tjSearch") },
            ]}
          />
          <If when={error()}>
            <Text tone="destructive">{tr(error())}</Text>
          </If>

          {/* one jewel: what each node in its radius becomes, and what it gives the build */}
          <If when={tab() === "single"}>
            <View class="flex-row items-end gap-2">
              <View class="w-40">
                <NumberField label={t("tjSeed")} value={seed()} onChange={(v) => seed.set(v)} min={o()?.seed.min} max={o()?.seed.max} step={o()?.seed.step} placeholder={`${o()?.seed.min}–${o()?.seed.max}`} />
              </View>
              <Button icon="arrow-right" label={t("tjShow")} disabled={!singleJewel() || socket() === -1} busy={previewing()} onPress={() => void show(singleJewel()!)} />
              <View class="flex-1" />
              <Button variant="primary" icon="plus" label={t("tjPlace")} disabled={!singleJewel()} busy={placing()} onPress={() => void place(singleJewel()!)} />
            </View>
            <If when={preview()}>
              {(p) => (
                <View class="h-[380px] flex-row gap-3">
                  <View class="flex-1 rounded-(--radius) border border-border bg-background">
                    <Scroll class="flex-1" contentClass="gap-2 p-3" scrollbar>
                      <Text variant="heading">{t("tjCounts")}</Text>
                      <Each of={p().counts.slice(0, 30)} key={(c) => c.line}>
                        {(c) => (
                          <View class="flex-row items-center gap-2">
                            <Text class="flex-1 text-sm">{tr(plain(c().line))}</Text>
                            <Text variant="mono" tone={c().allocated ? "primary" : "muted"} class="text-xs">{`${c().allocated} / ${c().count}`}</Text>
                          </View>
                        )}
                      </Each>
                      <Text variant="heading" class="pt-2">
                        {t("tjNodes")}
                      </Text>
                      <Each of={p().nodes.filter((n) => n.kind !== "small")} key={(n) => n.id}>
                        {(n) => (
                          <Row label={tr(n().name)} onPress={() => (open.set(false), props.onShow(n().id))}>
                            <View class="flex-1 gap-0.5 py-1">
                              <View class="flex-row items-center gap-2">
                                <Text tone={n().allocated ? "primary" : "default"} class="text-sm">
                                  {tr(n().name)}
                                </Text>
                                <If when={n().becomes}>
                                  <Text tone="muted" class="text-sm">{`→ ${tr(n().becomes)}`}</Text>
                                </If>
                                <If when={!n().changed}>
                                  <Badge label={t("tjUnchanged")} />
                                </If>
                              </View>
                              <Each of={n().lines}>
                                {(l) => (
                                  <Text tone="muted" class="text-xs">
                                    {tr(plain(l()).trim())}
                                  </Text>
                                )}
                              </Each>
                            </View>
                          </Row>
                        )}
                      </Each>
                    </Scroll>
                  </View>
                  <View class="w-[340px] rounded-(--radius) border border-border bg-background">
                    <Scroll class="flex-1" contentClass="gap-1 p-3" scrollbar>
                      <Text variant="heading">{t("tjGives")}</Text>
                      <If when={!p().socket.allocated}>
                        <Text tone="warning" class="text-xs">
                          {t("tjSocketNotAllocated")}
                        </Text>
                      </If>
                      <Each of={p().changes.flatMap((l) => l.split("\n"))}>{(l) => <ColoredText text={l()} class="text-sm" />}</Each>
                    </Scroll>
                  </View>
                </View>
              )}
            </If>
            <If when={singleJewel()}>{tradeBar(() => singleJewel()!)}</If>
          </If>

          {/* POB's search */}
          <If when={tab() === "search"}>
            <View class="h-[420px] flex-row gap-3">
              <View class="w-[400px] gap-2">
                <Select
                  label={t("tjAddNode")}
                  placeholder={t("tjAddNode")}
                  value={null}
                  searchable
                  onChange={addRow}
                  options={(o()?.mods ?? []).map((m) => ({ value: m.id, title: `${tr(m.name)}${m.lines.length && !m.total ? ` — ${m.lines.map((l) => tr(l)).join(" / ")}` : ""}` }))}
                />
                <View class="flex-1 rounded-(--radius) border border-border bg-background">
                  <Scroll class="flex-1" contentClass="gap-1 p-2" scrollbar>
                    <If when={rows().length} else={<Text tone="muted" class="p-2 text-sm">{t("tjNoNodes")}</Text>}>
                      <Each of={rows()} key={(r) => r.id}>
                        {(r) => (
                          <View class="gap-1 border-b border-border pb-1.5">
                            <View class="flex-row items-center gap-1">
                              <Text class="flex-1 truncate text-sm">{tr(modName(r().id))}</Text>
                              <IconButton size="sm" icon="x" label={t("tjRemove")} onPress={() => rows.update((l) => l.filter((x) => x.id !== r().id))} />
                            </View>
                            <View class="flex-row items-center gap-1">
                              <NumberField class="w-20" label={t("tjWeight1")} value={r().w1} onChange={(v) => setRow(r().id, { w1: v ?? 0 })} min={0} max={10} step={0.1} />
                              <If when={o()?.mods.find((m) => m.id === r().id)?.two}>
                                <NumberField class="w-20" label={t("tjWeight2")} value={r().w2} onChange={(v) => setRow(r().id, { w2: v ?? 0 })} min={0} max={10} step={0.1} />
                              </If>
                              <If when={r().min !== "required"}>
                                <NumberField class="w-20" label={t("tjMin")} value={typeof r().min === "number" ? (r().min as number) : 0} onChange={(v) => setRow(r().id, { min: v ?? 0 })} min={0} max={500} step={1} />
                              </If>
                              <Checkbox label={t("tjRequired")} checked={r().min === "required"} onChange={(v) => setRow(r().id, { min: v ? "required" : 0 })} />
                            </View>
                          </View>
                        )}
                      </Each>
                    </If>
                  </Scroll>
                </View>
                <View class="flex-row items-end gap-2">
                  <View class="flex-1">
                    <Field label={t("tjFallback")} hint={fallback().length ? `${fallback().length} ${t("tjFallbackCount")}` : t("tjFallbackHint")}>
                      <Select label={t("tjFallback")} value={fallbackMode()} onChange={(v) => fallbackMode.set(v)} options={(o()?.fallbackModes ?? []).map((x, i) => ({ value: String(i + 1), title: tr(x) }))} />
                    </Field>
                  </View>
                  <View class="pb-5 flex-row gap-1">
                    <Button label={t("tjGenerate")} busy={generating()} disabled={running()} onPress={() => void generate()} />
                    <If when={fallback().length}>
                      <IconButton icon="trash" label={t("tjClear")} onPress={() => fallback.set([])} />
                    </If>
                  </View>
                </View>
                <View class="flex-row items-center gap-3">
                  <Checkbox label={t("tjFilter")} checked={filter()} onChange={(v) => filter.set(v)} />
                  <If when={filter()}>
                    <NumberField class="w-20" label={t("tjDistance")} value={distance()} onChange={(v) => distance.set(v ?? 0)} min={0} max={10} step={1} />
                  </If>
                  <NumberField class="w-24" label={t("tjMinTotal")} placeholder={t("tjMinTotal")} value={minTotal()} onChange={(v) => minTotal.set(v)} min={0} />
                </View>
              </View>

              <View class="flex-1 gap-2">
                <View class="flex-row items-center gap-2">
                  <If
                    when={running()}
                    else={<Button variant="primary" icon="search" label={t("tjStart")} disabled={!rows().length && !fallback().length} onPress={() => void search()} />}
                  >
                    <Button icon="x" label={t("tjStop")} onPress={() => (stopped = true)} />
                  </If>
                  <If when={running() ? step() : null}>
                    {(s) => (
                      <View class="flex-1 gap-1">
                        <ProgressBar value={s().total ? s().done / s().total : null} accessibilityLabel={t("tjSearching")} />
                        <Text tone="muted" class="text-xs">{`${t("tjSearching")} ${s().done}/${s().total}${s().socket ? ` · ${tr(s().socket)}` : ""}`}</Text>
                      </View>
                    )}
                  </If>
                  <If when={running() ? null : results()}>
                    {(r) => (
                      <Text tone="muted" class="text-sm">
                        {r().count ? `${r().count} ${t("tjResults")}${r().count > SHOWN ? ` · ${t("tjShowing")} ${SHOWN}` : ""}` : t("tjNoResults")}
                      </Text>
                    )}
                  </If>
                </View>
                <View class="flex-1 rounded-(--radius) border border-border bg-background">
                  <Scroll class="flex-1" contentClass="gap-0.5 p-1.5" scrollbar>
                    <Each of={results()?.list ?? []} key={(r) => `${r.index}`}>
                      {(r) => (
                        <Row choose selected={chosen() === r().index} onPress={() => (chosen.set(r().index), trade.set(null))} label={`${r().seed} ${tr(r().socketLabel)}`}>
                          <View class="flex-1 gap-0.5 py-1">
                            <View class="flex-row items-center gap-2">
                              <Text variant="mono" class="w-12 text-right text-xs" tone="muted">{`${r().index}`}</Text>
                              <Text variant="mono" class="w-16 text-sm">{`${r().seed}`}</Text>
                              <Text class="flex-1 truncate text-sm">{socketName(r().socket)}</Text>
                              <Text variant="mono" tone="primary" class="text-sm">{`${Math.round(r().total * 100) / 100}`}</Text>
                            </View>
                            <Each of={r().nodes}>
                              {(n) => (
                                <Text tone="muted" class="pl-14 text-xs">
                                  {`${tr(n().name)}: ${n().targets.map((x) => tr(x)).join(", ")}`}
                                </Text>
                              )}
                            </Each>
                          </View>
                          <If when={chosen() === r().index}>
                            <View class="flex-row gap-1">
                              <IconButton size="sm" icon="arrow-right" label={t("tjPreview")} onPress={() => pick(r())} />
                              <IconButton size="sm" icon="chevron-right" label={t("tjShowSocket")} onPress={() => (open.set(false), props.onShow(r().socket))} />
                              <Button
                                size="sm"
                                icon="external-link"
                                label={t("marketBuy")}
                                tooltip={t("marketOn").replace("{realm}", realmName(marketRealm("poe1")))}
                                busy={linking()}
                                onPress={() => void openLink(false, { ...jewel(), socket: r().socket, seed: r().seed })}
                              />
                            </View>
                          </If>
                        </Row>
                      )}
                    </Each>
                  </Scroll>
                </View>
                <If when={results()?.count}>
                  <View class="gap-1">
                    <If when={trade()}>
                      <Text tone="muted" class="text-xs">{`${t("tjRows")} ${trade()?.start}–${trade()?.finish}`}</Text>
                    </If>
                    {tradeBar()}
                  </View>
                </If>
              </View>
            </View>
          </If>
        </If>
      </Modal>
    </If>
  );
}
