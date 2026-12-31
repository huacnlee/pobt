// The Atlas tree tool (Tools → Atlas tree): Path of Exile's Atlas passive tree, as poeplanner's atlas planner has it.
// One tree, allocated on the tree and kept while POBT runs; imported from and exported to the official sites' links
// (pathofexile.com, Tencent's, Taiwan's, Kakao's), which the other planners read and write too; its nodes in the
// language in use, by the official sites' own words (trs/<lang>/atlas).
import { Clipboard, computed, openUrl, Scroll, signal, Text, View } from "nsh";
import { Badge, Button, confirm, Empty, ErrorState, Field, IconButton, Input, Modal, ProgressBar, Row, Select, Separator, TextArea, toast } from "../ui";
import { Vignette } from "../ui/game/Vignette";
import { language, trAtlas } from "../editor/i18n";
import { t } from "./i18n";
import { AtlasCanvas } from "./AtlasCanvas";
import { decode, encode, linkOf, type Site, SITES, siteFor } from "./core/code";
import { summarize } from "./core/summary";
import { allocatable, connected, freedBy, pathTo, search, type Tree } from "./core/tree";
import { atlas, choices as chosen, failed, loadAtlas, nodes } from "./store";
import { choose, league, leagues, loadingPopular, ninjaPage, popular, popularError, startPopular } from "./ninja";
import { unreachable } from "../market/data/ninja";
import type { NinjaTree } from "./core/ninja";

export function AtlasView() {
  void loadAtlas();
  return (
    <If
      when={atlas()}
      else={
        <View class="flex-1 items-center justify-center bg-background">
          <If when={failed()} else={<ProgressBar value={null} class="w-48" />}>
            {(e) => <ErrorState message={e()} onRetry={() => (failed.set(null), void loadAtlas())} />}
          </If>
        </View>
      }
    >
      {(tree) => <Planner tree={tree()} />}
    </If>
  );
}


