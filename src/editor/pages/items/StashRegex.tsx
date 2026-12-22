// The Items page's stash search: a regex for the search box of the game's stash and vendors that finds items of a base
// with the mods chosen (src/regex/core), each tier of them and, with a least value, those from it up; in the words of
// the game client played (the market's realm says which: Tencent's Simplified Chinese, Garena's Traditional Chinese,
// Kakao's Korean, else the language in use), and copied. The mods are Path of Building's for the base
// (service/regex.lua), their words the client's (Pob.clientTexts).
import { Clipboard, computed, resource, Scroll, signal, View } from "nsh";
import { Pob } from "pobt/native";
import { compile, type MatchMode, SEARCH_LIMIT } from "../../../regex/core/compile";
import { type ClientFamily, type ClientLanguage, clientPool, holes, type Pool, PROPERTY_LINES, TRS_FOLDER, valueSpan } from "../../../regex/core/pool";
import { Badge, Button, Checkbox, Empty, Modal, NumberField, Section, Segmented, Select, Text, toast } from "../../../ui";
import { language, tr } from "../../i18n";
import { isTencent, marketRealm } from "../../market-realm";
import { pob, service } from "../../session";
import { rs } from "./regex-strings";

type Bases = { types: { type: string; bases: string[] }[] };

/** The client language the market's realm plays in: Tencent's, Garena's, Kakao's own; the official realm's clients in
 * the language in use when it is one of theirs, else English. */
function defaultClient(): ClientLanguage {
  const r = marketRealm(service.game() ?? "poe1");
  if (isTencent(r)) return "zh-CN";
  if (r.host.includes("pathofexile.tw")) return "zh-TW";
  if (r.host.includes("kakaogames")) return "ko";
  return language() === "zh-rTW" ? "zh-TW" : language() === "ko-KR" ? "ko" : "en";
}

/** A family as the list names it: its best tier's lines, the first number's range over every tier, in the screens'
 * words. */
function familyLabel(f: ClientFamily, english: string[], span: { lo: number; hi: number } | null): string {
  const lines = english.map((l, i) => {
    if (i !== 0 || !span || span.lo === span.hi) return l;
    const h = holes(l)[0];
    return h ? `${l.slice(0, h.start)}(${span.lo}-${span.hi})${l.slice(h.end)}` : l;
  });
  return lines.map((l) => tr(l)).join(" / ") + (f.tiers.length > 1 ? `  ·  ${rs("tiers", f.tiers.length)}` : "");
}

