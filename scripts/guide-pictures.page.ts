// Paints a picture of each build guide's whole way through the passive tree, as the guides' own pages show it
// (website/src/scripts/tree-canvas.ts): the page scripts/guide-pictures.mjs opens in a browser without a window.
import { readTree, type TreeFile } from "../website/src/lib/tree-data";
import { type Box, TreeCanvas } from "../website/src/scripts/tree-canvas";
import { SET_COLOURS } from "../website/src/lib/guide-tree";
import { TreeImages } from "../website/src/scripts/tree-images";

export interface Job {
  file: string;
  /** The folder of the game's tree. */
  root: string;
  classId: number;
  ascendancy: string;
  had: number[];
  now: number[];
  sets: number[][];
  width: number;
  height: number;
  /** What it shows of the tree, at least. */
  box: Box;
}

async function paint(job: Job): Promise<Blob> {
  const tree = readTree((await (await fetch(`${job.root}tree.json`)).json()) as TreeFile, job.root, job.ascendancy);
  const images = new TreeImages(Infinity, () => {});
  const canvas = document.createElement("canvas");
  const view = new TreeCanvas(canvas, tree, job.classId, images);
  view.resize(job.width, job.height, 1);
  view.light({ had: new Set(job.had), now: new Set(job.now), sets: { colours: SET_COLOURS, of: new Map(job.sets.flatMap((ids, i) => ids.map((id) => [id, i + 1] as const))) } });
  view.setView(view.viewOf(job.box));
  // once to learn which images it takes, then with them
  view.paint();
  await images.all();
  view.refresh();
  view.paint();
  return new Promise((done) => canvas.toBlob((b) => done(b!), "image/png"));
}

async function run() {
  for (const job of (await (await fetch("/jobs")).json()) as Job[]) await fetch(`/save?${encodeURIComponent(job.file)}`, { method: "POST", body: await paint(job) });
  await fetch("/done", { method: "POST" });
}
run().catch((e: unknown) => fetch("/done", { method: "POST", body: String((e as Error).stack ?? e) }));