function Planner(props: { tree: Tree }) {
  const hovered = signal<number | null>(null);
  const query = signal("");
  const focus = signal<{ id: number; seq: number } | undefined>(undefined);
  let found = -1;
  const importing = signal(false);
  const exporting = signal(false);

  const alloc = computed(() => new Set(nodes()));
  const matches = computed(() => search(props.tree, query(), trAtlas));
  const path = computed(() => {
    const h = hovered();
    return h === null ? [] : pathTo(props.tree, alloc(), h);
  });
  const freed = computed(() => {
    const h = hovered();
    return h === null ? [] : freedBy(props.tree, alloc(), h);
  });
  const used = () => alloc().size;
  const total = props.tree.raw.points;

  const pick = (id: number) => {
    const have = alloc();
    if (have.has(id)) {
      const gone = new Set(freedBy(props.tree, have, id));
      nodes.set(nodes().filter((n) => !gone.has(n)));
      chosen.set(Object.fromEntries(Object.entries(chosen()).filter(([node]) => !gone.has(Number(node)))));
    } else {
      const way = pathTo(props.tree, have, id);
      if (way.length) nodes.set([...nodes(), ...way]);
    }
  };

  /** Brings the next search match into view (Enter in the search). */
  const next = () => {
    const list = [...matches()];
    if (!list.length) return;
    found = (found + 1) % list.length;
    focus.set({ id: list[found]!, seq: (focus()?.seq ?? 0) + 1 });
  };

  const reset = async () => {
    if (!nodes().length) return;
    if (await confirm({ title: t("atlas.resetTitle"), action: t("atlas.resetAction"), destructive: true })) {
      nodes.set([]);
      chosen.set({});
    }
  };

  /** The poe.ninja tree chosen, and the nodes it set: it is the one shown until a click or an import changes them. */
  const picked = signal<{ rank: number; nodes: number[] } | null>(null);
  const shown = () => {
    const p = picked();
    return p && p.nodes === nodes() ? p.rank : null;
  };
  const showPopular = (p: NinjaTree) => {
    const list = [...connected(props.tree, p.nodes)];
    nodes.set(list);
    chosen.set({});
    picked.set({ rank: p.rank, nodes: list });
    toast(t("atlas.popularLoaded", { rank: p.rank }), "info");
  };

  return (
    <View class="flex-1 flex-row bg-background">
      <PopularList tree={props.tree} shown={shown()} onShow={showPopular} />
      <View class="flex-1">
      <View selectable class="h-12 flex-row items-center gap-3 border-b border-border bg-card px-3">
        <Text role="header" class="shrink truncate text-lg text-primary">
          {t("atlas.tool")}
        </Text>
        <View class="flex-row items-center gap-1.5" accessibilityLabel={`${t("atlas.pointsLabel")} ${t("atlas.points", { used: used(), total })}`}>
          <Text class="text-xs text-muted-foreground">{t("atlas.pointsLabel")}</Text>
          <Text class={`font-mono text-sm tabular-nums ${used() > total ? "text-warning" : "text-foreground"}`}>{t("atlas.points", { used: used(), total })}</Text>
          <If when={used() > total}>
            <Badge tone="warning" label={t("atlas.over", { count: used() - total })} />
          </If>
        </View>
        <View class="flex-1" />
        <If when={query().trim()}>
          <Text class="text-xs tabular-nums text-muted-foreground">{t("atlas.found", { count: matches().size })}</Text>
        </If>
        <Input
          value={query()}
          onChange={(v) => {
            query.set(v);
            found = -1;
          }}
          onSubmit={next}
          icon="search"
          placeholder={t("atlas.search")}
          accessibilityLabel={t("atlas.search")}
          class="w-56"
          testID="atlas-search"
        />
        <Separator vertical class="h-6" />
        <Button label={t("atlas.import")} icon="download" size="sm" onPress={() => importing.set(true)} testID="atlas-import" />
        <Button label={t("atlas.export")} icon="upload" size="sm" disabled={!nodes().length} onPress={() => exporting.set(true)} testID="atlas-export" />
        <IconButton icon="rotate-ccw" label={t("atlas.reset")} disabled={!nodes().length} onPress={() => void reset()} testID="atlas-reset" />
      </View>
      <View class="flex-1 flex-row">
        <AtlasCanvas
          tree={props.tree}
          alloc={alloc()}
          choices={chosen()}
          path={path()}
          freed={freed()}
          matches={matches()}
          hovered={hovered()}
          onHover={(id) => hovered.set(id)}
          onPick={pick}
          focus={focus()}
        />
        <Summary tree={props.tree} onFocus={(id) => focus.set({ id, seq: (focus()?.seq ?? 0) + 1 })} />
      </View>
      <View selectable class="border-t border-border bg-card px-4 py-1.5">
        <Text class="text-xs text-muted-foreground">{`${t("atlas.source", { source: props.tree.raw.source })} ${t("common.notAffiliated")}`}</Text>
      </View>
      <ImportModal tree={props.tree} open={importing()} onClose={() => importing.set(false)} />
      <If when={exporting()}>
        <ExportModal onClose={() => exporting.set(false)} />
      </If>
      </View>
    </View>
  );
}

/** poe.ninja's popular trees of a league: each its rank, how many accounts have it and its keystones; choosing one
 * shows it on the tree. */
