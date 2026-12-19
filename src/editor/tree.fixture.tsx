// The passive tree view alone, on a made-up tree (a grid of nodes, no POB): for editor.test.tsx. It counts how often the
// tree is recorded ("draws N"), shows the shape of the last recording as NSH's tiles need it ("shape …": its first
// calls and its last, and the calls after the pan) and "Pan" moves the view 50 times as a drag does ("pans N"). "Heat"
// draws it in art (a piece of the launcher's Path of Building's art a node, "no art" without one) with every node
// tinted a colour of its own, as the node power heat map tints it, and counts the composite operations of the
// recording and the tinted art it draws ("heat …"). "Jewel" socket's an Emerald in node 2, in art, and counts the
// draws of its art at that node ("jewels drawn N").
import { type CanvasRenderingContext2D, mount, signal, View } from "nsh";
import { Button, Text } from "../ui";
import { type Art, makeArt } from "./pages/tree/art";
import { buildModel, type Geometry } from "./pages/tree/model";
import { Pob } from "pobt/native";
import { TreeView } from "./pages/tree/TreeView";

const SIDE = 40;
const STEP = 120;
const ids: number[] = [];
const xs: number[] = [];
const ys: number[] = [];
const edges: [number, number][] = [];
for (let i = 0; i < SIDE; i++) {
  for (let j = 0; j < SIDE; j++) {
    const id = i * SIDE + j + 1;
    ids.push(id);
    xs.push(j * STEP);
    ys.push(i * STEP);
    if (j > 0) edges.push([id - 1, id]);
    if (i > 0) edges.push([id - SIDE, id]);
  }
}
const geo: Geometry = {
  key: "grid",
  nodes: { id: ids, x: xs, y: ys, t: ids.map(() => 0), r: ids.map(() => 20), hit: ids.map(() => 900), asc: ids.map(() => 0), name: ids.map((id) => `Node ${id}`) },
  edges,
  asc: [],
  classes: [],
  ring: 0,
  size: SIDE * STEP,
  bounds: [0, 0, (SIDE - 1) * STEP, (SIDE - 1) * STEP],
};
const model = buildModel(geo, undefined);

// a sprite of 40 × 44 pixels of POB's art, the base and the frame of every node
const assets = Pob.assetsDir();
const fakeArt = makeArt({
  key: "grid",
  root: "",
  images: [{ path: `${assets}/keystonepassiveheaderleft.png`, w: 79, h: 88, absolute: true }],
  sprites: [
    [1, 0, 0, 0.5, 0.5, 15, 15],
    [1, 0.5, 0.5, 1, 1, 15, 15],
    // the Emerald's art (tree.lua `named`): the top right quarter
    [1, 0.5, 0, 1, 0.5, 15, 15],
  ],
  background: 0,
  classArt: [],
  groups: [],
  asc: [],
  nodes: {
    id: ids,
    baseOn: ids.map(() => 1),
    basePath: ids.map(() => 1),
    baseOff: ids.map(() => 1),
    baseHover: ids.map(() => 1),
    frameOn: ids.map(() => 2),
    framePath: ids.map(() => 2),
    frameOff: ids.map(() => 2),
    effect: ids.map(() => 0),
    under: ids.map(() => 0),
  },
  connectors: [],
  connArt: [],
  named: { Emerald: 3 },
  radii: [],
});
const heatTint = new Map(ids.map((id) => [id, `#${((id * 2654435761) >>> 8).toString(16).padStart(6, "0").slice(-6)}`] as const));
const art = signal<Art | undefined>(undefined);
// "Sets": nodes 2 and 3 allocated for PoE2's weapon set 2, in its colour ("sets …": the strokes in that colour)
const sets = signal<{ colours: string[]; of: Map<number, number> } | undefined>(undefined);
const setStrokes = signal("");
const heat = signal("");
// "Jewel": an Emerald in node 2's socket (tree.lua `read`'s `[id, overlay, ring, outer, inner, x, y]`)
const jewels = signal<[number, string, string, number, number, number, number][]>([]);
const jewelDraws = signal("");

const draws = signal(0);
const shape = signal("");
let calls: { name: string; args: unknown[] }[] = [];

/** `cx` recording each call made on it (a method's name and arguments, or `name=` for a property set) in `calls`. */
function spy(cx: CanvasRenderingContext2D): CanvasRenderingContext2D {
  calls = [];
  return new Proxy(cx, {
    get(target, key) {
      const value = Reflect.get(target, key, target);
      if (typeof value !== "function") return value;
      return (...args: unknown[]) => {
        calls.push({ name: String(key), args });
        return value.apply(target, args);
      };
    },
    set(target, key, value) {
      calls.push({ name: `${String(key)}=`, args: [value] });
      return Reflect.set(target, key, value, target);
    },
  });
}

