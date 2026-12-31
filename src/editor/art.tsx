// The pictures of items and gems (ext/pobt-native/src/art.rs): Path of Building ships none, so names lead to the
// game's art on the official site by RePoE's lists, downloaded once a week. Nothing here changes with a league.
import { Image, resource, signal, View } from "nsh";
import { Pob } from "pobt/native";
import { appGame } from "../app-settings";
import { type Game, service } from "./session";

/** The editor's game: the one its Path of Building runs. */
const game = (): Game => service.game() ?? appGame();
/** Bumped once the names are loaded, so pictures asked for before that are asked for again. */
const loaded = signal(0);

/** Loads the names of `g`'s items and gems (the editor does, as it opens). */
export function loadArt(g: Game): void {
  void Pob.artLoad(g).then(() => loaded.set(loaded() + 1));
}

/** Loads the names of `g`'s items and gems for pictures that say their game (`GameArt`'s `game`), whatever game the
 * editor has open. */
export function needArt(g: Game): void {
  void Pob.artLoad(g).then(() => loaded.set(loaded() + 1));
}

/** An item (`base`, `unique`) or a gem by its name, or by `id`, its base item's id in the game's data (POB's gem's
 * `gameId`: a transfigured gem's is its base gem's), which finds a gem its name does not. */
export type ArtQuery = { name: string; base?: string; unique?: boolean; id?: string };

/** The pictures of several items or gems at once (of the editor's game, or `of`): their URLs, "" for one with none.
 * Tracked: it reads again once the names are loaded. */
export function artUrls(list: ArtQuery[], of?: Game): string[] {
  loaded();
  return JSON.parse(Pob.artUrls(of ?? game(), JSON.stringify(list.map((q) => [q.name, q.base ?? "", !!q.unique, q.id ?? ""])))) as string[];
}

/** The picture of one item (`base`, `unique`) or gem (no `base`), `size` points tall, or nothing when it has none.
 * With `cell`, it takes the item's inventory shape instead, `cell` points to a cell; with `fit`, it fills that box, whole. It is downloaded once and kept (a gem shows as the gem); the box keeps its size while it loads. */
export function GameArt(props: ArtQuery & { game?: Game; size?: number; cell?: number; fit?: { w: number | `${number}%`; h: number | `${number}%` }; class?: string }) {
  const picture = resource(
    () => artUrls([props], props.game)[0],
    (url) => (url ? Pob.artPicture(url) : Promise.resolve("")),
  );
  const url = () => picture() ?? "";
  const failed = signal(false);
  // With `cell`, the picture keeps the item's inventory shape (78 pixels to a cell), `cell` points to a cell.
  const box = () => {
    if (props.fit) return { width: props.fit.w, height: props.fit.h };
    const side = props.size ?? 32;
    if (!props.cell || !url()) return { width: side, height: side };
    const [w, h] = JSON.parse(Pob.artSize(url())) as [number, number];
    if (!w || !h) return { width: side, height: side };
    return { width: Math.max(1, Math.round(w / 78)) * props.cell, height: Math.max(1, Math.round(h / 78)) * props.cell };
  };
  return (
    <If when={url() && !failed()} else={<View style={props.fit ? box() : { width: props.size ?? 32, height: props.size ?? 32 }} />}>
      <View class={`items-center justify-center ${props.class ?? ""}`} style={box()}>
        <Image
          src={url()}
          style={{ ...box(), objectFit: "contain" }}
          accessibilityLabel={props.name}
          onError={() => failed.set(true)}
        />
      </View>
    </If>
  );
}

/** A gem's picture in a box of fixed size, so a row keeps its height and nothing moves when the picture arrives (or
 * when there is none). */
export function GemIcon(props: { name: string | undefined; art?: string; size: number }) {
  return (
    <View class="shrink-0 items-center justify-center" style={{ width: props.size, height: props.size }}>
      <If when={props.name}>
        <GameArt name={props.name ?? ""} id={props.art} size={props.size} />
      </If>
    </View>
  );
}
