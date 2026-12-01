// poe.ninja's Atlas trees: the trees players of a league allocate, most popular first. Its site's own API (not a
// product, as the market's), found from its Atlas Trees page:
// - `data/atlas-tree-index-state`: the leagues;
// - `data/atlas-tree-snapshot-versions?league=<url>`: the league's snapshot (`version`, `snapshotName`);
// - `atlas-trees/<version>/search?overview=<snapshotName>&type=atlastree`: the trees, in protobuf: a result (field 1)
//   whose columns (field 12) are each a name (1) and either packed numbers, one a tree (6), or a message a tree (9)
//   holding packed numbers (1). `popularity` is how many accounts have the tree, `points` its points, `treeid` its
//   nodes (the start among them). Here the reply is read with no schema, by those fields alone.

export const NINJA_API = "https://poe.ninja/poe1/api";

export type NinjaLeague = { name: string; url: string };
export type NinjaSnapshot = { version: string; snapshotName: string };

/** One of poe.ninja's trees: its nodes (the start among them), how many accounts have it, and its points. */
export type NinjaTree = { rank: number; nodes: number[]; popularity: number; points: number };

/** The public leagues of `data/atlas-tree-index-state`, current ones first. */
export function parseLeagues(json: { leagues?: { leagueName: string; leagueUrl: string; isPrivate?: boolean }[] }): NinjaLeague[] {
  return (json.leagues ?? []).filter((l) => !l.isPrivate).map((l) => ({ name: l.leagueName, url: l.leagueUrl }));
}

/** The snapshot of `data/atlas-tree-snapshot-versions`. */
export function parseSnapshot(json: { version?: string; snapshotName?: string; type?: string }[]): NinjaSnapshot | undefined {
  const s = json.find((x) => x.type === "atlastree") ?? json[0];
  return s?.version && s.snapshotName ? { version: s.version, snapshotName: s.snapshotName } : undefined;
}

export function searchUrl(s: NinjaSnapshot): string {
  return `${NINJA_API}/atlas-trees/${encodeURIComponent(s.version)}/search?overview=${encodeURIComponent(s.snapshotName)}&type=atlastree`;
}

type Field = { field: number; wire: number; value: number | Uint8Array };

function varint(b: Uint8Array, at: { i: number }): number {
  let result = 0;
  let mul = 1;
  for (;;) {
    if (at.i >= b.length) throw new Error("truncated varint");
    const c = b[at.i++]!;
    result += (c & 127) * mul;
    if (c < 128) return result;
    mul *= 128;
  }
}

/** The fields of a protobuf message, in order. */
function fields(b: Uint8Array): Field[] {
  const out: Field[] = [];
  const at = { i: 0 };
  while (at.i < b.length) {
    const key = varint(b, at);
    const field = Math.floor(key / 8);
    const wire = key & 7;
    if (wire === 0) out.push({ field, wire, value: varint(b, at) });
    else if (wire === 2) {
      const n = varint(b, at);
      if (at.i + n > b.length) throw new Error("truncated field");
      out.push({ field, wire, value: b.subarray(at.i, at.i + n) });
      at.i += n;
    } else if (wire === 5) at.i += 4;
    else if (wire === 1) at.i += 8;
    else throw new Error(`wire type ${wire}`);
  }
  return out;
}

function packed(b: Uint8Array): number[] {
  const out: number[] = [];
  const at = { i: 0 };
  while (at.i < b.length) out.push(varint(b, at));
  return out;
}

const bytes = (f: Field | undefined) => (f && f.value instanceof Uint8Array ? f.value : undefined);

/** The trees of a search reply, most popular first; throws on a reply it cannot read. */
export function parseSearch(reply: Uint8Array): NinjaTree[] {
  const result = bytes(fields(reply).find((f) => f.field === 1));
  if (!result) throw new Error("no result");
  const columns = new Map<string, { values?: number[]; rows: number[][] }>();
  const text = new TextDecoder();
  for (const f of fields(result)) {
    const col = bytes(f);
    if (f.field !== 12 || !col) continue;
    const parts = fields(col);
    const name = bytes(parts.find((p) => p.field === 1));
    if (!name) continue;
    const values = bytes(parts.find((p) => p.field === 6));
    const rows = parts.filter((p) => p.field === 9).map((p) => {
      const row = bytes(p);
      const list = row && bytes(fields(row).find((x) => x.field === 1));
      return list ? packed(list) : [];
    });
    columns.set(text.decode(name), { values: values ? packed(values) : undefined, rows });
  }
  const ids = columns.get("treeid")?.rows;
  if (!ids) throw new Error("no treeid column");
  const popularity = columns.get("popularity")?.values ?? [];
  const points = columns.get("points")?.values ?? [];
  return ids.map((nodes, i) => ({ rank: i + 1, nodes, popularity: popularity[i] ?? 0, points: points[i] ?? nodes.length }));
}
