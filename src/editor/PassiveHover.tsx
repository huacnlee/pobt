// The hover card of a passive wherever one is named (the tree's power list, the overview's keystones, a breakdown's
// sources): POB's tooltip of the node (PassiveTreeView:AddNodeTooltip, what allocating it changes included) as the
// game draws a passive (GameTip: its name on the header, its stats under it), and where it is on the tree (MiniTree). The passive counterpart of the Items
// page's ItemHover: every list of passives or items shows one of the two. Read from POB as the pointer arrives and kept
// per node and build revision.
import { type JSX, signal, View } from "nsh";
import { GameTip, HoverCard } from "../ui";
import { ColoredText, plain } from "./ColoredText";
import { MiniTree } from "./MiniTree";
import { tr } from "./i18n";
import type { TipLine } from "./PobTip";
import { TipLines } from "./PobTip";
import { build, pob } from "./session";

const cache = new Map<number, TipLine[]>();
let cachedRevision = -1;

/** POB's node tooltip without its title (the header shows it) and its tips about POB's own mouse and keys. */
function body(lines: TipLine[]): TipLine[] {
  return lines.slice(1).filter((l) => l.sep || !/^\s*Tip:/.test(plain(l.text ?? "")));
}

/** Wraps `children` in passive `id`'s hover card; `name` is its title until POB's tooltip has come. */
export function PassiveHover(props: { id: number; name: string; class?: string; children?: JSX.Element }) {
  const lines = signal<TipLine[] | null>(null);
  const prepare = () => {
    if (cachedRevision !== build.revision()) {
      cache.clear();
      cachedRevision = build.revision();
    }
    const id = props.id;
    const hit = cache.get(id);
    lines.set(hit ?? null);
    if (hit) return;
    const revision = build.revision();
    pob<{ lines: TipLine[] }>("tree.node", { id })
      .then((r) => {
        if (revision !== build.revision()) return;
        cache.set(id, r.lines);
        if (props.id === id) lines.set(r.lines);
      })
      .catch(() => lines.set([]));
  };
  return (
    <HoverCard
      class={props.class}
      onPrepare={prepare}
      ready={() => lines() !== null}
      variant="game"
      cardClass="w-[380px]"
      content={() => (
        <GameTip maxBody={460} title={<ColoredText text={tr(props.name)} raw class="text-center font-display text-sm font-semibold" />}>
          <TipLines lines={body(lines() ?? [])} center />
          {/* where it is on the tree */}
          <View class="mt-2 border-t border-game-tip-edge pt-2">
            <MiniTree id={props.id} />
          </View>
        </GameTip>
      )}
    >
      {props.children}
    </HoverCard>
  );
}
