// The Atlas tree's computations: run with `bun test src/atlas/core`.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import raw from "../../data/atlas.json";
import { codeOf, decode, encode, linkOf } from "../code";
import { parseLeagues, parseSearch, parseSnapshot, searchUrl } from "../ninja";
import { summarize } from "../summary";
import { buildTree, connected, freedBy, nodeAt, pathTo, type RawTree, search } from "../tree";

const tree = buildTree(raw as unknown as RawTree);
const start = tree.raw.start;
const first = tree.links.get(start)![0]!;

/** A shared tree from the official site (a forum post's), of an earlier league. */
const SHARED =
  "https://www.pathofexile.com/fullscreen-atlas-skill-tree/AAAABgAAXwtxDtMQ4RTaF8seWx_EKNAo6SqEL0YwAzBmMWsyJDSIO58-X0GMQ6lKDlp9W9ldT123X-tgIWO1ZrVn6WncbNRxC3ErcaB1J3sKfR2AeIXEhlmHVImRixiM_Y0pjoORTZF9kYyVrZckl8Ojiat8q56u56_BtX23K8Oqx7PJJ8yH0KLRY9SH1OPW29ie2k3cTeBr4Yvh6-Kn4vXjcON85Y_lt-co6dPqjezl7lzvrvdP9-T5Dvow-rL9yf7J_t4AAA==";

describe("tree", () => {
  test("is the whole Atlas tree, joined up", () => {
    expect(tree.nodes.length).toBeGreaterThan(1000);
    expect(tree.raw.points).toBeGreaterThan(100);
    // every node but masteries reaches the start
    const all = tree.nodes.filter((n) => n.kind !== "mastery" && n.kind !== "start").map((n) => n.id);
    expect(connected(tree, all).size).toBe(all.length);
  });

  test("finds the node under the pointer", () => {
    const n = tree.byId.get(first)!;
    expect(nodeAt(tree, n.x + 5, n.y - 5)?.id).toBe(first);
    expect(nodeAt(tree, n.x + 5000, n.y + 50000)).toBeUndefined();
  });

  test("allocates the shortest way, and frees what hangs on a node", () => {
    expect(pathTo(tree, new Set(), first)).toEqual([first]);
    const far = tree.nodes.find((n) => n.kind === "keystone")!;
    const path = pathTo(tree, new Set(), far.id);
    expect(path.at(-1)).toBe(far.id);
    expect(path[0]).toBe(tree.links.get(start)!.find((id) => path.includes(id)));
    // each node of the path joins the one before it
    path.slice(1).forEach((id, i) => expect(tree.links.get(id)).toContain(path[i]!));
    const alloc = new Set(path);
    expect(pathTo(tree, alloc, far.id)).toEqual([]);
    expect(new Set(freedBy(tree, alloc, path[0]!))).toEqual(alloc);
    expect(freedBy(tree, alloc, far.id)).toEqual([far.id]);
  });

  test("never allocates a mastery or the start", () => {
    const mastery = tree.nodes.find((n) => n.kind === "mastery")!;
    expect(pathTo(tree, new Set(), mastery.id)).toEqual([]);
    expect(pathTo(tree, new Set(), start)).toEqual([]);
  });

  test("searches names and stats, in English and as shown", () => {
    const n = tree.nodes.find((x) => x.kind === "keystone")!;
    expect(search(tree, n.name.toUpperCase()).has(n.id)).toBe(true);
    expect(search(tree, "全面探险", (t) => (t === "Thorough Exploration" ? "全面探险" : t)).size).toBe(1);
    expect(search(tree, "  ").size).toBe(0);
  });
});

