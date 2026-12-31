// The editor's small marks: a dot, a part's title, a picture's frame, and a stone that fills towards a resistance's cap.
import { type JSX, Text, View } from "nsh";
import { Icon as NshIcon } from "nsh-icon";

/** A small dot: `lit` for what is in use, `jewel` for what waits to be saved, else a dim one. */
export function Diamond(props: { size?: number; lit?: boolean; jewel?: boolean; class?: string }) {
  const side = () => Math.min(6, props.size ?? 6);
  return <View class={`shrink-0 rounded-full ${props.jewel ? "bg-warning" : props.lit ? "bg-foreground" : "bg-trim"} ${props.class ?? ""}`} style={{ width: side(), height: side() }} />;
}

/** A part's title; `children` stand at its end. */
export function PartTitle(props: { title: string; count?: string; children?: JSX.Element; class?: string; quiet?: boolean }) {
  return (
    <View class={`flex-row items-center gap-2 ${props.class ?? ""}`}>
      <Text role="header" class={`shrink truncate text-xs ${props.quiet ? "text-muted-foreground" : "font-semibold text-foreground"}`}>
        {props.title}
      </Text>
      <If when={props.count}>
        <Text class="text-[11px] tabular-nums text-muted-foreground">{props.count}</Text>
      </If>
      <View class="flex-1" />
      {props.children}
    </View>
  );
}

/** A picture's frame. */
export function CutFrame(props: { children?: JSX.Element; class?: string; ground?: string; cut?: number }) {
  return <View class={`relative overflow-hidden rounded-md border border-border ${props.class ?? ""}`}>{props.children}</View>;
}

const svg = (body: string) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 40 40' fill='none' stroke='currentColor' stroke-width='1.5' stroke-linejoin='round'>${body}</svg>`)}`;
/** The stone's edge and facets. */
const STONE = svg("<path d='M20 2 38 20 20 38 2 20Z'/><path d='M20 9 31 20 20 31 9 20Z' stroke-width='0.75' opacity='0.6'/><path d='M20 2V9M38 20H31M20 38V31M2 20H9' stroke-width='0.75' opacity='0.6'/>");

/** The stone filled from its foot to `part` (0 to 1) of its height. */
function filled(part: number): string {
  const p = Math.max(0, Math.min(1, part));
  const y = 38 - 36 * p;
  // how far the stone reaches each side at that height
  const half = 18 - Math.abs(y - 20);
  const shape = p <= 0 ? "M20 38Z" : y >= 20 ? `M${20 - half} ${y}H${20 + half}L20 38Z` : `M${20 - half} ${y}H${20 + half}L38 20 20 38 2 20Z`;
  return svg(`<path d='${shape}' fill='currentColor' stroke='none' opacity='0.55'/>`);
}