function PopularList(props: { tree: Tree; shown: number | null; onShow: (p: NinjaTree) => void }) {
  void startPopular();
  const keystones = (p: NinjaTree) =>
    p.nodes
      .map((id) => props.tree.byId.get(id))
      .filter((n) => n?.kind === "keystone")
      .map((n) => trAtlas(n!.name))
      .join(" · ");
  return (
    <View selectable class="w-72 border-r border-border bg-sidebar">
      <View class="h-12 flex-row items-center gap-1 border-b border-border px-3">
        <Text class="flex-1 truncate text-sm text-primary">{t("atlas.popular")}</Text>
        <IconButton icon="refresh-cw" label={t("atlas.refresh")} disabled={loadingPopular() || !league()} onPress={() => void choose(league()!, true)} />
        <IconButton icon="external-link" label={t("atlas.openNinja")} disabled={!league()} onPress={() => openUrl(ninjaPage(league()!))} />
      </View>
      <View class="gap-2 border-b border-border p-2">
        <Select
          label={t("atlas.league")}
          value={league()}
          options={leagues().map((l) => ({ value: l.url, title: l.name }))}
          onChange={(v) => void choose(v)}
        />
        <Text class="text-xs text-muted-foreground">{t("atlas.popularHint")}</Text>
      </View>
      <If
        when={popular().length}
        else={
          <View class="flex-1 items-center justify-center p-4">
            <If when={popularError()} else={<ProgressBar value={null} class="w-32" />}>
              {(e) => (
                <ErrorState
                  message={unreachable(e()) ? t("error.network") : `${t("atlas.popularFailed")}: ${e()}`}
                  detail={unreachable(e()) ? e() : undefined}
                  onRetry={() => (league() ? void choose(league()!, true) : void startPopular())}
                />
              )}
            </If>
          </View>
        }
      >
        <Scroll class="flex-1" contentClass="gap-0.5 p-2" scrollbar>
          <Each of={popular()}>
            {(p) => (
              <Row selected={props.shown === p().rank} choose onPress={() => props.onShow(p())} class="flex-row items-center gap-2 px-2" label={`${t("atlas.rank", { rank: p().rank })} ${keystones(p())}`} testID={`ninja-${p().rank}`}>
                <Text class="w-8 font-mono text-xs tabular-nums text-muted-foreground">{t("atlas.rank", { rank: p().rank })}</Text>
                <View class="flex-1 gap-0.5 py-1">
                  <Text class={`text-sm line-clamp-1 ${props.shown === p().rank ? "text-primary" : "text-foreground"}`}>{keystones(p()) || t("atlas.noKeystone")}</Text>
                  <Text class="text-xs tabular-nums text-muted-foreground">{`${t("atlas.accounts", { count: p().popularity })} · ${t("atlas.points", { used: p().nodes.filter((id) => id !== props.tree.raw.start).length, total: props.tree.raw.points })}`}</Text>
                </View>
              </Row>
            )}
          </Each>
        </Scroll>
      </If>
    </View>
  );
}

/** What the tree gives: its notables and keystones (a press brings one into view), the choices of the nodes with a
 * choice of effects, and its stats added up. */
function Summary(props: { tree: Tree; onFocus: (id: number) => void }) {
  const placed = () => nodes().map((id) => props.tree.byId.get(id)!).filter(Boolean);
  const big = () =>
    placed()
      .filter((n) => (n.kind === "notable" || n.kind === "keystone") && !n.variants)
      .sort((a, b) => (a.kind === b.kind ? 0 : a.kind === "keystone" ? -1 : 1));
  const choosing = () => placed().filter((n) => n.variants?.length);
  const lines = () => summarize(props.tree, nodes(), chosen());
  return (
    <View selectable class="w-80 border-l border-border bg-background">
      <Vignette name="KiracMapping" at="bottom" width="100%" height={260} page="13,13,14" />
      <View class="h-9 flex-row items-center border-b border-border px-3">
        <Text class="text-sm text-primary">{t("atlas.summary")}</Text>
      </View>
      <If when={nodes().length} else={<Empty icon="map" title={t("atlas.nothing")} description={t("atlas.nothingHint")} class="flex-1 px-4" />}>
        <Scroll class="flex-1" contentClass="gap-4 p-3" scrollbar>
          <If when={choosing().length}>
            <View class="gap-2">
              <Text class="text-xs font-semibold text-muted-foreground">{t("atlas.choices")}</Text>
              <Each of={choosing()}>
                {(n) => (
                  <View class="gap-1">
                    <Text class="text-sm text-foreground">{trAtlas(n().name)}</Text>
                    <Select
                      label={t("atlas.choose")}
                      value={String((n().variants!.find((v) => v.effect === chosen()[n().id]) ?? n().variants![0]!).effect)}
                      options={n().variants!.map((v) => ({ value: String(v.effect), title: v.stats.map((s) => trAtlas(s)).join(" ") }))}
                      onChange={(v) => chosen.set({ ...chosen(), [n().id]: Number(v) })}
                    />
                  </View>
                )}
              </Each>
            </View>
          </If>
          <If when={big().length}>
            <View class="gap-1">
              <Text class="text-xs font-semibold text-muted-foreground">{t("atlas.notables")}</Text>
              <Each of={big()}>
                {(n) => (
                  <Row onPress={() => props.onFocus(n().id)} class="px-2" label={trAtlas(n().name)}>
                    <Text class={`text-sm ${n().kind === "keystone" ? "text-primary" : "text-foreground"}`}>{trAtlas(n().name)}</Text>
                  </Row>
                )}
              </Each>
            </View>
          </If>
          <View class="gap-1">
            <Text class="text-xs font-semibold text-muted-foreground">{t("atlas.stats")}</Text>
            <Each of={lines()}>{(l) => <Text class="text-xs leading-snug text-foreground">{trAtlas(l().text)}</Text>}</Each>
          </View>
        </Scroll>
      </If>
    </View>
  );
}

