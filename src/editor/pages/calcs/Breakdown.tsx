// The Calcs page's breakdown card (shown beside a cell, as go-pob does): how the value of the cell pointed at (or pinned) is made, exactly as POB's
// CalcBreakdownControl lists it (Classes/CalcBreakdownControl.lua): its calculation lines, its tables (sources,
// reservations, damage types, armour slots) and the modifiers summed into it. Read in layers: the calculation as steps
// (each line's operation in a column of its own, the result under a rule), then the modifiers by where they come from
// (the items, the tree, the base…), each source's own card (an item's, a passive's) when pointed at.
import { Scroll, View } from "nsh";
import { Badge, Button, FADE, GAME_TIP_BOX, Hint, Text } from "../../../ui";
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
/** At most this many columns fit the card side by side: numbers in narrow columns, words sharing the rest. A wider
 * table keeps its columns' widths and scrolls across. */
const FITS = 5;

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
  const fits = () => props.part.columns.length <= FITS;
  // a number right-aligned (its header too), words left; fitting, the words' columns share what the numbers leave
  const right = (c: { key: string; right?: boolean }) => NUMERIC.has(c.key) || !!c.right;
  const box = (key: string) => (!fits() ? `${width(key)} shrink-0` : NUMERIC.has(key) ? "w-16 shrink-0" : "min-w-0 flex-1");
  const rows = () => (
    <View role="table" accessibilityLabel={tr(props.part.label) || s("breakdown")}>
      <View role="row" class="flex-row gap-3 border-b border-border pb-0.5">
        <Each of={props.part.columns} key="index">
          {(c) => (
            <View role="columnheader" class={box(c().key)}>
              <Text class="truncate" variant="caption" tone="muted" classList={{ "text-right": right(c()) }}>
                {tr(c().label)}
              </Text>
            </View>
          )}
        </Each>
      </View>
      <Each of={props.part.rows} key="index">
        {(r, i) => (
          <View role="row" class="flex-row items-baseline gap-3 py-0.5" classList={{ "bg-muted/60": i() % 2 === 1 }}>
            <Each of={props.part.columns} key="index">
              {(c) => (
                <View
                  role="cell"
                  class={box(c().key)}
                  tooltip={c().key === "source" && r().tip?.length ? <SourceTip lines={r().tip ?? []} /> : undefined}
                >
                  <PobText
                    text={cell(r(), c().key)}
                    raw={NUMERIC.has(c().key)}
                    numberOfLines={fits() ? 1 : 2}
                    class={`text-xs text-foreground ${NUMERIC.has(c().key) ? "font-mono" : ""} ${right(c()) ? "text-right" : ""}`}
                  />
                </View>
              )}
            </Each>
          </View>
        )}
      </Each>
    </View>
  );
  return (
    <View class="gap-1">
      <If when={props.part.label}>
        <Text variant="label" tone="muted" class="uppercase tracking-wide">
          {tr(props.part.label)}
        </Text>
      </If>
      <If when={fits()} else={<Scroll horizontal>{rows()}</Scroll>}>
        {rows()}
      </If>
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
 * the value is: the number the line starts with (a range, a percent, POB's colour before it), the rest of the line its
 * note ("casts per second", "Energy Shield (0 remaining)", POB's grey note in brackets). */
export function stepOf(line: string): { op: string; value: string; note: string; number: boolean } {
  const m = /^\s*([x×=+\-/*])\s+(.*)$/.exec(line);
  const op = m ? m[1]!.replace("x", "×") : "";
  const rest = m ? m[2]! : line.trim();
  const n = /^((?:\^(?:x[0-9a-fA-F]{6}|\d))?[-+]?\d[\d,.]*(?:\s*[-–]\s*\d[\d,.]*)?%?)(?=\s|\^|$)\s*(.*)$/.exec(rest);
  if (n) return { op, value: n[1]!, note: n[2]!.trim(), number: true };
  const at = rest.search(/\s*\^8\(|\s+\(/);
  return at > 0 ? { op, value: rest.slice(0, at).trim(), note: rest.slice(at).trim(), number: false } : { op, value: rest, note: "", number: false };
}

/** POB's calculation lines as steps: the operation, the value right-aligned (its column as wide as the card's widest
 * number), what it is; a result ("=") under a rule. */
function Calculation(props: { lines: string[] }) {
  const steps = () => props.lines.map(stepOf);
  // the monospace numbers' column: about 8.5 points a character at the step's size, as wide as the widest number
  // (words never widen it), at most 14 characters
  const column = () => Math.ceil(Math.min(14, Math.max(4, ...steps().filter((st) => st.number).map((st) => plain(st.value).length))) * 8.5);
  return (
    <View>
      <Each of={steps()} key="index">
        {(st) => (
          // a line of words, not a step (POB's "Hit damage:"): a heading of the steps under it
          <If
            when={st().op || st().number || st().value.startsWith("(")}
            else={<PobText text={`${st().value} ${st().note}`.trim()} class="pt-1.5 text-[13px] font-semibold text-muted-foreground" />}
          >
          <View class="min-h-6 flex-row items-baseline gap-2 py-0.5" classList={{ "mt-0.5 border-t border-border pt-1": st().op === "=" }}>
            <Text class="w-4 shrink-0 text-center font-mono text-sm" tone={st().op === "=" ? "warning" : "muted"}>
              {st().op}
            </Text>
            <If
              when={st().number}
              else={<PobText text={`${st().value} ${st().note}`.trim()} class={`flex-1 text-[13px] ${st().op === "=" ? "text-foreground" : "text-muted-foreground"}`} />}
            >
              <View class="shrink-0" style={{ width: column() }}>
                <PobText text={st().value} raw class={`text-right font-mono text-sm ${st().op === "=" ? "font-semibold text-foreground" : "text-foreground"}`} />
              </View>
              <PobText text={st().note} class={`flex-1 text-[13px] ${st().op === "=" ? "text-foreground" : "text-muted-foreground"}`} />
            </If>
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
            <View class="min-h-6 flex-row items-baseline gap-2 border-b border-border/70 py-0.5 pr-1">
              <PobText text={g().source} class="flex-1 text-[13px] font-semibold text-muted-foreground" />
              <Text class="min-w-12 text-right text-xs" tone="muted">
                {String(g().rows.length)}
              </Text>
            </View>
            <Each of={g().rows} key="index">
              {(r) => (
                // an item, a passive or a gem shows its own card (RefHover); anything else POB's lines of the source
                <RefHover of={r().ref} name={plain(text(r(), "sourceName"))}>
                  <View
                    class="flex-row items-baseline gap-2 rounded-sm py-1 pr-1 hover:bg-accent/50"
                    tooltip={!r().ref && r().tip?.length ? <SourceTip lines={r().tip ?? []} /> : undefined}
                  >
                    <View class="flex-1 gap-0.5">
                      <PobText text={text(r(), "sourceName") || text(r(), "sourceLabel") || text(r(), "source")} class="text-[13px] text-foreground" />
                      <If when={notes(r()).length}>
                        <PobText text={notes(r()).join(" · ")} class="text-xs text-muted-foreground" />
                      </If>
                    </View>
                    {/* the number as POB writes it, the words after it ("base", "increased") translated */}
                    <Text class="min-w-12 shrink-0 text-right">
                      <PobText text={stepOf(text(r(), "displayValue")).value} raw class="font-mono text-sm text-foreground" />
                      <If when={stepOf(text(r(), "displayValue")).note}>
                        <PobText text={` ${stepOf(text(r(), "displayValue")).note}`} class="text-xs text-muted-foreground" />
                      </If>
                    </Text>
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

/** A part of the breakdown, unframed: the card rules the parts apart. */
function PartView(props: { part: Part; first: boolean }) {
  return (
    <View class="gap-1" classList={{ "border-t border-border/60 pt-2.5": !props.first }}>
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

/** The game look's header: the stat's name centred on the band, as a passive's is, its section under it; a preview
 * says so at the band's right end, a pinned card has its Unpin there. */
function GameHeader(props: { title?: { section?: string; row: string }; pinned: boolean; onUnpin: () => void; closeLabel?: string }) {
  return (
    <View class="relative min-h-[42px] items-center justify-center border-b border-game-tip-edge bg-card px-20 py-1.5">
      <Text role="header" accessibilityLevel={2} class="text-center font-display text-sm font-semibold text-foreground">
        {props.title?.row ?? s("breakdown")}
      </Text>
      <If when={props.title?.section}>
        <Text variant="caption" tone="muted" class="truncate text-center">
          {props.title?.section ?? ""}
        </Text>
      </If>
      <View class="absolute top-0 right-2 bottom-0 justify-center">
        <If when={props.pinned} else={<Text variant="caption" tone="muted">{s("preview")}</Text>}>
          <Button size="sm" variant="ghost" label={props.closeLabel ?? s("unpin")} onPress={props.onUnpin} />
        </If>
      </View>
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
  /** The game's tooltip look, as the passive tree's (a hover card of the `game` variant): the dark box with its gold
   * edge, the stat's name centred on the header band. */
  game?: boolean;
}) {
  const pad = () => (props.game ? "px-4" : props.inset === false ? "" : "px-3");
  return (
    <View
      role="region"
      accessibilityLabel={props.title?.row ?? s("breakdown")}
      class={`${props.fill ? "flex-1" : "max-h-[560px]"} ${props.game ? GAME_TIP_BOX : ""}`}
    >
      <If when={!props.game} else={<GameHeader title={props.title} pinned={props.pinned} onUnpin={props.onUnpin} closeLabel={props.closeLabel} />}>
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
      </If>
      <Scroll class="shrink" contentClass={`gap-2.5 py-2.5 ${pad()} ${FADE}`}>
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
          {(p, i) => <PartView part={p()} first={i() === 0} />}
        </Each>
        <If when={!props.pinned}>
          <View class={props.game ? "border-t border-game-tip-edge pt-1.5" : ""}>
            <Text variant="caption" tone="muted" classList={{ "text-center": !!props.game }}>
              {props.hint ?? s("hint")}
            </Text>
          </View>
        </If>
      </Scroll>
    </View>
  );
}