/** Open while `request` is set (`n` new for each opening), at base `base` when given. */
export function StashRegex(props: { request: { base?: string; n: number } | null; onClose: () => void }) {
  const type = signal<string | null>(null);
  const base = signal<string | null>(null);
  const client = signal<ClientLanguage>(defaultClient());
  const mode = signal<MatchMode>("all");
  // the mods chosen, by family, with their least value
  const picks = signal<Record<string, number | null>>({});

  const bases = resource(
    () => (props.request ? props.request.n : null),
    async () => {
      const b = await pob<Bases>("regex.bases");
      const want = props.request?.base;
      const of = want ? b.types.find((t) => t.bases.includes(want)) : undefined;
      type.set(of?.type ?? b.types.find((t) => t.type === "Ring")?.type ?? b.types[0]?.type ?? null);
      base.set(of ? want! : null);
      client.set(defaultClient());
      picks.set({});
      return b;
    },
  );
  const typeBases = () => bases()?.types.find((t) => t.type === type())?.bases ?? [];
  const chosenBase = () => base() ?? typeBases()[0] ?? null;

  // the base's mods in the client's words
  const pool = resource(
    () => {
      const b = chosenBase();
      return props.request && b ? { type: type(), base: b, client: client() } : null;
    },
    async (src) => {
      const english = await pob<Pool>("regex.pool", { type: src.type, base: src.base });
      const game = service.game() ?? "poe1";
      const lines = [english.base, ...english.implicits, ...english.families.flatMap((f) => f.tiers.flatMap((t) => t.lines)), ...PROPERTY_LINES];
      const words = new Map<string, string | null>();
      if (src.client !== "en") {
        const unique = [...new Set(lines)];
        const out = JSON.parse(await Pob.clientTexts(game, TRS_FOLDER[src.client], JSON.stringify(unique))) as (string | null)[];
        unique.forEach((l, i) => words.set(l, out[i] ?? null));
      }
      return { english, client: clientPool(english, game, src.client, (en) => words.get(en)) };
    },
  );

  const result = computed(() => {
    const p = pool();
    const chosen = picks();
    if (!p) return null;
    const list = p.client.families.filter((f) => f.id in chosen).map((f) => ({ family: f.id, min: chosen[f.id] ?? null }));
    return list.length ? compile(p.client, list, mode()) : null;
  });
  const partOf = (id: string) => result()?.parts.find((x) => x.family === id);
  const labelOf = (id: string) => {
    const p = pool();
    const f = p?.client.families.find((x) => x.id === id);
    const en = p?.english.families.find((x) => x.id === id);
    return f && en ? familyLabel(f, en.tiers[0]?.lines ?? [], valueSpan(f, 0)) : id;
  };

  const toggle = (id: string, on: boolean) =>
    picks.update((now) => {
      const next = { ...now };
      if (on) next[id] = null;
      else delete next[id];
      return next;
    });

  const copy = async () => {
    const q = result()?.query;
    if (!q) return;
    await Clipboard.writeText(q);
    toast(rs("copied"), "success");
  };

  const familyRow = (f: ClientFamily) => {
    const en = pool()?.english.families.find((x) => x.id === f.id);
    const span = valueSpan(f, 0);
    const on = () => f.id in picks();
    const part = () => partOf(f.id);
    return (
      <View class="gap-0.5 py-0.5">
        <View class="flex-row items-center gap-2">
          <Checkbox hideLabel checked={on()} disabled={f.missing} label={familyLabel(f, en?.tiers[0]?.lines ?? [], span)} onChange={(v) => toggle(f.id, v)} />
          <Text class="flex-1 text-sm" tone={f.missing ? "muted" : "default"}>
            {familyLabel(f, en?.tiers[0]?.lines ?? [], span)}
          </Text>
          <If when={on() && span && span.lo !== span.hi}>
            <NumberField
              compact
              class="w-20"
              label={`${rs("min")}: ${familyLabel(f, en?.tiers[0]?.lines ?? [], span)}`}
              placeholder={rs("min")}
              min={0}
              step={span?.decimal ? 0.1 : 1}
              value={picks()[f.id] ?? null}
              onChange={(v) => picks.update((now) => ({ ...now, [f.id]: v }))}
            />
          </If>
        </View>
        <If when={f.missing}>
          <Text variant="caption" tone="muted" class="pl-7">
            {rs("noWords")}
          </Text>
        </If>
        <If when={on() && part() && (part()!.collisions.length > 0 || part()!.noise)}>
          <Text variant="caption" tone="warning" class="pl-7">
            {`${rs("alsoMatches")}: ${[...part()!.collisions.map(labelOf), ...(part()!.noise ? [rs("otherText")] : [])].join("; ")}`}
          </Text>
        </If>
      </View>
    );
  };

  return (
    <Modal open={props.request !== null} onOpenChange={(o) => !o && props.onClose()} title={rs("title")} description={rs("description")} class="w-[860px]" footer={<Button label={rs("close")} onPress={props.onClose} />}>
      <If when={bases()} else={<Empty title={bases.error() ? rs("failed") : rs("loading")} />}>
        <View class="flex-row items-end gap-2">
          <View class="w-56 gap-1">
            <Text variant="label" tone="muted">
              {rs("type")}
            </Text>
            <Select
              label={rs("type")}
              searchable
              value={type()}
              options={(bases()?.types ?? []).map((t) => ({ value: t.type, title: tr(t.type) }))}
              onChange={(v) => {
                type.set(v);
                base.set(null);
                picks.set({});
              }}
            />
          </View>
          <View class="flex-1 gap-1">
            <Text variant="label" tone="muted">
              {rs("base")}
            </Text>
            <Select
              label={rs("base")}
              searchable
              value={chosenBase()}
              options={typeBases().map((b) => ({ value: b, title: tr(b) }))}
              onChange={(v) => {
                base.set(v);
                picks.set({});
              }}
            />
          </View>
          <View class="w-44 gap-1">
            <Text variant="label" tone="muted">
              {rs("client")}
            </Text>
            <Select
              label={rs("client")}
              value={client()}
              options={(["en", "zh-CN", "zh-TW", "ko"] as const).map((l) => ({ value: l, title: rs(l) }))}
              onChange={(v) => client.set(v as ClientLanguage)}
            />
          </View>
        </View>
        <If when={pool()} else={<Empty class="h-60" title={pool.error() ? `${rs("failed")}: ${String(pool.error())}` : rs("loading")} />}>
          {(p) => (
            <If when={p().client.families.length} else={<Empty class="h-60" title={rs("noMods")} />}>
              {/* a row is made for its family in a client's words: another client's or base's is another row */}
              <Scroll class="h-[360px] rounded-(--radius) border border-border" contentClass="gap-3 p-3">
                <Section title={rs("prefixes")}>
                  <Each of={p().client.families.filter((f) => f.kind === "prefix")} key={(f) => `${p().client.language}|${p().client.base}|${f.id}`}>
                    {(f) => familyRow(f())}
                  </Each>
                </Section>
                <Section title={rs("suffixes")}>
                  <Each of={p().client.families.filter((f) => f.kind === "suffix")} key={(f) => `${p().client.language}|${p().client.base}|${f.id}`}>
                    {(f) => familyRow(f())}
                  </Each>
                </Section>
              </Scroll>
            </If>
          )}
        </If>
        <View class="gap-2">
          <View class="flex-row items-center gap-2">
            <Segmented
              label={rs("title")}
              value={mode()}
              onChange={(v) => mode.set(v)}
              items={[
                { value: "all", label: rs("all") },
                { value: "any", label: rs("any") },
              ]}
            />
            <View class="flex-1" />
            <If when={result()}>
              {(r) => <Badge label={`${r().length} / ${SEARCH_LIMIT}`} tone={r().over ? "warning" : "neutral"} />}
            </If>
            <Button label={rs("clear")} disabled={!Object.keys(picks()).length} onPress={() => picks.set({})} />
            <Button variant="primary" icon="copy" label={rs("copy")} disabled={!result()?.query} onPress={() => void copy()} />
          </View>
          <View class="min-h-12 rounded-(--radius) border border-border bg-background p-2">
            <Text variant="mono" class="text-sm" tone={result()?.query ? "default" : "muted"}>
              {result()?.query || rs("pick")}
            </Text>
          </View>
          <If when={result()?.over}>
            <Text variant="caption" tone="warning">
              {rs("over")}
            </Text>
          </If>
        </View>
      </If>
    </Modal>
  );
}
