// The Atlas tree shown: its allocated nodes and chosen effects, kept only while POBT runs (a tree is imported from a
// link or code, and exported as one). The tree itself (data/atlas.json) loads the first time the tool opens.
import { signal } from "nsh";
import { buildTree, type RawTree, type Tree } from "./core/tree";
import treeUrl from "./data/atlas.json?url";

/** The tree, once loaded; `failed` when it could not be. */
export const atlas = signal<Tree | null>(null);
export const failed = signal<string | null>(null);

/** The allocated nodes of the tree shown. */
export const nodes = signal<number[]>([]);
/** The effect chosen, by node (a node with a choice of effects). */
export const choices = signal<Record<number, number>>({});

let loading: Promise<void> | undefined;

/** Loads the tree, once. */
export function loadAtlas(): Promise<void> {
  loading ??= fetch(treeUrl)
    .then((r) => r.json() as Promise<RawTree>)
    .then((raw) => atlas.set(buildTree(raw)))
    .catch((e: unknown) => {
      failed.set(String(e));
      loading = undefined;
    });
  return loading;
}