/** The recording's shape: "save|translate(slot,slot)|scale(zoom)|…|restore", an animated value being a slot and a
 * scale by one animated value both ways the zoom; then "before N" (calls before the translate other than `save`) and
 * "after N" (calls after it). */
function describe(): string {
  const arg = (a: unknown) => (typeof a === "number" ? "num" : "slot");
  const show = (c: { name: string; args: unknown[] } | undefined) => {
    if (!c) return "none";
    if (c.name === "scale") return c.args[0] === c.args[1] && arg(c.args[0]) === "slot" ? "scale(zoom)" : `scale(${c.args.map(arg)})`;
    return c.args.length ? `${c.name}(${c.args.map(arg)})` : c.name;
  };
  const at = calls.findIndex((c) => c.name === "translate");
  const before = calls.slice(0, Math.max(at, 0)).filter((c) => c.name !== "save").length;
  return `shape ${[calls[0], calls[at], calls[at + 1]].map(show).join("|")}|…|${show(calls[calls.length - 1])} before ${before} after ${calls.length - at - 1}`;
}
const pans = signal(0);
let count = 0;
let setView: ((x: number, y: number, s: number) => void) | undefined;
let view = { x: 0, y: 0, s: 0.5 };

mount(() => (
  <View class="flex-1">
    <View class="flex-row gap-2 p-2">
      <Text>{jewelDraws()}</Text>
      <Text>{`draws ${draws()}`}</Text>
      <Text>{`pans ${pans()}`}</Text>
      <Text>{shape()}</Text>
      <Button
        label="Pan"
        onPress={() => {
          if (!setView) return;
          // a drag across several views' widths, as setView hears it
          for (let i = 0; i < 50; i++) {
            view = { ...view, x: view.x - 80 };
            setView(view.x, view.y, view.s);
          }
          pans.set(pans() + 50);
        }}
      />
      <Text>{assets ? heat() : `no art ${heat()}`}</Text>
      <Button label="Heat" onPress={() => art.set(fakeArt)} />
      <Text>{setStrokes()}</Text>
      <Button label="Sets" onPress={() => sets.set({ colours: ["#dd0022", "#33ff77"], of: new Map([[2, 2], [3, 2]]) })} />
      <Button
        label="Jewel"
        onPress={() => {
          art.set(fakeArt);
          jewels.set([[2, "Emerald", "", 0, 0, STEP, 0]]);
        }}
      />
    </View>
    <TreeView
      model={model}
      alloc={new Set([1, 2, 3])}
      className=""
      classId={0}
      art={art()}
      ascendancies={[]}
      hoverPath={[]}
      jewels={jewels()}
      hoverDepends={[]}
      matches={new Set()}
      hovered={null}
      tip={undefined}
      onHover={() => {}}
      onPick={() => {}}
      action=""
      tint={art() ? heatTint : undefined}
      lit={art() ? "all" : undefined}
      weaponSets={sets()}
      probe={{
        onDraw: (cx) => {
          count++;
          queueMicrotask(() => {
            draws.set(count);
            shape.set(describe());
            if (sets()) {
              const at = calls.findIndex((c) => c.name === "strokeStyle=" && c.args[0] === "#33ff77");
              const strokes = at < 0 ? 0 : calls.slice(at).filter((c) => c.name === "stroke").length;
              setStrokes.set(`sets strokes ${strokes}`);
            }
            if (jewels().length) {
              // the Emerald's part of the image (its sprite's u0 v0), centred on node 2
              const drawn = calls.filter((c) => c.name === "drawImage" && c.args[1] === 0.5 * 79 && c.args[2] === 0 && Number(c.args[5]) + Number(c.args[7]) / 2 === STEP).length;
              jewelDraws.set(`jewels drawn ${drawn}`);
            }
            if (art()) {
              const composites = calls.filter((c) => c.name === "globalCompositeOperation=" && c.args[0] !== "source-over").length;
              const tinted = calls.filter((c) => c.name === "drawImage" && String(c.args[0]).includes("/tinted-")).length;
              heat.set(`heat composites ${composites} tinted ${tinted}`);
            }
          });
          return spy(cx);
        },
        setView: (set) => {
          setView = (x, y, s) => {
            view = { x, y, s };
            set(x, y, s);
          };
        },
      }}
    />
  </View>
));
