// The hover cards of what the build is made of, one kind each, for every screen that names one: an item (ItemHover:
// its game card and what it changes), a passive (PassiveHover: POB's node tooltip), a gem by the skill it grants
// (GemHover: POB's gem tooltip in the gem's game card). `RefHover` picks the one for a reference POB gives (a
// breakdown's source: `{ kind, id }`), and leaves anything else as it is.
import { type JSX, resource, signal } from "nsh";
import { type GameTipHeader, HoverCard } from "../ui";
import { ItemHover } from "./pages/items/ItemHover";
import { ItemCard } from "./pages/items/ItemTip";
import { PassiveHover } from "./PassiveHover";
import type { TipLine } from "./PobTip";
import { build, pob } from "./session";

/** What a breakdown's row comes from (calcs.lua `ref`). */
export type Ref = { kind: "item" | "node" | "skill"; id: number | string };

/** POB's gem header art (items.header), read once. */
let gemHeader: Promise<GameTipHeader | undefined> | undefined;
export const loadGemHeader = () =>
  (gemHeader ??= pob<{ header?: GameTipHeader }>("items.header", { kind: "GEM" }).then(
    (r) => r.header ?? undefined,
    () => undefined,
  ));

const gemCache = new Map<string, TipLine[]>();
let gemRevision = -1;

/** Wraps `children` in the card of the gem granting skill `skill` (POB's skill id). */
export function GemHover(props: { skill: string; class?: string; children?: JSX.Element }) {
  const lines = signal<TipLine[] | null>(null);
  const header = resource(() => true, loadGemHeader);
  const prepare = () => {
    void loadGemHeader();
    if (gemRevision !== build.revision()) {
      gemCache.clear();
      gemRevision = build.revision();
    }
    const k = props.skill;
    const hit = gemCache.get(k);
    lines.set(hit ?? null);
    if (hit) return;
    pob<{ lines: TipLine[] }>("skills.gemTip", { skill: k })
      .then((r) => {
        gemCache.set(k, r.lines);
        if (props.skill === k) lines.set(r.lines);
      })
      .catch(() => lines.set([]));
  };
  return (
    <HoverCard
      class={props.class}
      onPrepare={prepare}
      ready={() => lines() !== null}
      variant="game"
      cardClass="w-[400px]"
      content={() => (
        <ItemCard lines={lines() ?? []} header={header() ?? undefined} maxBody={480} />
      )}
    >
      {props.children}
    </HoverCard>
  );
}

/** `children` in the card of what `of` refers to; as they are without a reference. `name`: a passive's, its title until
 * POB's tooltip has come. */
export function RefHover(props: { of?: Ref; name?: string; class?: string; children?: JSX.Element }) {
  const r = () => props.of;
  return (
    <If
      when={r()?.kind === "item"}
      else={
        <If
          when={r()?.kind === "node"}
          else={
            <If when={r()?.kind === "skill"} else={props.children}>
              <GemHover skill={String(r()!.id)} class={props.class}>
                {props.children}
              </GemHover>
            </If>
          }
        >
          <PassiveHover id={Number(r()!.id)} name={props.name ?? ""} class={props.class}>
            {props.children}
          </PassiveHover>
        </If>
      }
    >
      <ItemHover id={Number(r()!.id)} class={props.class}>
        {props.children}
      </ItemHover>
    </If>
  );
}
