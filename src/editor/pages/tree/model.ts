// The passive tree of the active build, read from the official Path of Building once per tree version. What is where on it: layout.ts.
import { pob } from "../../session";
import type { Geometry } from "./layout";
export * from "./layout";

const geometries = new Map<string, Promise<Geometry>>();

/** The geometry of the active spec's tree, read from POB once per tree version. */
export function loadGeometry(key: string): Promise<Geometry> {
  let g = geometries.get(key);
  if (!g) {
    g = pob<Geometry>("tree.geometry");
    g.catch(() => geometries.delete(key));
    geometries.set(key, g);
  }
  return g;
}