/** Import: a link or code of the official sites, shown in place of the tree there was (its nodes in this league's
 * tree that are joined to the start). */
function ImportModal(props: { tree: Tree; open: boolean; onClose: () => void }) {
  const text = signal("");
  const error = signal("");
  const run = () => {
    const d = decode(text());
    if (!d) {
      error.set(t("atlas.importInvalid"));
      return;
    }
    const kept = connected(props.tree, d.nodes);
    const dropped = d.nodes.filter((id) => !kept.has(id) && (allocatable(props.tree.byId.get(id)) || !props.tree.byId.has(id))).length;
    nodes.set([...kept]);
    chosen.set(Object.fromEntries(Object.entries(d.choices).filter(([node]) => kept.has(Number(node)))));
    toast(t("atlas.importedOk", { count: kept.size }));
    if (dropped) toast(t("atlas.importDropped", { count: dropped }), "info");
    text.set("");
    error.set("");
    props.onClose();
  };
  const paste = async () => {
    const clip = await Clipboard.readText().catch(() => "");
    if (clip) text.set(clip.trim());
  };
  return (
    <Modal
      open={props.open}
      onOpenChange={(o) => !o && props.onClose()}
      title={t("atlas.importTitle")}
      description={t("atlas.importHint")}
      class="w-[560px]"
      footer={
        <>
          <Button label={t("common.cancel")} onPress={props.onClose} />
          <Button label={t("atlas.import")} variant="primary" disabled={!text().trim()} onPress={run} testID="atlas-import-run" />
        </>
      }
    >
      <Field label={t("atlas.link")} error={error() || undefined}>
        <View class="gap-1.5">
          <TextArea
            value={text()}
            onChange={(v) => {
              text.set(v);
              error.set("");
            }}
            placeholder={t("atlas.importPlaceholder")}
            accessibilityLabel={t("atlas.link")}
            autoFocus
            class="h-24"
          />
          <Button label={t("atlas.paste")} icon="clipboard" size="sm" variant="ghost" class="self-start" onPress={() => void paste()} />
        </View>
      </Field>
    </Modal>
  );
}

const SITE_KEY = { official: "atlas.siteOfficial", tencent: "atlas.siteTencent", taiwan: "atlas.siteTaiwan", kakao: "atlas.siteKakao" } as const;

/** Export: the tree's link on a site (the realm of the language in use first), and its code. */
function ExportModal(props: { onClose: () => void }) {
  const site = signal<Site>(siteFor(language()));
  const code = () => encode(nodes(), chosen());
  const link = () => linkOf(site(), code());
  const copy = async (what: "link" | "code") => {
    await Clipboard.writeText(what === "link" ? link() : code());
    toast(t(what === "link" ? "atlas.linkCopied" : "atlas.codeCopied"));
  };
  return (
    <Modal
      open
      onOpenChange={(o) => !o && props.onClose()}
      title={t("atlas.exportTitle")}
      description={t("atlas.exportHint")}
      class="w-[560px]"
      footer={
        <>
          <Button label={t("atlas.openSite")} icon="external-link" variant="ghost" onPress={() => openUrl(link())} />
          <View class="flex-1" />
          <Button label={t("atlas.copyCode")} icon="copy" onPress={() => void copy("code")} />
          <Button label={t("atlas.copyLink")} icon="link" variant="primary" onPress={() => void copy("link")} testID="atlas-copy-link" />
        </>
      }
    >
      <View class="gap-3">
        <Field label={t("atlas.site")}>
          <Select label={t("atlas.site")} value={site()} options={SITES.map((s) => ({ value: s.site, title: t(SITE_KEY[s.site]) }))} onChange={(v) => site.set(v as Site)} />
        </Field>
        <Field label={t("atlas.link")}>
          <TextArea value={link()} onChange={() => {}} readonly accessibilityLabel={t("atlas.link")} class="h-24 font-mono text-xs" />
        </Field>
      </View>
    </Modal>
  );
}
