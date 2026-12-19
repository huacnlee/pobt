// The Calcs page's breakdown card (shown beside a cell, as go-pob does): how the value of the cell pointed at (or pinned) is made, exactly as POB's
// CalcBreakdownControl lists it (Classes/CalcBreakdownControl.lua): its calculation lines, its tables (sources,
// reservations, damage types, armour slots) and the modifiers summed into it. Read in layers: the calculation as steps
// (each line's operation in a column of its own, the result under a rule), then the modifiers by where they come from
// (the items, the tree, the base…), each source's own card (an item's, a passive's) when pointed at.
import { Scroll, View } from "nsh";
import { Badge, Button, FADE, Hint, Text } from "../../../ui";
import { type TipLine, TipLines } from "../../PobTip";
import { ItemCard } from "../items/ItemTip";
import { plain } from "../../ColoredText";
import { RefHover } from "../../RefHover";
import { tr } from "../../i18n";
import type { Part, TableRow } from "./data";
import { PobText } from "./PobText";
import { s } from "./strings";

// Numbers stay as POB writes them; words are translated run by run.
const NUMERIC = new Set(["displayValue", "base", "inc", "more", "total", "mult", "efficiency", "efficiencyMore", "convSrc", "convDst", "gainDst"]);
const WIDE = new Set(["name", "sourceName", "sourceLabel", "skillName", "tags", "label"]);
const width = (key: string) => (NUMERIC.has(key) ? "w-20" : WIDE.has(key) ? "w-44" : "w-24");

/** POB's tooltip of a row's source: an item or a passive (a title first, at POB's title size) as the game draws it,
 * anything else as POB's lines. */
function SourceTip(props: { lines: TipLine[] }) {
  const titled = () => (props.lines[0]?.size ?? 0) >= 20;
  return (
    <If when={titled()} else={<Hint><TipLines lines={props.lines} /></Hint>}>
      <Hint variant="game" placement="right" delay={250}>
        <ItemCard lines={props.lines} class="w-[380px]" />
      </Hint>
    </If>
  );
}

function Table(props: { part: Extract<Part, { type: "TABLE" }> }) {
  const cell = (r: TableRow, key: string) => (typeof r[key] === "string" ? (r[key] as string) : "");
  return (
    <View class="gap-1">
      <If when={props.part.label}>
        <Text variant="label" tone="muted" class="uppercase tracking-wide">
          {tr(props.part.label)}
        </Text>
      </If>
      <Scroll horizontal>
        <View role="table" accessibilityLabel={tr(props.part.label) || s("breakdown")}>
          <View role="row" class="flex-row gap-2 border-b border-border pb-0.5">
            <Each of={props.part.columns} key="index">
              {(c) => (
                <View role="columnheader" class={`${width(c().key)} shrink-0`}>
                  <Text class="truncate" variant="caption" tone="muted" classList={{ "text-right": !!c().right }}>
                    {tr(c().label)}
                  </Text>
                </View>
              )}
            </Each>
          </View>
          <Each of={props.part.rows} key="index">
            {(r, i) => (
              <View role="row" class="flex-row gap-2 py-0.5" classList={{ "bg-muted/60": i() % 2 === 1 }}>
                <Each of={props.part.columns} key="index">
                  {(c) => (
                    <View
                      role="cell"
                      class={`${width(c().key)} shrink-0`}
                      tooltip={c().key === "source" && r().tip?.length ? <SourceTip lines={r().tip ?? []} /> : undefined}
                    >
                      <PobText
                        text={cell(r(), c().key)}
                        raw={NUMERIC.has(c().key)}
                        numberOfLines={2}
                        class={`text-xs text-foreground ${NUMERIC.has(c().key) ? "font-mono" : ""} ${c().right ? "text-right" : ""}`}
                      />
                    </View>
                  )}
                </Each>
              </View>
            )}
          </Each>
        </View>
      </Scroll>
      <If when={props.part.more}>
        <Text variant="caption" tone="muted">
          {s("moreSources", props.part.more ?? 0)}
        </Text>
      </If>
      <If when={props.part.footer}>
        <PobText text={props.part.footer ?? ""} class="text-xs text-muted-foreground" />
      </If>
    </View>
  );
}