describe("codes", () => {
  test("reads the official site's links", () => {
    const d = decode(SHARED)!;
    expect(d.nodes.length).toBe(95);
    // most of its nodes are still in the tree
    expect(d.nodes.filter((id) => tree.byId.has(id)).length).toBeGreaterThan(80);
    expect(decode("https://poe.game.qq.com/atlas-skill-tree/" + codeOf(SHARED))!.nodes).toEqual(d.nodes);
    expect(decode(codeOf(SHARED)!)!.nodes).toEqual(d.nodes);
    expect(decode(`${SHARED}?accountName=x`)!.nodes).toEqual(d.nodes);
  });

  test("writes what it reads", () => {
    const d = decode(SHARED)!;
    const code = encode(d.nodes);
    expect(decode(code)!.nodes).toEqual([...d.nodes].sort((a, b) => a - b));
    expect(code).toBe(codeOf(SHARED));
  });

  test("keeps the chosen effects", () => {
    const choice = tree.nodes.find((n) => n.variants)!;
    const code = encode([first, choice.id], { [choice.id]: choice.variants![1]!.effect, 12345: 1 });
    expect(decode(code)).toEqual({ nodes: [first, choice.id].sort((a, b) => a - b), choices: { [choice.id]: choice.variants![1]!.effect } });
    expect(linkOf("kakao", code)).toBe(`https://poe.kakaogames.com/atlas-skill-tree/${code}`);
  });

  test("turns away what is no code", () => {
    expect(decode("")).toBeUndefined();
    expect(decode("hello there")).toBeUndefined();
    expect(decode("https://poeplanner.com/atlas-tree")).toBeUndefined();
    expect(decode("AAAAAQAAAAAA")).toBeUndefined();
  });
});

describe("summary", () => {
  test("adds up the same stat's first numbers", () => {
    const fake = buildTree({
      ...tree.raw,
      nodes: [
        { id: 1, kind: "start", x: 0, y: 0, name: "", stats: [] },
        { id: 2, kind: "normal", x: 0, y: 0, name: "a", stats: ["2% increased Quantity of Items found in your Maps"] },
        { id: 3, kind: "normal", x: 0, y: 0, name: "b", stats: ["3% increased Quantity of Items found in your Maps", "+1% chance in Tier 14+ Maps"] },
        { id: 4, kind: "normal", x: 0, y: 0, name: "c", stats: ["+2% chance in Tier 14+ Maps", "+2% chance in Tier 15+ Maps"] },
        { id: 5, kind: "notable", x: 0, y: 0, name: "d", stats: [], variants: [{ effect: 7, stats: ["Choice A"] }, { effect: 8, stats: ["Choice B"] }] },
      ],
      edges: [],
      start: 1,
    });
    expect(summarize(fake, [2, 3, 4, 5], { 5: 8 })).toEqual([
      { text: "5% increased Quantity of Items found in your Maps", count: 2 },
      { text: "+3% chance in Tier 14+ Maps", count: 2 },
      { text: "+2% chance in Tier 15+ Maps", count: 1 },
      { text: "Choice B", count: 1 },
    ]);
  });
});

describe("poe.ninja", () => {
  // a reply of poe.ninja's atlas tree search (Covens, 2026-12-01)
  const reply = new Uint8Array(readFileSync(new URL("./ninja-search.pb", import.meta.url)));

  test("reads its trees, most popular first, every node in the tree", () => {
    const list = parseSearch(reply);
    expect(list.length).toBe(100);
    expect(list[0]).toMatchObject({ rank: 1, popularity: 658, points: 151 });
    expect(list[0]!.nodes.length).toBe(151);
    expect(list[0]!.nodes).toContain(start);
    expect(list[0]!.nodes.every((id) => tree.byId.has(id))).toBe(true);
    expect(list.map((t) => t.popularity)).toEqual([...list.map((t) => t.popularity)].sort((a, b) => b - a));
    // a tree of it is the tree joined up, without the start
    expect(connected(tree, list[0]!.nodes).size).toBe(150);
  });

  test("turns away what it cannot read", () => {
    expect(() => parseSearch(new Uint8Array([1, 2, 3]))).toThrow();
    expect(() => parseSearch(new Uint8Array())).toThrow();
  });

  test("reads its leagues and snapshot", () => {
    expect(
      parseLeagues({ leagues: [{ leagueName: "Covens", leagueUrl: "covens" }, { leagueName: "Mine (PL1)", leagueUrl: "pl1", isPrivate: true }] }),
    ).toEqual([{ name: "Covens", url: "covens" }]);
    const snap = parseSnapshot([{ type: "atlastree", version: "0847-20261201-26383", snapshotName: "covens" }])!;
    expect(searchUrl(snap)).toBe("https://poe.ninja/poe1/api/atlas-trees/0847-20261201-26383/search?overview=covens&type=atlastree");
    expect(parseSnapshot([])).toBeUndefined();
  });
});