/** A line of POB's calculation split for its columns: the operation it applies ("x", "=", "+", …), the value, and what
 * the value is (POB's grey note in brackets). */
export function stepOf(line: string): { op: string; value: string; note: string } {
  const m = /^\s*([x×=+\-/*])\s+(.*)$/.exec(line);
  const op = m ? m[1]!.replace("x", "×") : "";
  const rest = m ? m[2]! : line.trim();
  const at = rest.search(/\s*\^8\(|\s+\(/);
  return at > 0 ? { op, value: rest.slice(0, at).trim(), note: rest.slice(at).trim() } : { op, value: rest, note: "" };
}

/** POB's calculation lines as steps: the operation, the value right-aligned, what it is; a result ("=") under a rule. */
function Calculation(props: { lines: string[] }) {
  return (
    <View>
      <Each of={props.lines.map(stepOf)} key="index">
        {(st) => (
          // a line of words, not a step (POB's "Hit damage:"): a heading of the steps under it
          <If
            when={st().op || /^[\d+\-.,(]/.test(st().value)}
            else={<PobText text={`${st().value} ${st().note}`.trim()} class="pt-1.5 text-[13px] font-semibold text-muted-foreground" />}
          >
          <View class="min-h-6 flex-row items-baseline gap-2 py-0.5" classList={{ "mt-0.5 border-t border-border": st().op === "=" }}>
            <Text class="w-4 text-center font-mono text-sm" tone={st().op === "=" ? "warning" : "muted"}>
              {st().op}
            </Text>
            <PobText
              text={st().value}
              raw
              class={`w-28 text-right font-mono text-sm ${st().op === "=" ? "font-semibold text-foreground" : "text-foreground"}`}
            />
            <PobText text={st().note} class="flex-1 text-[13px] text-muted-foreground" />
          </View>
          </If>
        )}
      </Each>
    </View>
  );
}

/** Whether a table lists modifiers by source (POB's mod sections: a value, the source and its name). */
const bySource = (part: Extract<Part, { type: "TABLE" }>) => part.columns.some((c) => c.key === "source") && part.columns.some((c) => c.key === "displayValue");

/** A modifiers table by where they come from: a heading per kind of source (in POB's order), its modifiers under it,
 * each named by its source (an item, a passive, a quest) with its value, its notes under it. */
function Sources(props: { part: Extract<Part, { type: "TABLE" }> }) {
  const text = (r: TableRow, key: string) => (typeof r[key] === "string" ? (r[key] as string) : "");
  const groups = () => {
    const out: { source: string; rows: TableRow[] }[] = [];
    for (const r of props.part.rows) {
      const src = text(r, "source");
      const g = out.find((x) => x.source === src);
      if (g) g.rows.push(r);
      else out.push({ source: src, rows: [r] });
    }
    return out;
  };
  const notes = (r: TableRow) =>
    props.part.columns
      .filter((c) => !["displayValue", "source", "sourceName", "sourceLabel"].includes(c.key))
      .map((c) => text(r, c.key))
      .filter(Boolean);
  return (
    <View class="gap-1.5">
      <If when={props.part.label}>
        <Text class="text-sm font-semibold text-foreground">{tr(props.part.label)}</Text>
      </If>
      <Each of={groups()} key="index">
        {(g) => (
          <View>
            <View class="min-h-6 flex-row items-baseline border-b border-border/70 py-0.5">
              <PobText text={g().source} class="flex-1 text-[13px] font-semibold text-muted-foreground" />
              <Text class="text-xs" tone="muted">
                {String(g().rows.length)}
              </Text>
            </View>
            <Each of={g().rows} key="index">
              {(r) => (
                // an item, a passive or a gem shows its own card (RefHover); anything else POB's lines of the source
                <RefHover of={r().ref} name={plain(text(r(), "sourceName"))}>
                  <View
                    class="flex-row items-baseline gap-2 rounded-sm py-1 pl-3 pr-1 hover:bg-accent/50"
                    tooltip={!r().ref && r().tip?.length ? <SourceTip lines={r().tip ?? []} /> : undefined}
                  >
                    <View class="flex-1 gap-0.5">
                      <PobText text={text(r(), "sourceName") || text(r(), "sourceLabel") || text(r(), "source")} class="text-[13px] text-foreground" />
                      <If when={notes(r()).length}>
                        <PobText text={notes(r()).join(" · ")} class="text-xs text-muted-foreground" />
                      </If>
                    </View>
                    <PobText text={text(r(), "displayValue")} raw class="text-right font-mono text-sm text-foreground" />
                  </View>
                </RefHover>
              )}
            </Each>
          </View>
        )}
      </Each>
      <If when={props.part.more}>
        <Text variant="caption" tone="muted">
          {s("moreSources", props.part.more ?? 0)}
        </Text>
      </If>
      <If when={props.part.footer}>
        <PobText text={props.part.footer ?? ""} class="text-xs text-muted-foreground" />
      </If>
    </View>
  );
}

function PartView(props: { part: Part }) {
  return (
    <View class="gap-1 rounded-(--radius) border border-border/60 bg-muted/40 px-3 py-2">
      <If when={props.part.type === "TEXT"}>
        <Calculation lines={props.part.type === "TEXT" ? props.part.lines : []} />
      </If>
      <If when={props.part.type === "RADIUS"}>
        <Text variant="mono">
          {tr("Radius")}: {props.part.type === "RADIUS" ? String(props.part.radius) : ""}
        </Text>
      </If>
      <If when={props.part.type === "TABLE"}>
        <If when={bySource(props.part as Extract<Part, { type: "TABLE" }>)} else={<Table part={props.part as Extract<Part, { type: "TABLE" }>} />}>
          <Sources part={props.part as Extract<Part, { type: "TABLE" }>} />
        </If>
      </If>
    </View>
  );
}

/** The breakdown of a cell, as a card beside it: a preview while pointed at, or `pinned` (with its Unpin) once pressed. */
export function BreakdownCard(props: {
  title?: { section?: string; row: string };
  parts: Part[];
  loading: boolean;
  pinned: boolean;
  onUnpin: () => void;
  /** Its own side padding (off in a hover card, which pads its content). */
  inset?: boolean;
  /** What a press does, under a preview (the Calcs page's cell's, by default). */
  hint?: string;
  /** The pinned card's button: "Unpin" by default (a card in a panel of its own closes). */
  closeLabel?: string;
  /** As tall as what holds it (a panel at the page's side), rather than at most 560. */
  fill?: boolean;
}) {
  const pad = () => (props.inset === false ? "" : "px-3");
  return (
    <View role="region" accessibilityLabel={props.title?.row ?? s("breakdown")} class={props.fill ? "flex-1" : "max-h-[560px]"}>
      <View class={`min-h-10 flex-row items-center gap-2 border-b border-border py-1.5 ${pad()}`}>
        <View class="flex-1 gap-0.5">
          <If when={props.title?.section}>
            <Text variant="caption" tone="muted" class="truncate uppercase tracking-wide">
              {props.title?.section ?? ""}
            </Text>
          </If>
          <Text variant="heading" role="header" accessibilityLevel={2}>
            {props.title?.row ?? s("breakdown")}
          </Text>
        </View>
        <If when={props.pinned} else={<Badge label={s("preview")} />}>
          <Button size="sm" variant="ghost" label={props.closeLabel ?? s("unpin")} onPress={props.onUnpin} />
        </If>
      </View>
      <Scroll class="shrink" contentClass={`gap-2 py-2.5 ${pad()} ${FADE}`}>
        <If when={props.loading && !props.parts.length}>
          <Text variant="caption" tone="muted">
            {s("loading")}
          </Text>
        </If>
        <If when={!props.loading && !props.parts.length}>
          <Text variant="caption" tone="muted">
            {s("noBreakdown")}
          </Text>
        </If>
        <Each of={props.parts} key="index">
          {(p) => <PartView part={p()} />}
        </Each>
        <If when={!props.pinned}>
          <Text variant="caption" tone="muted">
            {props.hint ?? s("hint")}
          </Text>
        </If>
      </Scroll>
    </View>
  );
}
